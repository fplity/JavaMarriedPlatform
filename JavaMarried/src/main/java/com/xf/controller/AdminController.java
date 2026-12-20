package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.BookingPayment;
import com.xf.entity.UserInfo;
import com.xf.service.BookingService;
import com.xf.service.UserInfoService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

@Controller
@ResponseBody
@RequireRole("ADMIN")
@RequestMapping("/admin")
public class AdminController {
    @Autowired
    UserInfoService userInfoService;
    @Autowired
    BookingService bookingService;

    @GetMapping("/overview")
    public String overview() {
        return JSON.toJSONString(bookingService.overview());
    }

    @GetMapping("/users")
    public String users(@RequestParam(value="keyword",defaultValue="") String keyword,
                        @RequestParam(value="state",defaultValue="") String state,
                        @RequestParam(value="page",defaultValue="1") int page) {
        return JSON.toJSONString(userInfoService.users(keyword,state,page));
    }

    @PostMapping("/profile")
    public String profile(@RequestAttribute("currentUser") UserInfo actor, UserInfo form,
                          @RequestParam("id") long id) {
        form.setId(id);
        userInfoService.updateProfile(actor,form);
        return "{}";
    }

    @PostMapping("/enabled")
    public String enabled(@RequestParam("id") long id,@RequestParam("enabled") boolean enabled) {
        userInfoService.setEnabled(id,enabled);
        return "{}";
    }

    @PostMapping("/resetPassword")
    public String resetPassword(@RequestParam("id") long id) {
        userInfoService.resetUserPassword(id);
        return "{}";
    }

    @PostMapping("/review")
    public String review(@RequestAttribute("currentUser") UserInfo actor, @RequestParam("id") long id,
                         @RequestParam("version") int version, @RequestParam("action") String action,
                         @RequestParam(value="reply",defaultValue="") String reply) {
        bookingService.change(actor,id,version,action,reply);
        return "{}";
    }

    @PostMapping("/receive")
    public String receive(BookingPayment payment, @RequestParam("version") int version) {
        bookingService.receive(payment,version);
        return "{}";
    }
}
