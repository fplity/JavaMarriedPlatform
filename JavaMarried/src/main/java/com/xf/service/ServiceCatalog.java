package com.xf.service;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONException;
import com.xf.entity.Merchant;
import com.xf.entity.ServicePlan;
import com.xf.mapper.MerchantMapper;
import com.xf.util.Check;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.stream.Collectors;

/** 内置样例、日常编辑与订单统一使用 merchantPlan。目录文件只负责首次导入和封面白名单。 */
@Component
public class ServiceCatalog {
    private static final String EDITION = "atelier-01";
    private static final String SHOP_EDITION = "atelier-01-ls";
    private final MerchantMapper mapper;
    private final String resource;
    private final Set<String> covers = new HashSet<>();
    private final Map<String,Merchant> originals = new HashMap<>();

    public ServiceCatalog(MerchantMapper mapper) throws IOException {
        this.mapper = mapper;
        resource = new ClassPathResource("catalog.json").getContentAsString(StandardCharsets.UTF_8);
        var catalog = JSON.parseObject(resource);
        for (String group : List.of("original", "additions")) {
            for (var m : catalog.getList(group, Merchant.class)) {
                if ("original".equals(group)) originals.put(m.getName(),m);
                Check.require(m.getImage().matches("[a-z][a-z0-9-]{1,34}") && covers.add(m.getImage()),
                        "目录封面重复或无效：" + m.getImage());
            }
        }
    }

    boolean includesCover(String key) { return covers.contains(key); }

    // 由 UserInfoService.initialize 的同一事务调用。版本记录与所有新增数据一起提交。
    void install(long owner, boolean newPlatform) {
        mapper.lockOwner(owner);
        if (mapper.installed(EDITION) != null) return;
        var catalog = JSON.parseObject(resource);
        for (String group : List.of("original", "additions")) {
            for (Merchant m : catalog.getList(group, Merchant.class)) {
                m.setUserId(owner);
                Check.category(m.getCategory());
                if ("original".equals(group)) {
                    if (newPlatform) {
                        // 兼容旧版体验账号。仅转移仍与内置记录完全一致的商家。
                        Long id = mapper.originalSample(m);
                        if (id == null) mapper.add(m);
                        else {
                            Check.updated(mapper.transferSample(id,owner));
                            m.setId(id);
                        }
                    } else {
                        // 已经运营的平台只补套餐，保留原编号和合作状态，不还原被删改过的记录。
                        Long id = mapper.originalPlatformSample(m);
                        if (id == null) continue;
                        m.setId(id);
                    }
                } else {
                    if (mapper.hasPlatformName(m.getName()) != 0) continue;
                    mapper.add(m);
                }
                Check.require(m.getPlans().size() == 3, "内置商家须提供三套方案");
                validate(m, m.getPlans(), true);
                mapper.addPlans(m);
            }
        }
        mapper.markInstalled(EDITION);
    }

    // 新库和已装过目录的旧库共用一次迁移，保留服务编号、套餐和合作状态。
    void publishSamples(long shopId) {
        if (mapper.installed(SHOP_EDITION) != null) return;
        mapper.transferCatalog(shopId);
        mapper.publishCatalog(shopId);
        mapper.markInstalled(SHOP_EDITION);
    }

    List<Merchant> withPlans(List<Merchant> merchants) {
        if (merchants.isEmpty()) return merchants;
        var ids = merchants.stream().map(Merchant::getId).toList();
        var byShop = mapper.plans(ids).stream().collect(Collectors.groupingBy(ServicePlan::getMerchantId));
        for (var shop : merchants) {
            var plans = byShop.getOrDefault(shop.getId(), List.of());
            shop.setPlans(plans);
            if (!plans.isEmpty()) shop.setPlanNotice(notice(shop,plans.get(0)));
        }
        return merchants;
    }

    // 旧样例的备注有些仅描述起价那一套。保留原始档案，前台和订单使用全店通用的服务条款。
    String notice(Merchant merchant, ServicePlan plan) {
        Merchant source = originals.get(merchant.getName());
        if (plan.isSample() && source != null && source.getNotes().equals(merchant.getNotes())) {
            return source.getPlanNotice();
        }
        return merchant.getNotes();
    }

    // 老版表单没有 planData，仍可只改起价并保留原有差额。显式传 [] 才会移除全部方案。
    void save(Merchant merchant, Merchant previous) {
        boolean editing = previous != null;
        // 查询在商家更新之后执行，旧版只改起价时取到的总价已经包含新起价。
        List<ServicePlan> old = editing ? mapper.plans(List.of(merchant.getId())) : List.of();
        boolean sameTerms = editing && previous.getPrice().compareTo(merchant.getPrice()) == 0
                && previous.getName().equals(merchant.getName()) && previous.getCategory().equals(merchant.getCategory())
                && previous.getNotes().equals(merchant.getNotes());
        List<ServicePlan> plans = old;
        if (merchant.getPlanData() != null) {
            Check.require(merchant.getPlanData().length() <= 7500, "方案内容过长");
            try {
                Check.require(JSON.isValidArray(merchant.getPlanData()), "请检查服务方案格式");
                plans = JSON.parseArray(merchant.getPlanData(), ServicePlan.class);
            } catch (JSONException | NumberFormatException e) {
                throw new IllegalArgumentException("请检查服务方案格式");
            }
        } else if (old.isEmpty() || sameTerms) return;
        boolean sample = !old.isEmpty() && old.get(0).isSample()
                && previous.getName().equals(merchant.getName()) && previous.getCategory().equals(merchant.getCategory());
        validate(merchant, plans, sample);
        // 只改联系方式或合作状态时不使仍在填写的预约过期。
        if (sameTerms && samePlans(old,plans)) return;
        if (!old.isEmpty()) mapper.removePlans(merchant.getId());
        if (!plans.isEmpty()) mapper.addPlans(merchant);
    }

    private boolean samePlans(List<ServicePlan> before, List<ServicePlan> after) {
        if (before.size() != after.size()) return false;
        for (int i = 0; i < before.size(); i++) {
            ServicePlan a = before.get(i), b = after.get(i);
            if (!a.getTitle().equals(b.getTitle()) || !a.getSummary().equals(b.getSummary())
                    || !a.getDetails().equals(b.getDetails()) || a.getPrice().compareTo(b.getPrice()) != 0) return false;
        }
        return true;
    }

    private void validate(Merchant merchant, List<ServicePlan> plans, boolean sample) {
        Check.require(plans != null && plans.size() <= 3, "每家最多 3 套服务方案");
        Set<String> names = new HashSet<>();
        BigDecimal previous = null;
        int number = 0;
        for (var plan : plans) {
            Check.require(plan != null, "服务方案不能为空");
            plan.setTitle(Check.text(plan.getTitle(), "方案名称", 30, true));
            plan.setSummary(Check.text(plan.getSummary(), "方案规格", 70, true));
            plan.setDetails(Check.text(plan.getDetails(), "服务明细", 260, true));
            Check.require(names.add(plan.getTitle()), "同一商家的方案名称不能重复");
            Check.money(plan.getPrice(), true);
            Check.require(previous == null ? plan.getPrice().compareTo(merchant.getPrice()) == 0
                    : plan.getPrice().compareTo(previous) >= 0, "首套方案应等于商家起价，请按总价由低到高填写");
            previous = plan.getPrice();
            plan.setPlanNo(++number);
            plan.setSample(sample);
            plan.setRevision(UUID.randomUUID().toString());
        }
        merchant.setPlans(plans);
    }
}
