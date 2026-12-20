package com.xf.service;

import com.xf.util.WeddingForm;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

import static com.xf.service.WeddingStore.*;
import static com.xf.util.Check.require;

/** 内置页只能调整明确允许的角色和入口。核心业务不从数据库读取开关。 */
@Service
// 写入先按提交的版本号更新同一行。等待其他写入提交后，按最新版本重新判断条件，
// 旧表单更新零行并返回 409。跨表读取使用同一快照，确保版本、菜单和正文始终对应。
@Transactional(isolation=Isolation.READ_COMMITTED)
public class PageService {
    public static class Unavailable extends RuntimeException {}
    public static class Stale extends RuntimeException {}
    private static final String CUSTOMER="CUSTOMER", MERCHANT="MERCHANT";
    private static final String SUMMARY="id,title,audience,page_type,page_url,icon_code,icon_svg,hide_open,published,sort_no,updated_at";
    private static final String DETAIL=SUMMARY+",article_body,cover_image";
    private final WeddingStore db;
    public PageService(WeddingStore db) { this.db=db; }

    private record Feature(String code,String customer,String merchant,String icon,String note) {
        boolean applies(String role) {
            return CUSTOMER.equals(role)?!customer.isEmpty():MERCHANT.equals(role)&&!merchant.isEmpty();
        }
    }
    private static final List<Feature> FEATURES=List.of(
        new Feature("invitations","电子喜帖","","wedding-letter","管理个人喜帖和新邀请。已发出的回执链接仍可使用或撤销。"),
        new Feature("assistant","AI 策划","AI 上新","sparkles","客户可生成婚礼方案，商户可识图、起草和发布服务。"),
        new Feature("estimate","婚礼试算","快速上新","notebook-pen","客户按预算搭配服务，商户快速生成上新草稿。"),
        new Feature("deals","优惠中心","优惠中心","tags","控制活动浏览或管理入口。生效中的优惠仍参与预约核价。"),
        new Feature("reviews","订单评价","订单评价","badge-check","客户查看和发布评价，商户查看并回复本店评价。"),
        new Feature("seating","婚宴排座","","table-2","安排桌位和打印座次。宾客回执保留已分配的桌号。"),
        new Feature("timeline","婚礼当天","","clock","编辑、导出婚礼当天的执行单和分工。"),
        new Feature("keepsakes","礼金与纪念","","book-heart","管理礼金、回礼、相册、灵感、合同和纪念日。")
    );
    private static final Map<String,List<String>> CORE=Map.of(
        CUSTOMER,List.of("筹备工作台","筹备日程","商家资源库","我的收藏","商家对比","我的预约","婚礼预算",
                "共同备婚","宾客回执","站内消息","服务咨询","意见反馈","个人资料","修改密码","退出登录"),
        MERCHANT,List.of("我的服务","商家资源库","接单与档期","站内消息","服务咨询","意见反馈","店铺资料","修改密码","退出登录")
    );

    private static boolean optional(String role,String code) {
        return FEATURES.stream().anyMatch(page->page.code.equals(code) && page.applies(role));
    }
    @Transactional(readOnly=true)
    public boolean visible(String role,String code) {
        if ("ADMIN".equals(role)) return true;
        return optional(role,code) && db.count("SELECT COUNT(*) FROM page_hidden WHERE role_code=? AND page_code=?",role,code)==0;
    }
    @Transactional(readOnly=true)
    public void check(String role,String code) {
        if (!visible(role,code)) throw new Unavailable();
    }
    private int revision() {
        return db.count("SELECT revision_no FROM page_revision WHERE id=1");
    }
    // 一个版本覆盖角色、内容、发布状态和排序。条件更新获得行锁，旧标签页不能覆盖新配置。
    private void begin(WeddingForm f) {
        if (db.write("UPDATE page_revision SET revision_no=revision_no+1 WHERE id=1 AND revision_no=?",f.number("revision",1,Integer.MAX_VALUE))!=1)
            throw new Stale();
    }
    private Set<String> hidden(String role) {
        var keys=new LinkedHashSet<String>();
        for (var row:db.list("SELECT page_code FROM page_hidden WHERE role_code=? ORDER BY page_code",role)) {
            String code=row.get("pageCode").toString();
            if (optional(role,code)) keys.add(code);
        }
        return keys;
    }
    @Transactional(readOnly=true,isolation=Isolation.SERIALIZABLE)
    public Map<String,Object> menu(String role,int known) {
        int revision=revision();
        if (known==revision) return Map.of("revision",revision);
        var custom=db.list("""
            SELECT id,title,icon_code,icon_svg FROM custom_page
            WHERE published=TRUE AND (audience='BOTH' OR audience=?) ORDER BY sort_no,id
            """,role);
        return Map.of("revision",revision,"hidden",hidden(role),"custom",custom);
    }
    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> view(String role,long id) {
        var item=db.find("""
            SELECT id,title,page_type,page_url,article_body,cover_image,hide_open FROM custom_page
            WHERE id=? AND published=TRUE AND (audience='BOTH' OR audience=?)
            """,id,role);
        if (item==null) throw new Unavailable();
        return item;
    }
    @Transactional(readOnly=true,isolation=Isolation.SERIALIZABLE)
    public Map<String,Object> manage() {
        // 和写入保持相同的访问顺序，先取版本，再读取内容和角色开关。
        int revision=revision();
        var builtins=FEATURES.stream().map(p->Map.of("code",p.code,"customer",p.customer,
                "merchant",p.merchant,"icon",p.icon,"note",p.note)).toList();
        var custom=db.list("SELECT "+SUMMARY+" FROM custom_page ORDER BY sort_no,id");
        return Map.of("revision",revision,"builtins",builtins,"core",CORE,"custom",custom,
                "hidden",Map.of(CUSTOMER,hidden(CUSTOMER),MERCHANT,hidden(MERCHANT)));
    }
    @Transactional(readOnly=true,isolation=Isolation.SERIALIZABLE)
    public Map<String,Object> edit(long id) {
        return Map.of("revision",revision(),"item",db.one("SELECT "+DETAIL+" FROM custom_page WHERE id=?",id));
    }
    private boolean publish(WeddingForm f) {
        return "true".equals(f.choice("published","true","false"));
    }
    public Map<String,Object> builtin(WeddingForm f) {
        String role=f.choice("role",CUSTOMER,MERCHANT),code=f.value("code");
        require(optional(role,code),"仅可调整列表中的扩展页面，核心业务始终开放");
        boolean publish=publish(f);
        begin(f);
        db.write("DELETE FROM page_hidden WHERE role_code=? AND page_code=?",role,code);
        if (!publish) db.write("INSERT INTO page_hidden(role_code,page_code) VALUES(?,?)",role,code);
        return manage();
    }

