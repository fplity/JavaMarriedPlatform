package com.xf.service;

import com.xf.entity.Invitation;
import com.xf.entity.UserInfo;
import com.xf.util.Check;
import com.xf.util.WeddingForm;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;

/** 独立体验版按需载入虚构婚礼，全部使用正式业务校验，失败时整批回滚。 */
@Service
public class WeddingSample {
    private final RoomService rooms;
    private final BanquetService banquet;
    private final CeremonyService ceremony;
    private final InvitationService invitations;
    private final PageService pages;
    private final boolean preview;

    public WeddingSample(RoomService rooms,BanquetService banquet,CeremonyService ceremony,
                         InvitationService invitations,PageService pages,@Value("${JAVAMARRIED_PREVIEW:false}") boolean enabled,
                         @Value("${JAVAMARRIED_DB_URL}") String dbUrl) {
        this.rooms=rooms;this.banquet=banquet;this.ceremony=ceremony;this.invitations=invitations;this.pages=pages;
        preview=enabled && (dbUrl.startsWith("jdbc:h2:file:~/.JavaMarried/wedding-preview-18086;")
                || dbUrl.startsWith("jdbc:h2:mem:"));
    }
    public boolean available(UserInfo actor) {
        return preview && actor.isCustomer() && "体验账号".equals(actor.getAccount())
                && List.of("invitations","keepsakes","seating","timeline").stream().allMatch(key->pages.visible("CUSTOMER",key));
    }
    private record Party(String name,String group,int size,int children,int table,String wish) {}
    private static final List<Party> PARTIES=List.of(
            new Party("林阿姨一家","长辈",3,1,1,"愿你们每一餐都有说有笑，每一年都岁岁平安。"),
            new Party("沈老师夫妇","长辈",2,0,1,""),
            new Party("周叔叔一家","亲友",4,1,2,"新婚快乐，常来家里吃饭！"),
            new Party("陈家姐妹","亲友",2,0,2,""),
            new Party("阿宁和小夏","朋友",2,0,3,"从校服到婚纱，今天终于等到啦。"),
            new Party("小满一家","朋友",3,1,3,""),
            new Party("小野和阿远","同学",2,0,4,""),
            new Party("大学室友","同学",4,0,4,""),
            new Party("叶先生一家","同事",3,1,5,""),
            new Party("徐姐和小雨","同事",2,0,5,""),
            new Party("晨跑小队","朋友",4,0,6,""),
            new Party("陈老师一家","长辈",3,0,7,""),
            new Party("木棉工作室","同事",3,0,8,""),
            new Party("宋同学","同学",2,0,0,""),
            new Party("何阿姨一家","长辈",3,1,0,""));
    private static WeddingForm form(long host,String... fields) {
        Map<String,String> input=new HashMap<>();
        input.put("room",Long.toString(host));
        for(int i=0;i<fields.length;i+=2)input.put(fields[i],fields[i+1]);
        return new WeddingForm(input);
    }

    @Transactional(isolation=Isolation.READ_COMMITTED)
    public long create(UserInfo actor,WeddingForm request) {
        Check.require(available(actor) && request.on("confirm"),"示例仅供独立体验版的共享账号确认后载入");
        LocalDate day=LocalDate.now();
        String venue="云栖湖畔 · 花园厅";
        // create 会锁住账号并再次检查成员资格，重复点击不创建第二份喜帖。
        long host=rooms.create(actor,form(actor.getId(),"name","云舒与庭远的湖畔婚礼","day",day.toString(),
                "venue",venue,"budget","50000","capacity","48"));
        var letter=new Invitation();
        letter.setPartnerOne("云舒"); letter.setPartnerTwo("庭远");
        letter.setWeddingDate(day); letter.setStartTime("12:08"); letter.setVenue(venue);
        letter.setMessage("我们在湖畔等你，\n一起见证这场约定。");
        letter.setTemplateId("lake");
        rooms.letter(host,form(host,"id",String.valueOf(invitations.add(host,letter))));

        long[] tables=new long[9];
        for(int i=1;i<=8;i++)tables[i]=banquet.table(host,form(host,"title",i+" 号桌","seats","6",
                "x",String.valueOf(1+(i-1)%4),"y",String.valueOf((i-1)/4)));
        for(var party:PARTIES) {
            String n=String.valueOf(party.size());
            String id=String.valueOf(banquet.save(host,form(host,"name",party.name(),"circle",party.group(),"invited",n)));
            banquet.reply(host,form(host,"id",id,"version","1","attendance","参加","total",n,
                    "children",String.valueOf(party.children()),"wishes",party.wish(),
                    "hotel",party.table()==1?n:"0","shuttle",party.table()==1?n:"0",
                    "diet",party.name().startsWith("林")?"不吃花生":""));
            if (party.table()>0)
                banquet.seat(host,form(host,"id",id,"version","2","table",Long.toString(tables[party.table()])));
        }
        banquet.save(host,form(host,"name","苏老师夫妇","circle","长辈","invited","2"));
        banquet.save(host,form(host,"name","小禾一家","circle","朋友","invited","3"));
        ceremony.generate(host,form(host,"style","户外","day",day.toString()));
        for(String task:List.of("核对礼服与戒指","确认雨天备选厅和接驳点","把座位表交给接待组"))
            rooms.card(host,form(host,"kind","task","title",task,"caption","双方","day",day.toString(),
                    "done",String.valueOf(task.startsWith("核对"))));
        rooms.card(host,form(host,"kind","expense","title","湖畔宴会厅定金","caption","婚礼场地",
                "amount","6000","day",day.minusDays(30).toString(),"done","true"));
        rooms.card(host,form(host,"kind","expense","title","当天跟拍尾款","caption","摄影摄像",
                "amount","2800","day",day.toString()));
        return host;
    }
}
