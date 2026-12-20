package com.xf.service;

import com.xf.entity.UserInfo;
import com.xf.mapper.BookingMapper;
import com.xf.mapper.MerchantMapper;
import com.xf.util.Check;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.*;

import static com.xf.service.WeddingStore.*;

/** 评价沿用已完成订单，私信按本店服务和客户两个维度授权。 */
@Service
@Transactional
public class CommunityService {
    private final WeddingStore db;
    private final BookingMapper bookings;
    private final MerchantMapper merchants;
    public CommunityService(WeddingStore db,BookingMapper bookings,MerchantMapper merchants) {
        this.db=db;
        this.bookings=bookings;
        this.merchants=merchants;
    }
    @Transactional(readOnly=true)
    public int unread(long user) {
        return db.count("SELECT COUNT(*) FROM inbox_message WHERE user_id=? AND opened=FALSE",user);
    }
    @Transactional(readOnly=true)
    public Map<String,Object> inbox(long user,int page) {
        Check.require(page>0 && page<=100000,"页码无效");
        var counts=db.one("""
            SELECT COUNT(*) AS total,COUNT(CASE WHEN opened=FALSE THEN 1 END) AS unread
            FROM inbox_message WHERE user_id=?
            """,user);
        counts.put("items",db.list("""
            SELECT i.id,i.subject,i.body,i.page_code,i.opened,i.created_at,
                   c.merchant_id,c.customer_id,m.name,p.roleCode AS owner_role,p.displayName AS shop_name
            FROM inbox_message i LEFT JOIN chat_notice n ON n.notice_id=i.id
            LEFT JOIN shop_chat c ON c.id=n.chat_id LEFT JOIN merchant m ON m.id=c.merchant_id
            LEFT JOIN userProfile p ON p.userId=m.userId
            WHERE i.user_id=? ORDER BY i.id DESC LIMIT 20 OFFSET ?
            """,user,(page-1)*20));
        return counts;
    }
    public void read(long user,Long id) {
        if (id==null) db.write("UPDATE inbox_message SET opened=TRUE WHERE user_id=? AND opened=FALSE",user);
        else db.write("UPDATE inbox_message SET opened=TRUE WHERE user_id=? AND id=?",user,id);
    }
    public void review(long uid,WeddingForm f) {
        long id=f.id("id");
        var b=bookings.lockById(id);
        Check.require(b!=null && uid==b.getUserId() && "已完成".equals(b.getStatus()) && b.getMerchantId()!=null,
                "仅可评价本人已完成且仍有关联服务的订单");
        Check.require(db.count("SELECT COUNT(*) FROM service_review WHERE booking_id=?",id)==0,"这笔订单已评价");
        db.write("INSERT INTO service_review(booking_id,stars,comment_text,photo) VALUES(?,?,?,?)",id,
                f.number("stars",1,5),f.text("comment","评价",400),f.jpeg("photo"));
        long owner=num(db.one("SELECT userId AS owner_id FROM merchant WHERE id=?",b.getMerchantId()),"ownerId");
        db.tell(owner,"收到一条新评价",b.getMerchantName()+" · 订单 #"+id,"reviews");
    }
    private static final String REVIEWS="""
        SELECT r.booking_id,r.stars,r.comment_text,r.reply,r.visible,r.created_at,b.merchantId AS merchant_id,
        b.merchantName AS merchant_name,bp.title AS plan_title,CASE WHEN r.photo='' THEN 0 ELSE 1 END AS has_photo
        FROM service_review r JOIN booking b ON b.id=r.booking_id
        LEFT JOIN merchant m ON m.id=b.merchantId LEFT JOIN bookingPlan bp ON bp.bookingId=b.id
        """;
    @Transactional(readOnly=true)
    public List<Map<String,Object>> reviews(UserInfo actor,Long merchant) {
        if (merchant!=null) {
            var m=merchants.getById(actor.getId(),merchant);
            Check.require(m!=null && m.isPlatform(),"该服务不可查看");
            return db.list(REVIEWS+" WHERE b.merchantId=? AND r.visible=TRUE ORDER BY r.created_at DESC",merchant);
        }
        if (actor.isAdmin()) return db.list(REVIEWS+" ORDER BY r.created_at DESC");
        return db.list(REVIEWS+(actor.isMerchant()?" WHERE m.userId=?":" WHERE b.userId=?")+" ORDER BY r.created_at DESC",actor.getId());
    }
    @Transactional(readOnly=true)
    public Map<String,Object> photo(UserInfo actor,long id) {
        var row=db.one("""
            SELECT r.visible,r.photo,b.userId AS author_id,b.merchantId AS merchant_id FROM service_review r
            JOIN booking b ON b.id=r.booking_id WHERE r.booking_id=?
            """,id);
        if (!actor.isAdmin() && num(row,"authorId")!=actor.getId()) {
            Check.require(flag(row.get("visible")) && row.get("merchantId")!=null
                    && merchants.getById(actor.getId(),num(row,"merchantId"))!=null,"此案例未公开");
        }
        return Map.of("photo",row.get("photo"));
    }
    public void respond(UserInfo actor,WeddingForm f) {
        long id=f.id("id");
        var row=db.one("""
            SELECT m.userId AS owner_id,b.userId AS customer_id,b.merchantName AS merchant_name
            FROM booking b JOIN merchant m ON b.merchantId=m.id WHERE b.id=?
            """,id);
        Check.require(actor.isAdmin() || num(row,"ownerId")==actor.getId(),"只能回复本店的评价");
        changed(db.write("UPDATE service_review SET reply=? WHERE booking_id=?",f.text("reply","回复",400),id));
        db.tell(num(row,"customerId"),"评价有了回复",row.get("merchantName")+" · 订单 #"+id,"reviews");
    }
    public void moderate(WeddingForm f) {
        changed(db.write("UPDATE service_review SET visible=? WHERE booking_id=?",f.on("visible"),f.id("id")));
    }

