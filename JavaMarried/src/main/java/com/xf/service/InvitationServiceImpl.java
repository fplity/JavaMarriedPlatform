package com.xf.service;

import com.xf.entity.Invitation;
import com.xf.mapper.InvitationMapper;
import com.xf.util.Check;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class InvitationServiceImpl implements InvitationService {
    private static final Set<String> TEMPLATES = Set.of("lake", "joy", "garden", "ridge");
    private static final int PAGE_SIZE = 6;
    @Autowired
    InvitationMapper invitations;

    @Override
    @Transactional(readOnly = true)
    public Map<String, Object> list(long owner, String keyword, int page) {
        Check.require(page >= 1, "页码必须从 1 开始");
        String query = Check.text(keyword, "搜索内容", 100, false);
        int total = invitations.count(owner, query);
        int current = Math.min(page, 1 + Math.max(total - 1, 0) / PAGE_SIZE);
        var items = total == 0 ? List.of() :
                invitations.list(owner, query, (current - 1) * PAGE_SIZE, PAGE_SIZE);
        return Map.of("items", items, "page", current, "pageSize", PAGE_SIZE, "total", total);
    }

    private void validate(Invitation item) {
        item.setPartnerOne(Check.text(item.getPartnerOne(), "第一位新人姓名", 40, true));
        item.setPartnerTwo(Check.text(item.getPartnerTwo(), "第二位新人姓名", 40, true));
        var date = item.getWeddingDate();
        Check.require(date != null && date.getYear() >= 1000 && date.getYear() <= 9999, "请选择有效的婚礼日期");
        String time = Check.text(item.getStartTime(), "开始时间", 5, false);
        Check.require(time.isEmpty() || time.matches("([01][0-9]|2[0-3]):[0-5][0-9]"), "请选择有效的开始时间");
        item.setStartTime(time);
        item.setVenue(Check.text(item.getVenue(), "婚礼地点", 100, true));
        item.setAddress(Check.text(item.getAddress(), "详细地址", 160, false));
        item.setMessage(Check.text(item.getMessage(), "邀请语", 300, false));
        Check.require(item.getTemplateId() != null && TEMPLATES.contains(item.getTemplateId()), "请选择喜帖模板");
        Check.require(item.getPhotoPosition() >= 0 && item.getPhotoPosition() <= 100, "请检查照片取景位置");
        if (item.getPhoto() == null) item.setPhoto("");
        if (!item.getPhoto().isEmpty()) Check.uploadedJpeg(item.getPhoto());
        else item.setPhotoPosition(50);
    }

    @Override
    public long add(long owner, Invitation item) {
        validate(item);
        item.setId(null);
        Check.updated(invitations.add(owner, item));
        return item.getId();
    }

    private void changed(int rows) {
        Check.require(rows == 1, "喜帖已被修改或删除，请刷新喜帖列表后重试");
    }

    @Override
    public void update(long owner, Invitation item) {
        validate(item);
        Check.require(item.getId() != null && item.getVersionNo() != null, "缺少喜帖编号或版本");
        changed(invitations.update(owner, item));
    }

    @Override
    public void delete(long owner, long id, int version) {
        changed(invitations.delete(owner, id, version));
    }
}
