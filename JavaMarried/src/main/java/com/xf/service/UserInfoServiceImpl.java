package com.xf.service;

import com.xf.entity.UserInfo;
import com.xf.mapper.UserInfoMapper;
import com.xf.util.Check;
import com.xf.util.Password;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import jakarta.servlet.ServletContext;

@Service
public class UserInfoServiceImpl implements UserInfoService {
    @Autowired
    UserInfoMapper userInfoMapper;
    @Autowired
    DemoData demoData;
    @Autowired
    ServiceCatalog catalog;
    @Autowired
    ServletContext servletContext;

    private void insert(UserInfo user, String role) {
        user.setRole(role);
        userInfoMapper.add(user);
        userInfoMapper.addProfile(user);
    }

    @Override
    @Transactional
    public void initialize(String localHash) {
        userInfoMapper.importFavorites();
        userInfoMapper.fillProfiles();
        initializeAdmin(localHash);
        initializeMerchant();
        UserInfo shop = userInfoMapper.getByAccount("ls");
        if (shop != null && shop.isMerchant() && shop.isEnabled()) {
            catalog.publishSamples(shop.getId());
        }
    }

    private void initializeAdmin(String localHash) {
        UserInfo existing = userInfoMapper.getByAccount("admin");
        if (existing != null) {
            if (!existing.isAdmin()) {
                throw new IllegalStateException("已存在同名普通账号，请先迁移该账号。原账号不会被自动提升为管理员。");
            }
            catalog.install(existing.getId(), false);
            return;
        }
        String password = System.getenv("JAVAMARRIED_ADMIN_PASSWORD");
        boolean local = localHash != null;
        if (!local && (password == null || password.isBlank())) {
            throw new IllegalStateException("首次在外部 Tomcat 部署时，请设置 JAVAMARRIED_ADMIN_PASSWORD");
        }
        UserInfo admin = new UserInfo();
        admin.setAccount("admin");
        admin.setDisplayName("系统管理员");
        admin.setBudget(BigDecimal.ZERO);
        admin.setLocalOnly(local);
        if (local) admin.setPasswordHash(localHash);
        else {
            checkPassword(password);
            admin.setPasswordHash(Password.hash(password));
        }
        insert(admin, "ADMIN");
        catalog.install(admin.getId(), true);
    }

    private void initializeMerchant() {
        // 不提升同名客户的权限，不在重启时覆盖改过的密码、店名或停用状态。
        if (userInfoMapper.getByAccount("ls") != null) return;
        String password = System.getenv("JAVAMARRIED_MERCHANT_PASSWORD");
        if (password == null || password.isBlank()) {
            if ("false".equalsIgnoreCase(System.getenv("JAVAMARRIED_DEMO"))) return;
            password = "123";
        } else {
            checkPassword(password);
        }
        UserInfo merchant = new UserInfo();
        merchant.setAccount("ls");
        merchant.setDisplayName("LS 婚礼工作室");
        merchant.setBudget(BigDecimal.ZERO);
        merchant.setPasswordHash(Password.hash(password));
        insert(merchant, "MERCHANT");
    }

    private String normalize(String account) {
        String value = account.strip().toLowerCase(Locale.ROOT);
        Check.require(value.matches("[a-z0-9_\\p{IsHan}]{2,30}"), "账号限 2 至 30 位汉字、字母、数字或下划线");
        return value;
    }

    private void checkPassword(String password) {
        Check.require(!password.isBlank() && password.length() >= 8 && password.length() <= 64,
                "密码应为 8 至 64 位，不能全为空格");
    }

    private String setPassword(UserInfo user, String password) {
        checkPassword(password);
        String code = Password.recoveryCode();
        user.setPasswordHash(Password.hash(password));
        user.setRecoveryHash(Password.hash(code));
        return code;
    }

    @Override
    public UserInfo doLogin(String account, String password) {
        UserInfo user = userInfoMapper.getByAccount(normalize(account));
        Check.require(user != null && password.length() <= 64 && Password.matches(password, user.getPasswordHash()),
                "账号或密码错误");
        Check.require(user.isEnabled(), "当前账号已停用，请联系管理员");
        Check.require(!user.isLocalOnly() || servletContext.getInitParameter("localAdminHash") != null,
                "本机演示账号需先在本机修改初始密码，才能在外部服务器登录");
        return user;
    }

    @Override
    @Transactional
    public String register(String account, String password) {
        String name = normalize(account);
        Check.require(!Set.of("体验账号","admin","ls").contains(name) && userInfoMapper.getByAccount(name) == null, "该账号已被使用");
        UserInfo user = new UserInfo();
        user.setAccount(name);
        user.setBudget(BigDecimal.ZERO);
        String code = setPassword(user, password);
        insert(user, "CUSTOMER");
        return code;
    }

