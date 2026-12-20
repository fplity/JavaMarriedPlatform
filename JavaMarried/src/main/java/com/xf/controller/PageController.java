package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.UserInfo;
import com.xf.service.PageService;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@Controller
@ResponseBody
@RequestMapping("/pages")
@RequireRole("ADMIN")
public class PageController {
    private final PageService pages;
    public PageController(PageService pages) { this.pages=pages; }

    @GetMapping("/menu")
    @RequireRole({"CUSTOMER","MERCHANT"})
    public String menu(@RequestAttribute("currentUser") UserInfo user,
                       @RequestParam(value="revision",defaultValue="0") int revision) {
        return JSON.toJSONString(pages.menu(user.getRole(),revision));
    }
    @GetMapping("/view")
    @RequireRole({"CUSTOMER","MERCHANT"})
    public String view(@RequestAttribute("currentUser") UserInfo user,@RequestParam("id") long id) {
        return JSON.toJSONString(pages.view(user.getRole(),id));
    }
    @GetMapping("/admin")
    public String manage() { return JSON.toJSONString(pages.manage()); }

    @GetMapping("/edit")
    public String edit(@RequestParam("id") long id) { return JSON.toJSONString(pages.edit(id)); }

    @PostMapping("/builtin")
    public String builtin(@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(pages.builtin(new WeddingForm(fields)));
    }
    @PostMapping("/preview")
    public String preview(@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(pages.preview(new WeddingForm(fields)));
    }
    @PostMapping("/icon")
    public String icon(@RequestParam("iconSvg") String value) {
        return JSON.toJSONString(Map.of("iconSvg",pages.icon(value)));
    }
    @PostMapping("/save")
    public String save(@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(pages.save(new WeddingForm(fields)));
    }
    @PostMapping("/change")
    public String change(@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(pages.change(new WeddingForm(fields)));
    }
}
