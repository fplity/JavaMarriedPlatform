package com.xf.util;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.Map;
import java.util.Set;

/** 只读取每项操作允许的表单字段。可选字段的空值与错误格式分别处理。 */
public record WeddingForm(Map<String,String> values) {
    public String value(String key) { return values.getOrDefault(key,"").strip(); }
    public String text(String key,String label,int max) { return Check.text(value(key),label,max,true); }
    public String optional(String key,int max) { return Check.text(value(key),"填写内容",max,false); }
    public boolean on(String key) { return Set.of("true","1","on").contains(value(key)); }
    public long id(String key) {
        try {
            long id = Long.parseLong(value(key));
            Check.require(id>0,"请选择有效记录");
            return id;
        } catch (NumberFormatException ex) { throw new IllegalArgumentException("请选择有效记录"); }
    }
    public Long optionalId(String key) { return value(key).isEmpty() ? null : id(key); }
    public int number(String key,int min,int max) {
        try {
            int n = Integer.parseInt(value(key));
            Check.require(n>=min && n<=max,"请输入 "+min+" 至 "+max+" 的整数");
            return n;
        } catch (NumberFormatException ex) { throw new IllegalArgumentException("请填写有效整数"); }
    }
    public int version() { return number("version",1,Integer.MAX_VALUE); }
    public int orZero(String key,int max) { return value(key).isEmpty()?0:number(key,0,max); }
    public LocalDate day(String key) {
        try {
            var day = LocalDate.parse(value(key));
            Check.require(day.getYear()>=1000 && day.getYear()<=9999,"日期超出范围");
            return day;
        } catch (DateTimeParseException ex) { throw new IllegalArgumentException("请选择有效日期"); }
    }
    public LocalDate optionalDay(String key) { return value(key).isEmpty()?null:day(key); }
    public BigDecimal money(String key,boolean allowZero) {
        var raw = value(key);
        if (allowZero && raw.isEmpty()) return BigDecimal.ZERO;
        Check.require(raw.matches("[0-9]{1,10}(\\.[0-9]{1,2})?"),"请填写有效金额，最多保留两位小数");
        var price = new BigDecimal(raw);
        Check.money(price,allowZero);
        return price;
    }
    public String choice(String key, String... options) {
        String choice = value(key);
        Check.require(Set.of(options).contains(choice),"请选择有效选项");
        return choice;
    }
    public String jpeg(String key) {
        String photo = value(key);
        if (!photo.isEmpty()) Check.uploadedJpeg(photo);
        return photo;
    }
}
