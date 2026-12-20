package com.xf.service.assistant;

import com.alibaba.fastjson2.JSONObject;
import com.xf.entity.UserInfo;
import com.xf.service.MarketService;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import java.util.regex.Pattern;

import static com.xf.service.WeddingStore.flag;
import static com.xf.service.WeddingStore.num;
import static com.xf.service.assistant.AssistantData.*;

/** 聊天中的活动查询只读已发布的数据。具体到某个客户的报价仍由 WeddingPlanner 按套餐核算。 */
@Service
public class WeddingOffers {
    private final MarketService market;
    public WeddingOffers(MarketService market) { this.market=market; }

    private static final Pattern DEAL=Pattern.compile("优惠|立减|折扣|打折|促销|特价|满减|减免|福利|打几折|有折吗|便宜多少|省多少");
    private static final Pattern ACTIVITY=Pattern.compile("(?:(?:近期|最近|当前|现在|今天|这几天|近几天|本周|本店|平台|这周|限时|促销|优惠|店铺|商家|上架|下单|套餐|折扣).{0,10}|^(?:查一下|查查|看看|有|有没有|有哪些|有什么)?)活动");
    private static final Pattern EXPLAIN=Pattern.compile("怎么|如何|怎样|叠加|同时用|一起用|能用几个|为什么|为何|规则是什么|区别|注意什么|建议|策划|设计|想做|文案|推广|宣传|创建|设置|发布|开启|关闭|取消|结束活动|参加活动|办活动|小游戏|互动|游戏|抽奖|流程|节目|搭配|重新规划|整套|全套|(?:生成|重算|调整|修改).{0,12}方案");
    private static final Pattern DATE=Pattern.compile("(?<!\\d)(\\d{4})[-年/.](\\d{1,2})[-月/.](\\d{1,2})(?!\\d)");

    static boolean asksForDeals(String q,JSONObject data) {
        if (EXPLAIN.matcher(q.replace("婚礼策划","")).find() || WeddingChat.has(q,"活动创意|活动点子|暖场|玩法|破冰|活跃气氛")) return false;
        if (DEAL.matcher(q).find() || ACTIVITY.matcher(q).find()) return true;
        if(!followsOffer(data) || q.length()>40 || WeddingChat.consultation(q))return false;
        if(DATE.matcher(q).find() || q.matches(".*(截止|到期|什么时候结束|什么时候开始|能用|不限分类|全部分类|不限城市|不限地区).*"))return true;
        return !CustomerAssistant.categories(q).isEmpty() && q.matches("(?:那|看看|换成|换|再看|只看|还有|查一下|想看|如果是)?.{1,12}(?:呢|有哪些|有吗|多少钱|也查一下|的)?[?？。!！]*");
    }
    static boolean followsOffer(JSONObject data) {
        return data!=null && data.get("topic") instanceof JSONObject t && "offer".equals(t.get("kind"));
    }
    static JSONObject remember(JSONObject result,String category) {
        result.put("topic",object("kind","offer","category",category));
        return result;
    }

