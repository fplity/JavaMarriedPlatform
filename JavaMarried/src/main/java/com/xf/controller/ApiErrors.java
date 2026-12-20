package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.service.PageService;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.validation.BindException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import java.util.Map;

@ControllerAdvice
@ResponseBody
@ResponseStatus(HttpStatus.BAD_REQUEST)
public class ApiErrors {
    private String error(String message) {
        return JSON.toJSONString(Map.of("message", message));
    }

    @ResponseStatus(HttpStatus.FORBIDDEN)
    @ExceptionHandler(PageService.Unavailable.class)
    public String unavailable() {
        return JSON.toJSONString(Map.of("pageUnavailable",true,"message","页面已下架或当前账号不可见"));
    }

    @ResponseStatus(HttpStatus.CONFLICT)
    @ExceptionHandler(PageService.Stale.class)
    public String stale() {
        return error("其他管理员已修改页面配置。请保留填写内容，刷新列表后重新核对");
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public String invalid(IllegalArgumentException e) {
        return error(e.getMessage());
    }

    @ExceptionHandler({BindException.class, MethodArgumentTypeMismatchException.class,
            MissingServletRequestParameterException.class})
    public String badForm() {
        return error("请检查必填内容、金额和日期格式");
    }

    @ExceptionHandler(DuplicateKeyException.class)
    public String duplicate() {
        return error("该账号已被使用");
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public String conflict() {
        return error("关联记录已变化，请刷新后重试");
    }

    @ResponseStatus(HttpStatus.SERVICE_UNAVAILABLE)
    @ExceptionHandler(DataAccessResourceFailureException.class)
    public String databaseUnavailable() {
        return error("数据库暂时无法连接，请检查服务后再试");
    }
}
