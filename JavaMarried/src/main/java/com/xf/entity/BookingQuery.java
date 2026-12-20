package com.xf.entity;

import java.time.LocalDate;

public class BookingQuery {
    private Integer page = 1;
    private String keyword = "";
    private String status = "";
    private Long merchantId;
    private Long customerId;
    private LocalDate eventDate;

    public Integer getPage() {
        return page;
    }

    public void setPage(Integer page) {
        this.page = page;
    }

    public String getKeyword() {
        return keyword;
    }

    public void setKeyword(String keyword) {
        this.keyword = keyword;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public Long getMerchantId() {
        return merchantId;
    }

    public void setMerchantId(Long merchantId) {
        this.merchantId = merchantId;
    }

    public Long getCustomerId() {
        return customerId;
    }

    public void setCustomerId(Long customerId) {
        this.customerId = customerId;
    }

    public LocalDate getEventDate() {
        return eventDate;
    }

    public void setEventDate(LocalDate eventDate) {
        this.eventDate = eventDate;
    }

    public int getPageSize() {
        return 8;
    }

    public int getOffset() {
        return (page-1) * getPageSize();
    }

    // 列表显示的单号带有前导零，按 #0001 搜索时不要命中电话等其他字段。
    public Long getExactId() {
        if (!keyword.matches("#[0-9]+")) return null;
        try {
            return Long.valueOf(keyword.substring(1));
        } catch (NumberFormatException e) {
            return -1L;
        }
    }
}