    private void checkTitle(PageContent page,Long id) {
        for (var entry:CORE.entrySet()) {
            if (!"BOTH".equals(page.audience()) && !entry.getKey().equals(page.audience())) continue;
            require(!entry.getValue().contains(page.title()),"此名称已用于核心业务，请换一个菜单名称");
            for (var p:FEATURES) {
                String name=CUSTOMER.equals(entry.getKey())?p.customer:p.merchant;
                require(!name.equalsIgnoreCase(page.title()),"此名称已用于内置页面，请换一个菜单名称");
            }
        }
        require(!Set.of("页面管理","更多","全部功能","用户管理","经营概览","商家管理","预约管理").contains(page.title()),
                "此名称已用于系统导航，请换一个菜单名称");
        require(db.count("""
            SELECT COUNT(*) FROM custom_page WHERE id<>? AND LOWER(title)=LOWER(?)
            AND (audience='BOTH' OR ?='BOTH' OR audience=?)
            """,id==null?0:id,page.title(),page.audience(),page.audience())==0,"所选端已有同名页面，请换一个菜单名称");
    }
    @Transactional(readOnly=true)
    public Map<String,Object> preview(WeddingForm f) {
        var p=PageContent.read(f);
        return Map.of("title",p.title(),"pageType",p.type(),"pageUrl",p.url(),"articleBody",p.body(),
                "coverImage",p.cover(),"hideOpen",p.hideOpen());
    }
    @Transactional(readOnly=true)
    public String icon(String value) { return PageContent.validateSvg(value.strip()); }

    public Map<String,Object> save(WeddingForm f) {
        Long id=f.optionalId("id");
        var p=PageContent.read(f);
        boolean published=publish(f);
        begin(f);
        checkTitle(p,id);
        if (id==null) {
            long next=num(db.one("SELECT COALESCE(MAX(sort_no),0)+1 AS next_no FROM custom_page"),"nextNo");
            id=db.insert("""
                INSERT INTO custom_page(title,audience,page_type,page_url,article_body,cover_image,icon_code,icon_svg,hide_open,published,sort_no)
                VALUES(?,?,?,?,?,?,?,?,?,?,?)
                """,p.title(),p.audience(),p.type(),p.url(),p.body(),p.cover(),p.icon(),p.svg(),p.hideOpen(),published,next);
        } else {
            db.one("SELECT id FROM custom_page WHERE id=?",id);
            db.write("""
                UPDATE custom_page SET title=?,audience=?,page_type=?,page_url=?,article_body=?,cover_image=?,
                icon_code=?,icon_svg=?,hide_open=?,published=?,updated_at=CURRENT_TIMESTAMP WHERE id=?
                """,p.title(),p.audience(),p.type(),p.url(),p.body(),p.cover(),p.icon(),p.svg(),p.hideOpen(),published,id);
        }
        var result=new LinkedHashMap<>(manage());
        result.put("savedId",id);
        return result;
    }
    public Map<String,Object> change(WeddingForm f) {
        long id=f.id("id");
        String action=f.choice("action","publish","unpublish","up","down","delete");
        begin(f);
        var item=db.one("SELECT sort_no,published FROM custom_page WHERE id=?",id);
        switch (action) {
            case "publish","unpublish" -> db.write("UPDATE custom_page SET published=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
                    action.equals("publish"),id);
            case "delete" -> {
                require(!flag(item.get("published")),"请先下架页面，再确认删除");
                changed(db.write("DELETE FROM custom_page WHERE id=?",id));
            }
            case "up","down" -> {
                long order=num(item,"sortNo");
                var other=db.find(action.equals("up")
                        ?"SELECT id,sort_no FROM custom_page WHERE sort_no<? ORDER BY sort_no DESC LIMIT 1"
                        :"SELECT id,sort_no FROM custom_page WHERE sort_no>? ORDER BY sort_no LIMIT 1",order);
                require(other!=null,"已到达列表边界");
                changed(db.write("UPDATE custom_page SET sort_no=? WHERE id=?",num(other,"sortNo"),id));
                changed(db.write("UPDATE custom_page SET sort_no=? WHERE id=?",order,num(other,"id")));
            }
            default -> throw new IllegalArgumentException("请选择操作");
        }
        return manage();
    }
}
