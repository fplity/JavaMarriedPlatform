package com.xf.service.assistant;

import com.alibaba.fastjson2.JSONObject;
import com.xf.entity.UserInfo;
import com.xf.service.FeedbackService;
import com.xf.service.FeedbackService.Entry;
import com.xf.service.FeedbackService.State;
import org.springframework.stereotype.Service;

import java.util.*;
import java.util.function.BooleanSupplier;
import static com.xf.service.assistant.AssistantData.*;
import static com.xf.service.assistant.FeedbackCommand.Action.*;

/** 将管理端明确的反馈指令接到现有站内反馈流程，不触碰咨询、评价或预约。 */
@Service
public class AdminFeedbackAssistant {
    private final FeedbackService feedback;
    private final FeedbackWriter writer;
    private final AssistantModel model;
    public AdminFeedbackAssistant(FeedbackService feedback,FeedbackWriter writer,AssistantModel model) {
        this.feedback=feedback;this.writer=writer;this.model=model;
    }
    private static String label(String role) {
        return switch(role) {case "MERCHANT" -> "商家";case "CUSTOMER" -> "客户";default -> "";};
    }
    private static String tag(Entry row) {
        String name=row.account().replaceAll("[\\p{C}\\s<>「」]","").strip();
        if(name.matches("1\\d{10}"))name=name.substring(0,3)+"****"+name.substring(7);
        else name=AssistantModel.privateText(name);
        return label(row.role())+(name.isBlank()?"":"「"+name+"」")+" #"+row.id();
    }
    private static String replyLine(Entry row,String reply) {return tag(row)+"\n"+reply;}
    private static String detail(Entry row) {return replyLine(row,AssistantModel.privateText(row.body()));}
    private static String held(Entry row,FeedbackWriter.Batch batch) {
        return tag(row)+" · "+batch.held().getOrDefault(row.id(),"模型生成被中断");
    }
    private static final int PAGE_SIZE=6;
    private static JSONObject result(String text) {return object("text",text,"feedback",true,"source","receipt");}
    private JSONObject answer(UserInfo actor,JSONObject data,JSONObject facts) {
        var result=ModelAnswer.answer(model,actor,data,facts);
        result.put("feedback",true);
        return result;
    }
    private JSONObject notSent(UserInfo actor,JSONObject data,String reason) {
        return answer(actor,data,object("本轮发送条数",0,"原因",reason));
    }
    JSONObject inline(UserInfo actor,Entry row) {
        var batch=writer.compose(actor.getId(),List.of(row));
        String draft=batch.replies().get(row.id());
        if(draft==null)return result(batch.held().getOrDefault(row.id(),"未能取得模型答复")+"，未发送。");
        return object("text",draft,"feedback",true,"online",true,"source","model");
    }
    /** 只把匿名资料交给模型。具体账号、编号与站内原文作为独立的核对资料返回管理员。 */
    private JSONObject records(UserInfo actor,JSONObject data,Preview preview,FeedbackCommand command) {
        var action=command.action();
        var scope=command.scope();
        State state=switch(action) {
            case HISTORY,HISTORY_COUNT -> State.REPLIED;
            case COUNT,LIST -> State.PENDING;
            default -> State.ALL;
        };
        boolean count=action==COUNT || action==HISTORY_COUNT || action==RECORD_COUNT;
        var queue=feedback.selected(scope,state,count?0:3);
        var facts=object("查询范围",switch(state){case ALL -> "全部反馈";case PENDING -> "待回复反馈";case REPLIED -> "已回复反馈";},
                "总数",queue.total(),"待回复",queue.pending(),"已回复",queue.total()-queue.pending());
        if(!scope.role().isEmpty())facts.put("提交人",label(scope.role()));
        if(!scope.category().isEmpty())facts.put("分类",scope.category());
        if(scope.day()!=null)facts.put(state==State.REPLIED?"回复日期":"提交日期",scope.day().toString());
        var sample=new ArrayList<JSONObject>();
        var lines=new ArrayList<String>();
        var pending=new ArrayList<Entry>();
        for(Entry row:queue.entries()) {
            boolean open=row.reply()==null;
            String status=open?"待回复":"已回复";
            String body=FeedbackWriter.forModel(row);
            var entry=object("身份",label(row.role()),"分类",row.category(),"状态",status,
                    "意见",body.isEmpty()?"正文不提供，仅可在站内核对":body);
            if(!open) {
                String reply=FeedbackWriter.forModel(new Entry(row.id(),row.role(),row.category(),row.reply(),row.account()));
                if(!reply.isBlank())entry.put("已有答复",reply);
            } else pending.add(row);
            sample.add(entry);
            lines.add(tag(row)+" · "+row.category()+" · "+status+"\n"+AssistantModel.privateText(row.body())+
                    (open?"":"\n答复 · "+AssistantModel.privateText(row.reply())));
        }
        if(!count){facts.put("最近记录",sample);facts.put("列出条数",sample.size());}
        var result=answer(actor,data,facts);
        if(result.getBooleanValue("online") && !lines.isEmpty()){
            result.put("records",String.join("\n\n",lines));
            if(!pending.isEmpty())result.put("feedbackSelection",preview.remember(pending));
        }
        return result;
    }
    String automatic() {
        var active=feedback.autoReplyOwners().keySet();
        return active.isEmpty()?"OFF":active.size()==2?"ALL":active.iterator().next();
    }
    private JSONObject settings(UserInfo actor,FeedbackCommand command,JSONObject data,BooleanSupplier current) {
        String role=command.scope().role();
        if(command.action()!=STATUS)feedback.setAutoReply(actor,role,command.action()==ENABLE,current);
        String mode=automatic();
        var facts=object("新反馈自动回复范围",switch(mode){
            case "ALL" -> "客户和商家";case "OFF" -> "关闭";default -> label(mode);
        },"已有反馈不受影响",true,"新反馈逐条调用模型可能产生费用",true,"生成失败保留待回复",true);
        var result=answer(actor,data,facts);
        result.put("autoReply",mode);
        if(command.action()!=STATUS)result.put("records","新反馈自动回复 · "+facts.get("新反馈自动回复范围"));
        return result;
    }

