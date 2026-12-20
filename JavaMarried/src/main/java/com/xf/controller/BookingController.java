package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.*;
import com.xf.service.BookingService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@Controller
@ResponseBody
@RequireRole({"ADMIN","CUSTOMER"})
@RequestMapping("/booking")
public class BookingController {
    @Autowired
    BookingService bookingService;

    @GetMapping("/getAll")
    public String getAll(@RequestAttribute("currentUser") UserInfo actor, BookingQuery query) {
        return JSON.toJSONString(bookingService.getPage(actor,query));
    }

    @GetMapping("/getById")
    public String getById(@RequestAttribute("currentUser") UserInfo actor, @RequestParam("id") long id) {
        return JSON.toJSONString(bookingService.details(actor,id));
    }

    @RequireRole("CUSTOMER")
    @PostMapping("/add")
    public String add(@RequestAttribute("userId") long userId, Booking booking) {
        return JSON.toJSONString(Map.of("id",bookingService.add(userId,booking)));
    }

    @RequireRole("CUSTOMER")
    @PostMapping("/cancel")
    public String cancel(@RequestAttribute("currentUser") UserInfo actor,
                         @RequestParam("id") long id, @RequestParam("version") int version) {
        bookingService.change(actor,id,version,"cancel","");
        return "{}";
    }
}
