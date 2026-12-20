package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.UserInfo;
import com.xf.service.WeddingEstimator;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import java.util.Map;

@Controller
@ResponseBody
@RequestMapping("/estimate")
@RequirePage("estimate")
@RequireRole({"CUSTOMER","ADMIN","MERCHANT"})
public class EstimateController {
    private final WeddingEstimator assistant;
    public EstimateController(WeddingEstimator assistant) { this.assistant=assistant; }

    @PostMapping("/ask")
    public String ask(@RequestAttribute("currentUser") UserInfo actor,@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(assistant.ask(actor,new WeddingForm(fields)));
    }
    @RequireRole("CUSTOMER")
    @PostMapping("/checklist")
    public String apply(@RequestAttribute("userId") long uid,@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(assistant.apply(uid,new WeddingForm(fields)));
    }
}