    /** 同一登录只暂存当前预览文字或显示过的编号，不保存反馈原文，不接受网页回填的文案和编号。 */
    public static final class Preview {
        private String token;
        private long expiresAt;
        private Map<Long,String> drafts=Map.of();
        private List<Long> selection=List.of();
        private String receiptKey;
        private long receiptExpiry;
        private List<Long> sentIds=List.of();
        private String filter="";
        private int page;
        synchronized String rememberSent(List<Entry> sent) {
            receiptKey=UUID.randomUUID().toString();
            receiptExpiry=System.currentTimeMillis()+15*60_000L;
            sentIds=sent.stream().map(Entry::id).toList();
            filter="";
            page=0;
            return receiptKey;
        }
        synchronized List<Long> sent(String key) {
            if(!Objects.equals(receiptKey,key) || System.currentTimeMillis()>=receiptExpiry)return List.of();
            return sentIds;
        }
        synchronized String filter(String role,boolean next) {
            if(!next){filter=role;page=0;}
            return filter;
        }
        synchronized int nextPage(int size) {
            if((page+1)*PAGE_SIZE>=size)return -1;
            return ++page;
        }
        synchronized String save(Map<Long,String> values) {
            token=UUID.randomUUID().toString();
            expiresAt=System.currentTimeMillis()+15*60_000L;
            drafts=Map.copyOf(values);
            selection=List.of();
            return token;
        }
        synchronized String remember(List<Entry> rows) {
            save(Map.of());
            selection=rows.stream().map(Entry::id).toList();
            return token;
        }
        synchronized List<Long> selected(String key) {
            if(!Objects.equals(token,key) || selection.isEmpty())return List.of();
            List<Long> ids=System.currentTimeMillis()<expiresAt?selection:List.of();
            clear();
            return ids;
        }
        synchronized Map<Long,String> take(String key) {
            if(!Objects.equals(token,key))return Map.of();
            var values=System.currentTimeMillis()<expiresAt?drafts:Map.<Long,String>of();
            clear();
            return values;
        }
        public synchronized void clear() {token=null;drafts=Map.of();selection=List.of();}
    }

