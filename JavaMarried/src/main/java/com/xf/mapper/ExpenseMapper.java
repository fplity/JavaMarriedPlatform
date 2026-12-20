package com.xf.mapper;

import com.xf.entity.Expense;
import org.apache.ibatis.annotations.Param;
import java.util.List;

public interface ExpenseMapper {
    List<Expense> getAll(@Param("userId") long userId, @Param("merchantId") Long merchantId);
    Long linkedMerchant(@Param("userId") long userId, @Param("id") long id);
    int add(Expense expense);
    int update(Expense expense);
    int markPaid(Expense expense);
    int delete(@Param("userId") long userId, @Param("id") long id);
}
