package com.xf.entity;

import java.math.BigDecimal;
import java.util.List;
import com.alibaba.fastjson2.annotation.JSONField;

public class Merchant {
    private Long id;
    private Long userId;
    private String name = "";
    private String category = "";
    private BigDecimal price;
    private String image = "";
    private String status = "";
    private String contact = "";
    private String phone = "";
    private String address = "";
    private String notes = "";
    private boolean favorite;
    private boolean platform;
    private String shopName;
    private Boolean published;
    private Boolean sellerEnabled;
    private Integer versionNo;
    private List<ServicePlan> plans = List.of();
    private String planData;
    private String planNotice;

    public String getPlanNotice() { return planNotice; }
    public void setPlanNotice(String planNotice) { this.planNotice = planNotice; }

    public String getShopName() { return shopName; }
    public void setShopName(String shopName) { this.shopName = shopName; }
    public Boolean getPublished() { return published; }
    public void setPublished(Boolean published) { this.published = published; }
    public Boolean getSellerEnabled() { return sellerEnabled; }
    public void setSellerEnabled(Boolean sellerEnabled) { this.sellerEnabled = sellerEnabled; }
    public Integer getVersionNo() { return versionNo; }
    public void setVersionNo(Integer versionNo) { this.versionNo = versionNo; }

    public List<ServicePlan> getPlans() { return plans; }
    public void setPlans(List<ServicePlan> plans) { this.plans = plans; }
    @JSONField(serialize = false)
    public String getPlanData() { return planData; }
    public void setPlanData(String planData) { this.planData = planData; }

    public boolean isPlatform() {
        return platform;
    }

    public void setPlatform(boolean platform) {
        this.platform = platform;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    @JSONField(serialize = false)
    public Long getUserId() {
        return userId;
    }

    public void setUserId(Long userId) {
        this.userId = userId;
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public BigDecimal getPrice() {
        return price;
    }

    public void setPrice(BigDecimal price) {
        this.price = price;
    }

    public String getImage() {
        return image;
    }

    public void setImage(String image) {
        this.image = image;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getContact() {
        return contact;
    }

    public void setContact(String contact) {
        this.contact = contact;
    }

    public String getPhone() {
        return phone;
    }

    public void setPhone(String phone) {
        this.phone = phone;
    }

    public String getAddress() {
        return address;
    }

    public void setAddress(String address) {
        this.address = address;
    }

    public String getNotes() {
        return notes;
    }

    public void setNotes(String notes) {
        this.notes = notes;
    }

    public boolean isFavorite() {
        return favorite;
    }

    public void setFavorite(boolean favorite) {
        this.favorite = favorite;
    }
}
