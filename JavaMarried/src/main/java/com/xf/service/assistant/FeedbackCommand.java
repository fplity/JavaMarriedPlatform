package com.xf.service.assistant;

import com.xf.service.FeedbackService.Scope;
import java.text.Normalizer;
import java.time.LocalDate;
import java.util.List;
import java.util.regex.Pattern;

import static com.xf.service.assistant.AssistantData.today;

/** 只有完整、肯定的管理指令才有写权限。反馈正文、模型返回值和客户端传入的角色都不参与授权。 */
record FeedbackCommand(Action action,Scope scope) {
    enum Action { RECORDS, RECORD_COUNT, COUNT, LIST, HISTORY, HISTORY_COUNT, LAST, NEXT, DRAFT, CONFIRM, FOLLOW_UP, SEND, ENABLE, DISABLE, STATUS, HELP, HOLD, UNCLEAR }
    private static final Pattern NUMBER=Pattern.compile("(?:#|编号为?)([0-9]{1,18})(?:条|号)?(?![0-9])");
    private static final String AUDIENCE="(?:客户|商家)(?:和|及|与|、|,|还有)?(?:客户|商家)?";
    private static final String CHANNEL="(?:意见反馈|反馈意见|反馈|意见|建议)";
    private static final String REPLY="(?:回复|答复|回一下|回下|回一回|回掉|回了|回覆|回)";
    private static final String AUTO="(?:自动回复|自动答复|自动回)";
    private static final String OBJECT="(?:新|收到的|新收到的|新的)?(?:"+AUDIENCE+"的?)?"+CHANNEL;
    private static final Pattern MODE=Pattern.compile("^(开启|打开|启用|开通|关闭|关掉|停用|停止|取消|暂停)(.*)$");
    private static final Pattern MODE_TARGET=Pattern.compile("(?:"+OBJECT+"的?)?"+AUTO+"(?:功能|模式)?|"+AUTO+OBJECT);
    private static final Pattern CONTINUOUS=Pattern.compile("(?:以后|今后|从现在起|从现在开始)(?:收到|有)?(?:所有|全部)?(?:"+OBJECT+"(?:就|都)?"+AUTO+"|(?:都)?"+AUTO+OBJECT+")");
    private static final Pattern NEXT_PAGE=Pattern.compile("(?:再看|查看|看|还有|继续看|给我看)?(?:下一页|下页|更多回复|下一批回复|其余回复|剩下的回复|剩下的呢|其他的呢|还有呢)[?]?");
    // “回复了谁”和“给谁回复了什么”只查上次的发送结果，没有写入权限。
    private static final Pattern RECEIPT_QUESTION=Pattern.compile(
            "(?:回复|答复|回|发送|发给|发)(?:给|了|的|给了|给谁|了哪些人|了谁|的是|过|了些|的是谁|给哪些人|给谁了|的具体)?"+
            "(?:谁|哪些人|什么|啥|明细|原话|详情|内容|记录明细|结果)|(?:怎么|如何)(?:回复|答复|回)的|"+
            "(?:回复|答复|回|发)给(?:了)?(?:谁|哪位|哪家|哪个)|(?:向|给)(?:哪个|哪些|哪位|谁).{0,24}(?:回了|回复了|发了)");
    private static final Pattern SHOW_AFTER=Pattern.compile(
            "(?:,|然后|并且|并|再给我|之后|顺便|回复完后|回复后|回完后|回复完|并在回复后)"+
            "(?:然后|并且|并|再|之后|顺便)?(?:向我|给我|让我)?(?:告诉我|展示给我|展示|显示|给我看|给我看看|让我看|列出|列一下|发给我看|显示给我|说明|看一下|看看)"+
            "(?:一下|分别|具体|你|的|给我|每个|各自|回复|答复|原话|内容|详情|明细|结果|记录|了|什么|谁|给|向|发|客户|商家|哪个|哪些|和|各|怎么|回|都|是|、|,){1,36}+$");
    private static final Pattern CONFIRM=Pattern.compile("(?:确认|直接|就这样|就按这个|按刚才的|帮我|全部|都|可以)?"+
            "(?:发送|发出去|发出|发了|发吧)(?:上面|刚才|这几条|这些|这条|以上)?的?(?:反馈)?(?:回复)?(?:草稿)?(?:吧|就行)?");
    private static final Pattern FOLLOW_UP=Pattern.compile("(?:那就|那|好的?,?|请)?(?:帮我|帮忙|替我|麻烦)?(?:把)?"+
            "(?:刚才的|上面这些|上面的|这几条|这几条反馈|这些|这些反馈|它们|他们|这两个|这两个反馈|这两条|这两条反馈)?(?:都|批量|全部|逐条|直接|分别|统一|自动)?"+
            REPLY+"(?:一下|下|了|掉|这些|这几条|这些反馈|这几条反馈|他们|这两个|这两个反馈|这两条|这两条反馈)?(?:吧|就行)?");
    private static final Pattern SEND_WORDS=Pattern.compile("请|麻烦|帮忙|帮我|帮咱们|帮管理员|替我|代我|给我|给|帮|把|对|为|将|向|"+
            "现在|直接|马上|立即|先|只|仅|进行|自动|一键|逐条|分别|批量|统一|一并|都|全部|所有|一下子|一下|下|吧|呀|啦|了|掉|"+
            "客户|商家|和|还有|以及|与|及|、|,|的|端|两边|双方|两端|平台|提交|收到|发来|发过来|来自|"+
            "意见反馈|反馈意见|反馈|意见|建议|待回复|未回复|待处理|未处理|没回复|还没回|未回|待回|"+
            "最新一条|最新的那条|最近一条|今天|今日|昨天|昨日|功能建议|使用问题|界面体验|其他|"+
            "尽量|简短一点|简短点|简短|简洁一点|简洁点|简洁|简要|简单|地|并发送|并发出|发出去|发出|发送|"+REPLY);
    private static final Pattern DRAFT=Pattern.compile("拟|草稿|预览|起草|先写|写一|写个|写份|写回复|模板|话术|文案|怎么回|如何回|怎样回|"+
            "怎么答|如何答|准备回复|生成回复|建议回复|看看再发|给我过目|先给我看看|不要发|别发|先不发|暂不发|不发送|不直接发|仅供参考");
    private static final Pattern ASK=Pattern.compile("[?？]|请问|能不能|可不可以|可以吗|了吗|吗$|没$|是否|有没有|怎么|如何|谁|哪|为啥|为什么|什么|应该|想知道|查询|检查|查看|统计|告诉我|列出|看下|看看|示例|假如|假设|如果|能否|会不会|需要我");
    private static final Pattern PREVENT=Pattern.compile("不要|不用|不想|不需|不必|不允许|先别|别|不回|停止|暂停|禁止|取消|不发|不处理|无需|不再|不能|排除|除了|请勿");
    private static final Pattern QUOTED=Pattern.compile("^(?:(?:请|麻烦)?(?:帮我|替我)?(?:回复|答复|回一下|拟一条回复|写一条回复)(?:一下)?)?"+
            "(客户|顾客|用户|商家|商户|店家)(?:的)?(?:意见反馈|反馈|留言|说|问|建议|提问)[：:]\\s*(.+)$",Pattern.DOTALL);
    private static boolean has(String q,String regex) {return Pattern.compile(regex).matcher(q).find();}

