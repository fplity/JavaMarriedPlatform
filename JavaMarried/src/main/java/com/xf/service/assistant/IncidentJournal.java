package com.xf.service.assistant;

import com.alibaba.fastjson2.JSONObject;
import com.xf.mapper.AssistantMapper;
import org.springframework.beans.factory.DisposableBean;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;
import static com.xf.service.assistant.AssistantData.*;

/** 本地按事件编号去重，按同一次预约操作关联失败、重试及后续结果。 */
@Service
public class IncidentJournal implements SmartInitializingSingleton, DisposableBean {
    private static final DateTimeFormatter FMT = DateTimeFormatter.ofPattern("MM-dd HH:mm:ss");
    private final AssistantMapper db;
    private final Deque<Map<String,Object>> buffered = new ArrayDeque<>();
    private String run;
    private LocalDateTime lastPurge=LocalDateTime.MIN;
    private LocalDateTime lostUntil;
    public IncidentJournal(AssistantMapper db) {this.db=db;}
    @Override public synchronized void afterSingletonsInstantiated(){ touch(); }
    @Override public synchronized void destroy(){ touch(); }
    private void touch() {
        LocalDateTime now=LocalDateTime.now(ZONE);
        try {
            if(run==null) {
                String key=UUID.randomUUID().toString();
                db.openRun(key,now); run=key;
            }
            db.heartbeat(run,now);
            if(lastPurge.plusHours(12).isBefore(now)) {
                db.purgeEvents(now.minusDays(32)); db.purgeCoverage(now.minusDays(32)); lastPurge=now;
            }
            while(!buffered.isEmpty()) {
                db.event(buffered.getFirst());
                buffered.removeFirst();
            }
        } catch(RuntimeException e) { run=null; }
    }
    public synchronized void record(String id,String token,String route,String kind) {
        var row=object("eventkey",id,"intentkey",token,"route",route,"kind",kind,"timekey",LocalDateTime.now(ZONE));
        if (buffered.size()>=256) {buffered.removeFirst(); lostUntil=LocalDateTime.now(ZONE);}
        buffered.addLast(row);
        touch();
    }
    private static LocalDateTime time(Object value) {
        return value instanceof Timestamp ts?ts.toLocalDateTime():(LocalDateTime)value;
    }
    public synchronized JSONObject inspect(LocalDateTime from,LocalDateTime until) {
        var now=LocalDateTime.now(ZONE);
        if(until.isAfter(now)) until=now;
        touch();
        var gaps=new ArrayList<String>();
        var windows=db.coverage(from,until);
        var cursor=from;
        for(var window:windows){
            LocalDateTime begin=time(window.get("beginat")), end=time(window.get("endat"));
            if(begin.isAfter(cursor)) gaps.add(FMT.format(cursor)+" 至 "+FMT.format(begin));
            if(end.isAfter(cursor)) cursor=end;
        }
        if(cursor.plusSeconds(1).isBefore(until)) gaps.add(FMT.format(cursor)+" 至 "+FMT.format(until));
        if(lostUntil!=null && !lostUntil.isBefore(from)) gaps.add("有离线事件未能留存");
        if(!buffered.isEmpty()) gaps.add("部分诊断数据尚未写入");
        var rows=db.events(from,until);
        if(rows.size()>5000) gaps.add("仅统计最早 5,000 条记录");
        var result=summarize(rows.stream().limit(5000).toList());
        result.put("from",FMT.format(from)); result.put("until",FMT.format(until));
        result.put("gaps",gaps);
        result.put("coverage",windows.isEmpty()?"无采集记录":gaps.isEmpty()?"覆盖完整":"部分时段缺失");
        result.put("source","本机应用接口 · 近 32 天 · 北京时间");
        return result;
    }
    static JSONObject summarize(List<Map<String,Object>> rows) {
        Set<String> seen=new HashSet<>(), failed=new HashSet<>(), recovered=new HashSet<>();
        var groups=new LinkedHashMap<String,JSONObject>();
        int forms=0,auth=0,total=0,unknown=0;
        for(var row:rows) {
            if (!seen.add(row.get("eventkey").toString())) continue;
            String type=(String)row.get("kind"), route=(String)row.get("route");
            String token=Objects.toString(row.get("intentkey"),"");
            if ("表单校验".equals(type)) {forms++; continue;}
            if ("身份校验".equals(type)) {auth++; continue;}
            if ("提交成功".equals(type)) { if(!token.isBlank() && failed.contains(token)) recovered.add(token); continue; }
            total++;
            if(!token.isBlank()) failed.add(token);
            else if("Booking.add".equals(route)) unknown++;
            String at=FMT.format(time(row.get("timekey")));
            var item=groups.computeIfAbsent(route+":"+type, k->object("route",route,"type",type,"first",at,"count",0));
            item.put("last",at); item.put("count",item.getIntValue("count")+1);
        }
        return object("groups",new ArrayList<>(groups.values()),"errors",total,"validation",forms,"auth",auth,
                "intents",failed.size(),"recovered",recovered.size(),"unresolved",failed.size()-recovered.size(),
                "uncorrelated",unknown);
    }
}
