package com.xf.service;

import jakarta.servlet.ServletContext;
import org.springframework.beans.factory.SmartInitializingSingleton;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;
import javax.sql.DataSource;

/** 数据表创建完后执行一次。初始化步骤与正常登录使用同一套服务层。 */
@Component
public class PlatformSetup implements SmartInitializingSingleton {
    @Autowired
    UserInfoService userInfoService;
    @Autowired
    ServletContext servletContext;
    @Autowired
    DataSource dataSource;

    @Override
    public void afterSingletonsInstantiated() {
        ProfileRoles.upgrade(dataSource);
        InvitationSchema.upgrade(dataSource);
        userInfoService.initialize(servletContext.getInitParameter("localAdminHash"));
    }
}
