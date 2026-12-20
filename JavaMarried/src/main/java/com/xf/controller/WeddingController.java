package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.xf.entity.UserInfo;
import com.xf.service.*;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;
import java.util.Map;
import java.util.Set;

@Controller
@ResponseBody
@RequireRole("CUSTOMER")
@RequestMapping("/wedding")
public class WeddingController {
    private final RoomService rooms;
    private final BanquetService banquet;
    private final CeremonyService ceremony;
    private final WeddingSample sample;
    private final PageService pages;
    private static final Set<String> SEATING=Set.of("seat","table","tables","dropTable","arrange");
    public WeddingController(RoomService rooms,BanquetService banquet,CeremonyService ceremony,WeddingSample sample,PageService pages) {
        this.pages=pages;
        this.sample=sample;
        this.rooms=rooms; this.banquet=banquet; this.ceremony=ceremony;
    }
    @GetMapping("/room")
    public String room(@RequestAttribute("currentUser") UserInfo actor) {
        var data=rooms.summary(actor);
        if (sample.available(actor) && !Boolean.TRUE.equals(data.get("joined")))
            return JSON.toJSONString(Map.of("joined",false,"sampleAvailable",true));
        return JSON.toJSONString(data);
    }
    @GetMapping("/pulse")
    public String pulse(@RequestAttribute("userId") long uid) {
        return JSON.toJSONString(rooms.pulse(uid));
    }
    @GetMapping("/photo")
    @RequirePage("keepsakes")
    public String photo(@RequestAttribute("userId") long uid,@RequestParam("id") long id) {
        return JSON.toJSONString(rooms.photo(uid,id));
    }
    @GetMapping("/banquet")
    public String guests(@RequestAttribute("userId") long uid) {
        return JSON.toJSONString(banquet.list(uid));
    }
    @GetMapping("/timeline")
    @RequirePage("timeline")
    public String timeline(@RequestAttribute("userId") long uid) {
        return JSON.toJSONString(ceremony.list(uid));
    }
    @PostMapping("/room/{operation}")
    public String update(@RequestAttribute("currentUser") UserInfo actor,@PathVariable("operation") String op,
                         @RequestParam Map<String,String> fields) {
        var f=new WeddingForm(fields);
        long uid=actor.getId();
        switch (op) {
            case "sample": return JSON.toJSONString(Map.of("id",sample.create(actor,f)));
            case "create": return JSON.toJSONString(Map.of("id",rooms.create(actor,f)));
            case "settings": rooms.settings(uid,f); break;
            case "invite": return JSON.toJSONString(Map.of("code",rooms.code(actor,f)));
            case "join": rooms.join(actor,f); break;
            case "leave": rooms.leave(uid,f); break;
            case "pick": rooms.pick(uid,f); break;
            case "booking": rooms.booking(uid,f); break;
            case "letter": rooms.letter(uid,f); break;
            case "card": return JSON.toJSONString(Map.of("id",rooms.card(uid,f)));
            case "cardAction": rooms.cardAction(uid,f); break;
            default: throw new IllegalArgumentException("未知的空间操作");
        }
        return "{}";
    }
    @PostMapping("/banquet/{operation}")
    public String banquet(@RequestAttribute("userId") long uid,@PathVariable("operation") String op,
                          @RequestParam Map<String,String> fields) {
        var f=new WeddingForm(fields);
        if (SEATING.contains(op)) pages.check("CUSTOMER","seating");
        if (op.equals("issue") && !f.on("revoke")) pages.check("CUSTOMER","invitations");
        switch (op) {
            case "save": return JSON.toJSONString(Map.of("id",banquet.save(uid,f)));
            case "remove": banquet.remove(uid,f); break;
            case "issue": return JSON.toJSONString(Map.of("token",banquet.issue(uid,f)));
            case "reply": banquet.reply(uid,f); break;
            case "checkIn": banquet.checkIn(uid,f); break;
            case "seat": banquet.seat(uid,f); break;
            case "table": return JSON.toJSONString(Map.of("id",banquet.table(uid,f)));
            case "tables": return JSON.toJSONString(Map.of("added",banquet.createTables(uid,f)));
            case "dropTable": banquet.dropTable(uid,f); break;
            case "arrange": return JSON.toJSONString(banquet.arrange(uid,f));
            default: throw new IllegalArgumentException("未知的宴席操作");
        }
        return "{}";
    }
    @PostMapping("/timeline/{operation}")
    @RequirePage("timeline")
    public String timelineAction(@RequestAttribute("userId") long uid,@PathVariable("operation") String op,
                                 @RequestParam Map<String,String> fields) {
        var f=new WeddingForm(fields);
        switch (op) {
            case "save": return JSON.toJSONString(Map.of("id",ceremony.save(uid,f)));
            case "generate": ceremony.generate(uid,f); break;
            case "action": ceremony.action(uid,f); break;
            default: throw new IllegalArgumentException("未知的流程操作");
        }
        return "{}";
    }
}