    // 同一客户和服务只计一个待回复。即使通知已读，最后一句仍然决定轮到谁回复。
    private String latestChats(UserInfo actor) {
        String scope=actor.isCustomer()?" WHERE c.customer_id=? ":
                " JOIN merchant owned ON owned.id=c.merchant_id WHERE owned.userId=? ";
        return " FROM shop_chat h JOIN (SELECT MAX(c.id) AS last_id FROM shop_chat c"+scope+
                "GROUP BY c.merchant_id,c.customer_id) latest ON latest.last_id=h.id ";
    }
    @Transactional(readOnly=true)
    public Map<String,Integer> badges(UserInfo actor) {
        long user=actor.getId();
        int chats=db.count("SELECT COUNT(*) "+latestChats(actor)+" WHERE h.from_shop=?",user,actor.isCustomer());
        int feedback=actor.isAdmin()?db.count("SELECT COUNT(*) FROM site_feedback WHERE replied_at IS NULL"):
                db.count("SELECT COUNT(*) FROM site_feedback WHERE author_id=? AND replied_at IS NOT NULL AND reply_seen=FALSE",user);
        return Map.of("inbox",unread(user),"chats",chats,"feedback",feedback);
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> threads(UserInfo actor) {
        var rows=db.list("""
                SELECT h.id,h.merchant_id,h.customer_id,m.name,h.body,h.created_at,h.from_shop,
                       p.roleCode AS owner_role,p.displayName AS shop_name
                """+latestChats(actor)+"""
                JOIN merchant m ON m.id=h.merchant_id JOIN userProfile p ON p.userId=m.userId
                ORDER BY h.id DESC
                """,actor.getId());
        for (var row:rows) row.put("pending",flag(row.get("fromShop"))==actor.isCustomer());
        return rows;
    }
    private long chatParty(UserInfo actor,long service,Long customer) {
        if (actor.isCustomer()) return actor.getId();
        Check.require(customer!=null && db.count("""
            SELECT COUNT(*) FROM merchant m WHERE m.id=? AND m.userId=? AND (
                EXISTS (SELECT 1 FROM shop_chat c WHERE c.merchant_id=m.id AND c.customer_id=?)
                OR EXISTS (SELECT 1 FROM booking b JOIN fulfillment f ON f.booking_id=b.id
                    WHERE b.merchantId=m.id AND b.userId=? AND f.seller_id=m.userId
                    AND b.status IN ('待审核','已确认','已完成')))
            """,service,actor.getId(),customer,customer)>0,"只能联系咨询过本店或有本店预约的客户");
        return customer;
    }
    @Transactional(readOnly=true)
    public List<Map<String,Object>> history(UserInfo actor,long service,Long customer,Long before,Long after) {
        long client=chatParty(actor,service,customer);
        if (after!=null) {
            Check.require(after>=0 && before==null,"消息范围无效");
            var updates=db.list("""
                SELECT id,from_shop,body,created_at FROM shop_chat WHERE merchant_id=? AND customer_id=? AND id>?
                ORDER BY id LIMIT 100
                """,service,client,after);
            Collections.reverse(updates);
            return updates;
        }
        return db.list("""
            SELECT id,from_shop,body,created_at FROM shop_chat WHERE merchant_id=? AND customer_id=? AND id<?
            ORDER BY id DESC LIMIT 100
            """,service,client,before==null?Long.MAX_VALUE:before);
    }
    public void seen(UserInfo actor,WeddingForm f) {
        long id=f.id("merchantId");
        long client=chatParty(actor,id,f.optionalId("customerId"));
        readThrough(actor.getId(),id,client,f.id("through"));
    }
    // 只读到本次实际显示的消息，不能把同时收到的下一条或其他会话一起清掉。
    private void readThrough(long user,long merchant,long client,long through) {
        db.write("""
            UPDATE inbox_message SET opened=TRUE WHERE user_id=? AND opened=FALSE AND id IN
              (SELECT n.notice_id FROM chat_notice n JOIN shop_chat c ON c.id=n.chat_id
               WHERE c.merchant_id=? AND c.customer_id=? AND c.id<=?)
            """,user,merchant,client,through);
    }
    public Map<String,Object> send(UserInfo actor,WeddingForm f) {
        long id=f.id("merchantId");
        String body=f.text("body","消息",500);
        var m=merchants.lockPlatform(id);
        Check.require(m!=null && Boolean.TRUE.equals(m.getSellerEnabled()),"该服务已暂停咨询");
        long client=chatParty(actor,id,f.optionalId("customerId"));
        if (actor.isCustomer() && Boolean.FALSE.equals(m.getPublished())) {
            Check.require(db.count("SELECT COUNT(*) FROM shop_chat WHERE merchant_id=? AND customer_id=?",id,client)>0
                    || db.count("SELECT COUNT(*) FROM booking WHERE merchantId=? AND userId=? AND status IN ('待审核','已确认','已完成')",id,client)>0,
                    "该服务已下架，无法发起新咨询");
        }
        long message=db.insert("INSERT INTO shop_chat(merchant_id,customer_id,from_shop,body) VALUES(?,?,?,?)",
                id,client,!actor.isCustomer(),body);
        long notice=db.insert("INSERT INTO inbox_message(user_id,subject,body,page_code) VALUES(?,?,?,'chats')",
                actor.isCustomer()?m.getUserId():client,actor.isCustomer()?"收到客户消息":"收到商家消息",
                m.getName()+" · 请打开咨询记录查看");
        db.write("INSERT INTO chat_notice(notice_id,chat_id) VALUES(?,?)",notice,message);
        readThrough(actor.getId(),id,client,message);
        return db.one("SELECT id,from_shop,body,created_at FROM shop_chat WHERE id=?",message);
    }
}