    public JSONObject handle(UserInfo actor,FeedbackCommand command,Preview preview,JSONObject data,BooleanSupplier current) {
        var action=command.action();
        if(action==LAST || action==NEXT) {
            preview.clear();
            return recall(actor,command,preview,data);
        }
        if(action==CONFIRM || action==FOLLOW_UP) {
            boolean pair=question(data).matches("(?s).*这[两二2][个条].*");
            if(action==FOLLOW_UP && string(data,"feedbackDraft").isEmpty()) {
                var ids=preview.selected(string(data,"feedbackSelection"));
                if(ids.isEmpty())return notSent(actor,data,"没有有效的已展示反馈范围，需指定身份或反馈编号");
                if(pair && ids.size()!=2)return notSent(actor,data,"所选数量与上次展示的待回复数量不符");
                var selected=new ArrayList<Entry>();
                for(long id:ids)selected.addAll(feedback.selected(new FeedbackService.Scope("",id,null,"",false),State.PENDING,1).entries());
                if(selected.isEmpty())return notSent(actor,data,"所选反馈均已有回复");
                return deliver(actor,preview,selected,selected.size(),writer.compose(actor.getId(),selected),false,current);
            }
            var approved=preview.take(string(data,"feedbackDraft"));
            if(approved.isEmpty())return notSent(actor,data,"缺少有效草稿，需先拟回复");
            if(pair && approved.size()!=2)return notSent(actor,data,"指定数量与草稿数量不符，需重新预览");
            var sent=feedback.send(actor,approved,current);
            if(sent.isEmpty())return notSent(actor,data,"所选反馈均已有回复");
            String skipped=sent.size()==approved.size()?"":"其余 "+(approved.size()-sent.size())+" 条已有回复。";
            return receipt(preview,"已发送 "+sent.size()+" 条回复。",sent,skipped);
        }
        preview.clear();
        var scope=command.scope();
        if(action==ENABLE || action==DISABLE || action==STATUS)return settings(actor,command,data,current);
        if(action==HELP)return answer(actor,data,object("开启指令","开启反馈自动回复","停用指令","关闭反馈自动回复",
                "生效范围","新提交的反馈","按条调用模型可能产生费用",true));
        if(action==HOLD)return notSent(actor,data,"本轮未获发送授权");
        if(action==UNCLEAR)return notSent(actor,data,"反馈范围不明确或不支持，仅可按身份、编号、今天或昨天、分类筛选");
        if(action!=SEND && action!=DRAFT)return records(actor,data,preview,command);
        var queue=feedback.selected(scope,State.PENDING,action==SEND?500:3);
        int total=queue.total();
        var rows=queue.entries();
        if(total==0)return answer(actor,data,object("查询范围","符合本次条件的待回复反馈","待回复",0,"本轮发送条数",0,"草稿数",0));
        var batch=writer.compose(actor.getId(),rows);
        var drafts=batch.replies();
        if(action==DRAFT) {
            var lines=new ArrayList<String>();
            lines.add(drafts.isEmpty()?"没有生成可用草稿，未发送。":(total>rows.size()?"最近 "+rows.size()+" 条":"")+"草稿（未发送）");
            for(Entry item:rows)lines.add(drafts.containsKey(item.id())?
                    replyLine(item,drafts.get(item.id())):held(item,batch));
            return object("text",String.join("\n",lines),"feedback",true,"online",!drafts.isEmpty(),
                    "source",drafts.isEmpty()?"status":"model","feedbackDraft",drafts.isEmpty()?null:preview.save(drafts));
        }
        return deliver(actor,preview,rows,total,batch,scope.id()!=null || scope.latest(),current);
    }
    private static String details(List<Entry> rows,int page) {
        var lines=new ArrayList<String>();
        int first=page*PAGE_SIZE,end=Math.min(rows.size(),first+PAGE_SIZE);
        for(int i=first;i<end;i++)lines.add(detail(rows.get(i)));
        if(end<rows.size())lines.add("还有 "+(rows.size()-end)+" 条，发「下一页」查看。");
        return String.join("\n\n",lines);
    }
    private JSONObject recall(UserInfo actor,FeedbackCommand command,Preview preview,JSONObject data) {
        String key=string(data,"feedbackReceipt");
        var ids=preview.sent(key);
        if(ids.isEmpty())return notSent(actor,data,"当前对话缺少有效回执，可查询已回复的反馈");
        boolean next=command.action()==NEXT;
        String role=preview.filter(command.scope().role(),next);
        var rows=feedback.receipts(actor,ids).stream().filter(r->role.isEmpty() || role.equals(r.role())).toList();
        int page=next?preview.nextPage(rows.size()):0;
        var answer=answer(actor,data,object("查询范围","本人本批发送回执，原话由系统单独展示","符合条件的答复数",rows.size(),
                "本页条数",page<0?0:Math.min(PAGE_SIZE,rows.size()-page*PAGE_SIZE),"已到末页",page<0));
        if(page>=0 && !rows.isEmpty())answer.put("records",details(rows,page));
        answer.put("feedbackReceipt",key);
        return answer;
    }
    private static JSONObject receipt(Preview preview,String summary,List<Entry> sent,String note) {
        var result=result(summary);
        result.put("sent",sent.size());
        var blocks=new ArrayList<String>();
        if(!summary.isBlank())blocks.add(summary);
        if(!sent.isEmpty()) {
            result.put("feedbackReceipt",preview.rememberSent(sent));
            result.put("online",true);
            result.put("source","model");
            blocks.add(details(sent,0));
        }
        if(!note.isBlank())blocks.add(note);
        result.put("text",String.join("\n",blocks));
        return result;
    }
    private JSONObject deliver(UserInfo actor,Preview preview,List<Entry> rows,int total,FeedbackWriter.Batch batch,
                               boolean single,BooleanSupplier current) {
        var drafts=batch.replies();
        List<Entry> sent=drafts.isEmpty()?List.of():feedback.send(actor,drafts,current);
        int shops=(int)sent.stream().filter(r->r.role().equals("MERCHANT")).count();
        int customers=sent.size()-shops;
        String text;
        if(sent.isEmpty())text="";
        else if(single)text="已回复 1 条。";
        else if(shops>0 && customers>0)text="已回复客户 "+customers+" 条、商家 "+shops+" 条。";
        else text="已回复 "+sent.size()+" 条"+(shops>0?"商家":"客户")+"反馈。";
        var notes=new ArrayList<String>();
        var manual=rows.stream().filter(row->!drafts.containsKey(row.id())).toList();
        if(!manual.isEmpty()) {
            notes.add((sent.isEmpty()?"":"\n")+"未发送 · "+manual.size()+" 条需人工核实或稍后重试");
            manual.stream().limit(3).map(row->held(row,batch)).forEach(notes::add);
            if(manual.size()>3)notes.add("其余 "+(manual.size()-3)+" 条见「意见反馈」。");
        }
        if(drafts.size()>sent.size())notes.add((drafts.size()-sent.size())+" 条已有回复，未重复发送。");
        if(total>rows.size())notes.add("还有 "+(total-rows.size())+" 条未处理。");
        return receipt(preview,text,sent,String.join("\n",notes));
    }
}
