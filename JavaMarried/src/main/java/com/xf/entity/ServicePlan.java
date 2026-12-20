package com.xf.entity;

import java.math.BigDecimal;

/** 列表、对比、编辑与预约使用同一份方案总报价，页面无须另算差价。 */
public class ServicePlan {
    private Long merchantId;
    private int planNo;
    private String title;
    private String summary;
    private String details;
    private BigDecimal price;
    private boolean sample;
    private String revision;

    public String getRevision() { return revision; }
    public void setRevision(String revision) { this.revision = revision; }

    public Long getMerchantId() { return merchantId; }
    public void setMerchantId(Long merchantId) { this.merchantId = merchantId; }
    public int getPlanNo() { return planNo; }
    public void setPlanNo(int planNo) { this.planNo = planNo; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getSummary() { return summary; }
    public void setSummary(String summary) { this.summary = summary; }
    public String getDetails() { return details; }
    public void setDetails(String details) { this.details = details; }
    public BigDecimal getPrice() { return price; }
    public void setPrice(BigDecimal price) { this.price = price; }
    public boolean isSample() { return sample; }
    public void setSample(boolean sample) { this.sample = sample; }
}
