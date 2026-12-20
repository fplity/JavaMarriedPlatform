package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.Expense;
import com.xf.service.ExpenseService;
import com.xf.entity.UserInfo;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.util.Map;

@Controller
@ResponseBody
@RequireRole("CUSTOMER")
@RequestMapping("/expense")
public class ExpenseController {
    @Autowired
    ExpenseService expenseService;

    @GetMapping("/getAll")
    public String getAll(@RequestAttribute("currentUser") UserInfo user,
                         @RequestParam(value = "merchantId", required = false) Long merchantId) {
        return JSON.toJSONString(Map.of("budget", user.getBudget(),
                "items", expenseService.getAll(user.getId(), merchantId)));
    }

    @PostMapping("/setBudget")
    public String setBudget(@RequestAttribute("userId") long userId, @RequestParam("budget") BigDecimal budget) {
        expenseService.setBudget(userId, budget);
        return "{}";
    }

    @PostMapping("/add")
    public String add(@RequestAttribute("userId") long userId, Expense expense) {
        return JSON.toJSONString(Map.of("id", expenseService.add(userId, expense)));
    }

    @PostMapping("/update")
    public String update(@RequestAttribute("userId") long userId, Expense expense,
                         @RequestParam(value = "markPaid", defaultValue = "false") boolean markPaid) {
        if (markPaid) expenseService.markPaid(userId, expense);
        else expenseService.update(userId, expense);
        return "{}";
    }

    @PostMapping("/delete")
    public String delete(@RequestAttribute("userId") long userId, @RequestParam("id") long id) {
        expenseService.delete(userId, id);
        return "{}";
    }
}
