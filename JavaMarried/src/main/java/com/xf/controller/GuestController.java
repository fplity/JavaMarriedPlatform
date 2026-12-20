package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.service.BanquetService;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

/** 匿名访问只接受专属链接中的高熵随机码，不接受账号、宾客编号或空间编号。 */
@Controller
@ResponseBody
@RequestMapping("/guest")
public class GuestController {
    private final BanquetService banquet;
    public GuestController(BanquetService banquet) { this.banquet=banquet; }

    @PostMapping("/view")
    public String view(@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(banquet.publicView(new WeddingForm(fields)));
    }
    @PostMapping("/reply")
    public String reply(@RequestParam Map<String,String> fields) {
        banquet.reply(null,new WeddingForm(fields));
        return "{}";
    }
    @PostMapping("/checkIn")
    public String checkIn(@RequestParam Map<String,String> fields) {
        banquet.checkIn(null,new WeddingForm(fields));
        return "{}";
    }
    @PostMapping("/photo")
    public String photo(@RequestParam Map<String,String> fields) {
        banquet.upload(new WeddingForm(fields));
        return "{}";
    }
}
