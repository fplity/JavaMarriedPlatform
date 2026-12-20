package com.xf.controller;

import com.xf.entity.UserInfo;
import com.xf.service.UserInfoService;
import com.xf.service.PageService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.method.HandlerMethod;

import java.io.IOException;
import java.util.Arrays;
import java.util.Set;

/** 只使用服务端会话中的用户编号。重置密码后旧会话自动失效。 */
public class LoginInterceptor implements HandlerInterceptor {
    @Autowired
    UserInfoService userInfoService;
    @Autowired
    PageService pages;

    @Autowired
    com.xf.service.OperationHealth diagnostics;

    @Override
    public void afterCompletion(HttpServletRequest req,HttpServletResponse res,Object handler,Exception ex) {
        if (ex!=null || res.getStatus()>=500) diagnostics.record("服务异常");
        else if (res.getStatus()==403) diagnostics.record("权限拒绝");
    }

    private static final Set<String> PUBLIC = Set.of("/user/login", "/user/register",
            "/user/reset", "/user/demo", "/guest/view", "/guest/reply", "/guest/checkIn", "/guest/photo");

    @Override
    public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) throws IOException {
        response.setHeader("Cache-Control", "no-store");
        response.setHeader("X-Content-Type-Options", "nosniff");
        if ("OPTIONS".equals(request.getMethod())) return true;
        if ("POST".equals(request.getMethod()) && !"XMLHttpRequest".equals(request.getHeader("X-Requested-With"))) {
            response.setStatus(403);
            return false;
        }
        String expected = request.getParameter("expectedAccount");
        if (PUBLIC.contains(request.getServletPath())) return true;
        TabSessions.Login login = TabSessions.current(request);
        if (login == null && "/user/logout".equals(request.getServletPath()) && expected == null) return true;
        if (login != null) {
            UserInfo user = userInfoService.getById(login.userId);
            if (user != null && user.isEnabled() && user.getVersionNo() == login.version) {
                // 旧表单不能写入切换后的账号。实际归属只取本次请求验证过的身份。
                if (expected != null && !user.getAccount().equals(expected)) {
                    response.setStatus(401);
                    response.setContentType("application/json;charset=UTF-8");
                    response.getWriter().write("{\"changed\":true}");
                    return false;
                }
                // 使用实际匹配到的处理方法，身份和权限均不从请求参数取得。
                if (handler instanceof HandlerMethod method) {
                    RequireRole rule = method.getMethodAnnotation(RequireRole.class);
                    if (rule == null) rule = method.getBeanType().getAnnotation(RequireRole.class);
                    if (rule != null && !Arrays.asList(rule.value()).contains(user.getRole())) {
                        response.setStatus(403);
                        response.setContentType("application/json;charset=UTF-8");
                        response.getWriter().write("{\"message\":\"当前账号无权执行此操作\"}");
                        return false;
                    }
                    RequirePage page = method.getMethodAnnotation(RequirePage.class);
                    if (page == null) page = method.getBeanType().getAnnotation(RequirePage.class);
                    if (page != null) pages.check(user.getRole(),page.value());
                }
                request.setAttribute("currentUser", user);
                request.setAttribute("userId", login.userId);
                request.setAttribute("login", login);
                return true;
            }
            TabSessions.end(request, login);
            if (user != null && !user.isEnabled()) {
                response.setStatus(401);
                response.setContentType("application/json;charset=UTF-8");
                response.getWriter().write("{\"disabled\":true}");
                return false;
            }
        }
        response.setStatus(401);
        return false;
    }
}
