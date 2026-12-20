package com.xf.service;

import com.xf.entity.UserInfo;
import com.xf.entity.WeddingTask;
import java.util.List;
import java.util.Map;

public interface PlannerService {
    Map<String, Object> agenda(UserInfo user);
    long add(long owner, WeddingTask item);
    Map<String, Object> addChecklist(long owner, List<WeddingTask> tasks);
    void update(long owner, WeddingTask item);
    void setDone(long owner, long id, int version, boolean done);
    void delete(long owner, long id, int version);
}
