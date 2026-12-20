package com.xf.entity;

import java.time.LocalDate;

/** 仅包含请柬内容与编辑版本。归属从登录会话取得。 */
public class Invitation {
    private Long id;
    private String partnerOne;
    private String partnerTwo;
    private LocalDate weddingDate;
    private String startTime;
    private String venue;
    private String address;
    private String message;
    private String templateId;
    private String photo;
    private int photoPosition = 50;
    private Integer versionNo;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getPartnerOne() { return partnerOne; }
    public void setPartnerOne(String partnerOne) { this.partnerOne = partnerOne; }
    public String getPartnerTwo() { return partnerTwo; }
    public void setPartnerTwo(String partnerTwo) { this.partnerTwo = partnerTwo; }
    public LocalDate getWeddingDate() { return weddingDate; }
    public void setWeddingDate(LocalDate weddingDate) { this.weddingDate = weddingDate; }
    public String getStartTime() { return startTime; }
    public void setStartTime(String startTime) { this.startTime = startTime; }
    public String getVenue() { return venue; }
    public void setVenue(String venue) { this.venue = venue; }
    public String getAddress() { return address; }
    public void setAddress(String address) { this.address = address; }
    public String getMessage() { return message; }
    public void setMessage(String message) { this.message = message; }
    public String getTemplateId() { return templateId; }
    public void setTemplateId(String templateId) { this.templateId = templateId; }
    public String getPhoto() { return photo; }
    public void setPhoto(String photo) { this.photo = photo; }
    public int getPhotoPosition() { return photoPosition; }
    public void setPhotoPosition(int photoPosition) { this.photoPosition = photoPosition; }
    public Integer getVersionNo() { return versionNo; }
    public void setVersionNo(Integer versionNo) { this.versionNo = versionNo; }
}
