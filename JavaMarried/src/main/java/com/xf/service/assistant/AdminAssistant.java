package com.xf.service.assistant;

import com.alibaba.fastjson2.JSONObject;
import com.xf.entity.UserInfo;
import com.xf.mapper.AssistantMapper;
import com.xf.util.Check;
import org.springframework.stereotype.Service;

import java.math.*;
import java.time.*;
import java.time.temporal.TemporalAdjusters;
import java.util.*;
import java.util.function.BooleanSupplier;
import java.util.regex.Pattern;
import static com.xf.service.assistant.AssistantData.*;

@Service
public class AdminAssistant {
    private final AssistantMapper db;
    private final IncidentJournal journal;
    private final AssistantModel model;
    private final AdminFeedbackAssistant feedback;
    private final WeddingOffers offers;
    public AdminAssistant(AssistantMapper db,IncidentJournal journal,AssistantModel model,AdminFeedbackAssistant feedback,WeddingOffers offers) {
        this.db=db; this.journal=journal; this.model=model; this.feedback=feedback; this.offers=offers;
    }
    static String change(BigDecimal value,BigDecimal previous,String unit) {
        BigDecimal delta=value.subtract(previous);
        if(delta.signum()==0) return "与前期持平";
        String amt=delta.abs().stripTrailingZeros().toPlainString()+unit;
        return (delta.signum()>0?"增加 ":"减少 ")+amt+(previous.signum()==0?"（前期为零）":
                "（"+delta.abs().multiply(BigDecimal.valueOf(100)).divide(previous,1,RoundingMode.HALF_UP)
                        .stripTrailingZeros().toPlainString()+"%）");
    }
    public JSONObject briefing(String span,String day) {
        LocalDate today=today();
        LocalDate selected=date(day);
        Check.require(day.isEmpty() || selected!=null && !selected.isAfter(today) && selected.getYear()>=2000,"请选择有效的统计日期");
        LocalDate first=selected==null?today.minusDays(1):selected;
        int length=1;
        String title="经营日报";
        LocalDateTime from=null;
        switch(span) {
            case "week" -> {
                first=today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1);
                length=7; title="上周复盘";
            }
            case "today" -> {first=today;title="今日进展";}
            case "hour" -> {first=today;title="近一小时巡检";from=LocalDateTime.now(ZONE).minusHours(1);}
            case "day" -> {}
            default -> throw new IllegalArgumentException("请选择日报、周报或异常巡检");
        }
        LocalDate end=first.plusDays(length), prior=first.minusDays(length);
        int count=db.submitted(first.atStartOfDay(),end.atStartOfDay());
        int oldCount=db.submitted(prior.atStartOfDay(),first.atStartOfDay());
        BigDecimal amount=db.receipts(first,end), prev=db.receipts(prior,first);
        var tasks=db.attention();
        int pending=0,urgent=0;
        var slots=new HashMap<String,Integer>();
        BigDecimal balance=BigDecimal.ZERO;
        for(var row:tasks) {
            if ("待审核".equals(row.get("status"))) {
                pending++;
                LocalDate date=LocalDate.parse(row.get("daykey").toString());
                if (!date.isBefore(today) && date.isBefore(today.plusDays(7))) urgent++;
                slots.merge(row.get("serviceid")+"/"+date,1,Integer::sum);
            } else balance=balance.add((BigDecimal)row.get("balance"));
        }
        for (var row:tasks) {
            int requests=slots.getOrDefault(row.get("serviceid")+"/"+row.get("daykey"),0);
            int remaining=((Number)row.get("capacity")).intValue()-((Number)row.get("reserved")).intValue();
            row.put("conflict","待审核".equals(row.get("status")) && requests>remaining);
        }
        JSONObject events=journal.inspect(from==null?first.atStartOfDay():from,end.atStartOfDay());
        String period=first.equals(end.minusDays(1))?first.toString():first+" 至 "+end.minusDays(1);
        String note=period+" 提交 "+count+" 笔预约，实收 "+yuan(amount)+"。"+
                (pending>0?"目前有 "+pending+" 笔待审核。":"")+(balance.signum()>0?"待收 "+yuan(balance)+"。":"");
        return object("title",title,"span",span,"period",period,"asOf",LocalDateTime.now(ZONE).withNano(0).toString(),
                "orders",count,"receipts",amount,"previousOrders",oldCount,"previousReceipts",prev,
                "orderChange",change(BigDecimal.valueOf(count),BigDecimal.valueOf(oldCount)," 笔"),
                "cashChange",change(amount,prev," 元"),"pending",pending,"urgent",urgent,"outstanding",balance,
                "breakdown",db.breakdown(first.atStartOfDay(),end.atStartOfDay()),"tasks",tasks,
                "incidents",events,"text",note,"autoReply",feedback.automatic());
    }
    private static boolean has(String q,String words) {return Pattern.compile(words).matcher(q).find();}
    private static String periodName(JSONObject report) {
        return switch(report.getString("span")) {
            case "week" -> "上周";
            case "today" -> "今天";
            case "hour" -> "近一小时";
            default -> today().minusDays(1).toString().equals(report.getString("period"))?"昨天":report.getString("period")+" ";
        };
    }
    private static void pendingFacts(JSONObject facts,String q,JSONObject report) {
        boolean urgent=has(q,"未来七天|近七天|未来7天|近7天|临近"),conflicts=q.contains("冲突");
        var examples=new ArrayList<JSONObject>();
        LocalDate now=today();
        int matches=0;
        for(Object value:(List<?>)report.get("tasks")) {
            Map<?,?> row=(Map<?,?>)value;
            if(!"待审核".equals(row.get("status")))continue;
            LocalDate date=LocalDate.parse(row.get("daykey").toString());
            if(urgent && (date.isBefore(now)||!date.isBefore(now.plusDays(7))))continue;
            if(conflicts && !Boolean.TRUE.equals(row.get("conflict")))continue;
            if(++matches<=3 && has(q,"哪些|哪几|哪笔|哪单|先|优先|列出|待办|明细"))
                examples.add(object("服务日期",date.toString(),"已过期",date.isBefore(now),"档期冲突",row.get("conflict")));
        }
        facts.put((urgent?"未来7天服务的":"当前")+(conflicts?"档期可能冲突的":"")+"待审核笔数",matches);
        if(!examples.isEmpty())facts.put("按日期最早的待审预约",examples);
    }
    private static final Pattern DATE=Pattern.compile("(?<!\\d)(\\d{4})[-年/](\\d{1,2})[-月/](\\d{1,2})日?(?!\\d)");
    private JSONObject reportFor(String q,JSONObject data) {
        String span=string(data,"span");
        String day="day".equals(span)?string(data,"day"):"";
        var specified=DATE.matcher(q);
        if(specified.find()) {
            span="day";
            day=String.format(Locale.ROOT,"%s-%02d-%02d",specified.group(1),Integer.parseInt(specified.group(2)),Integer.parseInt(specified.group(3)));
        } else if(has(q,"上周|上星期|周报|每周|周复盘")) span="week";
        else if(has(q,"一小时|1小时|60分钟"))span="hour";
        else if(has(q,"今天|今日"))span="today";
        else if(has(q,"昨天|昨日|前天")) {span="day";day=q.contains("前天")?today().minusDays(2).toString():"";}
        return briefing(span.isEmpty()?"day":span,"day".equals(span)?day:"");
    }
    public JSONObject chat(UserInfo actor,JSONObject data,AdminFeedbackAssistant.Preview preview,BooleanSupplier current) {
        String text=question(data);
        Check.require(!text.isEmpty(),"请输入想了解的问题");
        var quoted=FeedbackCommand.quoted(text);
        if(quoted!=null){preview.clear();return feedback.inline(actor,quoted);}
        var quick=WeddingChat.quick(model,actor,data);
        if(quick!=null){preview.clear();return quick;}
        String q=WeddingChat.compact(text);
        // “给客户一些婚礼建议”属于咨询。“还有呢”在普通聊天里也不能调出上一批反馈。
        boolean follow=data.get("topic") instanceof JSONObject && q.matches("(还有呢|其他的呢|剩下的呢|再看下一页|下一页)[?。!]*");
        var command=follow || WeddingChat.wedding(q) && !has(q,"反馈|自动回复|答复记录")?null:FeedbackCommand.parse(text);
        if(command!=null)return feedback.handle(actor,command,preview,data,current);
        preview.clear();
        if(has(q,"重启|删除|清空|改权限|重置|补单|取消预约|批量取消|登记收款|私人|个人账本|客户预算|停用账号|帮我审核|通过审核|批准订单"))
            return ModelAnswer.answer(model,actor,data,object("操作权限","不支持在助手中执行，需前往对应页面","记录变更",false));
        if(WeddingOffers.asksForDeals(q,data))return WeddingChat.explainOffers(model,actor,data,offers.overview(actor,data));
        if((WeddingChat.wedding(q) || WeddingChat.previous(data)!=null || WeddingChat.consultation(q) && !has(q,"实收|营收|报错|异常|预约|订单|收款|待审|营业额|日志"))
                && !has(q,"实收|营业额|营收|预约量|订单量|待审|提交量|几笔|多少笔|几单|多少单|日报|周报|异常记录|错误日志|预约.{0,5}多少|多少.{0,5}预约"))
            return WeddingChat.consult(model,offers,actor,data);
        if(has(q,"帮我回|代回|回复|答复|咨询消息|私信"))
            return ModelAnswer.answer(model,actor,data,object("代回权限","仅限站内意见反馈","本轮发送条数",0,"缺少明确的反馈范围",true));
        if(has(q,"写一|写个|起草|话术|文案|推广语|宣传语|营销方案") && has(q,"预约|订单|上新|平台|商家|商户|店铺|反馈|优惠中心"))
            return writing(actor.getId(),text);

        // 例如“只说昨天实收，不用报预约和异常”。保留时间，排除明确不要的栏目。
        q=q.replaceAll("(?:不要|不用|不必|别|无需)(?:再|告诉我|提|显示|说|报|列|看|分析)*[^，,。；;！？?]*","");
        boolean log=has(q,"失败|异常|报错|错误|日志|没约上|故障|巡检|宕机|表单校验|身份校验|系统正常");
        boolean pending=has(q,"待审|没审|未审|待处理|要审|要处理|优先|先处理|先看哪|先办|待办|先审|要先处理|审核几|审核多少|档期冲突");
        boolean due=has(q,"待收|未收|尾款|还差|还没收|没收齐|应收|欠款|还要收");
        boolean cash=has(q,"实收|营收|营业额|到账|收了|收入|收款|收进|进账|赚了|收多少");
        boolean orders=has(q,"预约|订单|下单|提交量|几单|多少单|单量|预订|预定");
        boolean summary=has(q,"经营|日报|周报|简报|业绩|运营情况|复盘|业务概况|数据总结|数据汇总");
        boolean compare=has(q,"变化|增减|比起|环比|同比|对比|相比|多了|少了|涨|降|增长|有变|持平");
        if(!log && !pending && !due && !cash && !orders && !summary) {
            return WeddingChat.consult(model,offers,actor,data);
        }
        if(has(q,"本月|上月|这个月|上个月|本周|这周|最近一周|近7天|近七天|今年|去年|同比") && !pending)
            return ModelAnswer.answer(model,actor,data,object("可查询时段","指定单日或上周","请求时段不支持",true));
        var report=reportFor(q,data);
        String when=periodName(report);
        var facts=object("统计时段",when.strip());
        boolean hour="hour".equals(report.getString("span"));
        if(log) {
            var events=report.getJSONObject("incidents");
            facts.put("采集情况",events.get("coverage"));
            if(!"无采集记录".equals(events.get("coverage"))) {
                facts.put("异常次数",events.get("errors"));
                facts.put("身份校验失败",events.get("auth"));
                facts.put("表单校验失败",events.get("validation"));
                facts.put("重试成功",events.get("recovered"));
                facts.put("待核实提交",events.get("unresolved"));
            }
        }
        if(pending)pendingFacts(facts,q,report);
        if(due)facts.put("已确认订单待收金额",report.get("outstanding"));
        boolean overview=summary && !cash && !orders && !pending && !due && !log;
        if(!log && !pending && !due && (orders || overview)) {
            if(has(q,"已取消|取消了|被拒|已拒绝|已确认|已完成") && !hour) {
                String status=has(q,"取消")?"已取消":has(q,"拒")?"已拒绝":has(q,"已完成")?"已完成":"已确认";
                int count=0;
                for(Object entry:(List<?>)report.get("breakdown")) {
                    var row=(Map<?,?>)entry;
                    if(status.equals(row.get("status")))count+=((Number)row.get("total")).intValue();
                }
                facts.put("该时段提交的预约中"+status+"笔数",count);
            } else {
                var now=LocalDateTime.now(ZONE);
                facts.put("新增预约笔数",hour?db.submitted(now.minusHours(1),now):report.get("orders"));
                if(compare && !hour)facts.put("预约较前期变化",report.get("orderChange"));
            }
        }
        if(cash || overview) {
            facts.put("实收金额",hour?"只按日期登记，不能分小时统计":report.get("receipts"));
            if(compare && !hour)facts.put("实收较前期变化",report.get("cashChange"));
        }
        if(overview)facts.put("当前待审笔数",report.get("pending"));
        var answer=ModelAnswer.answer(model,actor,data,facts);
        answer.put("report",report);
        return answer;
    }

    private static String shortAnswer(AssistantModel.Reply reply) {
        String value=string(reply.fields(),"answer");
        if(!reply.online() || value.isBlank() || value.length()>70 || !value.equals(AssistantModel.privateText(value)) ||
                has(value,"[<>#*\\r\\n]|已发送|已回复|已为你|已帮|已经帮|作为AI|作为一个|已操作|已执行|已重启|已修改|已删除|已下架|已取消|已重置|已登记收款"))return null;
        return value;
    }

    /** 需要写作时才请模型组织文字，不把整份经营简报附在聊天里。 */
    private JSONObject writing(long actor,String text) {
        var reply=model.ask(actor,"为婚礼平台管理员写简短的中文文案或运营建议。只回答所问，直接给成稿，不寒暄、不列清单、不附加建议。"+
                "不用虚构数字，不承诺处理结果，不声称已执行。返回 {\"answer\":\"一两句话，最多60字\"}。",text,null);
        String value=shortAnswer(reply);
        if(value==null)return ModelAnswer.failure(reply);
        return object("text",value,"online",true,"source","model");
    }
}
