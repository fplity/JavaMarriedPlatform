package com.xf.service;

import com.xf.entity.UserInfo;
import com.xf.util.Check;
import com.xf.util.WeddingForm;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.LocalDate;
import java.util.*;
import java.util.function.BooleanSupplier;

/** 产品建议和订单评价分开保存。提交人只能看自己的记录，全体管理员共用待回复列表。 */
@Service
@Transactional
public class FeedbackService {
    private final WeddingStore db;
    public FeedbackService(WeddingStore db) { this.db=db; }

    public record Submission(long id,Long admin,int version,Entry entry) {}
    public Submission submit(UserInfo user,WeddingForm f) {
        String category=f.choice("category","功能建议","使用问题","界面体验","其他");
        String body=f.text("body","反馈内容",1000);
        long id=db.insert("INSERT INTO site_feedback(author_id,category,body) VALUES(?,?,?)",user.getId(),category,body);
        // 只在提交时记录有效授权。提交事务结束之后再生成，模型失败不回滚用户的反馈。
        var authorization=db.find("""
                SELECT a.admin_id,a.admin_version FROM feedback_auto_reply a
                JOIN userInfo u ON u.id=a.admin_id AND a.admin_version=u.versionNo
                JOIN userProfile p ON p.userId=u.id AND p.roleCode='ADMIN' AND p.enabled=TRUE
                WHERE a.author_role=?
                """,user.getRole());
        if(authorization==null)return new Submission(id,null,0,null);
        return new Submission(id,WeddingStore.num(authorization,"adminId"),(int)WeddingStore.num(authorization,"adminVersion"),
                new Entry(id,user.getRole(),category,body,user.getAccount()));
    }
    @Transactional(readOnly=true)
    public boolean stillAuthorized(Submission job) {
        return job.admin()!=null && db.count("""
                SELECT COUNT(*) FROM feedback_auto_reply a
                JOIN userInfo u ON u.id=a.admin_id AND u.versionNo=a.admin_version
                JOIN userProfile p ON p.userId=u.id AND p.roleCode='ADMIN' AND p.enabled=TRUE
                JOIN site_feedback f ON f.id=? AND f.replied_at IS NULL
                JOIN userProfile author ON author.userId=f.author_id AND author.roleCode=a.author_role
                WHERE a.author_role=? AND a.admin_id=? AND a.admin_version=?
                """,job.id(),job.entry().role(),job.admin(),job.version())==1;
    }
    /** 与人工共用先锁管理员、再写入未回复记录的顺序。等待模型期间撤销授权仍然有效。 */
    public void sendAutomatic(Submission job,String text) {
        if(job.admin()==null || db.find("""
                SELECT u.id FROM userInfo u JOIN userProfile p ON p.userId=u.id
                WHERE u.id=? AND u.versionNo=? AND p.roleCode='ADMIN' AND p.enabled=TRUE FOR UPDATE
                """,job.admin(),job.version())==null)return;
        if(db.find("""
                SELECT admin_id FROM feedback_auto_reply WHERE author_role=? AND admin_id=? AND admin_version=? FOR UPDATE
                """,job.entry().role(),job.admin(),job.version())==null)return;
        if(stillAuthorized(job))writeReply(job.admin(),job.id(),Check.text(text,"回复内容",160,true));
    }
    @Transactional(readOnly=true)
    public Map<String,Object> list(UserInfo actor,String scope,int page) {
        Check.require(page>0 && page<=100000,"页码无效");
        String filter=switch(scope) {
            case "all" -> "";
            case "pending" -> " AND f.replied_at IS NULL";
            case "replied" -> " AND f.replied_at IS NOT NULL";
            default -> throw new IllegalArgumentException("请选择反馈状态");
        };
        String where=" WHERE (?=TRUE OR f.author_id=?)"+filter;
        int total=db.count("SELECT COUNT(*) FROM site_feedback f"+where,actor.isAdmin(),actor.getId());
        var items=db.list("""
            SELECT f.id,f.category,f.body,f.created_at,f.reply,f.replied_at,f.reply_seen,
                   p.roleCode AS author_role, u.account AS author_name
            FROM site_feedback f JOIN userInfo u ON u.id=f.author_id
            JOIN userProfile p ON p.userId=f.author_id
            """+where+(actor.isAdmin()?" ORDER BY CASE WHEN f.replied_at IS NULL THEN 0 ELSE 1 END, f.id DESC":
                " ORDER BY CASE WHEN f.replied_at IS NOT NULL AND f.reply_seen=FALSE THEN 0 ELSE 1 END, f.id DESC")+
                " LIMIT 12 OFFSET ?",actor.isAdmin(),actor.getId(),(page-1)*12);
        return Map.of("total",total,"items",items);
    }
    public void reply(UserInfo actor,WeddingForm f) {
        // 与助手统一先锁管理员，再更新反馈。否则 replied_by 的外键可能让两次写入互相等待。
        lockAdmin(actor);
        Check.require(writeReply(actor.getId(),f.id("id"),f.text("reply","回复内容",1000)),"该建议已回复或不存在，请刷新列表核对");
    }
    private boolean writeReply(long admin,long id,String answer) {
        return db.write("""
            UPDATE site_feedback SET reply=?,replied_by=?,replied_at=CURRENT_TIMESTAMP
            WHERE id=? AND replied_at IS NULL
            """,answer,admin,id)==1;
    }