    static boolean usable(Map<String,Object> row,LocalDate day) {
        var start=(LocalDate)row.get("startsOn");
        LocalDate earliest=(start.isAfter(today())?start:today()).plusDays(num(row,"minDays"));
        LocalDate from=(LocalDate)row.get("serviceFrom"), to=(LocalDate)row.get("serviceTo");
        if (earliest.isBefore(from)) earliest=from;
        var excluded=Arrays.asList(Objects.toString(row.get("excluded"),"").split(","));
        if(day!=null)return !day.isBefore(earliest) && !day.isAfter(to) && !excluded.contains(day.toString());
        while (!earliest.isAfter(to) && excluded.contains(earliest.toString())) earliest=earliest.plusDays(1);
        return !earliest.isAfter(to);
    }
    static String benefit(Map<String,Object> row) {
        BigDecimal threshold=(BigDecimal)row.get("thresholdFee");
        BigDecimal amount=(BigDecimal)row.get("benefit");
        String how=threshold!=null && threshold.signum()>0?"满 "+yuan(threshold)+" 减 ":"立减 ";
        return how+("PERCENT".equals(row.get("modeCode"))?amount.stripTrailingZeros().toPlainString()+"%":yuan(amount));
    }
    static String terms(Map<String,Object> row) {
        String excluded=Objects.toString(row.get("excluded"),"");
        return benefit(row)+"，"+row.get("startsOn")+" 至 "+row.get("endsOn")+" 下单，"+
                row.get("serviceFrom")+" 至 "+row.get("serviceTo")+" 服务"+
                (flag(row.get("firstOnly"))?"，仅限首次预约该服务":"")+
                (num(row,"minDays")>0?"，至少提前 "+row.get("minDays")+" 天":"")+
                (excluded.isBlank()?"":"，排除 "+excluded)+"。";
    }
    static boolean applies(Map<String,Object> row,WeddingPlanner.Option option) {
        if(num(row,"merchantId")!=option.shop().getId())return false;
        long plan=num(row,"planNo");
        if(plan!=0 && plan!=option.no())return false;
        if(row.get("thresholdFee") instanceof BigDecimal threshold && option.base().compareTo(threshold)<0)return false;
        return !"REDUCE".equals(row.get("modeCode")) || option.base().compareTo((BigDecimal)row.get("benefit"))>0;
    }

    /** 管理端看全平台，商户端的查询在 SQL 中已限定店主。跟进问题只能缩小查询范围。 */
    public JSONObject overview(UserInfo actor,JSONObject data) {
        String q=WeddingChat.compact(question(data));
        var categories=CustomerAssistant.categories(q);
        if(categories.isEmpty() && followsOffer(data) && !q.matches(".*(全部|所有|不限|全平台).*")){
            String last=string(data.getJSONObject("topic"),"category");
            if(CATEGORIES.contains(last))categories=List.of(last);
        }
        String category=categories.size()==1?categories.get(0):"";
        String scope=(actor.isMerchant()?"本店":"全平台")+String.join("、",categories);
        var date=DATE.matcher(q);
        LocalDate day=null;
        if(date.find()) {
            day=AssistantData.date(String.format(Locale.ROOT,"%s-%02d-%02d",date.group(1),Integer.parseInt(date.group(2)),Integer.parseInt(date.group(3))));
            if(day==null || day.isBefore(today()))return object("text","请给出今天或以后的有效婚期，我可以按服务日期筛选优惠。");
            scope+="（婚期 "+day+"）";
        }
        List<Map<String,Object>> current=new ArrayList<>(),soon=new ArrayList<>();
        for(var row:market.recentOffers(actor)){
            if(!categories.isEmpty() && !categories.contains(row.get("category")) || !usable(row,day)) continue;
            (((LocalDate)row.get("startsOn")).isAfter(today())?soon:current).add(row);
        }
        soon.sort(Comparator.comparing(row->(LocalDate)row.get("startsOn")));
        if(current.isEmpty() && soon.isEmpty()) {
            return remember(object("text",scope+"目前没有"+(day==null?"":"符合这个婚期的")+"公开优惠，未来 7 天也没有即将开始的活动。","activeCount",0,"upcomingCount",0),category);
        }
        StringBuilder answer=new StringBuilder(scope).append(current.isEmpty()?"今天还没有可下单的优惠":"目前有 "+current.size()+" 项优惠");
        if(!soon.isEmpty())answer.append(current.isEmpty()?"，未来 7 天有 ":"，未来 7 天另有 ").append(soon.size()).append(" 项开始");
        answer.append("。");
        var shown=new ArrayList<>(current.subList(0,Math.min(current.size(),soon.isEmpty()?3:2)));
        shown.addAll(soon.subList(0,Math.min(soon.size(),3-shown.size())));
        for(var row:shown){
            answer.append("\n").append(((LocalDate)row.get("startsOn")).isAfter(today())?"即将开始 · ":"").append(row.get("merchantName")).append(" · ").append(row.get("planTitle"))
                    .append("「").append(row.get("title")).append("」").append(terms(row));
        }
        if(shown.size()<current.size()+soon.size())answer.append("\n这里只列出部分活动，可以指定摄影、婚车等分类继续查。");
        return remember(object("text",answer.toString(),"activeCount",current.size(),"upcomingCount",soon.size()),category);
    }
}
