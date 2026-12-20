package com.xf.service;

import com.xf.util.Check;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;
import static com.xf.service.WeddingStore.*;

/** 每份回执代表一户，人数包含儿童。回执、排桌和签到都以空间行为事务锁。 */
@Service
@Transactional(isolation=Isolation.READ_COMMITTED)
public class BanquetService {
    private final WeddingStore db;
    private final RoomService rooms;
    public BanquetService(WeddingStore db, RoomService rooms) { this.db=db; this.rooms=rooms; }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> list(long uid) {
        long host=rooms.requireRoom(uid);
        var parties=db.list("""
            SELECT id,guest_name,circle_name,invited,attendance,total,children,hotel,shuttle,diet,wishes,table_id,
            arrived,version_no,CASE WHEN token_hash IS NULL THEN 0 ELSE 1 END AS linked
            FROM household WHERE host_id=? ORDER BY id
            """,host);
        var tables=db.list("SELECT id,title,seats,xpos,ypos,version_no FROM banquet_table WHERE host_id=? ORDER BY ypos,xpos",host);
        return Map.of("room",host,"guests",parties,"tables",tables);
    }
    public long save(long uid,WeddingForm f) {
        long host=rooms.lock(uid,f);
        String name=f.text("name","宾客称呼",50),circle=f.text("circle","分组",30);
        int invited=f.number("invited",1,40);
        Long id=f.optionalId("id");
        if (id==null) return db.insert("INSERT INTO household(host_id,guest_name,circle_name,invited) VALUES(?,?,?,?)",
                host,name,circle,invited);
        changed(db.write("""
            UPDATE household SET token_hash=CASE WHEN guest_name=? THEN token_hash ELSE NULL END,
            guest_name=?,circle_name=?,invited=?,version_no=version_no+1 WHERE host_id=? AND id=? AND version_no=?
            """,name,name,circle,invited,host,id,f.version()));
        return id;
    }
    public void remove(long uid,WeddingForm f) {
        long host=rooms.lock(uid,f);
        changed(db.write("DELETE FROM household WHERE host_id=? AND id=? AND version_no=?",host,f.id("id"),f.version()));
    }
    public String issue(long uid,WeddingForm f) {
        long host=rooms.lock(uid,f);
        boolean revoke=f.on("revoke");
        if (!revoke) Check.require(db.count("SELECT COUNT(*) FROM room_letter WHERE host_id=?",host)>0,
                "请先选择要发送的电子喜帖");
        String token=RoomService.token(32);
        changed(db.write("UPDATE household SET token_hash=?,version_no=version_no+1 WHERE host_id=? AND id=? AND version_no=?",
                revoke?null:RoomService.digest(token),host,f.id("id"),f.version()));
        return revoke?"":token;
    }
    private Map<String,Object> resolve(WeddingForm f,boolean lock) {
        var hash=RoomService.digest(f.text("token","邀请链接",100));
        String message="此邀请链接已失效，请联系新人重新获取";
        var first=db.find("SELECT host_id FROM household WHERE token_hash=?",hash);
        Check.require(first!=null,message);
        long host=num(first,"hostId");
        if (lock) db.one("SELECT host_id FROM wedding_room WHERE host_id=? FOR UPDATE",host);
        var guest=db.find("""
            SELECT g.id,g.host_id,g.guest_name,g.invited,g.attendance,g.total,g.children,g.hotel,g.shuttle,
            g.diet,g.wishes,g.arrived,g.table_id,g.version_no,t.title AS table_name
            FROM household g JOIN room_letter l ON l.host_id=g.host_id
            JOIN userProfile p ON p.userId=g.host_id AND p.enabled=TRUE
            LEFT JOIN banquet_table t ON t.id=g.table_id
            WHERE g.token_hash=? AND g.host_id=?
            """,hash,host);
        Check.require(guest!=null,message);
        if (lock) rooms.touch(host);
        return guest;
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> publicView(WeddingForm f) {
        var guest=resolve(f,false);
        var letter=db.one("""
            SELECT partner_one,partner_two,wedding_date,start_time,venue,address,message,template_id,photo,photo_position
            FROM room_letter WHERE host_id=?
            """,guest.remove("hostId"));
        guest.remove("id"); guest.remove("tableId");
        return Map.of("letter",letter,"guest",guest);
    }
    public void reply(Long uid,WeddingForm f) {
        Map<String,Object> g=uid==null?resolve(f,true):db.one("SELECT * FROM household WHERE host_id=? AND id=?",
                rooms.lock(uid,f),f.id("id"));
        Check.require(!flag(g.get("arrived")),"已签到，请联系新人核对变更");
        long host=num(g,"hostId"),id=num(g,"id");
        String status=f.choice("attendance","参加","无法参加","待回复");
        boolean attend="参加".equals(status);
        int total=attend?f.number("total",1,40):0;
        int children=attend?f.orZero("children",total):0;
        int hotel=attend?f.orZero("hotel",total):0;
        int shuttle=attend?f.orZero("shuttle",total):0;
        Long table=g.get("tableId")==null?null:num(g,"tableId");
        if (!attend || (table!=null && !fits(host,table,id,total))) table=null;
        changed(db.write("""
            UPDATE household SET attendance=?,total=?,children=?,hotel=?,shuttle=?,diet=?,wishes=?,
            table_id=?,version_no=version_no+1 WHERE id=? AND host_id=? AND version_no=?
            """,status,total,children,hotel,shuttle,attend?f.optional("diet",120):"",f.optional("wishes",200),
                table,id,host,f.version()));
        rooms.notifyOther(host,uid==null?-1:uid,"宾客回执有更新",g.get("guestName")+" · "+status+
                (attend?" "+total+" 人":"")+(table==null && g.get("tableId")!=null?" · 原座次已释放":""),"guests");
    }
    public void checkIn(Long uid,WeddingForm f) {
        Map<String,Object> g=uid==null?resolve(f,true):db.one("SELECT * FROM household WHERE host_id=? AND id=?",
                rooms.lock(uid,f),f.id("id"));
        long host=num(g,"hostId");
        if (uid==null) Check.require(db.count("SELECT COUNT(*) FROM room_letter WHERE host_id=? AND wedding_date=?",
                host,java.time.LocalDate.now())>0,"婚礼当天可自助签到");
        Check.require("参加".equals(g.get("attendance")),"请先确认参加婚礼");
        boolean arrived=uid==null || f.on("arrived");
        changed(db.write("UPDATE household SET arrived=?,version_no=version_no+1 WHERE id=? AND host_id=? AND version_no=? AND arrived<>?",
                arrived,g.get("id"),host,f.version(),arrived));
    }
    public void upload(WeddingForm f) {
        var guest=resolve(f,true);
        Check.require("参加".equals(guest.get("attendance")),"确认出席后可以分享照片");
        String image=f.jpeg("photo");
        Check.require(!image.isEmpty(),"请先选一张照片");
        long host=num(guest,"hostId");
        String ref="来自宾客 #"+guest.get("id");
        Check.require(db.count("SELECT COUNT(*) FROM room_card WHERE host_id=? AND kind='album' AND caption=?",host,ref)<8,
                "这份邀请已分享 8 张照片，请联系新人");
        db.write("""
            INSERT INTO room_card(host_id,author_id,kind,title,caption,attachment) VALUES(?,?,'album',?,?,?)
            """,host,host,guest.get("guestName")+" 的现场照片",ref,image);
    }
    private boolean fits(long host,long table,long exclude,int total) {
        return db.count("""
            SELECT COUNT(*) FROM banquet_table t WHERE t.host_id=? AND t.id=?
            AND t.seats>=?+(SELECT COALESCE(SUM(g.total),0) FROM household g WHERE g.table_id=t.id AND g.id<>?)
            """,host,table,total,exclude)==1;
    }
    public void seat(long uid,WeddingForm f) {
        long host=rooms.lock(uid,f),id=f.id("id");
        Long table=f.optionalId("table");
        var g=db.one("SELECT total,attendance FROM household WHERE host_id=? AND id=?",host,id);
        Check.require("参加".equals(g.get("attendance")),"仅已确认参加的宾客可以入席");
        Check.require(table==null || fits(host,table,id,(int)num(g,"total")),"本桌余位不足或餐桌不存在");
        changed(db.write("UPDATE household SET table_id=?,version_no=version_no+1 WHERE host_id=? AND id=? AND version_no=?",
                table,host,id,f.version()));
    }

    private void openPosition(long host,int x,int y,long ignore) {
        Check.require(db.count("SELECT COUNT(*) FROM banquet_table WHERE host_id=? AND xpos=? AND ypos=? AND id<>?",
                host,x,y,ignore)==0,"该位置已有餐桌，请选择空位");
    }
    public long table(long uid,WeddingForm f) {
        long host=rooms.lock(uid,f);
        Long id=f.optionalId("id");
        int x=f.number("x",0,5),y=f.number("y",0,59);
        openPosition(host,x,y,id==null?0:id);
        String title=f.text("title","桌名",32);
        int seats=f.number("seats",1,40);
        Check.require(db.count("SELECT COUNT(*) FROM banquet_table WHERE host_id=? AND title=? AND id<>?",host,title,
                id==null?0:id)==0,"本场婚宴已有同名餐桌");
        if (id==null) return db.insert("INSERT INTO banquet_table(host_id,title,seats,xpos,ypos) VALUES(?,?,?,?,?)",
                host,title,seats,x,y);
        Check.require(db.count("SELECT COALESCE(SUM(total),0) FROM household WHERE host_id=? AND table_id=?",host,id)<=seats,
                "座位数不能少于已经入席的人数");
        changed(db.write("""
            UPDATE banquet_table SET title=?,seats=?,xpos=?,ypos=?,version_no=version_no+1
            WHERE id=? AND host_id=? AND version_no=?
            """,title,seats,x,y,id,host,f.version()));
        return id;
    }
    public void dropTable(long uid,WeddingForm f) {
        long host=rooms.lock(uid,f),id=f.id("id");
        db.write("UPDATE household SET table_id=NULL,version_no=version_no+1 WHERE host_id=? AND table_id=?",host,id);
        changed(db.write("DELETE FROM banquet_table WHERE host_id=? AND id=? AND version_no=?",host,id,f.version()));
    }
    public int createTables(long uid,WeddingForm f) {
        long host=rooms.lock(uid,f);
        int count=f.number("count",1,100),seats=f.number("seats",1,40);
        var live=db.list("SELECT title,xpos,ypos FROM banquet_table WHERE host_id=?",host);
        Set<String> names=new HashSet<>();
        Set<Integer> occupied=new HashSet<>();
        for (var t:live) {
            names.add(t.get("title").toString());
            occupied.add((int)(num(t,"ypos")*6+num(t,"xpos")));
        }
        Check.require(occupied.size()+count<=360,"可用位置不足");
        int slot=0,index=1;
        for (int i=0;i<count;i++) {
            while (occupied.contains(slot)) slot++;
            while (names.contains(index+" 号桌")) index++;
            db.write("INSERT INTO banquet_table(host_id,title,seats,xpos,ypos) VALUES(?,?,?,?,?)",
                    host,(index++)+" 号桌",seats,slot%6,slot/6);
            slot++;
        }
        return count;
    }

    private static final class Place {
        final long id;
        final int row;
        int free;
        final Set<String> groups=new HashSet<>();
        Place(Map<String,Object> t) {
            id=num(t,"id"); row=(int)num(t,"ypos"); free=(int)num(t,"seats");
        }
        int score(String group,boolean front,boolean back,boolean together) {
            int same=together && groups.contains(group)?1000:0;
            return same+(front?-row*10:back?row*10:0)-free;
        }
    }
    /** 先保留人工分配，再按分组和大户优先，整户放入合适的桌，余位不足时明确返回未安排户数。 */
    public Map<String,Integer> arrange(long uid,WeddingForm f) {
        long host=rooms.lock(uid,f);
        var options=f.optional("preference",200);
        var places=new LinkedHashMap<Long,Place>();
        for (var t:db.list("SELECT id,seats,ypos FROM banquet_table WHERE host_id=? ORDER BY ypos,xpos",host))
            places.put(num(t,"id"),new Place(t));
        Check.require(!places.isEmpty(),"请先添加餐桌");
        var guests=db.list("""
            SELECT id,circle_name,total,children,table_id FROM household WHERE host_id=? AND attendance='参加'
            ORDER BY circle_name,total DESC,id
            """,host);
        boolean together=!options.contains("分散");
        for (var g:guests) if (g.get("tableId")!=null) {
            var t=places.get(num(g,"tableId"));
            t.free-=(int)num(g,"total");
            t.groups.add((String)g.get("circleName"));
        }
        int assigned=0,remaining=0;
        for (var g:guests) {
            if (g.get("tableId")!=null) continue;
            int size=(int)num(g,"total");
            String group=(String)g.get("circleName");
            boolean front=(options.contains("长辈") || options.contains("父母")) && group.matches(".*(长辈|父母|主桌).*");
            boolean back=!front && (options.contains("儿童")||options.contains("小孩")) && num(g,"children")>0;
            var best=places.values().stream().filter(t->t.free>=size)
                    .max(Comparator.comparingInt(t->t.score(group,front,back,together))).orElse(null);
            if (best==null) { remaining++; continue; }
            best.free-=size; best.groups.add(group);
            db.write("UPDATE household SET table_id=?,version_no=version_no+1 WHERE id=? AND host_id=?",best.id,g.get("id"),host);
            assigned++;
        }
        return Map.of("assigned",assigned,"remaining",remaining);
    }
}
