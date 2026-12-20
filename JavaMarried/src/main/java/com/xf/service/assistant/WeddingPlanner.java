package com.xf.service.assistant;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.xf.entity.*;
import com.xf.mapper.AssistantMapper;
import com.xf.mapper.ExpenseMapper;
import com.xf.service.MerchantService;
import com.xf.service.MarketService;
import com.xf.service.WeddingEstimator;
import com.xf.service.CeremonyService;
import com.xf.util.Check;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.*;
import static com.xf.service.assistant.AssistantData.*;
import static com.xf.service.assistant.PlanOptimizer.*;

/** 价格全程使用服务端目录和十进制金额。模型只提取婚礼偏好，不能自行报出套餐价格。 */
@Service
public class WeddingPlanner {
    private final MerchantService merchants;
    private final AssistantMapper db;
    private final ExpenseMapper expenses;
    private final MarketService market;
    public WeddingPlanner(MerchantService merchants,AssistantMapper db,ExpenseMapper expenses,MarketService market) {
        this.market=market;
        this.merchants=merchants; this.db=db; this.expenses=expenses;
    }
    record Option(Merchant shop,ServicePlan plan,MarketService.Quote offer) {
        int no(){return plan==null?0:plan.getPlanNo();}
        BigDecimal base(){return plan==null?shop.getPrice():plan.getPrice();}
        BigDecimal net(){return offer==null?base():offer.payable();}
        String revision(){return plan==null?Objects.toString(shop.getVersionNo(),""):plan.getRevision();}
        String title(){return plan==null?"单项服务":plan.getTitle();}
        String summary(){return Objects.toString(plan==null?shop.getNotes():plan.getSummary(),"");}
        String detail(){return Objects.toString(plan==null?shop.getNotes():plan.getDetails(),"");}
        String words(){return (shop.getName()+" "+title()+" "+summary()+" "+detail()).replaceAll("\\s+"," ");}
        JSONObject result(String label) {
            var row=offer==null?PromotionService.quote(base(),null):offer.assistantPrice();
            row.putAll(object("label",label,"id",shop.getId(),"name",shop.getName(),"category",shop.getCategory(),
                    "image",shop.getImage(),"planNo",no(),"revision",revision(),"title",title(),"summary",summary(),
                    "detail",detail(),"notice",shop.getPlanNotice(),"favorite",shop.isFavorite()));
            return row;
        }
    }
    List<Option> catalog(long owner,LocalDate event,String category,boolean favorite) {
        MerchantQuery query=new MerchantQuery();
        query.setBookable(true); query.setAvailableOn(event); query.setFavorite(favorite);
        if (!category.isBlank()) query.setCategory(category);
        var rates=event==null?null:market.rates(owner,event);
        var catalog=new ArrayList<Option>();
        for (Merchant m:merchants.getAll(owner,query)) {
            if (m.getPlans().isEmpty()) catalog.add(new Option(m,null,rates==null?null:market.calculate(rates,m,null,event)));
            for (ServicePlan s:m.getPlans())
                catalog.add(new Option(m,s,rates==null?null:market.calculate(rates,m,s,event)));
        }
        catalog.sort(Comparator.comparing(Option::net).thenComparing(o->o.shop.getId()));
        return catalog;
    }
    static int units(String text,String unit) {
        var match=Pattern.compile("(\\d{1,4})\\s*(?:"+unit+")").matcher(text);
        return match.find()?Integer.parseInt(match.group(1)):0;
    }
    private static boolean capacity(String text,int people) {
        if(people<=0)return true;
        return WeddingEstimator.capacity(text)>=people;
    }
    private static boolean suits(String label,Option o,int guests,String style,boolean allDay,JSONObject prefs) {
        String text=o.words();
        String category=o.shop.getCategory();
        if(o.net().signum()<=0)return false;
        if(("婚纱礼服".equals(category)||"珠宝首饰".equals(category)) && !string(prefs,"eventDate").isEmpty()){
            int weeks=units(o.summary(),"周");
            if(weeks>0 && today().plusWeeks(weeks).isAfter(date(string(prefs,"eventDate"))))return false;
        }
        return switch(label) {
            case "场地与餐饮" -> {
                if(!category.equals("婚礼场地") || !capacity(o.summary(),guests)) yield false;
                if(style.contains("茶园") && !text.matches(".*(茶园|茶山).*")) yield false;
                if(style.contains("草坪") && !text.contains("草坪")) yield false;
                if(style.contains("湖畔") && !text.matches(".*(湖畔|湖景|水榭|临水).*")) yield false;
                String meals=o.summary()+" "+o.detail();
                if(meals.matches(".*((?:不含|不提供|不包含).{0,4}(?:餐|宴)|(?:餐饮|正餐|午宴|晚宴)(?:另计|另订|另收费)).*")) yield false;
                if(style.contains("晚宴")) yield meals.matches(".*(晚宴|晚餐|正餐|宴席|晚饭).*");
                if(style.contains("午宴") || style.contains("茶园")) yield meals.matches(".*(午宴|午餐|午饭).*");
                yield meals.matches(".*(午宴|宴席|午餐|正餐|晚宴|晚餐|围餐|桌餐|用餐).*");
            }
            case "摄影摄像" -> category.equals("摄影摄像") && PlanPreferences.meetsPhotoRequirements(prefs,text)
                    && text.matches(".*(照片|精修|摄影师|双摄影).*")
                    && text.matches(".*(摄像|视频|短片|电影).*") && !text.matches(".*(仅摄影|不含摄像|不含视频|旅拍|领证照).*");
            case "新娘妆造" -> category.equals("化妆造型") && (allDay?text.matches(".*(全日跟妆|全天跟妆|全天补妆|全程补妆).*"):
                    text.matches(".*(半日新娘妆|新娘跟妆|全日跟妆|全天跟妆|新娘四次妆发|新娘四套妆发|晨妆和仪式妆).*"));
            case "新娘礼服" -> category.equals("婚纱礼服") && text.matches(".*(主纱|出门纱|婚纱租赁|婚纱.*量体定制).*");
            case "新郎礼服" -> category.equals("婚纱礼服") && text.matches(".*(西服|西装|男士礼服).*");
            case "仪式主持" -> category.equals("主持演艺") && text.matches(".*(主持|串词|司仪|开场白).*")
                    && (!style.contains("双语") || text.matches(".*(双语|中英|英文主持).*"))
                    && (!style.contains("午宴") || !(o.title()+o.summary()).contains("晚宴"));
            case "随身花艺" -> category.equals("花艺布置") && text.contains("手捧") && text.contains("胸花");
            case "现场花艺" -> category.equals("花艺布置") && text.matches(".*(桌花|主桌|布置|仪式区|迎宾|主舞台|花径|花岛|花云|长桌|花景).*")
                    && !text.matches(".*(随身花|手捧|主捧|胸花).*")
                    && (guests==0 || units(o.summary(),"席")==0 || units(o.summary(),"席")>=guests);
            case "婚车" -> category.equals("婚车租赁") && text.matches(".*(迎亲|婚车|接亲|迎送|主车|礼车).*") && !text.contains("定点")
                    && (number(prefs,"cars",0)==0 || units(o.summary(),"辆")==number(prefs,"cars",0))
                    && units(o.summary(),"小时")>=number(prefs,"hours",0) && units(o.summary(),"公里")>=number(prefs,"km",0);
            case "婚戒" -> category.equals("珠宝首饰") && text.matches(".*(对戒|双戒|一对).*") && !text.contains("手作课");
            case "甜品" -> category.equals("婚礼甜品") && text.matches(".*(果挞|甜品|甜点|蛋糕|茶歇|泡芙).*")
                    && !text.matches(".*(回礼|礼盒|伴手礼).*") && units(o.summary(),"枚|份|人|颗")>=Math.max(1,guests);
            case "回礼" -> text.matches(".*(巧克力|伴手礼|回礼).*") && units(o.summary(),"盒|份|人")>=Math.max(1,guests);
            default -> false;
        };
    }
    private static List<JSONObject> schedule(LocalDate date) {
        String[] titles={"核对场地、人数、雨备和商家档期","确定菜单、音响、接驳及追加费用","试衣试妆，确认拍摄与交付范围",
                "收齐出席回执，排座次与亲友分工","确认流程、取礼服并逐家核实到场时间","婚礼当天统筹与费用核对","归还租借物品，核对押金和尾款","跟进影像交付与备份"};
        int[] offsets={-120,-90,-60,-14,-1,0,1,30};
        var tasks=new ArrayList<JSONObject>();
        for(int i=0;i<titles.length;i++) {
            LocalDate d=date==null?null:date.plusDays(offsets[i]);
            if(d!=null && d.isBefore(today())) d=today();
            tasks.add(object("title",titles[i],"date",d==null?null:d.toString(),"offset",offsets[i],
                    "who",i==3 || i==4 || i==5?"新人和亲友":"新人"));
        }
        return tasks;
    }
    private static List<JSONObject> timeline(boolean evening,boolean allDay) {
        return CeremonyService.assistantSchedule(evening,allDay).stream().map(step->{
            var start=java.time.LocalTime.ofSecondOfDay(step.startMin()*60L);
            return object("time",start+" – "+start.plusMinutes(step.durationMin()),
                    "who",step.leadName(),"text",step.backup());
        }).toList();
    }
    private static String bookedService(Booking order){
        String detail=String.join(" ",Objects.toString(order.getMerchantName(),""),Objects.toString(order.getPlanTitle(),""),
                Objects.toString(order.getPlanSummary(),""),Objects.toString(order.getPlanDetails(),""));
        boolean gifts=detail.matches(".*(巧克力|伴手礼|回礼|喜糖).*");
        return switch(order.getCategory()){
            case "婚礼场地"->"场地与餐饮";
            case "化妆造型"->"新娘妆造";
            case "婚纱礼服"->detail.matches(".*(男士|西装|西服|新郎).*")?"新郎礼服":"新娘礼服";
            case "主持演艺"->"仪式主持";
            case "花艺布置"->detail.matches(".*(手捧|胸花|随身花).*")?"随身花艺":"现场花艺";
            case "婚车租赁"->"婚车";
            case "珠宝首饰"->"婚戒";
            case "婚礼甜品"->gifts?"回礼":"甜品";
            case "其他"->gifts?"回礼":"其他";
            default->order.getCategory();
        };
    }
    // 只比较影响试算的个人记录。即使总额不变，更换关联商家、婚期或订单状态也需要重算。
    static String projectRevision(UserInfo actor,List<Expense> bills,List<Booking> orders) {
        var rows=new ArrayList<String>();
        for(var b:bills)rows.add("e/"+b.getId()+"/"+b.getMerchantId()+"/"+b.getAmount()+"/"+b.getStatus()+"/"+b.getTitle());
        for(var b:orders)rows.add("o/"+b.getId()+"/"+b.getMerchantId()+"/"+b.getEventDate()+"/"+b.getPrice()+"/"+b.getReceived()+"/"+b.getStatus());
        Collections.sort(rows);
        return digest(actor.getCity()+"/"+actor.getWeddingDate()+"/"+actor.getBudget()+"/"+rows);
    }
    public JSONObject generate(UserInfo actor,JSONObject prefs) {
        LocalDate event=date(string(prefs,"eventDate"));
        int guests=number(prefs,"guests",0);
        String style=string(prefs,"style"),city=string(prefs,"city").replaceFirst("市$","");
        boolean allDay=prefs.getBooleanValue("allDay");
        BigDecimal budget=Objects.requireNonNullElse(decimal(string(prefs,"budget")),BigDecimal.ZERO);
        BigDecimal reserve=Objects.requireNonNullElse(decimal(string(prefs,"reserve")),BigDecimal.ZERO);
        Check.require(guests<=5000 && (event==null || !event.isBefore(today()) && event.getYear()<=9998),"请选择有效的人数和未来婚期");
        var catalog=catalog(actor.getId(),event,"",false);
        var notes=new LinkedHashSet<String>();
        if (guests==0)notes.add("人数未定，请确认是否包含两位新人，场地容量与餐食待核。");
        if (event==null)notes.add("未指定婚期，暂未核档期和活动。补充婚期后才能导入日程。");
        if (budget.signum()==0)notes.add("预算未定，先列已知报价。可以继续告诉我总预算和备用金。");
        if (city.isEmpty())notes.add("尚未指定城市，以下服务的跨城交通和配送范围需核对。");
        var personalOrders=db.personalOrders(actor.getId());
        List<Booking> confirmed=personalOrders.stream().filter(b->"已确认".equals(b.getStatus())).toList();
        List<Booking> orders=confirmed.stream().filter(b->event!=null && event.equals(b.getEventDate())).toList();
        if(confirmed.size()>orders.size())notes.add("其他日期已有确认的预约，本次试算未改动或计入这些订单。改期请另行与商户核对。");
        Set<Long> used=new HashSet<>();
        Set<String> covered=new HashSet<>();
        List<JSONObject> locked=new ArrayList<>();
        for(Booking order:orders) {
            used.add(order.getMerchantId());
            String label=bookedService(order);
            covered.add(label);
            if("随身花艺".equals(label) && (order.getPlanSummary()+" "+order.getPlanDetails()).matches(".*(舞台|迎宾|仪式区|花径|桌花|花岛).*"))
                covered.add("现场花艺");
            locked.add(object("label",label,"id",order.getMerchantId(),"name",order.getMerchantName(),
                    "title",Objects.toString(order.getPlanTitle(),"已确认预约 #"+order.getId()),"summary",order.getPlanSummary(),
                    "price",order.getPrice(),"locked",true,"received",order.getReceived()));
            if("场地与餐饮".equals(label) && guests>0 && WeddingEstimator.capacity(order.getPlanSummary())<guests)
                notes.add("已确认的场地需重新核实 "+guests+" 人的餐食和席位，未改动原预约或另配场地。");
        }
        var labels=new ArrayList<>(List.of("场地与餐饮","摄影摄像","新娘妆造","新娘礼服","新郎礼服","仪式主持","随身花艺","现场花艺"));
        if (prefs.getBooleanValue("car"))labels.add("婚车");
        if (prefs.getBooleanValue("rings"))labels.add("婚戒");
        labels.add("甜品"); labels.add("回礼");
        Set<String> omit=new HashSet<>(array(prefs,"omit").toJavaList(String.class));
        var pinned=prefs.getJSONObject("pinned");
        var slots=new ArrayList<Slot>();
        for(String label:labels) {
            if(omit.contains(label)||covered.contains(label))continue;
            String lock=string(pinned,label);
            boolean optional=Set.of("甜品","回礼","现场花艺").contains(label) && lock.isEmpty() && !array(prefs,"required").contains(label);
            var candidates=catalog.stream().filter(o->!used.contains(o.shop().getId()))
                    .filter(o->city.isBlank() || (o.shop.getAddress()+" "+o.shop.getName()).contains(city))
                    .filter(o->suits(label,o,guests,style,allDay,prefs)).toList();
            slots.add(new Slot(label,candidates,optional,lock));
        }
        notes.add("核对扩声及音响师、接驳座位、配送和超时费。未报价项不计入已知金额。");
        notes.add("时间表按建议时段编排，以商户约定为准。可退押金单列，不计入消费。");
        if (!prefs.getBooleanValue("car") || !prefs.getBooleanValue("rings"))notes.add("未选的婚车、婚戒和亲友统筹费用未计入。需要时可补选。");
        boolean includeLedger=!Boolean.FALSE.equals(prefs.get("includeLedger"));
        var ledger=expenses.getAll(actor.getId(),null);
        List<Expense> bills=includeLedger?ledger:List.of();
        if(!includeLedger)notes.add("本次试算不带入个人账本。已确认的同日订单仍按平台实收核算。");
        // 预算页的“已安排”包含已付和未付。同商家已安排的金额可抵本次新增预算，只有已支付的金额可抵应付款。
        var credits=new HashMap<Long,BigDecimal>();
        for(var bill:bills)if(bill.getMerchantId()!=null && !bill.getTitle().contains("押金"))
            credits.merge(bill.getMerchantId(),bill.getAmount(),BigDecimal::add);
        var fixed=sum(locked,bills,budget,reserve,notes).getBigDecimal("committed");
        var spendLimit=decimal(string(prefs,"spendLimit"));
        var limit=budget.signum()>0?budget.subtract(reserve):null;
        if(spendLimit!=null && limit!=null)limit=limit.min(spendLimit);
        var allowance=limit==null?null:limit.subtract(fixed);
        var choice=choose(slots,prefs,credits,allowance);
        var gaps=new JSONArray();
        for(var slot:slots)if(!slot.optional() && choice.economy().items().stream().noneMatch(c->c.slot()==slot)){
            var limits=prefs.getJSONObject("limits");
            var cap=decimal(string(limits,slot.label()));
            if(cap==null)cap=decimal(string(limits,PlanPreferences.group(slot.label())));
            gaps.add(slot.label()+" · "+(!slot.pin().isEmpty()?"原选项已不适用，请解除固定后重选。":
                    cap!=null?"单项上限 "+yuan(cap)+"内暂无匹配组合，请核实报价或调整上限。":
                    slot.label().equals("场地与餐饮")?"未找到明确覆盖人数和餐食的场地，需询问加席或改选。":"未找到符合条件的服务，需要另询。"));
        }
        for(Object reason:gaps)notes.add(reason.toString());
        if(choice.incomplete())notes.add("必选项目还缺报价，先保留余款，不自动升级其他项目。");
        if(allowance!=null && choice.economy().cost().compareTo(allowance)>0)
            notes.add("已知费用至少超出"+(spendLimit!=null && limit.equals(spendLimit)?"节省目标":"可用预算")+" "+yuan(choice.economy().cost().subtract(allowance))+"，请调整条件或先核对已有支出。");
        var pricing=new Pricing(locked,bills,budget,reserve,allowance,credits,prefs.getJSONObject("limits"));
        var base=tier(choice.economy(),choice.economy(),pricing);
        var quality=tier(choice.quality(),choice.economy(),pricing);
        var premium=tier(choice.premium(),choice.economy(),pricing);
        for(var cost:List.of(base,quality,premium)){
            var remarks=cost.getJSONArray("notes");
            remarks.removeIf(notes::contains);
            boolean fullDay=allDay;
            var upgraded=new HashSet<String>();
            var included=new HashSet<String>();
            BigDecimal discount=BigDecimal.ZERO;
            for(Object value:cost.getJSONArray("items"))if(value instanceof JSONObject item){
                var label=string(item,"label");
                if("新娘妆造".equals(label) && units(string(item,"summary"),"小时")>=8)fullDay=true;
                String group=PlanPreferences.group(label);
                included.add(group);
                if(item.containsKey("delta") || item.getBooleanValue("pinned"))upgraded.add(group);
                if(item.getBigDecimal("discount")!=null)discount=discount.add(item.getBigDecimal("discount"));
            }
            cost.put("discount",discount);
            if(cost!=base && !choice.incomplete())for(Object focus:array(prefs,"priorities")){
                if(upgraded.contains(focus))continue;
                if(included.contains(focus))remarks.add(focus+" · 本档沿用经济版套餐，当前条件下未追加升级。");
                else remarks.add(focus+" · 未另加套餐，请核对已订、自备项目或调整条件。");
            }
            cost.put("allDay",fullDay);
            cost.put("timeline",timeline(style.contains("晚宴"),fullDay));
        }
        var visible=new ArrayList<>(List.of("essential"));
        if(choice.quality()!=choice.economy())visible.add("quality");
        if(choice.premium()!=choice.quality())visible.add("complete");
        String requested=string(prefs,"level");
        String suggested=spendLimit==null && visible.contains("quality")?"quality":visible.get(visible.size()-1);
        if(visible.contains(requested))suggested=requested;
        else if("complete".equals(requested))suggested=visible.get(visible.size()-1);
        else if("quality".equals(requested) && choice.quality()==choice.economy())suggested="essential";
        if(visible.size()==1 && allowance!=null && !choice.incomplete() && choice.economy().cost().compareTo(allowance)<=0)
            notes.add("当前可用预算和条件下，没有能增加服务内容的其他组合。");
        var suggestedCost=switch(suggested){case "quality"->quality;case "complete"->premium;default->base;};
        return object("prefs",prefs,"date",event==null?"":event.toString(),"guests",guests,"style",style,
                "projectRevision",projectRevision(actor,ledger,personalOrders),
                "profileBudget",actor.getBudget(),"profileCity",actor.getCity(),"profileDate",actor.getWeddingDate(),
                "reserve",reserve,"budget",budget,"essential",base,"quality",quality,"complete",premium,
                "variants",new JSONArray(visible),"recommended",suggested,"incomplete",choice.incomplete(),"gaps",gaps,"warnings",new ArrayList<>(notes),
                "tasks",schedule(event),"timeline",suggestedCost.get("timeline"));
    }
    private record Pricing(List<JSONObject> locked,List<Expense> bills,BigDecimal budget,BigDecimal reserve,
                           BigDecimal allowance,Map<Long,BigDecimal> credits,JSONObject limits){
        boolean canReplace(Candidate selected,Option alternative,Bundle bundle){
            var label=selected.slot().label();
            var cap=decimal(string(limits,label));
            if(cap!=null && alternative.net().compareTo(cap)>0)return false;
            var group=PlanPreferences.group(label);
            var shared=decimal(string(limits,group));
            if(shared!=null){
                var combined=alternative.net();
                for(var item:bundle.items())if(item!=selected && PlanPreferences.group(item.slot().label()).equals(group))
                    combined=combined.add(item.option().net());
                if(combined.compareTo(shared)>0)return false;
            }
            var spend=alternative.net().subtract(credits.getOrDefault(alternative.shop().getId(),BigDecimal.ZERO)).max(BigDecimal.ZERO);
            return allowance==null || spend.compareTo(selected.spend())<=0
                    || bundle.cost().subtract(selected.spend()).add(spend).compareTo(allowance)<=0;
        }
    }
    private static JSONObject tier(Bundle bundle,Bundle baseline,Pricing pricing) {
        var items=new ArrayList<JSONObject>();
        for(var row:pricing.locked())items.add(new JSONObject(row));
        var used=new HashSet<Long>();
        for(var pick:bundle.items())used.add(pick.option().shop().getId());
        record Highlight(boolean priority,BigDecimal extra,String text){}
        var highlights=new ArrayList<Highlight>();
        for(var pick:bundle.items()){
            var o=pick.option();
            var slot=pick.slot();
            var row=o.result(slot.label());
            var original=baseline.items().stream().filter(old->old.slot()==slot).findFirst().orElse(null);
            boolean changed=original==null || !ref(original.option()).equals(ref(o));
            var extra=o.net().subtract(original==null?BigDecimal.ZERO:original.option().net());
            String benefits=String.join("、",pick.evidence().stream().limit(3).toList());
            if(benefits.isBlank())benefits=o.summary().isBlank()?o.title():o.summary();
            if(pick.priority())row.put("priority",true);
            if(!slot.pin().isBlank())row.put("pinned",true);
            row.put("why",(!slot.pin().isBlank()?"按你的选择保留":pick.priority()?"按你的偏好优先匹配":
                    changed?"增加服务内容":"符合当前条件")+" · "+benefits);
            if(changed){
                row.put("delta",extra);
                row.put("from",original==null?"":original.option().title());
                String detail=slot.label()+" · "+o.title()+"（"+(extra.signum()>0?"+":"")+yuan(extra)+"），"+benefits;
                highlights.add(new Highlight(pick.priority(),extra,detail));
            }
            row.put("alternatives",slot.options().stream().filter(a->a!=o &&
                    (Objects.equals(o.shop().getId(),a.shop().getId()) || !used.contains(a.shop().getId())))
                    .filter(a->pricing.canReplace(pick,a,bundle))
                    .limit(5).map(a->a.result(slot.label())).toList());
            items.add(row);
        }
        var notes=new LinkedHashSet<String>();
        var result=sum(items,pricing.bills(),pricing.budget(),pricing.reserve(),notes);
        result.put("notes",new JSONArray(notes));
        highlights.sort(Comparator.comparing(Highlight::priority).thenComparing(Highlight::extra).reversed());
        result.put("highlights",new JSONArray(highlights.stream().map(Highlight::text).toList()));
        return result;
    }
    private static JSONObject sum(List<JSONObject> items,List<Expense> bills,BigDecimal budget,BigDecimal reserve,Set<String> notes) {
        BigDecimal total=BigDecimal.ZERO,paid=BigDecimal.ZERO,held=BigDecimal.ZERO,other=BigDecimal.ZERO;
        BigDecimal otherUnpaid=BigDecimal.ZERO,unmatched=BigDecimal.ZERO;
        var linked=new HashSet<Long>();
        for(var item:items) {
            long id=item.getLongValue("id"); linked.add(id);
            BigDecimal price=item.getBigDecimal("price");
            total=total.add(price);
            BigDecimal recorded=BigDecimal.ZERO,planned=BigDecimal.ZERO;
            for(var bill:bills)if(Objects.equals(bill.getMerchantId(),id) && !bill.getTitle().contains("押金")){
                if("已支付".equals(bill.getStatus()))recorded=recorded.add(bill.getAmount());
                else planned=planned.add(bill.getAmount());
            }
            BigDecimal receipt=Optional.ofNullable(item.getBigDecimal("received")).orElse(BigDecimal.ZERO);
            BigDecimal known=recorded.max(receipt).min(price);
            paid=paid.add(known);
            // 换成更便宜的套餐时，不得把账本上已经多付的钱当作可用预算。
            other=other.add(recorded.subtract(price).max(BigDecimal.ZERO));
            // 先抵已付，再抵同商家未付。超出报价的账本金额仍占用预算。
            otherUnpaid=otherUnpaid.add(planned.subtract(price.subtract(recorded).max(BigDecimal.ZERO)).max(BigDecimal.ZERO));
            item.put("paid",known); item.put("due",price.subtract(known));
            if(recorded.signum()>0) notes.add(item.getString("name")+" · 同一商家账本已付 "+yuan(recorded)+"，请确认属于本次套餐。与平台实收取较大值估算，不重复相加。");
            if(planned.signum()>0)notes.add(item.getString("name")+" · 同一商家账本未付 "+yuan(planned)+"，与套餐重叠的金额只算一次，未抵扣应付款。");
        }
        for(var b:bills) {
            if (b.getTitle().contains("押金")) {
                held=held.add(b.getAmount());
                continue;
            }
            if (linked.contains(b.getMerchantId())) continue;
            if ("已支付".equals(b.getStatus())) {
                if (b.getMerchantId()==null && b.getTitle().matches(".*(定金|订金|首款|尾款).*")) {
                    unmatched=unmatched.add(b.getAmount());
                    notes.add("有 "+yuan(b.getAmount())+" 付款尚未关联商家，暂占预算，核对后再合并到套餐。");continue;
                }
                other=other.add(b.getAmount());
            }else otherUnpaid=otherUnpaid.add(b.getAmount());
        }
        BigDecimal projected=total.add(other).add(otherUnpaid);
        BigDecimal committed=projected.add(held).add(unmatched);
        return object("items",items,"subtotal",total,"total",projected,"paid",paid,"due",total.subtract(paid),"other",other,
                "otherUnpaid",otherUnpaid,"unmatched",unmatched,"committed",committed,
                "held",held,"remaining",budget.signum()>0?budget.subtract(committed).subtract(reserve):null);
    }
    public static JSONObject comparison(Option option) {
        return option.result(option.shop().getCategory());
    }
    public JSONObject find(UserInfo actor,JSONObject prefs,boolean offersOnly) {
        LocalDate day=date(string(prefs,"eventDate"));
        String category=string(prefs,"category");
        if(!CATEGORIES.contains(category)) category="";
        var list=catalog(actor.getId(),day,category,prefs.getBooleanValue("favorites"));
        int cars=number(prefs,"cars",0),hours=number(prefs,"hours",0),km=number(prefs,"km",0);
        BigDecimal max=decimal(string(prefs,"ceiling"));
        String city=string(prefs,"city").replaceFirst("市$","");
        List<JSONObject> found=new ArrayList<>(),future=new ArrayList<>(),ordinary=new ArrayList<>();
        var promos=offersOnly?market.recentOffers(actor):List.<Map<String,Object>>of();
        var pendingOffers=new HashSet<Object>();
        for(Option option:list) {
            if (!city.isBlank() && !(option.shop().getName()+" "+option.shop().getAddress()).contains(city))continue;
            if ("婚车租赁".equals(category) && (cars>0 && units(option.summary(),"辆")!=cars || hours>0 && units(option.summary(),"小时")<hours
                    || km>0 && units(option.summary(),"公里")<km))continue;
            if(max!=null && option.net().compareTo(max)>0)continue;
            boolean eligible=option.offer()!=null && option.offer().discount().signum()>0;
            if(eligible || !offersOnly) found.add(comparison(option));
            if(offersOnly && !eligible) {
                if(ordinary.size()<8)ordinary.add(comparison(option));
                for(var promo:promos) if(WeddingOffers.applies(promo,option) && WeddingOffers.usable(promo,null)
                        && pendingOffers.add(promo.get("id"))) {
                    boolean upcoming=((LocalDate)promo.get("startsOn")).isAfter(today());
                    String reason=day!=null && !WeddingOffers.usable(promo,day)?"该婚期不适用":
                            upcoming?"即将开始":day==null?"待确认婚期":"暂不适用";
                    var row=comparison(option);
                    row.put("rule",promo.get("title")+" · "+WeddingOffers.terms(promo));row.put("reason",reason);future.add(row);
                }
            }
        }
        String message;
        if (offersOnly && found.isEmpty()) {
            String scope=city+category+(prefs.getBooleanValue("favorites")?"收藏服务":"");
            message=(scope.isBlank()?"":scope+" · ")+(day==null?"当前筛选条件下没有查到近期优惠。":day+" 没有查到符合当前条件的可用优惠。");
            if(!future.isEmpty()){
                var first=future.get(0);
                if(day==null)message="按当前条件查到 "+future.size()+" 项近期活动。";
                message+="\n"+first.get("name")+" · "+first.get("title")+"（"+first.get("reason")+"）"+first.get("rule");
                message+=day==null?"\n告诉我婚期后可以核对档期和到手价，当前先列原价。":"\n这些活动未计入报价。";
            } else if(!ordinary.isEmpty()){
                message+=" 以下是普通报价，未计优惠。";
                return object("text",message,"options",ordinary,"ordinary",true,"prefs",prefs);
            } else {
                message+=" 可以放宽城市、分类或单项价格上限再查。";
            }
        } else message=found.isEmpty()?"没有符合条件且开放预约的套餐。可以放宽人数、价格或地区要求。":
                "找到 "+found.size()+" 套"+(offersOnly?"有效优惠":"可选服务")+"，按应付金额从低到高列出"+(found.size()>8?"前 8 套":"")+"。"+(day==null?"尚未核对档期。":"服务日 "+day+"，档期以审核为准。");
        if(offersOnly && !found.isEmpty()) {
            var first=found.get(0);
            message+="\n其中「"+first.get("name")+" · "+first.get("title")+"」减 "+yuan(first.getBigDecimal("discount"))+
                    "，优惠后 "+yuan(first.getBigDecimal("price"))+"。";
        }
        return object("text",message,"options",found.stream().limit(8).toList(),"upcoming",future.stream().limit(6).toList(),"prefs",prefs);
    }
}
