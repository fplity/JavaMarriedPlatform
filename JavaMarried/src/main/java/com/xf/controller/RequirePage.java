package com.xf.controller;

import java.lang.annotation.*;

/** 在原有身份检查之后，再检查该身份的扩展页面是否上架。 */
@Target({ElementType.TYPE, ElementType.METHOD})
@Retention(RetentionPolicy.RUNTIME)
public @interface RequirePage {
    String value();
}
