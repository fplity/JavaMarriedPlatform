package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.Invitation;
import com.xf.service.InvitationService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@Controller
@ResponseBody
@RequireRole("CUSTOMER")
@RequirePage("invitations")
@RequestMapping("/invitation")
public class InvitationController {
    @Autowired
    InvitationService invitations;

    @GetMapping("/list")
    public String list(@RequestAttribute("userId") long owner,
                       @RequestParam(value = "keyword", defaultValue = "") String keyword,
                       @RequestParam(value = "page", defaultValue = "1") int page) {
        return JSON.toJSONString(invitations.list(owner, keyword, page));
    }

    @PostMapping("/add")
    public String add(@RequestAttribute("userId") long owner, Invitation item) {
        return JSON.toJSONString(Map.of("id", invitations.add(owner, item)));
    }

    @PostMapping("/update")
    public String update(@RequestAttribute("userId") long owner, Invitation item) {
        invitations.update(owner, item);
        return "{}";
    }

    @PostMapping("/delete")
    public String delete(@RequestAttribute("userId") long owner, @RequestParam("id") long id,
                         @RequestParam("version") int version) {
        invitations.delete(owner, id, version);
        return "{}";
    }
}