    @Override
    public String reset(String account, String code, String password) {
        UserInfo user = userInfoMapper.getByAccount(normalize(account));
        String key = code.strip().toUpperCase(Locale.ROOT);
        Check.require(user != null && user.isCustomer() && key.length() == 24 && Password.matches(key, user.getRecoveryHash()),
                "账号或恢复码不正确");
        String newCode = setPassword(user, password);
        Check.require(userInfoMapper.resetWithCode(user) == 1, "恢复码已失效");
        return newCode;
    }

    @Override
    public UserInfo getById(long id) {
        return userInfoMapper.getById(id);
    }

    @Override
    @Transactional
    public UserInfo demo() {
        Check.require(!"false".equalsIgnoreCase(System.getenv("JAVAMARRIED_DEMO")), "体验入口已关闭，请注册账号");
        UserInfo user = userInfoMapper.getByAccount("体验账号");
        if (user == null) {
            user = new UserInfo();
            user.setAccount("体验账号");
            user.setBudget(new BigDecimal("68000"));
            // 体验账号仅能从体验入口进入，凭据字段不设置可登录的哈希。
            insert(user, "CUSTOMER");
            user.setWeddingDate(LocalDate.now().plusDays(128));
            user.setCity("杭州");
            userInfoMapper.updateProfile(user);
            demoData.createBudget(user.getId());
            demoData.createAgenda(user.getId());
            return userInfoMapper.getById(user.getId());
        }
        Check.require(user.isEnabled(), "体验账号已停用，请使用个人账号登录");
        return user;
    }

    @Override
    @Transactional
    public void updateProfile(UserInfo actor, UserInfo data) {
        long target = actor.getId();
        if (actor.isAdmin() && data.getId() != null) target = data.getId();
        UserInfo saved = userInfoMapper.getById(target);
        Check.require(saved != null && (target == actor.getId() || !saved.isAdmin()), "不可修改此用户资料");
        saved.setDisplayName(Check.text(data.getDisplayName(), saved.isMerchant() ? "店铺名称" : "昵称", 40, saved.isMerchant()));
        saved.setCity(Check.text(data.getCity(), "城市", 40, false));
        saved.setPhone(Check.phone(data.getPhone(), false));
        LocalDate date = data.getWeddingDate();
        Check.require(date == null || (date.getYear() >= 1900 && date.getYear() <= 9999), "请选择有效婚期");
        saved.setWeddingDate(saved.isCustomer() ? date : null);
        Check.updated(userInfoMapper.updateProfile(saved));
    }

    @Override
    @Transactional
    public void changePassword(UserInfo actor, String oldPassword, String newPassword) {
        Check.require(!"体验账号".equals(actor.getAccount()), "体验账号不能修改密码");
        UserInfo user = userInfoMapper.getByAccount(actor.getAccount());
        Check.require(user != null && oldPassword.length() <= 64 && Password.matches(oldPassword,user.getPasswordHash()),
                "原密码不正确");
        checkPassword(newPassword);
        Check.require(!newPassword.equals(oldPassword), "新密码不能和原密码相同");
        user.setPasswordHash(Password.hash(newPassword));
        Check.require(userInfoMapper.changePassword(user) == 1, "登录状态已变化，请重新登录");
        if (user.isLocalOnly()) userInfoMapper.allowServerLogin(user.getId());
    }

    @Override
    @Transactional
    public void resetUserPassword(long id) {
        UserInfo target = userInfoMapper.getById(id);
        Check.require(target != null && (target.isCustomer() || target.isMerchant())
                && !"体验账号".equals(target.getAccount()), "只能重置普通客户或商家的密码");
        // 课堂指定的重置密码仅用于管理员代办，注册、自助改密和恢复码找回仍须校验长度。
        target.setPasswordHash(Password.hash("123"));
        Check.require(userInfoMapper.changePassword(target) == 1, "账号状态已变化，请刷新后重试");
    }

    @Override
    @Transactional(readOnly = true)
    public Map<String,Object> users(String keyword, String state, int page) {
        String text = Check.text(keyword, "搜索内容", 100, false);
        Check.require(Set.of("","enabled","disabled").contains(state) && page >= 1, "请选择正确的筛选条件");
        int total = userInfoMapper.countUsers(text,state);
        int size = 10;
        int current = Math.min(page,Math.max(1,(total + size - 1) / size));
        var items = userInfoMapper.users(text,state,(current-1)*size,size);
        return Map.of("items",items,"page",current,"pageSize",size,"total",total);
    }

    @Override
    @Transactional
    public void setEnabled(long id, boolean enabled) {
        Check.require(userInfoMapper.setEnabled(id,enabled) == 1, "管理员受保护，或账号状态已经变化");
        Check.updated(userInfoMapper.revokeSessions(id));
    }
}
