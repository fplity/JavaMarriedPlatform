package com.xf.service;

import com.xf.entity.*;
import java.util.Map;

public interface BookingService {
    Map<String,Object> getPage(UserInfo actor, BookingQuery query);
    Map<String,Object> details(UserInfo actor, long id);
    long add(long userId, Booking input);
    void change(UserInfo actor, long id, int version, String action, String reply);
    void sellerReply(UserInfo actor, long id, int version, boolean accept, java.math.BigDecimal proposed, String note);
    void receive(BookingPayment payment, int version);
    Map<String,Object> overview();
}
