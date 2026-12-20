package com.xf.service;

import com.xf.util.Check;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalTime;
import java.time.format.DateTimeParseException;
import java.util.*;

import static com.xf.service.WeddingStore.*;

@Service
@Transactional(isolation=Isolation.READ_COMMITTED)
public class CeremonyService {
    private final WeddingStore db;
    private final RoomService rooms;
    public CeremonyService(WeddingStore db,RoomService rooms) { this.db=db; this.rooms=rooms; }
    public record Segment(int startMin,int durationMin,String title,String leadName,String backup) {}

    /** 策划助手的预览与共同执行单复用同一份时段和分工。 */
    public static List<Segment> assistantSchedule(boolean evening,boolean allDay) {
        int start=evening?810:450;
        return List.of(
                new Segment(start,150,"准备、化妆与出发","新人、妆造与影像","准备、化妆、出发。"+
                        (allDay?"核对全天跟妆时长。":"半日跟妆按 5 小时安排，宴席开始后半小时内补妆。")),
                new Segment(start+150,60,"接驳与迎宾","场地、亲友","接驳、进场、试音和签到。请先确认进场时限。"),
                new Segment(start+210,60,"仪式与合影","主持与摄影","40 分钟仪式、20 分钟合影。雨天改室内。"),
                new Segment(start+270,120,"开席与致谢","亲友统筹","用餐、敬酒及致谢，核对特殊餐食。"),
                new Segment(start+390,60,"送客与撤场","家人、场地","送客、清点物品、撤场，核对新增费用。"));
    }
    public static List<Segment> schedule(String style) {
        int offset="晚宴".equals(style)?300:0;
        boolean garden="户外".equals(style);
        return List.of(
                new Segment(360+offset,80,"晨妆与造型","化妆师","定妆前预留十分钟试妆"),
                new Segment(450+offset,35,"摄影到场与细节照","摄影师","光线不足时改到窗边"),
                new Segment(500+offset,55,"出发与接亲","婚车负责人","核对路线，准备备用车辆"),
                new Segment(570+offset,45,"家人合影","伴郎伴娘","准备亲友合影名单"),
                new Segment(620+offset,30,garden?"草坪布置与试音":"会场布置与试音","现场统筹",garden?"下雨改到室内备选厅":"准备备用话筒"),
                new Segment(660+offset,50,"迎宾签到与引座","接待组","安排专人接待长辈和儿童"),
                new Segment(728+offset,30,"交换誓言与戒指","主持人","由伴娘核对戒指和誓言卡"),
                new Segment(758+offset,85,"开席与致谢","宴会经理","核对忌口、儿童餐和备用桌"),
                new Segment(870+offset,45,"送客、清点与交接","双方新人","检查随身物品，按合同现场交接"));
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> list(long user) {
        return db.list("SELECT * FROM ceremony_step WHERE host_id=? ORDER BY start_min,id",rooms.requireRoom(user));
    }
    private int minutes(String raw) {
        try {
            var time=LocalTime.parse(raw);
            Check.require(raw.length()==5,"时间格式为小时和分钟");
            return time.getHour()*60+time.getMinute();
        } catch (DateTimeParseException ex) { throw new IllegalArgumentException("请输入有效的开始时间"); }
    }
    private void available(long host,long exclude,int start,int length) {
        Check.require(start>=0 && start+length<=1440,"安排超出婚礼当天的时间范围");
        var other=db.find("""
            SELECT title FROM ceremony_step WHERE host_id=? AND id<>? AND start_min<?
            AND start_min+duration_min>? LIMIT 1
            """,host,exclude,start+length,start);
        if (other!=null) throw new IllegalArgumentException("与「"+other.get("title")+"」时间冲突，请调整后保存");
    }
    public long save(long user,WeddingForm f) {
        long host=rooms.lock(user,f);
        Long id=f.optionalId("id");
        int start=minutes(f.value("start")),duration=f.number("duration",1,720);
        available(host,id==null?0:id,start,duration);
        String title=f.text("title","流程环节",60),lead=f.text("lead","负责人",40),backup=f.optional("backup",200);
        if (id==null) return db.insert("""
            INSERT INTO ceremony_step(host_id,start_min,duration_min,title,lead_name,backup) VALUES(?,?,?,?,?,?)
            """,host,start,duration,title,lead,backup);
        changed(db.write("""
            UPDATE ceremony_step SET start_min=?,duration_min=?,title=?,lead_name=?,backup=?,version_no=version_no+1
            WHERE id=? AND host_id=? AND version_no=?
            """,start,duration,title,lead,backup,id,host,f.version()));
        return id;
    }
    public void generate(long user,WeddingForm f) {
        long host=rooms.lock(user,f);
        if (!f.value("day").isEmpty()) Check.require(db.count(
                "SELECT COUNT(*) FROM wedding_room WHERE host_id=? AND ceremony_day=?",host,f.day("day"))==1,
                "共同婚期已变化，请核对后再生成");
        Check.require(db.count("SELECT COUNT(*) FROM ceremony_step WHERE host_id=?",host)==0,
                "已有当天流程，请直接编辑，避免覆盖已安排的事项");
        boolean fromPlan=f.on("fromPlan");
        if (fromPlan) Check.require(!f.value("day").isEmpty(),"请先确认方案婚期");
        String style=f.choice("style","午宴","晚宴","户外");
        var steps=fromPlan?assistantSchedule("晚宴".equals(style),f.on("allDay")):schedule(style);
        for (var s:steps)
            db.write("INSERT INTO ceremony_step(host_id,start_min,duration_min,title,lead_name,backup) VALUES(?,?,?,?,?,?)",
                    host,s.startMin(),s.durationMin(),s.title(),s.leadName(),s.backup());
    }
    public void action(long user,WeddingForm f) {
        long host=rooms.lock(user,f),id=f.id("id");
        switch(f.choice("action","remove","progress","shift")) {
            case "remove" -> changed(db.write("DELETE FROM ceremony_step WHERE host_id=? AND id=? AND version_no=?",host,id,f.version()));
            case "progress" -> changed(db.write("""
                UPDATE ceremony_step SET progress=?,version_no=version_no+1 WHERE host_id=? AND id=? AND version_no=?
                """,f.choice("progress","待开始","进行中","已完成"),host,id,f.version()));
            case "shift" -> {
                int offset=f.number("offset",-720,720);
                var step=db.one("SELECT start_min FROM ceremony_step WHERE host_id=? AND id=? AND version_no=?",host,id,f.version());
                int start=(int)num(step,"startMin");
                var end=db.one("SELECT MAX(start_min+duration_min) AS finish FROM ceremony_step WHERE host_id=?",host);
                Check.require(start+offset>=0 && num(end,"finish")+offset<=1440,
                        "整体调整会跨天，请缩短时差");
                Check.require(db.count("""
                    SELECT COUNT(*) FROM ceremony_step WHERE host_id=? AND start_min<? AND start_min+duration_min>?
                    """,host,start,start+offset)==0,"提前后将与前一环节重叠");
                db.write("""
                    UPDATE ceremony_step SET start_min=start_min+?,version_no=version_no+1 WHERE host_id=? AND start_min>=?
                    """,offset,host,start);
                rooms.notifyOther(host,user,"婚礼时间已调整","请查看更新后的当天流程。","timeline");
            }
        }
    }
}
