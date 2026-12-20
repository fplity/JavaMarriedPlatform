package com.xf.service;

import com.xf.entity.Merchant;
import com.xf.entity.MerchantQuery;
import com.xf.entity.UserInfo;
import com.xf.mapper.MerchantMapper;
import com.xf.util.Check;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Set;

@Service
public class MerchantServiceImpl implements MerchantService {
    @Autowired
    MerchantMapper merchantMapper;

    @Autowired
    ServiceCatalog catalog;

    private static final Set<String> STATUSES = Set.of("已合作", "待合作", "待审核");

    private void checkQuery(MerchantQuery query) {
        if (query.getMaxPrice() != null) Check.money(query.getMaxPrice(), true);
        query.setKeyword(Check.text(query.getKeyword(), "搜索内容", 100, false));
        if (!query.getCategory().isEmpty()) Check.category(query.getCategory());
        Check.require(query.getStatus().isEmpty() || STATUSES.contains(query.getStatus()), "请选择有效的合作状态");
        if (query.getAvailableOn() != null) {
            Check.require(!query.getAvailableOn().isBefore(LocalDate.now()) && query.getAvailableOn().getYear() <= 9999,
                    "请查询今天或以后的档期");
        }
        Check.require(Set.of("newest", "priceAsc", "priceDesc").contains(query.getSort()), "请选择有效的排序方式");
    }

    @Override
    @Transactional(readOnly = true)
    public List<Merchant> getAll(long userId, MerchantQuery query) {
        checkQuery(query);
        return catalog.withPlans(merchantMapper.getAll(userId, query));
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String,Object> getPage(long userId, MerchantQuery query) {
        checkQuery(query);
        Check.require(query.getPage() >= 1, "页码必须从 1 开始");
        int total = merchantMapper.count(userId, query);
        // 删除最后一页唯一的商家后，自动回到上一页。
        int lastPage = total == 0 ? 1 : (total - 1) / query.getPageSize() + 1;
        query.setPage(Math.min(query.getPage(), lastPage));
        List<Merchant> items = total == 0 ? List.of() : merchantMapper.getAll(userId, query);
        return Map.of("items", catalog.withPlans(items), "page", query.getPage(), "pageSize", query.getPageSize(), "total", total);
    }

    @Override
    public List<Map<String,Object>> getOptions(long userId) {
        return merchantMapper.getOptions(userId);
    }

    @Override
    public byte[] getImage(long userId, long id) {
        String data = merchantMapper.getImage(userId, id);
        Check.require(data != null && data.startsWith(Check.JPEG_PREFIX), "未找到该商家上传的图片");
        return Base64.getDecoder().decode(data.substring(Check.JPEG_PREFIX.length()));
    }

    @Override
    @Transactional(readOnly = true)
    public Merchant getById(long userId, long id) {
        Merchant merchant = merchantMapper.getById(userId, id);
        Check.require(merchant != null, "没有找到该商家");
        catalog.withPlans(List.of(merchant));
        return merchant;
    }

    // 浏览器先缩放再以 JPEG 提交。只接受内置封面或尺寸受限的 JPEG。
    private void checkImage(String image) {
        if (catalog.includesCover(image)) return;
        Check.uploadedJpeg(image);
    }

    private void validate(Merchant m, boolean editing, boolean sellerService) {
        m.setName(Check.text(m.getName(), sellerService ? "服务名称" : "商家名称", 60, true));
        Check.category(m.getCategory());
        Check.money(m.getPrice(), !sellerService);
        Check.require(STATUSES.contains(m.getStatus()), "请选择商家状态");
        m.setContact(Check.text(m.getContact(), "联系人", 40, sellerService));
        m.setPhone(Check.phone(m.getPhone(), sellerService));
        m.setAddress(Check.text(m.getAddress(), "地址", 100, false));
        m.setNotes(Check.text(m.getNotes(), "备注", 400, false));
        if (!editing || !"custom".equals(m.getImage())) checkImage(m.getImage());
    }

    @Override
    @Transactional
    public long add(UserInfo actor, Merchant merchant) {
        Check.require(actor.isAdmin() || actor.isMerchant(), "当前账号无权发布服务");
        merchant.setId(null);
        merchant.setUserId(actor.getId());
        // 入驻商家发布后立即可预约。此后的合作状态由管理员单独维护。
        if (actor.isMerchant()) merchant.setStatus("已合作");
        validate(merchant, false, actor.isMerchant());
        Check.updated(merchantMapper.add(merchant));
        if (actor.isMerchant()) Check.updated(merchantMapper.addPublication(merchant.getId()));
        catalog.save(merchant, null);
        return merchant.getId();
    }

    private Merchant lockService(UserInfo actor, Long id) {
        Check.require(id != null, "请选择服务");
        Merchant saved = merchantMapper.lockPlatform(id);
        Check.require(saved != null && (actor.isAdmin() || (actor.isMerchant()
                && actor.getId().equals(saved.getUserId()) && saved.getVersionNo() != null)),
                "找不到该服务或无权修改");
        return saved;
    }

    private void advanceVersion(Merchant saved, Integer version, Boolean published) {
        Check.require(version != null && merchantMapper.updatePublication(saved.getId(), version, published) == 1,
                "服务已被更新，请刷新后重试");
    }

    @Override
    @Transactional
    public void update(UserInfo actor, Merchant merchant) {
        Merchant saved = lockService(actor, merchant.getId());
        merchant.setUserId(saved.getUserId());
        if (actor.isMerchant()) merchant.setStatus(saved.getStatus());
        boolean sellerService = saved.getVersionNo() != null;
        validate(merchant, true, sellerService);
        if (sellerService) advanceVersion(saved, merchant.getVersionNo(), null);
        Check.updated(merchantMapper.update(merchant));
        catalog.save(merchant, saved);
    }

    @Override
    @Transactional
    public void setPublished(UserInfo actor, long id, int version, boolean published) {
        Check.require(actor.isMerchant(), "仅商家可调整上架状态");
        Merchant saved = lockService(actor, id);
        Check.require(saved.getPublished() != published, "上架状态已变化，请刷新后重试");
        advanceVersion(saved, version, published);
    }

    @Override
    @Transactional
    public void delete(UserInfo actor, long id) {
        Check.require(actor.isAdmin(), "仅管理员可删除平台商家");
        Merchant merchant = lockService(actor, id);
        Check.require(merchantMapper.activeBookings(id) == 0, "该商家还有待审核或已确认的预约，请先处理预约");
        Check.updated(merchantMapper.delete(merchant.getUserId(), id));
    }

    @Override
    @Transactional
    public void favorite(long userId, long id, boolean value) {
        Merchant merchant = getById(userId,id);
        if (value == merchant.isFavorite()) return;
        if (value) {
            try {
                merchantMapper.addFavorite(userId,id);
            } catch (DuplicateKeyException ignored) {
                // 同一客户在两个页面同时收藏，唯一键已保证只有一条记录。
            }
        } else {
            merchantMapper.removeFavorite(userId,id);
        }
    }
}
