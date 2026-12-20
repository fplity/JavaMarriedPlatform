package com.xf.service;

import com.xf.entity.Expense;
import com.xf.mapper.ExpenseMapper;
import com.xf.mapper.MerchantMapper;
import com.xf.mapper.UserInfoMapper;
import com.xf.util.Check;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.List;
import java.util.Set;

@Service
public class ExpenseServiceImpl implements ExpenseService {
    @Autowired
    ExpenseMapper expenseMapper;
    @Autowired
    MerchantMapper merchantMapper;
    @Autowired
    UserInfoMapper userInfoMapper;

    @Override
    public List<Expense> getAll(long userId, Long merchantId) {
        return expenseMapper.getAll(userId, merchantId);
    }

    private void validate(long userId, Expense e, boolean editing) {
        e.setUserId(userId);
        e.setTitle(Check.text(e.getTitle(), "支出项目", 60, true));
        e.setNotes(Check.text(e.getNotes(), "备注", 400, false));
        Check.category(e.getCategory());
        Check.money(e.getAmount(), false);
        Check.require(Set.of("已支付","待支付","待结算").contains(e.getStatus()), "请选择支付状态");
        checkDate(e.getPayDate(), "已支付".equals(e.getStatus()));
        if (e.getMerchantId() != null && merchantMapper.getById(userId, e.getMerchantId()) == null) {
            // 下架后只允许原支出保留它已有的关联，新增或改绑其他支出仍须选择公开服务。
            Check.require(editing && e.getId() != null && e.getMerchantId().equals(expenseMapper.linkedMerchant(userId,e.getId())),
                    "关联商家已下架或不存在，请重新选择");
        }
    }

    @Override
    @Transactional
    public long add(long userId, Expense expense) {
        validate(userId, expense, false);
        expenseMapper.add(expense);
        return expense.getId();
    }

    @Override
    @Transactional
    public void update(long userId, Expense expense) {
        validate(userId, expense, true);
        Check.updated(expenseMapper.update(expense));
    }

    private void checkDate(LocalDate date, boolean paid) {
        Check.require(date != null && date.getYear() >= 1000 && date.getYear() <= 9999, "请选择有效日期");
        if (paid) Check.require(!date.isAfter(LocalDate.now()), "实际支付日期不能晚于今天");
    }

    @Override
    public void markPaid(long userId, Expense expense) {
        expense.setUserId(userId);
        Check.money(expense.getAmount(), false);
        checkDate(expense.getPayDate(), true);
        Check.require(expenseMapper.markPaid(expense) == 1, "支出已变更，请刷新并核对金额和支付状态");
    }

    @Override
    public void delete(long userId, long id) {
        Check.updated(expenseMapper.delete(userId, id));
    }

    @Override
    public void setBudget(long userId, BigDecimal budget) {
        Check.money(budget, true);
        Check.updated(userInfoMapper.setBudget(userId, budget));
    }
}
