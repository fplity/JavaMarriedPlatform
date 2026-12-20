package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.Merchant;
import com.xf.entity.MerchantQuery;
import com.xf.entity.UserInfo;
import com.xf.service.MerchantService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.WebDataBinder;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

/** 商家只维护自己的服务。普通资源库的浏览和图片沿用 MerchantController。 */
@Controller
@ResponseBody
@RequireRole("MERCHANT")
@RequestMapping("/seller")
public class SellerController {
    @Autowired
    MerchantService merchantService;

    @InitBinder("merchant")
    public void fields(WebDataBinder binder) {
        binder.setAllowedFields("id", "versionNo", "name", "category", "price", "image",
                "contact", "phone", "address", "notes", "planData");
    }

    @GetMapping("/services")
    public String services(@RequestAttribute("currentUser") UserInfo actor, MerchantQuery query,
                           @RequestParam(value="published", required=false) Boolean published) {
        query.restrictToShop(published);
        if (query.getPage() == null) query.setPage(1);
        return JSON.toJSONString(merchantService.getPage(actor.getId(), query));
    }

    @PostMapping("/publish")
    public String publish(@RequestAttribute("currentUser") UserInfo actor, Merchant merchant) {
        return JSON.toJSONString(Map.of("id", merchantService.add(actor, merchant)));
    }

    @PostMapping("/update")
    public String update(@RequestAttribute("currentUser") UserInfo actor, Merchant merchant) {
        merchantService.update(actor, merchant);
        return "{}";
    }

    @PostMapping("/visibility")
    public String visibility(@RequestAttribute("currentUser") UserInfo actor, @RequestParam("id") long id,
                             @RequestParam("versionNo") int version, @RequestParam("published") boolean published) {
        merchantService.setPublished(actor, id, version, published);
        return "{}";
    }
}
