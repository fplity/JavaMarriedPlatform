package com.xf.controller;

import java.lang.annotation.*;

/** 标在整个控制器或单个方法上，由登录拦截器检查数据库中的角色。 */
@Target({ElementType.TYPE, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface RequireRole {
    String[] value();
}
