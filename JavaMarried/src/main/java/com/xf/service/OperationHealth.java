package com.xf.service;

import org.springframework.stereotype.Component;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.*;

/** 只保留当前进程当天的错误计数，不采集日志正文、请求参数或个人资料。 */
@Component
public class OperationHealth {
    private LocalDate day=LocalDate.now();
    private final LocalDateTime started=LocalDateTime.now();
    private final Map<String,Integer> counters=new LinkedHashMap<>();
    private void rollover() {
        if (!day.equals(LocalDate.now())) { day=LocalDate.now(); counters.clear(); }
    }
    public synchronized void record(String kind) {
        rollover();
        counters.merge(kind,1,Integer::sum);
    }
    public synchronized Map<String,Object> snapshot() {
        rollover();
        return Map.of("started",started,"day",day,"counts",new LinkedHashMap<>(counters));
    }
}
