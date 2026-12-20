package com.xf.service.assistant;

import com.alibaba.fastjson2.*;
import com.xf.entity.*;
import com.xf.mapper.*;
import com.xf.service.MerchantService;
import com.xf.util.Check;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.LocalDateTime;
import java.util.*;
import static com.xf.service.assistant.AssistantData.*;

/** 商家确认的公开资料、模板和识图草稿。仅写入当前商家自己的服务。 */
@Service
public class ShopDrafts {
    private final AssistantMapper db;
    private final MerchantMapper owners;
    private final MerchantService merchants;
    private final PromotionService promotions;
    public ShopDrafts(AssistantMapper db,MerchantMapper owners,MerchantService merchants,PromotionService promotions) {
        this.db=db;this.owners=owners;this.merchants=merchants;this.promotions=promotions;
    }
    public JSONObject profile(UserInfo actor) {
        var row=db.item(actor.getId(),"shop",false);
        if(row==null) return object("contact","","phone",actor.getPhone(),"address",actor.getCity(),"templates",new JSONArray(),"revision",0);
        return payload(row,"PROFILE");
    }
    @Transactional
    public JSONObject settings(UserInfo actor,JSONObject raw) {
        String contact=Check.text(string(raw,"contact"),"公开联系人",40,true);
        String phone=Check.phone(string(raw,"phone"),true);
        String address=Check.text(string(raw,"address"),"服务地区",100,true);
        var templates=new JSONArray();
        Check.require(array(raw,"templates").size()<=12,"最多保存 12 个常用模板");
        var names=new HashSet<String>();
        for (Object entry:array(raw,"templates")) {
            Check.require(entry instanceof JSONObject,"请检查模板内容");
            JSONObject t=(JSONObject)entry;
            String name=Check.text(string(t,"name"),"模板名",30,true);
            String category=string(t,"category"); Check.category(category);
            Check.require(names.add(name),"模板名称不能重复");
            templates.add(object("name",name,"category",category,"price",amount(t,"price"),
                    "scope",Check.text(string(t,"scope"),"包含内容",180,true),"automatic",Boolean.TRUE.equals(t.get("automatic"))));
        }
        JSONObject data=object("contact",contact,"phone",phone,"address",address,"templates",templates);
        long owner=actor.getId(); owners.lockOwner(owner);
        var existing=db.item(owner,"shop",true);
        int revision=existing==null?0:((Number)existing.get("revision")).intValue();
        Check.require(number(raw,"revision",-1)==revision,"店铺资料已更新，请重新打开");
        var next=row(owner,"shop","PROFILE","公开资料",data);
        next.put("revision",revision);
        Check.updated(existing==null?db.insertItem(next):db.updateItem(next));
        return profile(actor);
    }
    public JSONObject home(UserInfo actor) {
        db.expireDrafts(actor.getId(),LocalDateTime.now(ZONE).minusDays(30));
        var q=new MerchantQuery(); q.restrictToShop(null);
        var list=merchants.getAll(actor.getId(),q);
        var services=list.stream().map(m->object("id",m.getId(),"name",m.getName(),"category",m.getCategory(),
                "price",m.getPrice(),"version",m.getVersionNo(),"published",m.getPublished(),"plans",m.getPlans())).toList();
        return object("profile",profile(actor),"services",services,"offers",db.offers(actor.getId(),null),
                "drafts",db.recent(actor.getId(),"DRAFT"),"published",db.recent(actor.getId(),"PUBLISHED"));
    }
    public JSONObject draft(long owner,String key) {
        var item=db.item(owner,key,false);
        var d=payload(item,"DRAFT"); d.put("image",item.get("cover"));
        return d;
    }
    public JSONObject existing(long owner,String key) {
        var old=db.item(owner,key,false);
        if(old==null)return null;
        if("PUBLISHED".equals(old.get("kind")))return receipt(old);
        return object("draft",draft(owner,key),"text","已恢复这次上传的草稿。");
    }
    private JSONObject receipt(Map<String,Object> item) {
        return object("published",item.get("linkedid"),"text","这次上新已处理，服务编号 #"+item.get("linkedid")+"。未重复发布。");
    }
    private Long match(long owner,String fingerprint,String visual) {
        Long exact=db.similar(owner,fingerprint);
        if(exact!=null||!visual.matches("[0-9a-f]{16}"))return exact;
        long target=Long.parseUnsignedLong(visual,16);
        for(var item:db.recentImages(owner)) {
            String old=string(JSON.parseObject((String)item.get("payload")),"visual");
            if(old.matches("[0-9a-f]{16}") && Long.bitCount(Long.parseUnsignedLong(old,16)^target)<=5)
                return ((Number)item.get("linkedid")).longValue();
        }
        return null;
    }
    @Transactional
    public JSONObject store(UserInfo actor,String key,JSONObject d,String image,boolean publish) {
        long owner=actor.getId(); owners.lockOwner(owner);
        var prior=existing(owner,key);
        if(prior!=null)return prior;
        String fingerprint=digest(image);
        Long similar=match(owner,fingerprint,string(d,"visual"));
        if(similar!=null) {
            d.put("similar",similar); d.put("warning","本店服务 #"+similar+" 使用了相同或相似图片。可以更新原服务，或确认是新服务后另行上架。");
            publish=false;
        }
        if (number(profile(actor),"revision",0)!=number(d,"profileVersion",-1)) {
            publish=false; d.put("warning","识别期间店铺资料发生变化，请重新核对后发布。");
        }
        var record=row(owner,key,"DRAFT",string(d,"name"),d);
        record.put("cover",image); record.put("fingerprint",fingerprint);
        Check.updated(db.insertItem(record));
        if(publish) {
            d.put("key",key);d.put("revision",1);
            return publish(actor,d);
        }
        String warning=string(d,"warning");
        return object("draft",draft(owner,key),"text",warning.isBlank()?"已生成预览。请核对服务内容和报价，确认后才会公开。":warning);
    }
    private static JSONObject edited(JSONObject d,JSONObject raw) {
        if(raw.get("remember") instanceof Boolean reuse)d.put("remember",reuse);
        for(var spec:Map.of("name",60,"category",20,"contact",40,"phone",25,"address",100,"copy",120,
                "scope",230,"price",18).entrySet()) {
            String k=spec.getKey();
            if(raw.containsKey(k))d.put(k,Check.text(string(raw,k),"内容",spec.getValue(),false));
        }
        if(raw.containsKey("plans")) {
            var plans=new JSONArray();
            Check.require(array(raw,"plans").size()<=3,"每项服务最多 3 套方案，请先选择要保留的报价");
            for(Object value:array(raw,"plans")) {
                Check.require(value instanceof JSONObject,"请核对每套报价");
                JSONObject t=(JSONObject)value;
                plans.add(object("title",Check.text(string(t,"title"),"套餐名称",30,false),
                        "price",Check.text(string(t,"price"),"套餐金额",18,false),
                        "summary",Check.text(string(t,"summary"),"套餐规格",70,false),
                        "details",Check.text(string(t,"details"),"套餐明细",260,false)));
            }
            d.put("plans",plans);
        }
        if(raw.get("promo") instanceof JSONObject promo) {
            var clean=object();
            for (String name:List.of("orderStart","orderEnd","eventStart","eventEnd","discount","exclusions","planNo"))
                clean.put(name,Check.text(string(promo,name),"活动字段",name.equals("exclusions")?480:20,false));
            d.put("promo",clean);
        } else if (raw.containsKey("promo"))d.remove("promo");
        return d;
    }
    private JSONObject current(Map<String,Object> row,JSONObject raw) {
        var d=payload(row,"DRAFT");
        Check.require(number(d,"revision",-1)==number(raw,"revision",0),"草稿已变更，请重新打开");
        return edited(d,raw);
    }
    @Transactional
    public JSONObject save(UserInfo actor,JSONObject raw) {
        long owner=actor.getId();String key=key(raw);
        var item=db.item(owner,key,true); var d=current(item,raw);
        var row=row(owner,key,"DRAFT",string(d,"name"),d);row.put("revision",item.get("revision"));
        Check.updated(db.updateItem(row));
        return object("text","草稿已保存，仅本店可见。","draft",draft(owner,key));
    }
    @Transactional
    public JSONObject publish(UserInfo actor,JSONObject raw) {
        long owner=actor.getId();String key=key(raw);
        owners.lockOwner(owner);
        var item=db.item(owner,key,true);
        if(item!=null && "PUBLISHED".equals(item.get("kind")))return receipt(item);
        var d=current(item,raw);
        Long duplicate=match(owner,(String)item.get("fingerprint"),string(d,"visual"));
        if(duplicate!=null && (!duplicate.equals(d.getLong("similar")) || !Boolean.TRUE.equals(raw.get("confirmNew")))) {
            d.put("similar",duplicate);d.put("warning","本店服务 #"+duplicate+" 使用了相同或相似图片。请确认是否为另一项新服务。");
            var record=row(owner,key,"DRAFT",string(d,"name"),d);record.put("revision",item.get("revision"));
            Check.updated(db.updateItem(record));
            return object("text",d.get("warning"),"draft",draft(owner,key));
        }
        String category=string(d,"category");Check.category(category);
        String scope=Check.text(string(d,"scope"),"实际服务内容与规格",230,true);
        String copy=Check.text(string(d,"copy"),"宣传短句",120,true);
        String address=Check.text(string(d,"address"),"服务地区",100,true);
        if(Boolean.TRUE.equals(raw.get("remember"))) {
            var profile=profile(actor);
            settings(actor,object("revision",number(raw,"profileRevision",-1),"templates",profile.get("templates"),
                    "phone",string(d,"phone"),"contact",string(d,"contact"),"address",address));
        }
        var m=new Merchant();
        m.setCategory(category);m.setName(string(d,"name"));m.setPhone(string(d,"phone"));m.setContact(string(d,"contact"));
        m.setAddress(address);m.setImage((String)item.get("cover"));
        m.setNotes(copy+"\n服务内容："+scope);
        var plans=array(d,"plans");
        Check.require(plans.size()<=3,"请先选择要保留的三套报价");
        if(plans.isEmpty())m.setPrice(amount(d,"price"));
        else {
            for(int i=0;i<plans.size();i++) {
                var p=plans.getJSONObject(i);
                p.put("price",amount(p,"price"));
            }
            plans.sort(Comparator.comparing(v->((JSONObject)v).getBigDecimal("price")));
            m.setPrice(plans.getJSONObject(0).getBigDecimal("price"));m.setPlanData(plans.toJSONString());
        }
        long id=merchants.add(actor,m);
        JSONObject deal=null;
        if(d.get("promo") instanceof JSONObject promo) {
            int n=number(promo,"planNo",plans.isEmpty()?0:1);
            Check.require(plans.isEmpty()?n==0:n>=1 && n<=plans.size(),"请选择活动对应的套餐");
            promo.put("planNo",n);promo.put("serviceVersion",1);
            promo.put("original",plans.isEmpty()?m.getPrice():plans.getJSONObject(n-1).getBigDecimal("price"));
            deal=promotions.create(actor,id,promo);
        }
        var record=row(owner,key,"PUBLISHED",m.getName(),object("service",id,"visual",string(d,"visual")));
        record.put("revision",item.get("revision"));record.put("linkedid",id);record.put("clearCover",true);
        Check.updated(db.updateItem(record));
        return object("published",id,"text","已上架「"+m.getName()+"」 · 服务 #"+id+"，"+
                (plans.size()>1?"起价 ":"报价 ")+yuan(m.getPrice())+"。"+(deal==null?"":"指定套餐活动已同步发布。"),"offer",deal);
    }
    public void discard(long owner,String key) {
        Check.updated(db.deleteItem(owner,key,"DRAFT"));
    }
}
