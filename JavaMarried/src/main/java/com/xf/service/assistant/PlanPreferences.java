package com.xf.service.assistant;

import com.alibaba.fastjson2.JSONArray;
import com.alibaba.fastjson2.JSONObject;

import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;

import static com.xf.service.assistant.AssistantData.*;

/** 自然语言和表单共用一份偏好。价格、可用套餐和保留的原方案只信任服务端。 */
final class PlanPreferences {
    private PlanPreferences() {}
    static final List<String> TIERS=List.of("essential","quality","complete");
    static String tierName(String key) {
        return switch(key){case "quality" -> "品质版"; case "complete" -> "臻享版"; default -> "经济版";};
    }
    private record Interest(String name,String words,List<String> labels) {}
    private static final List<Interest> INTERESTS=List.of(
            new Interest("场地餐饮","场地|场馆|宴席|餐饮|酒席|菜品|酒店|婚宴",List.of("场地与餐饮")),
            new Interest("摄影摄像","摄影|摄像|跟拍|拍摄|影像|拍照|照片|视频|婚礼电影|机位",List.of("摄影摄像")),
            new Interest("妆造","妆造|造型|化妆|跟妆|试妆",List.of("新娘妆造")),
            new Interest("礼服","婚纱|礼服|西装|西服|主纱|男装",List.of("新娘礼服","新郎礼服")),
            new Interest("花艺布置","花艺|鲜花|布置|花卉|花海|手捧|桌花|花径",List.of("随身花艺","现场花艺")),
            new Interest("仪式主持","主持|司仪|仪式感|证婚",List.of("仪式主持")),
            new Interest("甜品","甜品|甜点|蛋糕",List.of("甜品")),
            new Interest("回礼","回礼|伴手礼|喜糖",List.of("回礼")),
            new Interest("婚车","婚车|礼车|车队",List.of("婚车")),
            new Interest("婚戒","婚戒|对戒|戒指",List.of("婚戒")));
    static String group(String label) {
        for(var item:INTERESTS)if(item.labels.contains(label))return item.name;
        return label;
    }
    private static final String FOCUS="优先|重点|重视|重在|在意|看重|注重|侧重|讲究|更好|升级|更专业|多花|多给|多分|多投入|多留|不能省|别省|不省|舍得花|最重要|最喜欢|预算倾斜|花在|放在|最在乎|最关心|要好一点";
    private static final String BASIC="从简|简单点|简单些|简单就好|够用就好|节省|省一点|省钱|便宜点|能省则省|基础就好|不用升级|不要升级|不升级|少花|少投入|少分";
    static boolean isPlanChange(String text) {
        return text.matches("(?s).*("+FOCUS+"|"+BASIC+"|品质版|臻享版|经济版|豪华版|品质感|性价比|均衡搭配|个性化搭配|预算内搭配|按预算|用足预算|预算用足|预算提高|预算降到|预算调整|预算改|重新搭配|具体的?方案|整套安排|全套安排|全套婚礼|整套婚礼|帮我搭配|帮我安排婚礼|不变|保持原样|取消偏好|清空偏好|自备|加回|重新选|不用再省|取消省钱目标|恢复原预算|解除固定|取消优先|不再优先|不需要|不要|从简|我只有).*")
                || saving(text)!=null || budget(text)!=null;
    }
    private static Set<String> groups(JSONObject source,String key) {
        var set=new LinkedHashSet<String>();
        for(var value:array(source,key)){
            if("妆造礼服".equals(value))set.addAll(List.of("妆造","礼服"));
            if("甜品回礼".equals(value))set.addAll(List.of("甜品","回礼"));
            for(var i:INTERESTS)if(i.name.equals(value))set.add(i.name);
        }
        return set;
    }
    private static List<String> namedLabels(Interest i,String clause) {
        if(i.name.equals("礼服")) {
            var selected=new ArrayList<String>();
            if(clause.matches(".*(婚纱|新娘礼服|女方礼服|主纱).*"))selected.add("新娘礼服");
            if(clause.matches(".*(西装|西服|男装|新郎礼服|男方礼服).*"))selected.add("新郎礼服");
            if(clause.contains("礼服")&&!clause.matches(".*(新娘|新郎|女方|男方)礼服.*")){
                selected.add("新娘礼服");selected.add("新郎礼服");
            }
            return selected;
        }
        if(i.name.equals("花艺布置")){
            if(clause.contains("手捧")&&!clause.contains("布置"))return List.of("随身花艺");
            if(clause.matches(".*(现场花艺|布置|花径|桌花).*")&&!clause.contains("手捧"))return List.of("现场花艺");
        }
        return i.labels;
    }
    private static final Set<String> EXTRAS=Set.of("甜品","回礼","现场花艺");
    private static final String SERVICES=String.join("|",INTERESTS.stream().map(Interest::words).toList());
    private static final String NUMBER="([0-9]{1,10}(?:\\.[0-9]{1,2})?)(万|[wW]|千|百|(?![0-9.万千百wW]))";
    private static final String CAP="(?:的)?(?:合计|一共|总共)?(?:希望|尽量|想)?(?:总?预算(?:上限)?|上限|控制在|最多(?:花|给)?|至多|不超过|不能超过|不高于|封顶|限额)(?:为|是|在|改为|改到|最多|不超过|控制在|[：:])?";
    private static final String CAP_END="(?:块钱|块|元)?(?:以内|之内|封顶|以下)";
    private static final Pattern ITEM_END=Pattern.compile("("+SERVICES+")(?:在)?[￥¥]?"+NUMBER+CAP_END);
    private static final Pattern ITEM_FIRST=Pattern.compile("(?<![0-9.算价])"+NUMBER+CAP_END+"的("+SERVICES+")");
    static boolean hasItemLimit(String text){
        String numeric=normalizeAmount(text);
        return text.matches("(?s).*(?:"+SERVICES+")\\s*"+CAP+".*") || text.matches("(?s).*((取消|解除).{0,8}(上限|限额)|不限价|不设上限).*")
                || ITEM_END.matcher(numeric).find() || ITEM_FIRST.matcher(numeric).find();
    }
    /** 单项额度按折后套餐价控制。“礼服”涵盖两套，“婚纱”只控制新娘这一套。 */
    private static JSONObject itemLimits(JSONObject prior,String text){
        var limits=new JSONObject();
        var source=prior.get("limits") instanceof JSONObject obj?obj:null;
        boolean changed=hasItemLimit(text);
        String normalized=changed?ITEM_END.matcher(normalizeAmount(text)).replaceAll("$1不超过$2$3"):"";
        normalized=ITEM_FIRST.matcher(normalized).replaceAll("$3不超过$1$2");
        for(var interest:INTERESTS){
            var keys=new LinkedHashSet<>(interest.labels);
            keys.add(interest.name);
            for(String key:keys){
                var value=decimal(string(source,key));
                if(value!=null && value.signum()>0)limits.put(key,value);
            }
            if(!changed)continue;
            var changes=Pattern.compile("(?:"+String.join("|",interest.labels)+"|"+interest.words+")"+CAP+"[￥¥]?"+NUMBER).matcher(normalized);
            while(changes.find()){
                var labels=namedLabels(interest,changes.group());
                String key=interest.labels.size()>1 && labels.size()==1?labels.get(0):interest.name;
                var value=money(changes);
                if(value!=null && value.signum()>0)limits.put(key,value);
            }
            if(normalized.matches(".*(取消|解除)(?:"+interest.words+")(?:的)?(?:预算)?(?:上限|限额).*")
                    || normalized.matches(".*(?:"+interest.words+")(?:不限价|不设上限).*"))keys.forEach(limits::remove);
        }
        if(text.matches("(?s).*取消(?:全部|所有)(?:单项)?(?:上限|限额).*"))limits.clear();
        return limits;
    }
    private static String[] clauses(String text){
        // “摄影优先礼服从简”和“优先摄影和花艺”要分别处理，不把从简套到整句。
        return text.replaceAll("[\\t ]+","").replaceAll("("+SERVICES+")("+FOCUS+"|"+BASIC+"|不变|自备|已订好?)(?=(?:"+SERVICES+"))","$1$2，")
                .split("[，,。！？!?；;\\n]+|但是|不过|而且|但(?=\\S)");
    }
    private static final Pattern CAMERAS=Pattern.compile("(双|二|两|三|四|五|六|[1-9])机位");
    private static final Pattern RETOUCH=Pattern.compile("精修(?:照片)?(?:至少|不少于|要有|要|约|≥)?(\\d{1,4})张");
    private static final Pattern PHOTO_TIME=Pattern.compile("(?:摄影摄像|摄影|摄像|跟拍|拍摄|影像)(?:时间|时长)?(?:至少|要有|不少于|要|约|≥)?(\\d{1,2})小时");
    private static int cameraCount(String value){
        if(value.equals("双")||value.equals("两"))return 2;
        int count=DIGITS.indexOf(value);
        return count<0?Integer.parseInt(value):count;
    }
    static boolean meetsPhotoRequirements(JSONObject prefs,String text){
        var specs=prefs.getJSONObject("photoNeeds");
        if(specs==null||specs.isEmpty())return true;
        String scope=text.replaceAll("\\s+","").replaceAll("(?:不含|不提供|不包含|另购|另付)[^，。；·]*","");
        var camera=CAMERAS.matcher(scope);
        int cameras=camera.find()?cameraCount(camera.group(1)):scope.contains("双摄影与双摄像")?4:0;
        var retouch=RETOUCH.matcher(scope);
        return cameras>=number(specs,"cameras",0) && (retouch.find()?Integer.parseInt(retouch.group(1)):0)>=number(specs,"photos",0)
                && WeddingPlanner.units(scope,"小时")>=number(specs,"duration",0);
    }
    static boolean hasPhotoRequirements(String text){
        String q=text.replaceAll("\\s+","");
        return CAMERAS.matcher(q).find() || RETOUCH.matcher(q).find() || PHOTO_TIME.matcher(q).find()
                || q.matches(".*(取消拍摄要求|取消摄影要求|机位不限|精修不限|拍摄时长不限).*");
    }
    private static JSONObject photoNeeds(JSONObject prior,String text){
        var needs=new JSONObject();
        var old=prior.get("photoNeeds") instanceof JSONObject obj?obj:null;
        for(var key:List.of("cameras","photos","duration")){
            int value=number(old,key,0);
            if(value>0 && value<=9999)needs.put(key,value);
        }
        String q=text.replaceAll("\\s+","");
        if(q.matches("(?s).*(取消拍摄要求|取消摄影要求|摄影恢复默认|摄影不限).*"))needs.clear();
        if(q.contains("机位不限"))needs.remove("cameras");
        if(q.contains("精修不限"))needs.remove("photos");
        if(q.contains("拍摄时长不限"))needs.remove("duration");
        var camera=CAMERAS.matcher(q);
        while(camera.find())needs.put("cameras",cameraCount(camera.group(1)));
        var photos=RETOUCH.matcher(q);
        while(photos.find())needs.put("photos",Integer.parseInt(photos.group(1)));
        var hours=PHOTO_TIME.matcher(q);
        while(hours.find())needs.put("duration",Integer.parseInt(hours.group(1)));
        return needs;
    }
    static void apply(JSONObject p,JSONObject prior,JSONObject ai,String text) {
        var focus=groups(prior,"priorities");
        var simple=groups(prior,"economize");
        String level=string(prior,"level");
        if(text.matches("(?s).*(优先省钱|越省越好|经济版|基础版|精简版|选便宜|预算紧张|能省则省).*"))level="essential";
        else if(text.matches("(?s).*(臻享|豪华|高配|顶配|拉满|用足预算|预算用足|充分利用预算|尽量用完|充分使用预算).*"))level="complete";
        else if(text.matches("(?s).*(品质版|品质优先|均衡搭配|性价比|提高品质|品质升级).*"))level="quality";
        // 重新节省指定金额时，以刚选的方案为基准。沿用旧档位会对新上限再打一次折扣。
        else if(text.matches("(?s).*(自动搭配|你来决定|按预算推荐).*") || saving(text)!=null)level="";
        if(TIERS.contains(level))p.put("level",level);
        boolean reset=text.matches("(?s).*(取消偏好|不分主次|均衡搭配|均衡分配|没有偏好|清空偏好|重新选择重点).*");
        if(reset){focus.clear();simple.clear();}
        var local=new LinkedHashSet<String>();
        var omit=p.getJSONArray("omit");
        var pins=p.getJSONObject("pinned");
        var needed=new LinkedHashSet<String>();
        for(var v:array(prior,"required"))if(v instanceof String label && EXTRAS.contains(label))needed.add(label);
        boolean named=false;
        for(String clause:clauses(text)) {
            String c=clause.replaceAll("\\s+","");
            boolean basic=c.matches(".*("+BASIC+").*");
            boolean neutral=c.matches(".*(取消.{0,8}优先|不再优先|不在意|不用优先|不要优先|不看重|不重视|恢复默认|取消.{0,8}从简).*");
            boolean important=!basic && !neutral && c.matches(".*("+FOCUS+").*");
            for(var i:INTERESTS){
                if(!c.matches(".*("+i.words+").*"))continue;
                named=true;
                var labels=namedLabels(i,c);
                String join="(?:和|、|与|及|还有)";
                String before="(?:(?:"+SERVICES+")"+join+"){0,9}(?:"+i.words+")";
                String after="(?:"+i.words+")(?:"+join+"(?:"+SERVICES+")){0,9}";
                boolean out=!neutral && !c.matches(".*取消.{0,8}(上限|限额|要求).*") && (c.matches(".*(?:自备|已订好?|不用|不需要|去掉|取消|不含|不要|不安排)(?:再)?"+before+".*")
                        || c.matches(".*"+after+"(?:我|我们|已|已经|都|由我|自己){0,3}(?:另算|自备|自己准备|自行准备|自己安排|订好了?|已订|不需要|不要了|不用了).*"));
                boolean required=!out && (c.matches(".*(?:加回|恢复|重新加|加上|要有|需要|安排|包括|含|保留|留下|一定要|必须有)"+before+".*")
                        || c.matches(".*"+after+"(?:都)?(?:必须有|一定要有|不能少|不可少).*"));
                boolean add=!out && (important || required);
                if(neutral||out){focus.remove(i.name);local.remove(i.name);simple.remove(i.name);}
                else if(basic){simple.add(i.name);focus.remove(i.name);local.remove(i.name);}
                else if(important){local.add(i.name);simple.remove(i.name);}
                if(out || add)for(String label:labels){
                    if("婚车".equals(label))p.put("car",add);
                    if("婚戒".equals(label))p.put("rings",add);
                    if(out){if(!omit.contains(label))omit.add(label);needed.remove(label);pins.remove(label);}
                    else {
                        omit.removeIf(label::equals);
                        if(required && EXTRAS.contains(label))needed.add(label);
                    }
                }
                if(c.matches(".*(重新选|解除锁定|解除固定|允许更换|不再固定|重新搭配).*"))labels.forEach(pins::remove);
            }
        }
        if(!named && !reset && local.isEmpty() && !text.isBlank() && text.matches("(?s).*("+FOCUS+").*"))
            local.addAll(groups(ai,"priorities"));
        if(!local.isEmpty()){
            if(!text.matches("(?s).*(也要|也想|再加|还要|还想|同时|再把|再重视).*"))focus.clear();
            focus.addAll(local);focus.removeAll(simple);
            if("essential".equals(level)&&!text.matches("(?s).*(经济版|基础版|优先省钱).*"))p.remove("level");
        }
        if(!focus.isEmpty() && text.matches("(?s).*(其余|别的|其他|其它).{0,6}("+BASIC+").*")){
            for(var item:INTERESTS)if(!focus.contains(item.name)
                    && (!item.name.equals("婚车")||p.getBooleanValue("car"))
                    && (!item.name.equals("婚戒")||p.getBooleanValue("rings")))simple.add(item.name);
        }
        p.put("priorities",new JSONArray(focus));
        p.put("economize",new JSONArray(simple));
        p.put("required",new JSONArray(needed));
        p.put("limits",itemLimits(prior,text));
        p.put("photoNeeds",photoNeeds(prior,text));
    }
    static void keepChoices(JSONObject p,String text,JSONObject before) {
        if(before==null || !text.matches("(?s).*(不变|保留|不动|别换|不要换|保持|锁定|沿用).*"))return;
        for(String clause:clauses(text)) {
            if(!clause.matches(".*(不变|保留|不动|别换|不要换|保持|锁定|沿用).*") || clause.contains("解除锁定"))continue;
            for(var interest:INTERESTS)if(clause.matches(".*("+interest.words+").*")){
                var names=namedLabels(interest,clause);
                for(var value:before.getJSONArray("items"))if(value instanceof JSONObject row && names.contains(row.getString("label"))
                        && !row.getBooleanValue("locked") && !p.getJSONArray("omit").contains(row.get("label")))
                    p.getJSONObject("pinned").put(row.getString("label"),row.getString("id")+":"+row.getString("planNo"));
            }
        }
    }
    private static final String DIGITS="零一二三四五六七八九";
    private static final Pattern CHINESE=Pattern.compile("[零一二三四五六七八九十百千万]+");
    private static String normalizeAmount(String text){
        String q=java.text.Normalizer.normalize(text,java.text.Normalizer.Form.NFKC).replaceAll("\\s+","")
                .replaceAll("(?<=\\d),(?=\\d{3}(?:\\D|$))","").replace('两','二')
                .replaceAll("([万千百])(?=\\d{1,4}(?:人|位|桌|辆|月|年|日))","$1，");
        String original=q;
        q=CHINESE.matcher(q).replaceAll(m->{
            String part=m.group();
            if(!part.matches(".*[零一二三四五六七八九十].*") || !part.matches(".*[百千万].*"))return part;
            boolean arabicPrefix=m.start()>0 && Character.isDigit(original.charAt(m.start()-1));
            if(arabicPrefix)return part;
            long total=0,section=0;
            int digit=0,lastUnit=1;
            for(char c:part.toCharArray()){
                int d=DIGITS.indexOf(c);
                if(d>=0){digit=d;if(d==0)lastUnit=1;continue;}
                if(c=='万'){
                    if(total!=0)return part;
                    total=(section+digit)*10000L;section=0;
                    lastUnit=10000;
                }else{
                    lastUnit=c=='千'?1000:c=='百'?100:10;
                    section+=(long)Math.max(1,digit)*lastUnit;
                }
                digit=0;
            }
            return Long.toString(total+section+(long)digit*Math.max(1,lastUnit/10));
        });
        // 三万五、3 万 5 千等口语金额。不能吞掉后面的 32 人或婚期。
        return Pattern.compile("(\\d{1,6})万([0-9])千?(?![0-9人位年月日桌辆])").matcher(q)
                .replaceAll(m->m.group(1)+m.group(2)+"000");
    }
    private static BigDecimal money(java.util.regex.Matcher match){
        var amount=decimal(match.group(1));
        int unit=switch(Objects.toString(match.group(2),"")){case "万","w","W"->10000;case "千"->1000;case "百"->100;default->1;};
        return amount==null?null:amount.multiply(BigDecimal.valueOf(unit));
    }
    private static boolean itemBefore(String q,int start){
        return q.substring(0,start).matches(".*(?:"+SERVICES+"|单项|单个|每项|酒水|布场)(?:的|这项|这部分)?$");
    }
    // “一整套20万的方案”没有“预算”二字。只在金额直接修饰整套方案时采用它。
    private static final Pattern PLAN_PRICE=Pattern.compile("(?<![0-9.])"+NUMBER+
            "(?:块钱|块|元)?(?:左右|以内|上下)?(?:的)?(?:整套|全套)?(?:婚礼|婚庆)?(?:策划)?方案");
    private static BigDecimal planPrice(String q){
        var match=PLAN_PRICE.matcher(q);
        while(match.find()){
            String prefix=q.substring(0,match.start()).replaceFirst("(?:一整套|一套|整套|全套|一个)?[￥¥]?$","");
            if(itemBefore(prefix,prefix.length()) || prefix.matches(".*(?:预留|备用金|再省|省下|少花|定金|押金|尾款|每桌|每人|单价)$"))continue;
            return money(match);
        }
        return null;
    }
    static boolean freshPlan(String text){
        String q=normalizeAmount(text);
        return q.matches(".*(?:一整套|全套|一套|全新|重新做|重新写).*(?:方案|婚礼计划).*")
                && !q.matches(".*(?:沿用|保持|不变|保留|原来|之前|上一版|在此基础|改成|改为|调到|调整|换成|再省).*")
                && (budget(text)!=null || q.matches(".*(?:全新|重新做|重新写|按我的预算|按我的婚礼资料).*"));
    }
    static BigDecimal budget(String text){
        String q=normalizeAmount(text);
        var limit=Pattern.compile("(?:总预算|整体预算|婚礼预算|总价|总共|一共|我只有|总花费|总费用|整场婚礼|整场|预算)(?:为|是|有|只有|在|改为|提高到|调整到|上限|调整为|改到|改成|降到|控制在|不超过|不能超过|最多花|最多|到|约|大约|[：:])?[￥¥]?"+NUMBER+"(?!人|位|桌|辆|年|月|日|小时|机位|张)").matcher(q);
        while(limit.find())if(!itemBefore(q,limit.start()))return money(limit);
        var reverse=Pattern.compile("(?<![0-9.])"+NUMBER+"(?:块钱|块|元)?(?:的)?(?:总预算|婚礼预算|预算|办一场婚礼|办婚礼|婚礼(?:怎么安排|[，,。！？!?]|$))").matcher(q);
        while(reverse.find())if(!itemBefore(q,reverse.start()))return money(reverse);
        var plan=planPrice(q);
        if(plan!=null)return plan;
        // “6 万以内，想办午宴”是总额，“摄影 1 万以内”和“1 万以内的摄影”都不能覆盖总额。
        var openingCap=Pattern.compile("^(?:希望|尽量|想)?(?:控制在|在)?[￥¥]?"+NUMBER+CAP_END+"(?=[，,。！？!?]|$|办|做|安排|搞定|婚礼)").matcher(q);
        if(openingCap.find())return money(openingCap);
        if(text.strip().matches("(?s)^[0-9一二三四五六七八九十两.\\s]+(?:万|w|W)(?:元|块钱)?(?:[，,。]|$).*")){
            var opening=Pattern.compile("^"+NUMBER).matcher(q);
            if(opening.find())return money(opening);
        }
        return null;
    }
    static BigDecimal reserve(String text){
        var m=Pattern.compile("(?:预留|备用金|留出|留)(?:为|是|改为|调整为|约|[：:])?[￥¥]?"+NUMBER).matcher(normalizeAmount(text));
        if(m.find())return money(m);
        m=Pattern.compile(NUMBER+"(?:块钱|块|元)?(?:作|做|当)?备用").matcher(normalizeAmount(text));
        return m.find()?money(m):null;
    }
    static BigDecimal saving(String text){
        var m=Pattern.compile("(?:再省|省下|省|节约|少花|再减|降低|便宜)(?:去|下|至少|约|大概)?[￥¥]?"+NUMBER).matcher(normalizeAmount(text));
        return m.find()?money(m):null;
    }
}
