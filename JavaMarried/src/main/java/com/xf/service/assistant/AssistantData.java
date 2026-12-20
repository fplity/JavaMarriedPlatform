package com.xf.service.assistant;

import com.alibaba.fastjson2.JSON;
import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;
import com.xf.util.Check;

import java.math.BigDecimal;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;

public final class AssistantData {
    public static final ZoneId ZONE = ZoneId.of("Asia/Shanghai");
    public static final List<String> CATEGORIES = List.of("婚礼场地","摄影摄像","花艺布置","婚纱礼服","化妆造型",
            "婚礼甜品","婚礼策划","主持演艺","婚车租赁","珠宝首饰","其他");
    private AssistantData() {}
    public static LocalDate today() { return LocalDate.now(ZONE); }
    public static JSONObject input(String raw) {
        Check.require(raw!=null && raw.length()<=30000,"内容过长，请精简后再试");
        try {
            JSONObject value=JSON.parseObject(raw);
            if(value!=null) return value;
        } catch(Exception ignored) {}
        throw new IllegalArgumentException("请检查提交的信息");
    }
    public static String string(JSONObject data,String key) {
        Object value=data==null?null:data.get(key);
        return value instanceof String || value instanceof Number ? value.toString().strip() : "";
    }
    public static String brief(JSONObject data,String key,int max) {
        String value=AssistantModel.privateText(string(data,key)).replaceAll("[\\p{Cntrl}<>]"," ").strip();
        return value.substring(0,Math.min(value.length(),max));
    }
    public static String question(JSONObject data) {
        return Check.text(string(data,"message"),"问题",1000,false);
    }
    public static BigDecimal decimal(String value) {
        String input=value.replace(",","").trim();
        if (!input.matches("\\d{1,10}(\\.\\d{1,2})?")) return null;
        return new BigDecimal(input);
    }
    public static BigDecimal amount(JSONObject data,String key) {
        BigDecimal m=decimal(string(data,key));
        Check.money(m,false);
        return m;
    }
    public static int number(JSONObject data,String key,int fallback) {
        String value=string(data,key);
        return value.matches("[0-9]{1,8}") ? Integer.parseInt(value) : fallback;
    }
    public static LocalDate date(String value) {
        if (!value.matches("[1-9]\\d{3}-\\d{2}-\\d{2}")) return null;
        try { return LocalDate.parse(value); } catch(DateTimeException ignored) {return null;}
    }
    public static String yuan(BigDecimal amount) {
        return String.format(Locale.ROOT,amount.stripTrailingZeros().scale()<=0?"%,.0f":"%,.2f",amount)+" 元";
    }
    public static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch(Exception e) {throw new IllegalStateException("暂时无法核对重复提交");}
    }
    public static JSONObject object(Object... entries) {
        var obj=new JSONObject();
        for (int i=0;i<entries.length;i+=2) if (entries[i+1]!=null) obj.put((String)entries[i],entries[i+1]);
        return obj;
    }
    public static JSONObject modelResult(JSONObject response,AssistantModel.Reply result) {
        response.put("online",result.online());
        if (!result.online()) response.put("notice",result.notice());
        return response;
    }
    public static String key(JSONObject data) {
        String id=string(data,"key");
        Check.require(id.matches("[a-fA-F0-9-]{36}"),"操作编号已失效，请重新打开");
        return id;
    }
    public static JSONObject payload(Map<String,Object> item,String kind) {
        Check.require(item!=null && kind.equals(item.get("kind")),"找不到这份记录，请刷新后重试");
        var result=JSON.parseObject((String)item.get("payload"));
        result.put("key",item.get("itemkey"));
        result.put("revision",item.get("revision"));
        return result;
    }
    public static Map<String,Object> row(long owner,String key,String kind,String title,JSONObject data) {
        return object("owner",owner,"key",key,"kind",kind,"title",title,"payload",data.toJSONString());
    }
    public static JSONArray array(JSONObject data,String key) {
        return data!=null && data.get(key) instanceof JSONArray a?a:new JSONArray();
    }
}
