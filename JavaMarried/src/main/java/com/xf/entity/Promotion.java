package com.xf.entity;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Arrays;

/** 每次改活动创建独立编号，已提交的订单保留原条件。 */
public class Promotion {
    public String promotionId;
    public long merchantId;
    public String name;
    public String category;
    public String image;
    public String title;
    public int planNo;
    public String planRevision;
    public int serviceVersion;
    public BigDecimal originalPrice;
    public BigDecimal discount;
    public LocalDate orderStart;
    public LocalDate orderEnd;
    public LocalDate eventStart;
    public LocalDate eventEnd;
    public String exclusions = "";
    public boolean current;

    public String rule() {
        return orderStart+" 至 "+orderEnd+" 下单，"+eventStart+" 至 "+eventEnd+" 服务"
                +(exclusions.isBlank()?"":"，排除 "+exclusions)+"。每单立减一次，不叠加。";
    }

    public boolean available(LocalDate placed,LocalDate event) {
        return current && event!=null && !event.isBefore(placed) && !placed.isBefore(orderStart)
                && !placed.isAfter(orderEnd) && !event.isBefore(eventStart) && !event.isAfter(eventEnd)
                && !Arrays.asList(exclusions.split(",")).contains(event.toString());
    }
}
