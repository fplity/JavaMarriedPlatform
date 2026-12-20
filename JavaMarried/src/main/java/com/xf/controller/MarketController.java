package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.UserInfo;
import com.xf.service.*;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Map;

@Controller
@ResponseBody
@RequestMapping("/market")
public class MarketController {
    private final MarketService market;
    private final BookingService bookings;
    public MarketController(MarketService market,BookingService bookings) {
        this.market=market;
        this.bookings=bookings;
    }
    @GetMapping("/offers")
    @RequirePage("deals")
    public String offers(@RequestAttribute("currentUser") UserInfo actor) {
        return JSON.toJSONString(market.offers(actor));
    }
    @RequireRole({"ADMIN","MERCHANT"})
    @GetMapping("/services")
    @RequirePage("deals")
    public String services(@RequestAttribute("currentUser") UserInfo actor) {
        return JSON.toJSONString(market.services(actor));
    }
    @RequireRole({"ADMIN","MERCHANT"})
    @PostMapping("/campaign")
    @RequirePage("deals")
    public String create(@RequestAttribute("currentUser") UserInfo actor,@RequestParam Map<String,String> fields) {
        return JSON.toJSONString(Map.of("id",market.create(actor,new WeddingForm(fields))));
    }
    @RequireRole({"ADMIN","MERCHANT"})
    @PostMapping("/toggle")
    @RequirePage("deals")
    public String toggle(@RequestAttribute("currentUser") UserInfo actor,@RequestParam Map<String,String> fields) {
        market.toggle(actor,new WeddingForm(fields));
        return "{}";
    }
    @RequireRole("CUSTOMER")
    @GetMapping("/quote")
    public String quote(@RequestAttribute("userId") long user,@RequestParam("merchantId") long id,
                        @RequestParam("planNo") int plan,@RequestParam("date") LocalDate day) {
        return JSON.toJSONString(market.quote(user,id,plan,day));
    }
    @RequireRole("MERCHANT")
    @GetMapping("/shop")
    public String shop(@RequestAttribute("currentUser") UserInfo actor) {
        return JSON.toJSONString(market.shop(actor));
    }
    @RequireRole("MERCHANT")
    @PostMapping("/calendar")
    public String calendar(@RequestAttribute("currentUser") UserInfo actor,@RequestParam Map<String,String> fields) {
        market.calendar(actor,new WeddingForm(fields));
        return "{}";
    }
    @RequireRole("MERCHANT")
    @PostMapping("/reply")
    public String reply(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("id") long id,
                        @RequestParam("version") int version,@RequestParam("accept") boolean accept,
                        @RequestParam(value="price",required=false) BigDecimal price,
                        @RequestParam(value="note",defaultValue="") String note) {
        bookings.sellerReply(actor,id,version,accept,price,note);
        return "{}";
    }
    @RequireRole("CUSTOMER")
    @PostMapping("/confirm")
    public String confirm(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("id") long id,
                          @RequestParam("version") int version) {
        bookings.change(actor,id,version,"accept","");
        return "{}";
    }
}
