package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.UserInfo;
import com.xf.service.CommunityService;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@Controller
@ResponseBody
@RequestMapping("/community")
public class CommunityController {
    private final CommunityService community;
    public CommunityController(CommunityService community) { this.community=community; }

    @GetMapping("/unread")
    public String unread(@RequestAttribute("userId") long user) {
        return JSON.toJSONString(Map.of("unread",community.unread(user)));
    }
    @GetMapping("/badges")
    public String badges(@RequestAttribute("currentUser") UserInfo actor) {
        return JSON.toJSONString(community.badges(actor));
    }
    @GetMapping("/inbox")
    public String inbox(@RequestAttribute("userId") long user,@RequestParam(value="page",defaultValue="1") int page) {
        return JSON.toJSONString(community.inbox(user,page));
    }
    @PostMapping("/read")
    public String read(@RequestAttribute("userId") long user,@RequestParam(value="id",required=false) Long id) {
        community.read(user,id);
        return "{}";
    }
    @RequireRole("CUSTOMER")
    @PostMapping("/review")
    @RequirePage("reviews")
    public String review(@RequestAttribute("userId") long user,@RequestParam Map<String,String> fields) {
        community.review(user,new WeddingForm(fields));
        return "{}";
    }
    @GetMapping("/reviews")
    @RequirePage("reviews")
    public String reviews(@RequestAttribute("currentUser") UserInfo actor,
                          @RequestParam(value="merchantId",required=false) Long merchant) {
        return JSON.toJSONString(community.reviews(actor,merchant));
    }
    @GetMapping("/photo")
    @RequirePage("reviews")
    public String photo(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("id") long id) {
        return JSON.toJSONString(community.photo(actor,id));
    }
    @RequireRole({"MERCHANT","ADMIN"})
    @PostMapping("/reply")
    @RequirePage("reviews")
    public String reply(@RequestAttribute("currentUser") UserInfo actor,@RequestParam Map<String,String> fields) {
        community.respond(actor,new WeddingForm(fields));
        return "{}";
    }
    @RequireRole("ADMIN")
    @PostMapping("/moderate")
    public String moderate(@RequestParam Map<String,String> fields) {
        community.moderate(new WeddingForm(fields));
        return "{}";
    }
    @GetMapping("/threads")
    public String threads(@RequestAttribute("currentUser") UserInfo actor) {
        return JSON.toJSONString(community.threads(actor));
    }
    @GetMapping("/history")
    public String history(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("merchantId") long service,
                          @RequestParam(value="customerId",required=false) Long customer,
                          @RequestParam(value="before",required=false) Long before,
                          @RequestParam(value="after",required=false) Long after) {
        return JSON.toJSONString(community.history(actor,service,customer,before,after));
    }
    @PostMapping("/send")
    public String send(@RequestAttribute("currentUser") UserInfo actor,@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(community.send(actor,new WeddingForm(fields)));
    }
    @PostMapping("/seen")
    public String seen(@RequestAttribute("currentUser") UserInfo actor,@RequestParam Map<String,String> fields) {
        community.seen(actor,new WeddingForm(fields));
        return "{}";
    }
}
