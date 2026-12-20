package com.xf.service.assistant;

import com.alibaba.fastjson2.JSONObject;
import com.xf.service.assistant.WeddingPlanner.Option;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.regex.Pattern;

import static com.xf.service.assistant.AssistantData.*;

/** 每个项目选一个套餐，用实际新增的服务内容比较整套组合。价格只作为约束和同分时的取舍依据。 */
final class PlanOptimizer {
    private PlanOptimizer(){}
    record Slot(String label,List<Option> options,boolean optional,String pin) {}
    record Candidate(Slot slot,Option option,BigDecimal spend,int value,List<String> evidence,boolean priority) {}
    record Bundle(List<Candidate> items,BigDecimal cost,int value,int covered) {
        private Bundle add(Candidate c) {
            var next=new ArrayList<>(items);
            next.add(c);
            return new Bundle(next,cost.add(c.spend),value+c.value,covered+(c.slot.optional?0:1));
        }
    }
    record Selection(Bundle economy,Bundle quality,Bundle premium,boolean incomplete) {}
    // 同组项目相邻排列。组内保留已占用的单项额度，过了这一组即可继续合并等价组合。
    private record State(Set<Long> merchants,BigDecimal groupCost) {}
    static String ref(Option o){return o.shop().getId()+":"+o.no();}

    // 明确选择的套餐保留。缺乏人数、桌数或亲友造型需求时，不把批量规格当成品质升级。
    private static boolean fitsScale(Slot slot,Option o,JSONObject prefs){
        if(!slot.pin.isBlank())return true;
        int guests=number(prefs,"guests",0);
        String style=string(prefs,"style");
        String summary=o.summary();
        return switch(slot.label){
            case "新娘妆造" -> !o.detail().contains("两位母亲") || style.matches(".*(母亲|妈妈|亲友妆|家庭跟妆).*");
            case "随身花艺" -> !summary.contains("伴娘花") || style.contains("伴娘");
            case "现场花艺" -> {
                int tables=WeddingPlanner.units(summary,"桌(?!花)");
                int seats=WeddingPlanner.units(summary,"席");
                yield (tables<=1 || guests>0 && tables<=(guests+5)/6)
                        && (seats==0 || seats<=Math.max(16,(guests*3+1)/2));
            }
            case "甜品","回礼" -> {
                int size=WeddingPlanner.units(summary,slot.label.equals("回礼")?"盒|份|人":"枚|份|人|颗");
                // 保留目录最小可订规格，避免 16 人的小宴自动订购数百份甜品。
                yield size<=Math.max(40,(guests*3+1)/2) || !slot.optional && slot.options.get(0)==o;
            }
            default -> true;
        };
    }