    public record Entry(long id,String role,String category,String body,String account,String reply) {
        public Entry(long id,String role,String category,String body,String account) { this(id,role,category,body,account,null); }
        public Entry(long id,String role,String category,String body) { this(id,role,category,body,""); }
    }
    private static final String AUTHORS=" FROM site_feedback f JOIN userProfile p ON p.userId=f.author_id "+
            "JOIN userInfo u ON u.id=f.author_id ";
    private static final String ITEM="SELECT f.id,p.roleCode AS author_role,u.account AS author_name,f.category,";
    private List<Entry> entries(String sql,Object... params) {
        return db.list(sql,params).stream().map(row->new Entry(WeddingStore.num(row,"id"),
                (String)row.get("authorRole"),(String)row.get("category"),(String)row.get("body"),
                (String)row.get("authorName"),(String)row.get("reply"))).toList();
    }
    public record Scope(String role,Long id,LocalDate day,String category,boolean latest) {}
    public enum State { ALL, PENDING, REPLIED }
    public record Queue(int total,int pending,List<Entry> entries) {}

    /** 全部记录按提交时间筛选，专查已回复时按回复时间筛选。只统计时不装载正文和账号。 */
    @Transactional(readOnly=true)
    public Queue selected(Scope scope,State state,int limit) {
        String where=AUTHORS+"WHERE p.roleCode IN ('CUSTOMER','MERCHANT')"+switch(state){
            case ALL -> "";
            case PENDING -> " AND f.replied_at IS NULL";
            case REPLIED -> " AND f.replied_at IS NOT NULL";
        };
        var params=new ArrayList<Object>();
        if(scope.id()!=null) { where+=" AND f.id=?";params.add(scope.id()); }
        if(!scope.role().isEmpty()) { where+=" AND p.roleCode=?";params.add(scope.role()); }
        if(!scope.category().isEmpty()) { where+=" AND f.category=?";params.add(scope.category()); }
        if(scope.day()!=null) {
            String field=state==State.REPLIED?"f.replied_at":"f.created_at";
            where+=" AND "+field+">=? AND "+field+"<?";
            params.add(scope.day().atStartOfDay());params.add(scope.day().plusDays(1).atStartOfDay());
        }
        var counts=db.one("SELECT COUNT(*) AS total,COUNT(f.replied_at) AS answered"+where,params.toArray());
        int total=(int)WeddingStore.num(counts,"total"),pending=total-(int)WeddingStore.num(counts,"answered");
        if(total==0 || limit==0 && !scope.latest())return new Queue(total,pending,List.of());
        params.add(scope.latest()?1:limit);
        String order=state==State.REPLIED?"f.replied_at DESC,":"";
        var items=entries(ITEM+"f.body,CASE WHEN f.replied_at IS NOT NULL THEN f.reply END AS reply"+where+" ORDER BY "+order+"f.id DESC LIMIT ?",params.toArray());
        if(scope.latest())return new Queue(items.size(),!items.isEmpty() && items.get(0).reply()==null?1:0,limit==0?List.of():items);
        return new Queue(total,pending,items);
    }

