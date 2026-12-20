package com.xf.mapper;

import com.xf.entity.Booking;
import com.xf.entity.BookingPayment;
import com.xf.entity.BookingQuery;
import org.apache.ibatis.annotations.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

public interface BookingMapper {
    int count(@Param("owner") Long owner, @Param("q") BookingQuery query);
    List<Booking> getAll(@Param("owner") Long owner, @Param("q") BookingQuery query);
    Booking getById(@Param("owner") Long owner, @Param("id") long id);
    Booking lockById(long id);
    int occupied(@Param("merchantId") long merchantId, @Param("date") LocalDate date);
    int submitted(@Param("userId") long userId, @Param("merchantId") long merchantId, @Param("date") LocalDate date);
    int add(Booking order);
    int savePlan(Booking order);
    int update(Booking order);
    int addPayment(BookingPayment payment);
    List<BookingPayment> payments(long bookingId);
    Map<String,Object> summary();
    List<Map<String,Object>> monthlyOrders(LocalDate firstDay);
    List<Map<String,Object>> monthlyRevenue(LocalDate firstDay);
    List<Map<String,Object>> categories();
    List<Map<String,Object>> priorities();
}
