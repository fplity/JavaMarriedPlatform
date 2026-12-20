package com.xf.service;

import org.junit.jupiter.api.Test;
import org.springframework.aop.framework.ProxyFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.init.ResourceDatabasePopulator;
import org.springframework.transaction.annotation.AnnotationTransactionAttributeSource;
import org.springframework.transaction.interceptor.TransactionInterceptor;

import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Function;

import static org.junit.jupiter.api.Assertions.*;

/** 在第一次查询与后续查询之间精确插入一次真实提交，不依赖线程调度或等待时间。 */
class PageSnapshotTest {
    private static void checkSnapshot(Function<PageService, Map<String,Object>> load) throws Exception {
        var source=new DriverManagerDataSource("jdbc:h2:mem:"+UUID.randomUUID()+";MODE=MySQL;DATABASE_TO_LOWER=TRUE","sa","");
        try (var keepAlive=source.getConnection(); var setup=keepAlive.createStatement()) {
            new ResourceDatabasePopulator(new ClassPathResource("pages.sql")).execute(source);
            setup.executeUpdate("""
                INSERT INTO custom_page(title,audience,page_type,page_url,article_body,cover_image,
                    icon_code,icon_svg,hide_open,published,sort_no)
                VALUES('原菜单','BOTH','ARTICLE','','原正文','','compass','',FALSE,TRUE,1)
                """);
            var store=new WeddingStore(source) {
                boolean committed;
                private void afterFirstQuery() {
                    if (committed) return;
                    // DriverManagerDataSource 每次直接获取新的连接，不复用当前读事务。
                    try (var writer=source.getConnection(); var sql=writer.createStatement()) {
                        writer.setAutoCommit(false);
                        assertEquals(1,sql.executeUpdate("UPDATE page_revision SET revision_no=2 WHERE id=1 AND revision_no=1"));
                        assertEquals(1,sql.executeUpdate("UPDATE custom_page SET title='新菜单',article_body='新正文' WHERE id=1"));
                        writer.commit();
                        committed=true;
                    } catch (SQLException ex) { throw new AssertionError(ex); }
                }
                @Override public int count(String sql,Object... args) {
                    int result=super.count(sql,args);
                    afterFirstQuery();
                    return result;
                }
                @Override public List<Map<String,Object>> list(String sql,Object... args) {
                    var rows=super.list(sql,args);
                    afterFirstQuery();
                    return rows;
                }
            };
            var tx=new TransactionInterceptor();
            tx.setTransactionManager(new DataSourceTransactionManager(source));
            tx.setTransactionAttributeSource(new AnnotationTransactionAttributeSource());
            var proxy=new ProxyFactory(new PageService(store));
            proxy.addAdvice(tx);
            var service=(PageService)proxy.getProxy();
            var before=load.apply(service);
            assertTrue(store.committed);
            var after=load.apply(service);
            assertEquals(1,before.get("revision"));
            assertEquals("原菜单",item(before).get("title"));
            assertEquals(2,after.get("revision"));
            assertEquals("新菜单",item(after).get("title"));
            if (before.containsKey("item")) {
                assertEquals("原正文",item(before).get("articleBody"));
                assertEquals("新正文",item(after).get("articleBody"));
            }
        }
    }
    private static Map<?,?> item(Map<String,Object> response) {
        if (response.containsKey("item")) return (Map<?,?>)response.get("item");
        return (Map<?,?>)((List<?>)response.get("custom")).get(0);
    }
    @Test void menuAndRevisionUseOneSnapshot() throws Exception {
        checkSnapshot(p->p.menu("CUSTOMER",0));
    }
    @Test void adminListAndRevisionUseOneSnapshot() throws Exception {
        checkSnapshot(PageService::manage);
    }
    @Test void editingBodyAndRevisionUseOneSnapshot() throws Exception {
        checkSnapshot(p->p.edit(1));
    }
}
