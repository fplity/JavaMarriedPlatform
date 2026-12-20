package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.UserInfo;
import com.xf.service.FeedbackService;
import com.xf.service.assistant.FeedbackWriter;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@Controller
@ResponseBody
@RequestMapping("/community/feedback")
public class FeedbackController {
    private final FeedbackService service;
    private final FeedbackWriter writer;
    public FeedbackController(FeedbackService service,FeedbackWriter writer) { this.service=service;this.writer=writer; }

    @GetMapping
    public String list(@RequestAttribute("currentUser") UserInfo actor,
                       @RequestParam(value="scope",defaultValue="all") String scope,
                       @RequestParam(value="page",defaultValue="1") int page) {
        return JSON.toJSONString(service.list(actor,scope,page));
    }
    @RequireRole({"CUSTOMER","MERCHANT"})
    @PostMapping
    public String submit(@RequestAttribute("currentUser") UserInfo user,@RequestParam Map<String,String> fields) {
        var submission=service.submit(user,new WeddingForm(fields));
        if(submission.admin()!=null)writer.enqueue(submission.admin(),submission.entry(),
                ()->service.stillAuthorized(submission),text->service.sendAutomatic(submission,text));
        return JSON.toJSONString(Map.of("id",submission.id()));
    }
    @RequireRole("ADMIN")
    @PostMapping("/reply")
    public String reply(@RequestAttribute("currentUser") UserInfo user,@RequestParam Map<String,String> fields) {
        service.reply(user,new WeddingForm(fields));
        return "{}";
    }
    @RequireRole({"CUSTOMER","MERCHANT"})
    @PostMapping("/seen")
    public String seen(@RequestAttribute("userId") long user,@RequestParam Map<String,String> fields) {
        service.seen(user,new WeddingForm(fields).id("id"));
        return "{}";
    }
}
