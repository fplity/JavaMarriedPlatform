package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.Merchant;
import com.xf.entity.MerchantQuery;
import com.xf.entity.UserInfo;
import com.xf.service.MerchantService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Controller
@ResponseBody
@RequestMapping("/merchant")
public class MerchantController {
    @Autowired
    MerchantService merchantService;

    @GetMapping("/getAll")
    public String getAll(@RequestAttribute("userId") long userId, MerchantQuery query,
                         @RequestParam(value = "brief", defaultValue = "false") boolean brief) {
        if (brief) return JSON.toJSONString(merchantService.getOptions(userId));
        if (query.getPage() != null) return JSON.toJSONString(merchantService.getPage(userId, query));
        // 保留课堂的直接查询方式，不传页码时返回数组。
        return JSON.toJSONString(merchantService.getAll(userId, query));
    }

    @GetMapping("/getById")
    public String getById(@RequestAttribute("userId") long userId, @RequestParam("id") long id) {
        return JSON.toJSONString(merchantService.getById(userId, id));
    }

    @GetMapping("/image")
    public ResponseEntity<byte[]> image(@RequestAttribute("userId") long userId, @RequestParam("id") long id) {
        return ResponseEntity.ok().contentType(MediaType.IMAGE_JPEG)
                .body(merchantService.getImage(userId, id));
    }

    @RequireRole("ADMIN")
    @PostMapping("/add")
    public String add(@RequestAttribute("currentUser") UserInfo actor, Merchant merchant) {
        return JSON.toJSONString(Map.of("id", merchantService.add(actor, merchant)));
    }

    @RequireRole("ADMIN")
    @PostMapping("/update")
    public String update(@RequestAttribute("currentUser") UserInfo actor, Merchant merchant) {
        merchantService.update(actor, merchant);
        return "{}";
    }

    @RequireRole("ADMIN")
    @PostMapping("/delete")
    public String delete(@RequestAttribute("currentUser") UserInfo actor, @RequestParam("id") long id) {
        merchantService.delete(actor, id);
        return "{}";
    }

    @RequireRole("CUSTOMER")
    @PostMapping("/favorite")
    public String favorite(@RequestAttribute("userId") long userId, @RequestParam("id") long id,
                           @RequestParam("value") boolean value) {
        merchantService.favorite(userId, id, value);
        return "{}";
    }
}
