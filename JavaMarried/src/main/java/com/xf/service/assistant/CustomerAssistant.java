package com.xf.service.assistant;

import com.alibaba.fastjson2.*;
import com.xf.entity.*;
import com.xf.mapper.*;
import com.xf.service.PlannerService;
import com.xf.util.Check;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.regex.*;
import static com.xf.service.assistant.AssistantData.*;

@Service
public class CustomerAssistant {
    private final WeddingPlanner planner;
    private final PlannerService tasks;
    private final AssistantMapper db;
    private final MerchantMapper owners;
    private final ExpenseMapper expenses;
    private final PlannerMapper agenda;
    private final AssistantModel model;
    private record Preview(long owner,String plan,Instant until) {}
    private final Map<String,Preview> previews=Collections.synchronizedMap(new LinkedHashMap<>());
    public CustomerAssistant(WeddingPlanner planner,PlannerService tasks,AssistantMapper db,MerchantMapper owners,
                             ExpenseMapper expenses,PlannerMapper agenda,AssistantModel model) {
        this.planner=planner;this.tasks=tasks;this.db=db;this.owners=owners;this.expenses=expenses;this.agenda=agenda;this.model=model;
    }
    public JSONObject home(UserInfo user) {
        var bills=expenses.getAll(user.getId(),null);
        var pending=agenda.tasks(user.getId()).stream().filter(t->!t.isDone()).toList();
        var orders=db.personalOrders(user.getId());
        BigDecimal spent=BigDecimal.ZERO,due=BigDecimal.ZERO;
        for(var e:bills) {
            if("已支付".equals(e.getStatus())) spent=spent.add(e.getAmount());
            else due=due.add(e.getAmount());
        }
        BigDecimal owed=orders.stream().filter(b->"已确认".equals(b.getStatus())).map(b->b.getPrice().subtract(b.getReceived()))
                .reduce(BigDecimal.ZERO,BigDecimal::add);
        var arranged=spent.add(due);
        return object("budget",user.getBudget(),"spent",spent,"unpaid",due,"arranged",arranged,
                "balance",user.getBudget()!=null&&user.getBudget().signum()>0?user.getBudget().subtract(arranged):null,
                "projectRevision",WeddingPlanner.projectRevision(user,bills,orders),"ordersDue",owed,
                "pending",pending.size(),"orders",orders.size(),"next",pending.isEmpty()?"":pending.get(0).getTitle(),
                "plans",db.recent(user.getId(),"PLAN"),"city",user.getCity(),"eventDate",user.getWeddingDate());
    }
    private static final String INSTRUCTIONS="""
            你是客户的婚礼策划师。提取本次明确提到的条件，未明确的字段省略，不推测价格、档期、优惠或人数。不要生成虚构商户。
            另外允许 intent 取 plan（明确要求生成或调整整套方案）、search（要求按类别找实际商家）、summary（查询个人筹备进度）。
            询问经验、比较做法、创意、注意事项、流程怎么安排都用 advice，不要因提及预算、婚宴、活动、方案就发起试算或查价。
            可选字段有 eventDate（yyyy-MM-dd）、city、guests（含新人总人数）、budget（元）、reserve（预留元）、style（用户明确要求的婚礼风格）、
            category（平台分类）、cars、hours、km、ceiling（找单项服务的价格上限）。addGuests 表示额外增加人数，不能当成总人数。
            想按预算搭配、写一整套方案、调整品质和偏好时 intent 为 plan。金额是整场上限，不要求花完。没有指定人数、城市、日期、风格时不要补写示例值。
            priorities 仅提取客户明确优先的项目，数组元素限场地餐饮、摄影摄像、妆造、礼服、花艺布置、仪式主持、甜品、回礼、婚车、婚戒。
            plan 和 search 也必须用 advice 字段给出结合客户本轮条件的简短建议，结果由方案或套餐卡片展示。不要编写套餐报价、商家或声称某项已包含。报价、升级和下单以实际方案卡片为准。
            """;
    private static String extract(String text,String regex) {
        Matcher m=Pattern.compile(regex).matcher(text);
        return m.find()?m.group(1):"";
    }
    private static final Map<String,String> WORDS=Map.ofEntries(
            Map.entry("婚车|礼车|车队","婚车租赁"),Map.entry("场地|酒店|庄园|婚宴|宴会厅","婚礼场地"),
            Map.entry("摄影|摄像|跟拍|影像|婚纱照","摄影摄像"),Map.entry("花艺|手捧|鲜花","花艺布置"),
            Map.entry("甜品|蛋糕|甜点","婚礼甜品"),Map.entry("妆造|化妆|跟妆","化妆造型"),
            Map.entry("主持|司仪|演艺|乐队","主持演艺"),Map.entry("婚纱(?!照)|礼服","婚纱礼服"),
            Map.entry("珠宝|对戒|婚戒","珠宝首饰"),Map.entry("婚礼策划","婚礼策划"));
    static List<String> categories(String text) {
        return WORDS.entrySet().stream().filter(e->Pattern.compile(e.getKey()).matcher(text).find())
                .map(Map.Entry::getValue).distinct().sorted().toList();
    }
    static String intent(String q,String suggested) {
        if("unrelated".equals(suggested))return "unrelated";
        if(explicitPlan(q))return "plan";
        if(q.matches("(?s).*(一键|生成|帮我做|规划|重算|搭配|调整).{0,22}(整套|方案|计划).*") &&
                !q.matches("(?s).*(主持词|开场白|誓言|文案|致辞|小游戏|互动|请柬|喜帖|邀请语|祝福语|雨备|下雨).*"))return "plan";
        if(q.matches("(?s).*(总结筹备|筹备进度|账本汇总|还要付多少|我的待办).*"))return "summary";
        if(WeddingOffers.asksForDeals(WeddingChat.compact(q),null))return "offer";
        if(WeddingChat.consultation(q) || q.matches("(?s).*(互动活动|暖场活动|婚礼游戏|婚礼活动|有什么环节|如何筹备|流程|哪种好|哪个好|每桌|几桌|几张桌|开场白|誓言|誓词|入场音乐).*"))return "advice";
        if(q.matches("(?s).*(哪家|谁家|哪一?个.{0,12}套餐|哪款|找一家|找个|推荐一家|帮我找|找一下|比价|搜一下|哪些商家).*"))return "search";
        if(WeddingChat.wedding(q) && WeddingChat.has(q,"行不行|可以吗|行吗|可不可以|有没有必要|有影响吗|怎么回事|怎么办好|合适不|有啥讲究|会不会|要多早|多长时间|多久合适"))return "advice";
        if(PlanPreferences.isPlanChange(q)||PlanPreferences.hasItemLimit(q)||PlanPreferences.hasPhotoRequirements(q))return "plan";
        if("advice".equals(suggested))return "advice";
        if(q.matches("(?s).*(一键|婚礼计划|婚礼方案|规划婚礼|安排婚礼|做个婚礼|预算内|省一千|省\\d+|再来四位|多了\\d+人|再加\\d+人|改期|推迟一周|往后推|全天跟妆|半日跟妆|午宴|晚宴).*"))return "plan";
        if(q.matches("(?s).*(推荐|找一下|比较|比价|有什么|搜一下).*") && (!categories(q).isEmpty() || q.matches("(?s).*(商家|套餐|商户|店铺|档期).*")))return "search";
        if(q.matches("(?s).*(花了多少|没付|还要付|待办|账本).*"))return "summary";
        if(q.matches("(?s).*(预算.{0,7}[0-9一二三四五六七八九十两]|[0-9一二三四五六七八九十两]\\s*(万|[Ww])(?:块钱|块|元)?(?:的)?预算|你随便安排|帮我安排一下|就按这个来).*"))return "plan";
        return Set.of("offer","plan","search","summary").contains(suggested)?suggested:"advice";
    }
    private static boolean explicitPlan(String q){
        String text=WeddingChat.compact(q);
        return !WeddingChat.consultation(text) && !text.matches(".*(主持词|开场白|誓言|文案|致辞|互动|请柬|喜帖|雨备|下雨|不要生成|先别|别做|不要做|哪家|哪种好|哪个好|比价).*")
                && (text.matches(".*(?:一键|生成|试算|重算|搭配|帮我做|写出|写个|做个|给我|来一套|规划).{0,35}(?:婚礼方案|整套方案|婚礼计划|整套婚礼).*")
                || text.matches(".*(?:方案|预算改|预算调|预算提高|预算降到|按预算搭配).*") && PlanPreferences.budget(text)!=null);
    }
    private static void extractAmount(JSONObject prefs,String text,String key,String label) {
        var match=Pattern.compile("(?:"+label+")\\s*(?:为|是|改为|控制在|不超过|到|约|[：:])?\\s*[￥¥]?\\s*(\\d{1,10}(?:,\\d{3})*(?:\\.\\d{1,2})?)\\s*(万|千)?").matcher(text);
        if(!match.find()) return;
        BigDecimal n=decimal(match.group(1));
        if(n!=null) prefs.put(key,n.multiply(BigDecimal.valueOf("万".equals(match.group(2))?10000:"千".equals(match.group(2))?1000:1)));
    }
    static JSONObject preferences(UserInfo user,JSONObject raw,JSONObject ai,String text) {
        var src=raw==null?new JSONObject():raw;
        JSONObject p=object();
        String compact=WeddingChat.compact(text);
        boolean guestRequest=compact.matches(".*(?:人数|宾客|来宾|亲友|客人|\\d|[一二三四五六七八九十百两])(?:位|人|名|桌|家|户|亲友|宾客).*");
        for(String k:List.of("city","style","eventDate","budget","reserve","guests","category","cars","hours","km","ceiling","spendLimit")) {
            // 整体预算与备用金只接受资料、表单和原话中可核对的数值。
            String value=Set.of("budget","reserve","spendLimit").contains(k)?"":string(ai,k);
            // 不把模型举例或猜测的地点、人数、婚期带入真实报价。
            if(!value.isBlank() && switch(k){
                case "city" -> !compact.contains(value.replaceFirst("市$",""));
                case "style" -> !compact.contains(WeddingChat.compact(value));
                case "guests" -> !guestRequest;
                case "eventDate" -> !compact.matches(".*(?:年|月|号|明天|后天|周|礼拜|星期|元旦|国庆|春节|五一|七夕|中秋|\\d[-/.]\\d).*");
                default -> false;
            })value="";
            if(value.isEmpty()) value=string(src,k);
            if(!value.isEmpty())p.put(k,Check.text(value,k,60,false));
        }
        if(!p.containsKey("budget") && !src.containsKey("budget") && user.getBudget()!=null)p.put("budget",user.getBudget());
        if(!p.containsKey("city") && !src.containsKey("city"))p.put("city",user.getCity());
        if(!p.containsKey("eventDate") && !src.containsKey("eventDate") && user.getWeddingDate()!=null && !user.getWeddingDate().isBefore(today()))
            p.put("eventDate",user.getWeddingDate().toString());
        for(String name:List.of("eventDate","budget","city"))if(!p.containsKey(name))p.put(name,"");
        p.put("includeLedger",!Boolean.FALSE.equals(src.get("includeLedger")));
        if(text.matches("(?s).*(不计|排除|不含|不算|不带入).{0,6}(账本|已付|历史支出).*"))p.put("includeLedger",false);
        if(text.matches("(?s).*(计入|算上|带上).{0,6}(账本|已付|历史支出).*")&&!text.contains("不计入"))p.put("includeLedger",true);
        String city=extract(text,"(杭州|上海|北京|广州|深圳|成都|重庆|西安|厦门|福州|南京|苏州|宁波|温州|湖州|绍兴|嘉兴|金华|武汉|长沙|青岛|天津|昆明|大理|三亚|丽江|合肥|南昌|郑州|济南|无锡)(?:市)?");
        if(!city.isBlank())p.put("city",city);
        if(!text.isBlank()){
            String style=string(p,"style");
            if(!string(src,"style").isEmpty() && !style.matches(".*(午宴|晚宴).*"))
                style+=extract(string(src,"style"),"(午宴|晚宴)");
            for(String location:List.of("茶园","草坪","湖畔")){
                if(text.contains(location))style=location+style.replaceAll("茶园|草坪|湖畔","");
            }
            if(text.contains("晚宴") || text.contains("午宴"))
                style=style.replaceAll("午宴|晚宴","")+(text.contains("晚宴")?"晚宴":"午宴");
            else if(!style.matches(".*(午宴|晚宴).*") && text.contains("茶园"))style+="午宴";
            if(text.matches("(?s).*(改成|改为|换成|换为|不要).*(简约|中式|法式|森系|复古).*"))
                style=style.replaceAll("简约|中式|法式|森系|复古","");
            String wanted=text.replaceFirst("(?s)^.*(?:改成|改为|换成|换为)","").replaceAll("(?:不要|不喜欢|不用)(?:简约|中式|法式|森系|复古|双语)","");
            for(String flavor:List.of("简约","中式","法式","森系","复古","纪实","电影感","自然","双语","家庭跟妆","妈妈妆","伴娘","长桌","花园","户外","室内","丝绒","接送","住宿"))
                if(wanted.contains(flavor) && !style.contains(flavor) && style.length()+flavor.length()<=55)style=flavor+style;
            if(!style.isBlank())p.put("style",style);else p.remove("style");
        }
        var budget=PlanPreferences.budget(text);var reserve=PlanPreferences.reserve(text);
        if(budget!=null){p.put("budget",budget);p.remove("spendLimit");}
        else if(text.matches("(?s).*(?:按|用|恢复|切回|改回)(?:我的|个人|账本|资料里?的)(?:婚礼|总)?预算.*")){
            p.put("budget",Objects.requireNonNullElse(user.getBudget(),BigDecimal.ZERO));p.remove("spendLimit");
        }
        if(reserve!=null)p.put("reserve",reserve);
        if(text.matches("(?s).*(预算待定|预算未定|还没定预算).*")){p.put("budget","");p.remove("spendLimit");}
        if(text.matches("(?s).*(不用再省|取消省钱目标|恢复原预算|取消限额|用足预算|预算用足).*"))p.remove("spendLimit");
        if(text.matches("(?s).*(不留备用金|不预留|取消备用金).*"))p.put("reserve",0);
        extractAmount(p,text,"ceiling","单项最高价|单项上限|每套不超过|单项不超过");
        String count=extract(text,"(?<!\\d)(\\d{1,4})\\s*(?:人|位|名亲友)");
        int extra=guestRequest?number(ai,"addGuests",0):0;
        if(text.matches("(?s).*(又来|再来|多了|增加|多来|再加).*")) {
            if (text.matches("(?s).*(四位|四个|四人).*")) extra=4;
            else if(!count.isBlank())extra=Integer.parseInt(count);
        }
        if(extra>0 && number(src,"guests",0)>0) p.put("guests",number(src,"guests",0)+extra);
        else if(!count.isBlank())p.put("guests",count);
        if(text.matches("(?s).*(人数待定|人数未定|还没定人数|人数没定).*"))p.remove("guests");
        if(text.matches("(?s).*(城市待定|城市未定|不限城市|不限地区|所有城市|全国范围|城市没定).*"))p.put("city","");
        Matcher day=Pattern.compile("(?<!\\d)(\\d{4})[-年/.](\\d{1,2})[-月/.](\\d{1,2})(?!\\d)").matcher(text);
        if(day.find())p.put("eventDate",String.format(Locale.ROOT,"%s-%02d-%02d",day.group(1),Integer.parseInt(day.group(2)),Integer.parseInt(day.group(3))));
        if(text.contains("婚期待定")||text.contains("婚期未定"))p.put("eventDate","");
        if(text.contains("推迟一周") || text.contains("往后推一周")) {
            LocalDate original=date(string(src,"eventDate"));
            if(original!=null)p.put("eventDate",original.plusWeeks(1).toString());
        }
        if(!text.isBlank()) {
            var categories=categories(text);
            if(categories.size()==1)p.put("category",categories.get(0));
            if(categories.size()>1||text.contains("全部分类")||text.contains("不限分类"))p.remove("category");
        }
        if(!CATEGORIES.contains(string(p,"category")))p.remove("category");
        for(String name:List.of("car","rings","allDay","favorites"))p.put(name,Boolean.TRUE.equals(src.get(name)));
        if(text.contains("收藏"))p.put("favorites",!text.contains("不限收藏"));
        if(text.contains("全天跟妆"))p.put("allDay",true);
        if(text.contains("半日跟妆"))p.put("allDay",false);
        if(text.matches("(?s).*(加上|要有|含|安排)(婚车|礼车).*")||text.matches("(?s).*(婚车|礼车|车队).{0,4}(辆|小时|公里).*"))p.put("car",true);
        if(text.matches("(?s).*(加上|要有|含|安排)(婚戒|对戒).*"))p.put("rings",true);
        // “含婚戒，婚车自备”里，自备只修饰婚车。不能跨标点或另一项服务套用条件。
        if(text.matches("(?s).*((婚车|礼车)[就都已由我方们家人会是\\s]{0,6}(另算|自备|已有|已经有|自己准备)|(不要|不含|去掉|自备|已有)(婚车|礼车)).*"))p.put("car",false);
        if(text.matches("(?s).*((婚戒|对戒)[就都已由我方们家人会是\\s]{0,6}(另算|自备|已有|已经有|自己准备)|(不要|不含|去掉|自备|已有)(婚戒|对戒)).*"))p.put("rings",false);
        if(text.matches("(?s).*(两辆|双车).*"))p.put("cars",2);
        String carText=text.replaceAll("(?:摄影摄像|摄影|摄像|跟拍|拍摄|影像|妆造|跟妆|主持)[^，,。；;\\n]{0,10}?\\d+\\s*小时","");
        for(String[] field:List.of(new String[]{"hours","小时"},new String[]{"km","公里"},new String[]{"cars","辆"})) {
            String n=extract(carText,"(\\d{1,4})\\s*"+field[1]); if(!n.isEmpty())p.put(field[0],n);
        }
        if(!string(p,"eventDate").isBlank())Check.require(date(string(p,"eventDate"))!=null && !date(string(p,"eventDate")).isBefore(today()),"请填写今天或以后的有效婚期");
        for(String k:List.of("budget","reserve","ceiling","spendLimit"))if(!string(p,k).isBlank())Check.money(decimal(string(p,k)),true);
        if(p.containsKey("guests"))Check.require(number(p,"guests",-1)>0 && number(p,"guests",-1)<=5000,"人数请填写 1 至 5000 之间的整数");
        var omit=new JSONArray();
        for(var label:array(src,"omit"))if(label instanceof String name && name.length()<=12 && omit.size()<15)omit.add(name);
        p.put("omit",omit);
        var pinned=new JSONObject();
        if(src.get("pinned") instanceof JSONObject pins)for(String label:pins.keySet())
            if(label.length()<15 && string(pins,label).matches("[0-9]{1,18}:[0-3]") && pinned.size()<16) pinned.put(label,string(pins,label));
        if (text.contains("全天跟妆") || text.contains("半日跟妆"))pinned.remove("新娘妆造");
        p.put("pinned",pinned);
        PlanPreferences.apply(p,src,ai,text);
        return p;
    }
    public JSONObject chat(UserInfo actor,JSONObject data) {
        String q=question(data);
        String action=string(data,"action");
        var prior=data.get("prefs") instanceof JSONObject prefs?prefs:new JSONObject();
        Check.require(Set.of("","plan","offer","search").contains(action),"不支持该操作");
        Check.require(!q.isBlank()||!action.isBlank(),"请输入想了解的问题");
        if(action.isEmpty()){
            // 共享入口没有个人登录凭据，不能开放付费模型。试算和查价按钮仍可用。
            if("体验账号".equals(actor.getAccount()))
                return object("source","login-required","online",false,"text","请登录个人账号使用 AI 对话。共享体验仍可使用试算和查价按钮。");
            var quick=WeddingChat.quick(model,actor,data);
            if(quick!=null)return quick;
            if(WeddingOffers.asksForDeals(WeddingChat.compact(q),data))action="offer";
            else if(q.matches("(?s).*(我的婚期|我的婚礼日期|距.{0,3}婚礼还有|婚礼倒计时).*(哪天|几号|什么时候|多久|几天|多少天|多少日|日期|倒计时).*")){
                LocalDate event=actor.getWeddingDate();
                return ModelAnswer.answer(model,actor,data,event==null?object("婚期","未填写"):
                        object("婚期",event.toString(),"距离婚礼天数",java.time.temporal.ChronoUnit.DAYS.between(today(),event)));
            } else if(q.matches("(?s).*(预算还剩|剩余预算|预算剩余|我还剩多少预算|我的.{0,3}预算是?多少|我的.{0,3}预算还剩多少|预算余额|我已经花了多少).*")){
                var h=home(actor);
                BigDecimal budget=actor.getBudget(),spent=h.getBigDecimal("spent"),unpaid=h.getBigDecimal("unpaid");
                var facts=object("账本已付",spent,"账本未付",unpaid,"已安排（已付加未付）",h.get("arranged"));
                if(budget==null || budget.signum()==0)facts.put("总预算","未设置");
                else {
                    facts.put("总预算",budget);
                    var balance=h.getBigDecimal("balance");
                    facts.put(balance.signum()<0?"超支":"剩余预算",balance.abs());
                }
                return ModelAnswer.answer(model,actor,data,facts);
            } else if(q.matches("(?s).*(总结筹备|筹备进度|账本汇总|还要付多少|我的待办|还有多少项待办|有哪些待办).*"))action="summary";
        }
        boolean explicit=action.isEmpty() && explicitPlan(q);
        boolean fresh=explicit && PlanPreferences.freshPlan(q) && (!string(data,"previous").isEmpty() && !data.getBooleanValue("editingPrefs")
                || q.matches("(?s).*(按我的婚礼资料|全新|重新做|重新写).*"));
        if(fresh)prior=new JSONObject();
        String prompt="可用分类 "+CATEGORIES+"。";
        if(explicit){
            prompt+=" 本次是整场婚礼试算，服务端负责核算，仅为已明确的需求提供建议。";
            var limit=PlanPreferences.budget(q);
            if(limit!=null)prompt+=" 本轮指定的整场上限为"+yuan(limit)+"。";
        }
        if (number(prior,"guests",0)>0) prompt+=" 先前人数："+number(prior,"guests",0);
        if (date(string(prior,"eventDate"))!=null)prompt+=" 上次拟定日期："+string(prior,"eventDate");
        var reply=!action.isEmpty()?null:WeddingChat.ask(model,actor,data,INSTRUCTIONS,prompt);
        // 明确要求整场试算时，业务报价不依赖模型可用性。失败原因仍由系统提示，不生成替代答复。
        if(reply!=null && !reply.online() && !explicit)return ModelAnswer.failure(reply);
        var ai=reply==null||!reply.online()?new JSONObject():reply.fields();
        String intent=action.isEmpty()?intent(q,string(ai,"intent")):action;
        if("unrelated".equals(intent))return WeddingChat.advice(actor,data,reply);
        if(action.isEmpty() && !string(data,"previous").isEmpty() && "advice".equals(intent) && !WeddingChat.consultation(q)
                && WeddingChat.previous(data)==null && !q.matches("(?s).*(每桌|几桌|几张桌|座位|排座|誓词|文案|游戏|天气|雨备).*")
                && q.matches("(?s).*(\\d+\\s*(人|位)|预留|备用金|婚期|含婚车|含婚戒|不带入|不计入|改为|改成|改到|保留|去掉|再来|再加|多了|换成|待定|未定).*"))intent="plan";
        if(intent.equals("advice"))return WeddingChat.advice(actor,data,reply);
        if(intent.equals("summary")){
            var home=home(actor);
            var facts=object("未完成待办数",home.get("pending"));
            if(!q.contains("待办") || q.matches("(?s).*(进度|账本|汇总|付款|预约|总结).*")) {
                facts.put("进行中或已完成预约数",home.get("orders"));
                facts.put("账本已付",home.get("spent"));
                facts.put("账本未付",home.get("unpaid"));
                facts.put("已确认预约待付（与账本可能重叠，不合计）",home.get("ordersDue"));
            }
            var answer=ModelAnswer.answer(model,actor,data,facts);
            if(answer.getBooleanValue("online") && !string(home,"next").isBlank())answer.put("records","下一项待办 · "+home.getString("next"));
            answer.put("home",home);
            return answer;
        }
        var advice=reply==null?null:WeddingChat.editAdvice(reply);
        if(advice!=null && !advice.getBooleanValue("online")){
            if(!explicit)return advice;
            ai=new JSONObject();
        }
        JSONObject p=preferences(actor,prior,ai,q);
        if(intent.equals("plan") && !q.isBlank()) {
            // 婚礼要求中提到“保留摄影”并不意味着下次查询优惠时只看摄影。
            p.remove("category");
            if(CATEGORIES.contains(string(prior,"category")))p.put("category",string(prior,"category"));
        }
        var result="plan".equals(intent)?arrange(actor,fresh?new JSONObject():data,p,q):planner.find(actor,p,intent.equals("offer"));
        result.put("prefs",p);
        if(intent.equals("offer")){
            WeddingOffers.remember(result,string(p,"category"));
            return WeddingChat.explainOffers(model,actor,data,result);
        }
        if(advice!=null)result.putAll(advice);
        return result;
    }
    private JSONObject arrange(UserInfo actor,JSONObject data,JSONObject p,String question) {
        Preview saved=previews.get(string(data,"previous"));
        JSONObject before=saved!=null && saved.owner()==actor.getId() && saved.until().isAfter(Instant.now())
                ?JSON.parseObject(saved.plan()):null;
        String previousTier=string(data,"variant");
        if(!PlanPreferences.TIERS.contains(previousTier) || before!=null && !array(before,"variants").contains(previousTier))
            previousTier=before==null?"essential":string(before,"recommended");
        JSONObject old=before==null?null:before.getJSONObject(previousTier);
        PlanPreferences.keepChoices(p,question,old);
        var saving=PlanPreferences.saving(question);
        if(old!=null && saving!=null && saving.signum()>0)
            p.put("spendLimit",old.getBigDecimal("total").subtract(saving).max(BigDecimal.ZERO));
        var plan=preview(actor,p);
        String tier=plan.getString("recommended");
        var selected=plan.getJSONObject(tier);
        BigDecimal amount=selected.getBigDecimal("total");
        var left=selected.getBigDecimal("remaining");
        boolean missing=plan.getBooleanValue("incomplete");
        String msg=missing?plan.getJSONArray("gaps").getString(0)+"\n已知费用 "+yuan(amount)+"，其他必选项补齐报价后再升级。":
                left!=null&&left.signum()<0?"目前最省的合适组合也需要 "+yuan(amount)+"。":
                left==null?"先按经济版试算，已知费用 "+yuan(amount)+"。告诉我总预算和备用金后，我再搭配升级项目。":
                "建议选"+PlanPreferences.tierName(tier)+"，预计 "+yuan(amount)+"。";
        if(left!=null && (!missing || left.signum()<0))msg+=(plan.getBigDecimal("reserve").signum()>0?"扣除备用金后":"预算内")+(left.signum()<0?"还差 ":"还余 ")+yuan(left.abs())+"。";
        if(selected.getBigDecimal("discount").signum()>0)msg+="已计入可用优惠 "+yuan(selected.getBigDecimal("discount"))+"。";
        if(saving!=null && old==null)msg+=" 暂时找不到可对照的上一版，尚未扣减你想节省的金额。";
        if(!array(p,"priorities").isEmpty())msg+="\n优先考虑"+String.join("、",array(p,"priorities").toJavaList(String.class))+"。";
        if(!array(p,"economize").isEmpty())msg+=String.join("、",array(p,"economize").toJavaList(String.class))+"从简。";
        var highlights=selected.getJSONArray("highlights");
        if(!highlights.isEmpty()){
            var delta=amount.subtract(plan.getJSONObject("essential").getBigDecimal("total"));
            msg+="\n比经济版多 "+yuan(delta)+"，主要变化有";
            for(int i=0;i<Math.min(2,highlights.size());i++)msg+="\n· "+highlights.getString(i);
        }
        if(old!=null){
            var diff=amount.subtract(old.getBigDecimal("total"));
            if(missing || before.getBooleanValue("incomplete"))msg+="\n有必选项目缺少报价，暂时无法准确比较总支出。";
            else {
                msg+="\n相比刚才所选版本，已知费用"+(diff.signum()==0?"不变":(diff.signum()>0?"增加 ":"减少 ")+yuan(diff.abs()))+"。";
                if(saving!=null && diff.add(saving).signum()>0)msg+=" 保留当前要求后，离节省目标还差 "+yuan(diff.add(saving))+"。";
            }
            if(!Objects.equals(before.get("date"),plan.get("date")))msg+=string(plan,"date").isBlank()?" 婚期待定，暂未核档期和优惠。":" 已按新婚期核对档期、优惠和待办日期，原预约未改变。";
        }
        if(number(p,"guests",0)==0)msg+="\n用餐一共多少位，含两位新人吗？我会按实际人数再核对场地和餐食。";
        else if(array(p,"priorities").isEmpty() && !missing)msg+="\n你更看重摄影、花艺还是其他项目？告诉我后可以重新分配预算。";
        return object("text",msg,"plan",plan,"variant",tier);
    }
    public JSONObject preview(UserInfo actor,JSONObject p) {
        var result=planner.generate(actor,p);
        var existing=new HashSet<String>();
        for(var item:agenda.tasks(actor.getId()))existing.add(item.getTitle());
        for(var task:result.getJSONArray("tasks")) {
            JSONObject obj=(JSONObject)task;
            obj.put("exists",existing.contains(obj.getString("title")));
        }
        String key=UUID.randomUUID().toString();
        result.put("key",key);
        synchronized (previews) {
            previews.values().removeIf(it->it.until().isBefore(Instant.now()));
            while(previews.size()>=256) previews.remove(previews.keySet().iterator().next());
            previews.put(key,new Preview(actor.getId(),result.toJSONString(),Instant.now().plusSeconds(7200)));
        }
        return result;
    }
    private JSONObject lookup(UserInfo actor,String key) {
        var record=previews.get(key);
        if(record!=null && actor.getId()==record.owner() && record.until().isAfter(Instant.now()))
            return JSON.parseObject(record.plan());
        return payload(db.item(actor.getId(),key,false),"PLAN");
    }
    public JSONObject restore(UserInfo actor,String key) {
        var previous=payload(db.item(actor.getId(),key,false),"PLAN");
        String variant=string(previous,"variant");
        var preferences=previous.getJSONObject("prefs");
        preferences.put("level",variant);
        var next=preview(actor,preferences);
        var oldTotal=previous.getJSONObject(variant).getBigDecimal("total");
        String changed="";
        if(!next.getJSONArray("variants").contains(variant)){
            variant=next.getString("recommended");
            changed="原档位目前没有独立报价，已显示"+PlanPreferences.tierName(variant)+"。";
        }
        var diff=next.getJSONObject(variant).getBigDecimal("total").subtract(oldTotal);
        return object("text","已按最新目录和档期重新核算。"+changed+"与保存时相比，已知费用"+(diff.signum()==0?"不变":diff.signum()>0?"增加 "+yuan(diff):"减少 "+yuan(diff.abs()))+"。原预约及已保存版本不变。",
                "variant",variant,"plan",next,"prefs",next.get("prefs"));
    }
    @Transactional
    public JSONObject save(UserInfo actor,JSONObject input) {
        long owner=actor.getId(); String id=key(input);
        owners.lockOwner(owner);
        var data=lookup(actor,id);
        String variant=string(input,"variant");
        if(!PlanPreferences.TIERS.contains(variant) || !data.containsKey(variant))variant="essential";
        Check.require(data.get("variants")==null || data.getJSONArray("variants").contains(variant),"该档没有独立报价，请选择当前显示的版本");
        String savedId=UUID.nameUUIDFromBytes((id+"/"+variant).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString();
        var saved=db.item(owner,savedId,true);
        if(saved==null) {
            data.put("variant",variant);
            String title=(string(data,"date").isEmpty()?"待定婚期":string(data,"date"))+" · "+PlanPreferences.tierName(variant)+" · "+
                    yuan(data.getJSONObject(variant).getBigDecimal("total"));
            Check.updated(db.insertItem(row(owner,savedId,"PLAN",title,data)));
        }
        return object("text","方案版本已保存，未提交预约或记账。","saved",savedId,"plans",db.recent(owner,"PLAN"));
    }
    @Transactional
    public JSONObject importTasks(UserInfo actor,JSONObject input) {
        var plan=lookup(actor,key(input));
        var picked=array(input,"selected");
        Check.require(!picked.isEmpty() && picked.size()<=8,"请选择 1 至 8 项待办");
        var source=plan.getJSONArray("tasks");
        var items=new ArrayList<WeddingTask>();
        var used=new HashSet<Integer>();
        for(Object item:picked) {
            Check.require(item instanceof Integer i && i>=0 && i<source.size() && used.add(i),"待办选项无效");
            var record=source.getJSONObject((Integer)item);
            LocalDate date=date(string(record,"date"));
            Check.require(date!=null && !date.isBefore(today()),"请先确认婚期并重新生成计划");
            var task=new WeddingTask(); task.setTitle(record.getString("title"));task.setDueDate(date);
            task.setNotes("婚礼方案 · "+record.getString("who"));items.add(task);
        }
        int added=(Integer)tasks.addChecklist(actor.getId(),items).get("added");
        return object("text","新增 "+added+" 项待办，跳过 "+(items.size()-added)+" 项同名待办，未预约或记账。","added",added);
    }
}
