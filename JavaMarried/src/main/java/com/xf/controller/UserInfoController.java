package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.UserInfo;
import com.xf.service.UserInfoService;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Controller
@ResponseBody
@RequestMapping("/user")
public class UserInfoController {
    @Autowired
    UserInfoService userInfoService;

    private String startSession(UserInfo user, HttpServletRequest request) {
        var data = profileData(user);
        TabSessions.start(request, user, data);
        return JSON.toJSONString(data);
    }

    @PostMapping("/login")
    public String doLogin(@RequestParam("account") String account, @RequestParam("password") String password,
                          HttpServletRequest request) {
        return startSession(userInfoService.doLogin(account, password), request);
    }

    @PostMapping("/demo")
    public synchronized String demo(HttpServletRequest request) {
        // 首次体验时串行创建示例数据，避免同时进入的两个请求重复建号。
        return startSession(userInfoService.demo(), request);
    }

    @PostMapping("/register")
    public String register(@RequestParam("account") String account, @RequestParam("password") String password) {
        return JSON.toJSONString(Map.of("code", userInfoService.register(account, password)));
    }

    @PostMapping("/reset")
    public String reset(@RequestParam("account") String account, @RequestParam("code") String code,
                        @RequestParam("password") String password) {
        return JSON.toJSONString(Map.of("code", userInfoService.reset(account, code, password)));
    }

    @GetMapping("/me")
    public String me(@RequestAttribute("currentUser") UserInfo user,HttpServletRequest request) {
        var profile=profileData(user);
        var pending=((TabSessions.Login)request.getAttribute("login")).reply(user.getRole());
        if(pending!=null)profile.put("pendingAssistant",pending.id);
        return JSON.toJSONString(profile);
    }

    private Map<String,Object> profileData(UserInfo user) {
        var profile = new java.util.LinkedHashMap<String,Object>();
        profile.put("account", user.getAccount());
        profile.put("role", user.getRole());
        // 旧版开发服务器也可能实时读取新版静态资源。前端根据能力标记选择可用接口。
        profile.put("weddingSuite", true);
        profile.put("communication", true);
        profile.put("pageManagement", true);
        profile.put("assistantRecovery", true);
        profile.put("displayName", user.getDisplayName());
        profile.put("phone", user.getPhone());
        profile.put("city", user.getCity());
        if (user.isCustomer()) {
            profile.put("budget", user.getBudget());
            profile.put("weddingDate", user.getWeddingDate());
        }
        return profile;
    }

    @PostMapping("/profile")
    public String profile(@RequestAttribute("currentUser") UserInfo actor, UserInfo form) {
        form.setId(actor.getId());
        userInfoService.updateProfile(actor,form);
        return JSON.toJSONString(profileData(userInfoService.getById(actor.getId())));
    }

    @PostMapping("/password")
    public String password(@RequestAttribute("currentUser") UserInfo actor,
                           @RequestParam("oldPassword") String oldPassword,
                           @RequestParam("newPassword") String newPassword, HttpServletRequest request) {
        userInfoService.changePassword(actor,oldPassword,newPassword);
        return logout(request);
    }

    @PostMapping("/logout")
    public String logout(HttpServletRequest request) {
        TabSessions.end(request, (TabSessions.Login) request.getAttribute("login"));
        return "{}";
    }
}
