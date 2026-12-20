package com.xf.controller;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONObject;
import com.xf.service.assistant.AssistantModel;

import java.util.regex.Pattern;
import static com.xf.service.assistant.AssistantData.*;

/** 同一标签页重新载入时取回上一条未读答复。只保留脱敏问题和回执，不保留请求、上传原图或完整对话。 */
final class AssistantReply {
    private static final long RUNNING_TTL=AssistantModel.RESPONSE_TIMEOUT.plusSeconds(40).toMillis();
    private static final Pattern ID=Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    final String id;
    final String role;
    private final String question;
    private final boolean photo;
    private final String draftKey;
    private final long started=System.currentTimeMillis();
    // null 是处理中，空串是失败。只在全部内容准备好后发布不可变的 JSON 快照。
    private volatile String response;
    private long finished;

    AssistantReply(String id, String role, JSONObject data, boolean photo) {
        if(id==null || !ID.matcher(id).matches())throw new IllegalArgumentException("无效的提问编号");
        this.id=id;
        this.role=role;
        this.photo=photo;
        this.draftKey="MERCHANT".equals(role)?string(data,"key"):"";
        String text=brief(data,"message",1000);
        question=!text.isEmpty()?text:photo?"识图整理上新内容":switch(string(data,"action")){
            case "offer" -> "查找近期优惠";
            case "search" -> "查找可选套餐";
            default -> "按当前条件生成婚礼方案";
        };
    }
    boolean done(){return response!=null;}
    boolean expired(long now){return done()?now-finished>=15*60_000L:now-started>=RUNNING_TTL;}
    void complete(JSONObject result, String json){
        if(!draftKey.isEmpty() && (result.containsKey("draft")||result.containsKey("changes"))){
            // 图片已随业务草稿保存。恢复时按店铺重新读取，避免会话再存一份图片。
            var compact=new JSONObject(result);
            compact.remove("draft");
            compact.put("draftKey",draftKey);
            json=compact.toJSONString();
        }
        finished=System.currentTimeMillis();
        response=json;
    }
    void fail(){finished=System.currentTimeMillis();response="";}

    JSONObject snapshot(){
        String value=response;
        var view=object("id",id,"question",question,"photo",photo,"elapsed",System.currentTimeMillis()-started);
        if(value==null)view.put("state","pending");
        else if(value.isEmpty())view.put("state","failed");
        else {
            view.put("state","ready");
            view.put("result",JSON.parseObject(value));
        }
        return view;
    }
}
