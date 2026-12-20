package com.xf.entity;

import java.time.LocalDate;

/** 客户自己安排的待办。付款和预约从原表读取，不在此表复制。 */
public class WeddingTask {
    private Long id;
    private String title;
    private LocalDate dueDate;
    private String notes;
    private boolean done;
    private Integer versionNo;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public LocalDate getDueDate() { return dueDate; }
    public void setDueDate(LocalDate dueDate) { this.dueDate = dueDate; }
    public String getNotes() { return notes; }
    public void setNotes(String notes) { this.notes = notes; }
    public boolean isDone() { return done; }
    public void setDone(boolean done) { this.done = done; }
    public Integer getVersionNo() { return versionNo; }
    public void setVersionNo(Integer versionNo) { this.versionNo = versionNo; }
}