    /** 同一组未决商家的组合，只保留覆盖最全且没有被更低价、更高分组合取代的方案。 */
    private static final class Frontier {
        private int covered=-1;
        private final NavigableMap<BigDecimal,Bundle> choices=new TreeMap<>();
        void offer(Bundle next){
            if(next.covered<covered)return;
            if(next.covered>covered){choices.clear();covered=next.covered;}
            var cheaper=choices.floorEntry(next.cost);
            if(cheaper!=null && cheaper.getValue().value>=next.value)return;
            choices.put(next.cost,next);
            var it=choices.tailMap(next.cost,false).values().iterator();
            while(it.hasNext()){
                if(it.next().value>next.value)break;
                it.remove();
            }
        }
    }
    static Selection choose(List<Slot> slots,JSONObject prefs,Map<Long,BigDecimal> credits,BigDecimal allowance){
        var states=new LinkedHashMap<State,Frontier>();
        var start=new Frontier();
        start.offer(new Bundle(List.of(),BigDecimal.ZERO,0,0));
        var empty=new State(Set.of(),BigDecimal.ZERO);
        states.put(empty,start);
        var limits=prefs.getJSONObject("limits");
        var future=new HashMap<Long,Integer>();
        var pinned=new HashSet<Long>();
        for(int n=0;n<slots.size();n++){
            var slot=slots.get(n);
            for(var o:slot.options){
                future.put(o.shop().getId(),n);
                if(ref(o).equals(slot.pin))pinned.add(o.shop().getId());
            }
        }
        for(int n=0;n<slots.size();n++){
            Slot slot=slots.get(n);
            String group=PlanPreferences.group(slot.label);
            BigDecimal cap=decimal(string(limits,group));
            BigDecimal individual=decimal(string(limits,slot.label));
            boolean continued=cap!=null && n+1<slots.size() && group.equals(PlanPreferences.group(slots.get(n+1).label));
            List<Candidate> candidates=new ArrayList<>();
            for(var o:slot.options){
                if(!slot.pin.isBlank()?!slot.pin.equals(ref(o)):pinned.contains(o.shop().getId()))continue;
                if(!fitsScale(slot,o,prefs))continue;
                if(individual!=null && o.net().compareTo(individual)>0)continue;
                var credit=credits.getOrDefault(o.shop().getId(),BigDecimal.ZERO);
                candidates.add(rate(slot,o,prefs,o.net().subtract(credit).max(BigDecimal.ZERO)));
            }
            // 从简项目保持已选档位或最低有效价，不给它分配升级款。
            if(array(prefs,"economize").contains(PlanPreferences.group(slot.label)) && !candidates.isEmpty()){
                var min=candidates.stream().map(Candidate::spend).min(BigDecimal::compareTo).orElseThrow();
                candidates.removeIf(c->c.spend.compareTo(min)>0);
            }
            var next=new LinkedHashMap<State,Frontier>();
            for(var entry:states.entrySet()){
                var state=entry.getKey();
                var retained=new HashSet<>(state.merchants);
                int index=n;
                retained.removeIf(id->future.get(id)<=index);
                // 跳过仅用于可选项、目录缺项或同一商家的冲突。必选项目的覆盖率始终优先。
                var skip=next.computeIfAbsent(new State(Set.copyOf(retained),continued?state.groupCost:BigDecimal.ZERO),k->new Frontier());
                for(Bundle bundle:entry.getValue().choices.values())skip.offer(bundle);
                for(Candidate c:candidates){
                    long id=c.option.shop().getId();
                    if(state.merchants.contains(id))continue;
                    BigDecimal gross=cap==null?BigDecimal.ZERO:state.groupCost.add(c.option.net());
                    if(cap!=null && gross.compareTo(cap)>0)continue;
                    var used=new HashSet<>(retained);
                    if(future.get(id)>n)used.add(id);
                    var frontier=next.computeIfAbsent(new State(Set.copyOf(used),continued?gross:BigDecimal.ZERO),k->new Frontier());
                    for(Bundle bundle:entry.getValue().choices.values())frontier.offer(bundle.add(c));
                }
            }
            states=next;
        }
        var options=states.get(empty).choices;
        var economy=options.firstEntry().getValue();
        boolean missing=economy.covered<slots.stream().filter(s->!s.optional).count();
        if(missing || allowance==null || allowance.compareTo(economy.cost)<=0)
            return new Selection(economy,economy,economy,missing);
        // 品质版保留约三成可升级余量，臻享版允许动用全部余量，两者都不触碰备用金。
        var mid=economy.cost.add(allowance.subtract(economy.cost).multiply(new BigDecimal("0.70")).setScale(2,RoundingMode.DOWN));
        var quality=options.floorEntry(mid).getValue();
        var premium=options.floorEntry(allowance).getValue();
        return new Selection(economy,quality,premium,false);
    }