    /** 粘贴的话只用于写样稿。即使引文中有“直接发送”等字样，也不能定位或修改任何反馈。 */
    static com.xf.service.FeedbackService.Entry quoted(String text) {
        var quote=QUOTED.matcher(text);
        if(!quote.matches())return null;
        String role=has(quote.group(1),"商|店")?"MERCHANT":"CUSTOMER";
        String body=quote.group(2).replaceFirst("[，,。；; ]*(?:我该|我|应该)?(?:怎么|如何)(?:回复|回|答复)(?:他|她|对方)?[?？。]*$","").strip();
        return new com.xf.service.FeedbackService.Entry(0,role,"其他",body);
    }

    static FeedbackCommand parse(String text) {
        String q=Normalizer.normalize(text,Normalizer.Form.NFKC).replaceAll("[\\s\\p{Z}]+","").replaceAll("[。!！]+$","")
                .replace("商户","商家").replace("店家","商家").replace("卖家","商家")
                .replace("顾客","客户").replace("买家","客户").replace("用户","客户");
        if(NEXT_PAGE.matcher(q).matches())return new FeedbackCommand(Action.NEXT,new Scope("",null,null,"",false));
        if(has(q,"反馈|意见|建议") && has(q,"回复|答复|回一下") && !has(q,"先看|先给|先展示|先告诉|不要|不发|别发|不回复|暂不|先别|预览|拟稿|草稿|确认后")) {
            var extra=SHOW_AFTER.matcher(q);
            if(extra.find() && extra.start()>0 && has(q.substring(0,extra.start()),"反馈|意见|建议") &&
                    has(q.substring(0,extra.start()),"回复|答复|回一下") && has(extra.group(),"回复|答复|明细|发了|回了|原话|内容|结果|回给"))
                q=q.substring(0,extra.start());
        }
        if(RECEIPT_QUESTION.matcher(q).find() && !has(q,"#|编号|已回复|历史|今天|今日|昨天|昨日|几条|多少|待回复|未回复|模板|拟稿|草稿|怎么回复才|该怎么回|如何回复才")) {
            String target=q.contains("客户")==q.contains("商家")?"":q.contains("客户")?"CUSTOMER":"MERCHANT";
            return new FeedbackCommand(Action.LAST,new Scope(target,null,null,"",false));
        }
        if(CONFIRM.matcher(q).matches())return new FeedbackCommand(Action.CONFIRM,null);
        if(!q.equals("自动回复") && !q.equals("自动答复") && FOLLOW_UP.matcher(q).matches())return new FeedbackCommand(Action.FOLLOW_UP,null);
        if(!has(q,"反馈|自动回复|自动答复|(?:客户|商家).{0,8}(?:意见|建议)|(?:回复|答复|回一下).{0,12}(?:意见|建议|#\\d+)|待回复的建议"))return null;
        boolean customer=q.contains("客户"),shop=q.contains("商家");
        String role=customer==shop?"":customer?"CUSTOMER":"MERCHANT";
        String category="";
        boolean ambiguous=false;
        for(String type:List.of("功能建议","使用问题","界面体验","其他"))if(q.contains(type)){
            if(!category.isEmpty())ambiguous=true;
            category=type;
        }
        LocalDate day=null;
        if(has(q,"今天|今日"))day=today();
        if(has(q,"昨天|昨日")){if(day!=null)ambiguous=true;day=today().minusDays(1);}
        var match=NUMBER.matcher(q);
        Long id=null;
        if(match.find()){
            id=Long.parseLong(match.group(1));
            if(id==0 || match.find())ambiguous=true;
        }
        boolean latest=has(q,"最新一条|最新的那条|最近一条");
        Scope scope=new Scope(role,id,day,category,latest);
        if(ambiguous || (id!=null && latest) || has(q,"上周|上个月|上月|本周|本月|前天|昨晚|明天|最近\\d+天|\\d+月\\d+日|第\\d+条|\\d{4}-\\d{1,2}-\\d{1,2}"))
            return new FeedbackCommand(Action.UNCLEAR,scope);
        String shortForm=q.replaceFirst("^(?:麻烦|请)?(?:帮我|帮忙|给我|替我)?","");
        var mode=MODE.matcher(shortForm);
        if(mode.matches() && MODE_TARGET.matcher(mode.group(2)).matches()) {
            boolean enable=mode.group(1).matches("开启|打开|启用|开通");
            return new FeedbackCommand(enable?Action.ENABLE:Action.DISABLE,scope);
        }
        if(CONTINUOUS.matcher(shortForm).matches())return new FeedbackCommand(Action.ENABLE,scope);
        if(has(q,"自动回复|自动答复") && has(q,"如何|怎么|怎样|设置|支持|可以开|能开"))return new FeedbackCommand(Action.HELP,scope);
        if(has(q,"自动回复|自动答复") && (has(q,"开启|开了|打开|关了|关闭|启用|停用|状态|开着|开没|开通|暂停|停止|取消|开关|开吗|开的吗|开着吗") ||
                q.matches("(?:客户|商家)?(?:意见)?反馈的?自动回复[?]?|自动回复[?]?")))return new FeedbackCommand(Action.STATUS,scope);
        boolean count=has(q,"几条|多少|数量|几份|有没有|有无|有吗");
        boolean pending=has(q,"待回|未回|还没回|没回|未处理|待处理|未答复|待答复|未解决");
        if(pending && has(q,"已回复|已答复|已处理"))return new FeedbackCommand(count?Action.RECORD_COUNT:Action.RECORDS,scope);
        if(has(q,"已回复|已经回复|回过的|已处理|已答复|已回的|发过的|回复了哪些|回复了几条|回复了多少|回复记录|回复了什么|回复了啥|回复内容|回复明细|回复详情|给谁回复|怎么回复的"))
            return new FeedbackCommand(count?Action.HISTORY_COUNT:Action.HISTORY,scope);
        if(count)return new FeedbackCommand(pending?Action.COUNT:Action.RECORD_COUNT,scope);
        if(DRAFT.matcher(q).find())return new FeedbackCommand(Action.DRAFT,scope);
        if(PREVENT.matcher(q.replace("分别","")).find())return new FeedbackCommand(Action.HOLD,scope);
        if(ASK.matcher(q).find())return new FeedbackCommand(pending?Action.LIST:Action.RECORDS,scope);
        // 查询“待回复”不等于要求代回。陌生的限定词不能退化成“回复所有人”。
        String command=NUMBER.matcher(q).replaceAll("");
        if(!has(command.replaceAll("待回复|未回复|没回复|还没回复|待回|未回",""),REPLY) ||
                q.matches("(?:"+AUDIENCE+"的?)?"+CHANNEL+"的?(?:答复|回复)"))
            return new FeedbackCommand(pending?Action.LIST:Action.RECORDS,scope);
        if(customer && shop && !has(q,"客户(?:和|与|还有|以及|及|、|,)商家|商家(?:和|与|还有|以及|及|、|,)客户"))
            return new FeedbackCommand(Action.UNCLEAR,scope);
        String remaining=SEND_WORDS.matcher(command).replaceAll("");
        if(!remaining.isEmpty() || !has(command,"反馈|意见|建议") && id==null)
            return new FeedbackCommand(Action.UNCLEAR,scope);
        return new FeedbackCommand(Action.SEND,scope);
    }
}
