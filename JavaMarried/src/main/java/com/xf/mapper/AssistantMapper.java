package com.xf.mapper;

import com.xf.entity.Booking;
import com.xf.entity.Promotion;
import org.apache.ibatis.annotations.Param;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;

public interface AssistantMapper {
    Map<String,Object> item(@Param("owner") long owner, @Param("key") String key, @Param("lock") boolean lock);
    List<Map<String,Object>> recent(@Param("owner") long owner, @Param("kind") String kind);
    int insertItem(Map<String,Object> item);
    int updateItem(Map<String,Object> item);
    int deleteItem(@Param("owner") long owner,@Param("key") String key,@Param("kind") String kind);
    int expireDrafts(@Param("owner") long owner,@Param("cutoff") LocalDateTime cutoff);
    Long similar(@Param("owner") long owner,@Param("fingerprint") String fingerprint);
    List<Map<String,Object>> recentImages(long owner);
    List<Booking> personalOrders(long owner);
    List<Promotion> offers(@Param("shop") Long shop,@Param("service") Long service);
    int insertOffer(Promotion offer);
    int disableOffer(@Param("id") String id,@Param("service") long service);
    int savePrice(@Param("orderId") long orderId,@Param("p") Promotion offer,@Param("rule") String rule);
    int submitted(@Param("start") LocalDateTime start,@Param("end") LocalDateTime end);
    BigDecimal receipts(@Param("start") LocalDate start,@Param("end") LocalDate end);
    List<Map<String,Object>> breakdown(@Param("start") LocalDateTime start,@Param("end") LocalDateTime end);
    List<Map<String,Object>> attention();
    int event(Map<String,Object> row);
    int openRun(@Param("key") String key,@Param("start") LocalDateTime start);
    int heartbeat(@Param("key") String key,@Param("end") LocalDateTime end);
    int purgeEvents(LocalDateTime cutoff);
    int purgeCoverage(LocalDateTime cutoff);
    List<Map<String,Object>> events(@Param("start") LocalDateTime start,@Param("end") LocalDateTime end);
    List<Map<String,Object>> coverage(@Param("start") LocalDateTime start,@Param("end") LocalDateTime end);
}
