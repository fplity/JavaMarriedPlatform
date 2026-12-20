package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.xf.entity.UserInfo;
import com.xf.service.UserInfoService;
import com.xf.service.assistant.*;
import com.xf.util.Check;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.function.Function;
import static com.xf.service.assistant.AssistantData.*;

/** 角色和店铺从当前标签的登录记录取得。模型没有通用操作入口。 */
@Controller
@ResponseBody
@RequestMapping("/ai")
@RequireRole({})
@RequirePage("assistant")
public class AssistantController {
    private final AdminAssistant admin;
    private final CustomerAssistant customer;
    private final MerchantAssistant seller;
    private final ShopDrafts drafts;
    private final PromotionService promotions;
    private final UserInfoService users;

    public AssistantController(AdminAssistant admin,CustomerAssistant customer,MerchantAssistant seller,
                               ShopDrafts drafts,PromotionService promotions,UserInfoService users) {
        this.admin=admin;this.customer=customer;this.seller=seller;this.drafts=drafts;this.promotions=promotions;
        this.users=users;
    }
    private boolean current(HttpServletRequest request) {
        var login=TabSessions.current(request);
        if(login==null || login!=request.getAttribute("login"))return false;
        UserInfo refreshed=users.getById(login.userId);
        var actor=(UserInfo)request.getAttribute("currentUser");
        return refreshed!=null && refreshed.isEnabled() && login.version==refreshed.getVersionNo()
                && refreshed.getRole().equals(actor.getRole());
    }
    private String answer(HttpServletRequest request,String data,boolean photo,Function<JSONObject,JSONObject> generate) {
        JSONObject fields=input(data);
        var login=(TabSessions.Login)request.getAttribute("login");
        var actor=(UserInfo)request.getAttribute("currentUser");
        AssistantReply reply=null;
        String replyId=request.getParameter("replyId");
        if(replyId!=null){
            reply=new AssistantReply(replyId,actor.getRole(),fields,photo);
            login.begin(reply);
        }
        try {
            // 模型调用在锁外执行，其他页面可以同时查询商家、预算等资料。
            JSONObject value=generate.apply(fields);
            Check.require(current(request),"登录状态已变化，请重新登录");
            String json=JSON.toJSONString(value);
            if(reply!=null)reply.complete(value,json);
            return json;
        } catch(RuntimeException ex){
            if(reply!=null)reply.fail();
            throw ex;
        }
    }
    @RequireRole({"ADMIN","CUSTOMER","MERCHANT"}) @PostMapping("/reply")
    public String reply(@RequestAttribute("currentUser") UserInfo user,HttpServletRequest request,
                        @RequestParam("id") String id,@RequestParam(value="seen",defaultValue="false") boolean seen){
        var login=(TabSessions.Login)request.getAttribute("login");
        var pending=login.reply(user.getRole());
        if(pending==null || !pending.id.equals(id))return "{\"state\":\"missing\"}";
        if(seen){
            login.seen(pending);
            return "{}";
        }
        var snapshot=pending.snapshot();
        var result=snapshot.getJSONObject("result");
        if(result!=null && user.isMerchant() && result.containsKey("draftKey")){
            try{
                result.put("draft",drafts.draft(user.getId(),result.getString("draftKey")));
            }catch(IllegalArgumentException changed){
                result.remove("changes");
                result.put("text","原草稿已变更，请在本店草稿或服务列表中核对。");
            }
        }
        return snapshot.toJSONString();
    }
    @RequireRole("ADMIN") @GetMapping("/admin/briefing")
    public String report(@RequestParam(value="span",defaultValue="day") String span,@RequestParam(value="day",defaultValue="") String day) {
        return admin.briefing(span,day).toJSONString();
    }
    @RequireRole("ADMIN") @PostMapping("/admin/chat")
    public String adminChat(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("data") String data,HttpServletRequest request) {
        var login=(TabSessions.Login)request.getAttribute("login");
        return answer(request,data,false,fields->admin.chat(actor,fields,login.feedbackPreview(),()->current(request)));
    }
    @RequireRole("CUSTOMER") @GetMapping("/customer/home")
    public String customerHome(@RequestAttribute("currentUser") UserInfo user) {
        return customer.home(user).toJSONString();
    }
    @RequireRole("CUSTOMER") @PostMapping("/customer/chat")
    public String customerChat(@RequestAttribute("currentUser") UserInfo user,@RequestParam("data") String data,HttpServletRequest request) {
        return answer(request,data,false,fields->customer.chat(user,fields));
    }
    /** 表单试算、固定项目和重新核价均只访问本地业务数据，即使没有传 action 也不会触发模型。 */
    @RequireRole("CUSTOMER") @PostMapping("/customer/plan")
    public String customerPlan(@RequestAttribute("currentUser") UserInfo user,@RequestParam("data") String data,HttpServletRequest request) {
        return answer(request,data,false,fields->{
            fields.put("action","plan");
            return customer.chat(user,fields);
        });
    }
    @RequireRole("CUSTOMER") @PostMapping("/customer/save")
    public String savePlan(@RequestAttribute("currentUser") UserInfo user,@RequestParam("data") String data) {
        return customer.save(user,input(data)).toJSONString();
    }
    @RequireRole("CUSTOMER") @PostMapping("/customer/import")
    public String importTasks(@RequestAttribute("currentUser") UserInfo user,@RequestParam("data") String data) {
        return customer.importTasks(user,input(data)).toJSONString();
    }
    @RequireRole("CUSTOMER") @PostMapping("/customer/restore")
    public String restorePlan(@RequestAttribute("currentUser") UserInfo user,@RequestParam("data") String data) {
        return customer.restore(user,key(input(data))).toJSONString();
    }
    @RequireRole("CUSTOMER") @GetMapping("/customer/quote")
    public String quote(@RequestAttribute("userId") long owner,@RequestParam("id") long id,
                        @RequestParam("planNo") int plan,@RequestParam("eventDate") LocalDate event) {
        return promotions.preview(owner,id,plan,event).toJSONString();
    }
    @RequireRole("MERCHANT") @GetMapping("/seller/home")
    public String shop(@RequestAttribute("currentUser") UserInfo actor) {
        return drafts.home(actor).toJSONString();
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/settings")
    public String settings(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("data") String data) {
        return drafts.settings(actor,input(data)).toJSONString();
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/chat")
    public String sellerChat(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("data") String data,HttpServletRequest request) {
        return answer(request,data,false,fields->seller.chat(actor,fields));
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/photo")
    public String photo(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("data") String data,
                        @RequestParam("image") String image,HttpServletRequest request) {
        return answer(request,data,true,fields->seller.photo(actor,fields,image,()->current(request)));
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/draft")
    public String loadDraft(@RequestAttribute("userId") long owner,@RequestParam("data") String data) {
        return drafts.draft(owner,key(input(data))).toJSONString();
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/save")
    public String saveDraft(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("data") String data) {
        return drafts.save(actor,input(data)).toJSONString();
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/discard")
    public String discard(@RequestAttribute("userId") long owner,@RequestParam("data") String data) {
        drafts.discard(owner,key(input(data)));
        return "{}";
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/publish")
    public String publish(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("data") String data) {
        return drafts.publish(actor,input(data)).toJSONString();
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/offer")
    public String offer(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("id") long id,@RequestParam("data") String data) {
        return promotions.create(actor,id,input(data)).toJSONString();
    }
    @RequireRole("MERCHANT") @PostMapping("/seller/stopOffer")
    public String stopOffer(@RequestAttribute("currentUser") UserInfo actor,@RequestParam("id") long id,@RequestParam("promotionId") String promo) {
        promotions.end(actor,id,promo);
        return "{}";
    }
}
