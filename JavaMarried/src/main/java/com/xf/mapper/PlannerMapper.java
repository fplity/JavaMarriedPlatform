package com.xf.mapper;

import com.xf.entity.WeddingTask;
import org.apache.ibatis.annotations.Param;
import java.util.List;
import java.util.Map;

public interface PlannerMapper {
    Long lockOwner(long userId);
    List<WeddingTask> tasks(long userId);
    List<Map<String, Object>> bookings(long userId);
    int add(@Param("owner") long owner, @Param("item") WeddingTask item);
    int update(@Param("owner") long owner, @Param("item") WeddingTask item);
    int setDone(@Param("owner") long owner, @Param("id") long id,
                @Param("version") int version, @Param("done") boolean done);
    int delete(@Param("owner") long owner, @Param("id") long id, @Param("version") int version);
}
