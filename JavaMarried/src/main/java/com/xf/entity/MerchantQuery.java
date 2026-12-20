package com.xf.entity;

import java.time.LocalDate;
import java.math.BigDecimal;

/** 商家列表的查询条件。用户编号单独从登录会话取得，不能由表单指定。 */
public class MerchantQuery {
    private String keyword = "";
    private String category = "";
    private String status = "";
    private String sort = "newest";
    private boolean favorite;
    private boolean bookable;
    private LocalDate availableOn;
    private Integer page;
    private BigDecimal maxPrice;
    private boolean ownServices;
    private Boolean published;

    // 仅商家控制器可以启用店铺范围，归属编号仍从服务端会话取得。
    public void restrictToShop(Boolean published) {
        this.ownServices = true;
        this.published = published;
    }
    public boolean isOwnServices() { return ownServices; }
    public Boolean getPublished() { return published; }

    public BigDecimal getMaxPrice() { return maxPrice; }
    public void setMaxPrice(BigDecimal maxPrice) { this.maxPrice = maxPrice; }

    public String getKeyword() {
        return keyword;
    }

    public void setKeyword(String keyword) {
        this.keyword = keyword;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getSort() {
        return sort;
    }

    public void setSort(String sort) {
        this.sort = sort;
    }

    public boolean isFavorite() {
        return favorite;
    }

    public void setFavorite(boolean favorite) {
        this.favorite = favorite;
    }

    public boolean isBookable() {
        return bookable;
    }

    public void setBookable(boolean bookable) {
        this.bookable = bookable;
    }

    public LocalDate getAvailableOn() {
        return availableOn;
    }

    public void setAvailableOn(LocalDate availableOn) {
        this.availableOn = availableOn;
    }

    public Integer getPage() {
        return page;
    }

    public void setPage(Integer page) {
        this.page = page;
    }

    public int getPageSize() {
        return 8;
    }

    public int getOffset() {
        return (page - 1) * getPageSize();
    }

    // 单独的数字仍可查商家编号、电话等，避免把套餐里的时长和数量当作编号。
    public boolean isSearchPlans() {
        return !keyword.isBlank() && !keyword.matches("[0-9]+");
    }

    // “#12”只找编号 12。直接输入“12”也可匹配名称、电话、地址等。
    public Long getExactId() {
        if (!keyword.matches("#[0-9]+")) return null;
        try {
            return Long.valueOf(keyword.substring(1));
        } catch (NumberFormatException e) {
            return -1L;
        }
    }
}
