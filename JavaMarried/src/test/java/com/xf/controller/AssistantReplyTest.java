package com.xf.controller;

import com.xf.entity.UserInfo;
import org.junit.jupiter.api.Test;

import java.io.*;
import java.util.UUID;
import java.util.concurrent.*;

import static com.xf.service.assistant.AssistantData.object;
import static org.junit.jupiter.api.Assertions.*;

class AssistantReplyTest {
    private static String id(){return UUID.randomUUID().toString();}
    private static TabSessions.Login login(){
        var user=new UserInfo();
        user.setId(1L);
        return new TabSessions.Login(user);
    }
    private static AssistantReply request(){
        return new AssistantReply(id(),"CUSTOMER",object("message","杭州婚礼，联系电话 13800000000"),false);
    }
    @Test void pendingReplyIsReadableButCannotBeClearedOrReplacedWhileWorking() throws Exception {
        var login=login();
        var job=request();
        var started=new CountDownLatch(1);
        var release=new CountDownLatch(1);
        var executor=Executors.newSingleThreadExecutor();
        try {
            var worker=executor.submit(()->{
                login.begin(job);
                started.countDown();
                assertTrue(release.await(5,TimeUnit.SECONDS));
                var result=object("text","已完成");
                job.complete(result,result.toJSONString());
                return true;
            });
            assertTrue(started.await(5,TimeUnit.SECONDS));
            assertEquals("pending",login.reply("CUSTOMER").snapshot().get("state"));
            assertFalse(job.snapshot().getString("question").contains("13800000000"));
            login.seen(job);
            assertSame(job,login.reply("CUSTOMER"));
            assertThrows(IllegalArgumentException.class,()->login.begin(request()));
            release.countDown();
            assertTrue(worker.get(5,TimeUnit.SECONDS));
            assertEquals("已完成",job.snapshot().getJSONObject("result").get("text"));
            var next=request();
            login.begin(next);
            login.seen(job);
            assertSame(next,login.reply("CUSTOMER"));
            assertNull(login.reply("MERCHANT"));
        }finally{
            release.countDown();
            executor.shutdownNow();
        }
    }
    @Test void expiredAndSerializedSessionsNeverRestoreReplies() throws Exception {
        var login=login();
        var job=request();
        login.begin(job);
        assertFalse(job.expired(System.currentTimeMillis()));
        assertFalse(job.expired(System.currentTimeMillis()+130_000L));
        assertTrue(job.expired(System.currentTimeMillis()+161_000L));
        job.fail();
        assertFalse(job.expired(System.currentTimeMillis()+14*60_000L));
        assertTrue(job.expired(System.currentTimeMillis()+16*60_000L));
        var bytes=new ByteArrayOutputStream();
        try(var out=new ObjectOutputStream(bytes)){out.writeObject(login);}
        try(var in=new ObjectInputStream(new ByteArrayInputStream(bytes.toByteArray()))){
            assertNull(((TabSessions.Login)in.readObject()).reply("CUSTOMER"));
        }
    }
    @Test void merchantRecoveryKeepsADraftReferenceAndNoSecondCopyOfThePhoto(){
        String key=id();
        var job=new AssistantReply(id(),"MERCHANT",object("key",key),true);
        var result=object("text","草稿已生成","draft",object("image","test-image","key",key));
        job.complete(result,result.toJSONString());
        var snapshot=job.snapshot();
        assertEquals(key,snapshot.getJSONObject("result").getString("draftKey"));
        assertFalse(snapshot.toJSONString().contains("test-image"));
        assertTrue(result.containsKey("draft"));
        assertTrue(snapshot.getBooleanValue("photo"));
    }
}