    private void lockAdmin(UserInfo actor) {
        Check.require(actor.isAdmin(),"请使用管理员账号处理反馈");
        db.one("""
            SELECT u.id FROM userInfo u JOIN userProfile p ON p.userId=u.id
            WHERE u.id=? AND u.versionNo=? AND p.roleCode='ADMIN' AND p.enabled=TRUE FOR UPDATE
            """,actor.getId(),actor.getVersionNo());
    }
    /** 先在事务外准备文案。写入时再次检查登录，按固定顺序更新，只统计真正写入的条目。 */
    public List<Entry> send(UserInfo actor,Map<Long,String> replies,BooleanSupplier current) {
        Check.require(current.getAsBoolean(),"登录状态已变化，未发送回复");
        lockAdmin(actor);
        var sent=new HashSet<Long>();
        new TreeMap<>(replies).forEach((id,reply)->{
            if(writeReply(actor.getId(),id,Check.text(reply,"回复内容",160,true)))sent.add(id);
        });
        var written=receipts(actor,sent);
        Check.require(written.size()==sent.size(),"无法核对收件人，本次未发送");
        return written;
    }

    /** 只回读本管理员实际写入的记录。并发时被他人抢先处理的条目不会出现在发送明细中。 */
    @Transactional(readOnly=true)
    public List<Entry> receipts(UserInfo actor,Collection<Long> ids) {
        Check.require(actor.isAdmin() && ids.size()<=500,"请使用管理员账号查看回复");
        if(ids.isEmpty())return List.of();
        var args=new ArrayList<Object>();
        args.add(actor.getId());
        args.addAll(ids);
        return entries(ITEM+"f.reply AS body"+AUTHORS+"WHERE f.replied_by=? AND f.replied_at IS NOT NULL "+
                "AND f.id IN ("+String.join(",",Collections.nCopies(ids.size(),"?"))+") "+
                "ORDER BY p.roleCode,f.id DESC",args.toArray());
    }

    @Transactional(readOnly=true)
    public Map<String,Long> autoReplyOwners() {
        var active=new HashMap<String,Long>();
        for(var row:db.list("""
                SELECT a.author_role,a.admin_id FROM feedback_auto_reply a
                JOIN userInfo u ON u.id=a.admin_id AND a.admin_version=u.versionNo
                JOIN userProfile p ON p.userId=u.id AND p.roleCode='ADMIN' AND p.enabled=TRUE
                """)) active.put((String)row.get("authorRole"),WeddingStore.num(row,"adminId"));
        return active;
    }

    public void setAutoReply(UserInfo actor,String role,boolean enable,BooleanSupplier current) {
        Check.require(current.getAsBoolean(),"登录状态已变化，未发送回复");
        lockAdmin(actor);
        for(String target:List.of("CUSTOMER","MERCHANT")) {
            if(!role.isEmpty() && !target.equals(role))continue;
            if(enable) db.write("""
                INSERT INTO feedback_auto_reply(author_role,admin_id,admin_version) VALUES(?,?,?)
                ON DUPLICATE KEY UPDATE admin_id=?,admin_version=?
                """,target,actor.getId(),actor.getVersionNo(),actor.getId(),actor.getVersionNo());
            else db.write("DELETE FROM feedback_auto_reply WHERE author_role=?",target);
        }
    }
    public void seen(long user,long id) {
        db.write("UPDATE site_feedback SET reply_seen=TRUE WHERE id=? AND author_id=? AND replied_at IS NOT NULL",id,user);
    }
}
