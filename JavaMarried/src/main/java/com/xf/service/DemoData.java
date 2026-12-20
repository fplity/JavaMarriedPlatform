package com.xf.service;

import com.xf.entity.Expense;
import com.xf.entity.WeddingTask;
import com.xf.mapper.PlannerMapper;
import com.xf.mapper.ExpenseMapper;
import com.xf.mapper.MerchantMapper;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import java.math.BigDecimal;
import java.time.LocalDate;

/** 客户预算与收藏相互独立，只有体验账号预填示例。 */
@Component
public class DemoData {
    @Autowired
    MerchantMapper merchantMapper;
    @Autowired
    ExpenseMapper expenseMapper;
    @Autowired
    PlannerMapper planner;

    public void createAgenda(long userId) {
        String[] titles = {"核对首批宾客名单", "与花艺师确认手捧花色系", "预约婚纱试穿", "确定迎宾区布置方案"};
        int[] days = {0, 2, 5, 12};
        for (int i = 0; i < titles.length; i++) {
            WeddingTask task = new WeddingTask();
            task.setTitle(titles[i]);
            task.setDueDate(LocalDate.now().plusDays(days[i]));
            task.setNotes("");
            planner.add(userId, task);
        }
    }

    public void createBudget(long userId) {
        Long venue = merchantMapper.publicSample("暮光花园庄园","garden");
        Long flower = merchantMapper.publicSample("野蔷薇花艺","bouquet");
        Long photo = merchantMapper.publicSample("光屿婚礼影像","vow");
        Long gown = merchantMapper.publicSample("缎光婚纱礼服馆","gown");
        Long cake = merchantMapper.publicSample("蜜屿甜品工作室","cake");
        Long beauty = merchantMapper.publicSample("沐白新娘造型","style");
        Long rings = merchantMapper.publicSample("拾光珠宝","rings");
        if (venue != null) merchantMapper.addFavorite(userId,venue);
        if (photo != null) merchantMapper.addFavorite(userId,photo);
        if (rings != null) merchantMapper.addFavorite(userId,rings);
        expense(userId,venue,"场地定金","婚礼场地",8000,"已支付",-28);
        expense(userId,venue,"场地尾款","婚礼场地",15800,"待结算",28);
        expense(userId,flower,"花艺布置首款","花艺布置",4300,"待支付",7);
        expense(userId,photo,"双机位跟拍","摄影摄像",6800,"已支付",-14);
        expense(userId,gown,"婚纱租赁","婚纱礼服",5800,"待支付",14);
        expense(userId,cake,"婚礼甜品台","婚礼甜品",1980,"已支付",-6);
        expense(userId,beauty,"新娘全天跟妆","化妆造型",2680,"已支付",-3);
    }

    private void expense(long userId, Long merchantId, String title, String category,
                         int amount, String status, int days) {
        if (merchantId == null) return;
        Expense e = new Expense();
        e.setUserId(userId);
        e.setMerchantId(merchantId);
        e.setTitle(title);
        e.setCategory(category);
        e.setAmount(BigDecimal.valueOf(amount));
        e.setStatus(status);
        e.setPayDate(LocalDate.now().plusDays(days));
        expenseMapper.add(e);
    }
}
