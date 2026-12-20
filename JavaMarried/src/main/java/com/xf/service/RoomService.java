package com.xf.service;

import com.xf.entity.UserInfo;
import com.xf.mapper.MerchantMapper;
import com.xf.util.Check;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.*;
import java.util.*;

import static com.xf.service.WeddingStore.*;

/** 一个客户可保留自己的空间，也可临时加入伴侣的空间。切换不搬运私人记录。 */
@Service
@Transactional(isolation=Isolation.READ_COMMITTED)
public class RoomService {
    private final WeddingStore db;
    private final MerchantMapper merchants;
    private final PageService pages;
    private static final SecureRandom RANDOM=new SecureRandom();
    public RoomService(WeddingStore db,MerchantMapper merchants,PageService pages) {
        this.db=db; this.merchants=merchants; this.pages=pages;
    }

    static String token(int bytes) {
        byte[] data=new byte[bytes];
        RANDOM.nextBytes(data);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }
    static String digest(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException ex) { throw new IllegalStateException(ex); }
    }
    private Long membership(long user) {
        var member=db.find("SELECT host_id FROM wedding_member WHERE user_id=?",user);
        return member==null?null:num(member,"hostId");
    }
    // 写操作附带页面打开时的空间编号，再次从数据库验证，防止旧表单写入新空间。
    public long lock(long uid,WeddingForm f) {
        long host=f.id("room");
        db.one("SELECT host_id FROM wedding_room WHERE host_id=? FOR UPDATE",host);
        Check.require(Objects.equals(membership(uid),host),"当前共享空间已变化，请刷新");
        touch(host);
        return host;
    }
    // 在空间行锁内递增，业务写入失败时同一事务回滚。共享订单单独计入订单版本变化。
    public void touch(long host) {
        if (db.write("UPDATE room_revision SET revision_no=revision_no+1 WHERE host_id=?",host)==0)
            db.write("INSERT INTO room_revision(host_id,revision_no) VALUES(?,1)",host);
    }
    @Transactional(readOnly=true)
    public Map<String,Object> pulse(long uid) {
        var row=db.find("""
            SELECT m.host_id,COALESCE(r.revision_no,0) AS revision_no,
                COALESCE((SELECT SUM(b.versionNo) FROM room_booking s JOIN booking b ON b.id=s.booking_id
                          WHERE s.host_id=m.host_id),0) AS orders_changed
            FROM wedding_member m LEFT JOIN room_revision r ON r.host_id=m.host_id WHERE m.user_id=?
            """,uid);
        if (row==null) return Map.of("stamp","");
        return Map.of("stamp",num(row,"hostId")+"-"+num(row,"revisionNo")+"-"+num(row,"ordersChanged"));
    }
    public long requireRoom(long uid) {
        Long host=membership(uid);
        Check.require(host!=null,"请先创建或加入婚礼空间");
        return host;
    }
    public void notifyOther(long host,long uid,String subject,String body,String page) {
        db.write("""
            INSERT INTO inbox_message(user_id,subject,body,page_code)
            SELECT user_id,?,?,? FROM wedding_member WHERE host_id=? AND user_id<>?
            """,subject,body,page,host,uid);
    }
    public long create(UserInfo actor,WeddingForm f) {
        long uid=actor.getId();
        merchants.lockOwner(uid);
        Check.require(membership(uid)==null,"已有空间，请刷新查看");
        db.write("INSERT INTO wedding_room(host_id,room_name,ceremony_day,budget,venue,seats_limit) VALUES(?,?,?,?,?,?)",
                uid,f.text("name","空间名称",60),f.optionalDay("day"),f.money("budget",true),f.optional("venue",100),f.orZero("capacity",10000));
        db.write("INSERT INTO wedding_member(user_id,host_id) VALUES(?,?)",uid,uid);
        return uid;
    }
    public void settings(long uid,WeddingForm f) {
        long host=lock(uid,f);
        changed(db.write("""
            UPDATE wedding_room SET room_name=?,ceremony_day=?,budget=?,venue=?,seats_limit=?,version_no=version_no+1
            WHERE host_id=? AND version_no=?
            """,f.text("name","空间名称",60),f.optionalDay("day"),f.money("budget",true),f.optional("venue",100),
                f.orZero("capacity",10000),host,f.version()));
        notifyOther(host,uid,"婚礼信息已更新","请核对婚期、地点、席位和共享预算。","together");
    }
    private void privateAccount(UserInfo actor) {
        Check.require(!"体验账号".equals(actor.getAccount()),"共享体验账号不能邀请或加入伴侣，请使用个人账号");
    }
    public String code(UserInfo actor,WeddingForm f) {
        privateAccount(actor);
        long host=lock(actor.getId(),f);
        Check.require(host==actor.getId() && db.count("SELECT COUNT(*) FROM wedding_member WHERE host_id=?",host)==1,
                "仅空间创建者可在未配对时邀请一位伴侣");
        String code=token(12);
        db.write("UPDATE wedding_room SET invite_hash=?,valid_until=? WHERE host_id=?",
                f.on("revoke")?null:digest(code),f.on("revoke")?null:LocalDateTime.now().plusHours(24),host);
        return f.on("revoke")?"":code;
    }
    public void join(UserInfo actor,WeddingForm f) {
        privateAccount(actor);
        long uid=actor.getId();
        String hash=digest(f.text("code","邀请码",40));
        var target=db.find("SELECT host_id FROM wedding_room WHERE invite_hash=?",hash);
        Check.require(target!=null && num(target,"hostId")!=uid,"邀请码无效或已失效");
        long host=num(target,"hostId");
        merchants.lockOwner(uid);
        db.list("SELECT host_id FROM wedding_room WHERE host_id IN (?,?) ORDER BY host_id FOR UPDATE",uid,host);
        var old=membership(uid);
        Check.require((old==null || old==uid) && db.count("SELECT COUNT(*) FROM wedding_member WHERE host_id=?",uid)<=1,
                "已经与伴侣共享，请先解除原配对");
        var valid=db.find("""
            SELECT r.host_id FROM wedding_room r JOIN wedding_member m ON m.user_id=r.host_id AND m.host_id=r.host_id
            JOIN userProfile p ON p.userId=r.host_id AND p.enabled=TRUE
            WHERE r.host_id=? AND r.invite_hash=? AND r.valid_until>?
            """,host,hash,LocalDateTime.now());
        Check.require(valid!=null && db.count("SELECT COUNT(*) FROM wedding_member WHERE host_id=?",host)==1,
                "邀请码失效或空间成员已满");
        db.write("UPDATE wedding_room SET invite_hash=NULL,valid_until=NULL WHERE host_id IN (?,?)",host,uid);
        db.write("DELETE FROM wedding_member WHERE user_id=?",uid);
        db.write("INSERT INTO wedding_member(user_id,host_id) VALUES(?,?)",uid,host);
        touch(host);
        db.tell(host,"伴侣已加入","现在可以共同安排宾客和婚礼日程。","together");
    }
    public void leave(long uid,WeddingForm f) {
        long host=lock(uid,f);
        var other=db.one("SELECT user_id FROM wedding_member WHERE host_id=? AND user_id<>?",host,host);
        long partner=num(other,"userId");
        db.write("DELETE FROM wedding_member WHERE user_id=?",partner);
        db.write("DELETE FROM room_favorite WHERE host_id=? AND member_id=?",host,partner);
        db.write("DELETE FROM room_booking WHERE host_id=? AND booking_id IN (SELECT id FROM booking WHERE userId=?)",host,partner);
        db.write("INSERT INTO wedding_member(user_id,host_id) SELECT host_id,host_id FROM wedding_room WHERE host_id=?",partner);
        db.write("UPDATE wedding_room SET invite_hash=NULL,valid_until=NULL WHERE host_id=?",host);
        // 离开的成员可能保存过宾客链接。解除配对时一并作废，名单和座次保留。
        db.write("UPDATE household SET token_hash=NULL,version_no=version_no+1 WHERE host_id=? AND token_hash IS NOT NULL",host);
        db.tell(uid==host?partner:host,"已解除配对","共享访问和原宾客链接已关闭。","together");
    }

    @Transactional(readOnly=true,isolation=Isolation.REPEATABLE_READ)
    public Map<String,Object> summary(UserInfo actor) {
        long uid=actor.getId();
        Long host=membership(uid);
        if (host==null) return Map.of("joined",false);
        var stamp=pulse(uid).get("stamp");
        var data=db.one("""
            SELECT host_id,room_name,ceremony_day,budget,venue,seats_limit,version_no,valid_until
            FROM wedding_room WHERE host_id=?
            """,host);
        data.put("joined",true);
        data.put("stamp",stamp);
        data.put("owner",uid==host);
        data.put("members",db.list("""
            SELECT CASE WHEN p.displayName='' THEN u.account ELSE p.displayName END AS nickname,
            CASE WHEN m.user_id=? THEN 1 ELSE 0 END AS self_member FROM wedding_member m
            JOIN userInfo u ON u.id=m.user_id JOIN userProfile p ON p.userId=u.id WHERE m.host_id=?
            ORDER BY CASE WHEN m.user_id=m.host_id THEN 0 ELSE 1 END
            """,uid,host));
        data.put("letters",pages.visible("CUSTOMER","invitations")?db.list("""
            SELECT id,partnerOne AS partner_one,partnerTwo AS partner_two,venue,weddingDate AS wedding_date
            FROM weddingInvitation WHERE userId=? ORDER BY id DESC
            """,uid):List.of());
        data.put("letter",db.find("SELECT partner_one,partner_two,wedding_date,venue FROM room_letter WHERE host_id=?",host));
        data.put("picks",db.list("""
            SELECT m.name,m.id,m.category,m.price,COUNT(*) AS votes,
            MAX(CASE WHEN f.member_id=? THEN 1 ELSE 0 END) AS mine
            FROM room_favorite f JOIN merchant m ON f.merchant_id=m.id JOIN userProfile p ON p.userId=m.userId
            LEFT JOIN merchantPublication pub ON pub.merchantId=m.id
            WHERE f.host_id=? AND (p.roleCode='ADMIN' OR (p.roleCode='MERCHANT' AND p.enabled=TRUE AND pub.published=TRUE))
            GROUP BY m.id,m.name,m.category,m.price ORDER BY votes DESC,m.id
            """,uid,host));
        data.put("bookings",db.list("""
            SELECT b.id,b.merchantName AS merchant_name,b.eventDate AS event_date,b.status,b.price,b.received,
              bp.title AS plan_title,bp.summary AS plan_summary,b.category,
              CASE WHEN b.userId=? THEN 1 ELSE 0 END AS mine
            FROM room_booking s JOIN booking b ON b.id=s.booking_id LEFT JOIN bookingPlan bp ON bp.bookingId=b.id
            WHERE s.host_id=? ORDER BY b.eventDate,b.id
            """,uid,host));
        data.put("cards",db.list("""
            SELECT id,kind,title,description,caption,amount,due_on,done,version_no,
            CASE WHEN attachment='' THEN 0 ELSE 1 END AS has_photo FROM room_card WHERE host_id=?
            AND (kind IN ('task','expense') OR ?=TRUE)
            ORDER BY due_on IS NULL,due_on,id DESC
            """,host,pages.visible("CUSTOMER","keepsakes")));
        return data;
    }

    public void pick(long uid,WeddingForm f) {
        long host=lock(uid,f),id=f.id("id");
        var m=merchants.getById(uid,id);
        Check.require(m!=null && m.isPlatform(),"只可共享公开商家");
        db.write("DELETE FROM room_favorite WHERE host_id=? AND member_id=? AND merchant_id=?",host,uid,id);
        if (f.on("share")) db.write("INSERT INTO room_favorite(host_id,member_id,merchant_id) VALUES(?,?,?)",host,uid,id);
    }
    public void booking(long uid,WeddingForm f) {
        long host=lock(uid,f),id=f.id("id");
        db.one("SELECT id FROM booking WHERE id=? AND userId=?",id,uid);
        db.write("DELETE FROM room_booking WHERE host_id=? AND booking_id=?",host,id);
        if (f.on("share")) db.write("INSERT INTO room_booking(host_id,booking_id) VALUES(?,?)",host,id);
    }
    public void letter(long uid,WeddingForm f) {
        if (!f.on("clear")) pages.check("CUSTOMER","invitations");
        long host=lock(uid,f);
        db.write("DELETE FROM room_letter WHERE host_id=?",host);
        if (f.on("clear")) return;
        changed(db.write("""
            INSERT INTO room_letter(host_id,partner_one,partner_two,wedding_date,start_time,venue,address,message,template_id,photo,photo_position)
            SELECT ?,partnerOne,partnerTwo,weddingDate,startTime,venue,address,message,templateId,photo,photoPosition
            FROM weddingInvitation WHERE id=? AND userId=?
            """,host,f.id("id"),uid));
    }

    public long card(long uid,WeddingForm f) {
        long host=lock(uid,f);
        String kind=f.choice("kind","task","expense","gift","idea","album","contract","anniversary");
        checkCard(kind);
        Long id=f.optionalId("id");
        String title=f.text("title","名称",100),notes=f.optional("description",500),caption=f.optional("caption",50);
        var day=f.optionalDay("day");
        Check.require(!Set.of("task","anniversary").contains(kind) || day!=null,"请填写日期");
        var amount=f.money("amount",!Set.of("expense","gift").contains(kind));
        var photo=f.jpeg("photo");
        if (id==null) {
            Check.require(!kind.equals("album") || !photo.isEmpty(),"请选择照片");
            id=db.insert("""
                INSERT INTO room_card(host_id,author_id,kind,title,description,caption,amount,due_on,done,attachment)
                VALUES(?,?,?,?,?,?,?,?,?,?)
                """,host,uid,kind,title,notes,caption,amount,day,f.on("done"),photo);
        } else {
            changed(db.write("""
                UPDATE room_card SET title=?,description=?,caption=?,amount=?,due_on=?,done=?,
                attachment=CASE WHEN ?='' THEN attachment ELSE ? END,version_no=version_no+1
                WHERE host_id=? AND id=? AND kind=? AND version_no=?
                """,title,notes,caption,amount,day,f.on("done"),photo,photo,host,id,kind,f.version()));
        }
        if (kind.equals("task")) notifyOther(host,uid,"共同待办已更新",title,"together");
        return id;
    }
    public void cardAction(long uid,WeddingForm f) {
        long host=lock(uid,f);
        checkCard(db.one("SELECT kind FROM room_card WHERE host_id=? AND id=?",host,f.id("id")).get("kind").toString());
        if (f.on("remove")) changed(db.write("DELETE FROM room_card WHERE host_id=? AND id=? AND version_no=?",host,f.id("id"),f.version()));
        else changed(db.write("UPDATE room_card SET done=NOT done,version_no=version_no+1 WHERE host_id=? AND id=? AND version_no=?",
                host,f.id("id"),f.version()));
    }
    private void checkCard(String kind) {
        if (!Set.of("task","expense").contains(kind)) pages.check("CUSTOMER","keepsakes");
    }
    @Transactional(readOnly=true)
    public Map<String,Object> photo(long uid,long id) {
        return db.one("SELECT attachment FROM room_card WHERE host_id=? AND id=?",requireRoom(uid),id);
    }
}