    private static class Features {
        final String text;
        final List<String> evidence=new ArrayList<>();
        int value;
        Features(String text){
            // 否定和另收费说明不能变成正向证据。
            this.text=text.replaceAll("(?<=\\d)\\s+(?=\\d)","·").replaceAll("\\s+","")
                    .replaceAll("(?:不含|不包含|不提供|未含|另购|另付|不支持|不包括|需自备|无法)[^，。；·]*","")
                    .replaceAll("[^，。；·]*(?:另计|另收费|需另付|需加价|费用另算|不包含)"," ");
        }
        void match(int points,String regex,String reason){
            if(Pattern.compile(regex).matcher(text).find()){
                value+=points;
                if(!evidence.contains(reason))evidence.add(reason);
            }
        }
        void quantity(String regex,int step,int maximum,String prefix,String suffix){
            var m=Pattern.compile("(?<!\\d)"+regex).matcher(text);
            int best=0;
            while(m.find())best=Math.max(best,Integer.parseInt(m.group(1)));
            if(best==0)return;
            value+=Math.min(maximum,best/step);
            evidence.add(prefix+best+suffix);
        }
    }
    private static Candidate rate(Slot slot,Option o,JSONObject prefs,BigDecimal spend){
        var label=slot.label;
        var f=new Features(o.title()+"·"+o.summary()+"·"+o.detail());
        var focus=array(prefs,"priorities");
        boolean priority=focus.contains(PlanPreferences.group(label));
        String style=string(prefs,"style");
        boolean simple=array(prefs,"economize").contains(PlanPreferences.group(label));
        for(String word:List.of("茶园","湖畔","草坪","森系","复古","中式","法式","简约","自然","花园","纪实","电影","双语","长桌","丝绒","户外","室内","接送","住宿"))
            if(style.contains(word) && (f.text.contains(word)||o.shop().getName().contains(word))){f.value+=12;f.evidence.add("契合"+word+"偏好");break;}
        switch(label){
            case "场地与餐饮" -> {
                f.match(5,"雨备|雨天|室内备选","有雨天备选");
                f.match(5,"接送|接驳","包含接送");
                f.match(4,"茶园拍摄|合影|拍摄小径","有拍摄区域");
                f.match(4,"住宿|客房","含住宿");
                f.match(4,"独享|包场|包下","独立使用空间");
                f.match(3,"分享午宴|杭帮菜|菜单|晚宴餐","列明餐食");
            }
            case "摄影摄像" -> {
                f.quantity("(\\d{1,2})小时",1,16,""," 小时拍摄");
                f.quantity("精修(\\d{1,4})张",12,18,"精修 "," 张");
                f.match(5,"双机位|(?<!\\d)2机位","双机位");
                f.match(10,"三机位|(?<!\\d)3机位","三机位");
                f.match(15,"四机位|(?<!\\d)4机位|双摄影与双摄像","四机位");
                f.match(5,"仪式纪录|仪式实录|仪式全片","含仪式记录");
                f.match(3,"当晚|当天快剪|当日预告","当天可看预告");
                f.match(2,"仪式原声","含仪式原声");
                f.match(2,"含一次修改","含一次成片修改");
            }
            case "新娘妆造" -> {
                f.quantity("(\\d{1,2})小时",1,12,""," 小时服务");
                f.match(5,"含试妆|到店试妆|试妆1次|婚前试妆|一次试妆","含试妆");
                f.match(5,"全程补妆|全天补妆","全程补妆");
                f.match(3,"新郎妆发|新郎造型|含新郎|负责新郎","兼顾新郎造型");
                f.match(3,"2位造型师|双人团队","双人造型团队");
            }
            case "新娘礼服","新郎礼服" -> {
                f.match(6,"可拆|双造型","可切换造型");
                f.match(3,"两件衬衫","两件衬衫");
                f.match(5,"两次试衣|2次试身|3次试衣|两次试身","多次试衣调整");
                f.match(7,"量身|量体|手工定制|双场合定制","量身定制");
                f.match(3,"送还|取送","安排取送");
                f.match(3,"留存|收藏盒","可留存");
                f.match(3,"婚后一次腰围微调","婚后可微调腰围");
            }
            case "仪式主持" -> {
                f.match(5,"彩排|走台","含彩排或走台");
                f.match(5,"采访|访谈","婚前访谈");
                f.match(5,"现场助理|助理配合|1位助理","现场助理配合");
                f.match(3,"定制仪式稿|发言辅导","仪式稿或发言辅导");
                f.quantity("(\\d{1,2})小时",2,5,""," 小时服务");
            }
            case "随身花艺" -> {
                f.quantity("手捧(\\d{1,2})束",1,3,"手捧 "," 束");
                f.quantity("胸花(\\d{1,2})枚",1,8,"胸花 "," 枚");
                f.match(3,"父母|亲友花","含亲友用花");
                f.match(2,"分时配送","分时配送");
            }
            case "现场花艺" -> {
                f.value+=8;
                f.match(4,"迎宾|入口","迎宾区花艺");
                f.match(4,"主景|主舞台|誓言桌|仪式区|证婚|舞台花景","仪式区布置");
                f.match(4,"桌花|主桌|长桌|宴会区","宴席布置");
                f.match(3,"驻场|巡场|场勘|撤场|回收","现场配套服务");
                f.match(3,"定制配色|设计调整|布置图","配色或布置设计");
            }
            case "婚车" -> {
                f.quantity("(\\d{1,2})小时",1,10,""," 小时用车");
                f.quantity("(\\d{1,3})公里",15,8,""," 公里");
                f.match(3,"花饰|车花|丝带","婚车装饰");
            }
            case "婚戒" -> {
                f.match(5,"双人定制|手绘|专属","专属设计");
                f.match(3,"翻新|养护|尺寸调整","含后续维护");
                f.match(2,"纹理调整|刻字|刻印","可定制刻印或纹理");
            }
            case "甜品","回礼" -> {
                f.value+=18;
                var size=Pattern.compile("\\d{1,4}\\s*(?:"+(label.equals("回礼")?"盒|份|人":"枚|份|颗|人")+")").matcher(o.summary());
                if(size.find())f.evidence.add(size.group());
                f.match(3,"试吃|打样","含试吃或打样");
                f.match(2,"冷链配送|分批配送|驻场人员","含配送或驻场");
                f.match(2,"寄语卡|定制一款|造景","有定制或陈列服务");
            }
        }
        if(o.shop().isFavorite()){f.value+=4;f.evidence.add("已收藏的商家");}
        // 缺乏额外服务证据时不因价格、档位编号更高而加分。
        int score=slot.optional && simple?0:(priority?4:1)*f.value;
        return new Candidate(slot,o,spend,score,List.copyOf(f.evidence),priority);
    }
}
