package com.xf.service;

import com.xf.entity.UserInfo;
import com.xf.entity.WeddingTask;
import com.xf.mapper.ExpenseMapper;
import com.xf.mapper.PlannerMapper;
import com.xf.util.Check;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Map;

@Service
public class PlannerServiceImpl implements PlannerService {
    @Autowired
    PlannerMapper planner;
    @Autowired
    ExpenseMapper expenses;

    @Override
    @Transactional(readOnly = true)
    public Map<String, Object> agenda(UserInfo user) {
        long owner = user.getId();
        return Map.of("tasks", planner.tasks(owner), "bookings", planner.bookings(owner),
                "expenses", expenses.getAll(owner, null), "budget", user.getBudget());
    }

    private void validate(WeddingTask item) {
        item.setTitle(Check.text(item.getTitle(), "待办名称", 80, true));
        item.setNotes(Check.text(item.getNotes(), "备注", 400, false));
        LocalDate date = item.getDueDate();
        Check.require(date != null && date.getYear() >= 1000 && date.getYear() <= 9999, "请选择有效的计划日期");
    }

    private void changed(int rows) {
        Check.require(rows == 1, "待办已变更或不存在，请刷新日程后重试");
    }

    @Override
    public long add(long owner, WeddingTask item) {
        validate(item);
        item.setId(null);
        planner.add(owner, item);
        return item.getId();
    }

    @Override
    @Transactional
    public Map<String, Object> addChecklist(long owner, List<WeddingTask> tasks) {
        Check.require(!tasks.isEmpty() && tasks.size() <= 8, "请选择 1 至 8 项待办");
        tasks.forEach(this::validate);
        Check.require(planner.lockOwner(owner) != null, "账号不存在");
        var titles = new HashSet<String>();
        for (var task : planner.tasks(owner)) titles.add(task.getTitle());
        int added = 0;
        for (var task : tasks) {
            if (titles.add(task.getTitle())) added += planner.add(owner, task);
        }
        return Map.of("added", added, "tasks", planner.tasks(owner));
    }

    @Override
    public void update(long owner, WeddingTask item) {
        validate(item);
        Check.require(item.getId() != null && item.getVersionNo() != null, "缺少待办编号或版本");
        changed(planner.update(owner, item));
    }

    @Override
    public void setDone(long owner, long id, int version, boolean done) {
        changed(planner.setDone(owner, id, version, done));
    }

    @Override
    public void delete(long owner, long id, int version) {
        changed(planner.delete(owner, id, version));
    }
}
