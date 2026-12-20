package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.UserInfo;
import com.xf.entity.WeddingTask;
import com.xf.service.PlannerService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.util.MultiValueMap;
import org.springframework.web.bind.annotation.*;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Map;

@Controller
@ResponseBody
@RequireRole("CUSTOMER")
@RequestMapping("/planner")
public class PlannerController {
    @Autowired
    PlannerService planner;

    @GetMapping("/getAll")
    public String getAll(@RequestAttribute("currentUser") UserInfo user) {
        return JSON.toJSONString(planner.agenda(user));
    }

    @PostMapping("/add")
    public String add(@RequestAttribute("userId") long owner, WeddingTask item) {
        return JSON.toJSONString(Map.of("id", planner.add(owner, item)));
    }

    @PostMapping("/checklist")
    public String checklist(@RequestAttribute("userId") long owner,
                            @RequestParam MultiValueMap<String, String> fields) {
        var titles = fields.get("title");
        var dates = fields.get("dueDate");
        if (titles == null || dates == null || titles.size() != dates.size() || titles.size() > 8)
            throw new IllegalArgumentException("请选择 1 至 8 项待办并填写计划日期");
        var tasks = new ArrayList<WeddingTask>();
        try {
            for (int i = 0; i < titles.size(); i++) {
                var task = new WeddingTask();
                task.setTitle(titles.get(i));
                task.setDueDate(LocalDate.parse(dates.get(i)));
                tasks.add(task);
            }
        } catch (DateTimeParseException e) {
            throw new IllegalArgumentException("请选择有效的计划日期");
        }
        return JSON.toJSONString(planner.addChecklist(owner, tasks));
    }

    @PostMapping("/update")
    public String update(@RequestAttribute("userId") long owner, WeddingTask item) {
        planner.update(owner, item);
        return "{}";
    }

    @PostMapping("/done")
    public String done(@RequestAttribute("userId") long owner, @RequestParam("id") long id,
                       @RequestParam("version") int version, @RequestParam("done") boolean done) {
        planner.setDone(owner, id, version, done);
        return "{}";
    }

    @PostMapping("/delete")
    public String delete(@RequestAttribute("userId") long owner, @RequestParam("id") long id,
                         @RequestParam("version") int version) {
        planner.delete(owner, id, version);
        return "{}";
    }
}
