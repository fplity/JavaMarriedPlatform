package com.xf.service;

import com.xf.entity.Expense;
import java.math.BigDecimal;
import java.util.List;

public interface ExpenseService {
    List<Expense> getAll(long userId, Long merchantId);
    long add(long userId, Expense expense);
    void update(long userId, Expense expense);
    void markPaid(long userId, Expense expense);
    void delete(long userId, long id);
    void setBudget(long userId, BigDecimal budget);
}
