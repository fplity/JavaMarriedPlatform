package com.xf.service;

import com.xf.util.Check;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;
import java.sql.*;
import java.util.*;

/** 新增的跨模块查询使用同一个 Spring 事务和连接池。SQL 中用户输入始终通过参数绑定。 */
@Component
public class WeddingStore {
    private final JdbcTemplate db;
    public WeddingStore(DataSource dataSource) { db = new JdbcTemplate(dataSource); }

    // H2 会折叠列名大小写。查询统一写 snake_case，在 JSON 边界转为 camelCase。
    private static String field(String column) {
        var key = new StringBuilder();
        boolean upper = false;
        for (char c : column.toLowerCase(Locale.ROOT).toCharArray()) {
            if (c == '_') { upper = true; continue; }
            key.append(upper ? Character.toUpperCase(c) : c);
            upper = false;
        }
        return key.toString();
    }

    public List<Map<String,Object>> list(String sql, Object... args) {
        return db.query(sql, (rs,n) -> {
            var row = new LinkedHashMap<String,Object>();
            var md = rs.getMetaData();
            for (int i=1; i<=md.getColumnCount(); i++) {
                Object value = rs.getObject(i);
                if (value instanceof java.sql.Date day) value = day.toLocalDate();
                if (value instanceof Timestamp time) value = time.toLocalDateTime();
                if (value instanceof Clob clob) value = clob.getSubString(1,(int)clob.length());
                row.put(field(md.getColumnLabel(i)), value);
            }
            return row;
        }, args);
    }
    public Map<String,Object> find(String sql, Object... args) {
        var rows = list(sql,args);
        return rows.isEmpty() ? null : rows.get(0);
    }
    public Map<String,Object> one(String sql, Object... args) {
        var row = find(sql,args);
        Check.require(row != null,"记录不存在、已更新或不属于当前账号，请刷新后重试");
        return row;
    }
    public int count(String sql, Object... args) {
        return Objects.requireNonNull(db.queryForObject(sql,Integer.class,args));
    }
    public int write(String sql, Object... args) { return db.update(sql,args); }
    public long insert(String sql, Object... args) {
        var keys = new GeneratedKeyHolder();
        Check.updated(db.update(connection -> {
            var ps = connection.prepareStatement(sql, new String[]{"id"});
            for (int i=0; i<args.length; i++) ps.setObject(i+1,args[i]);
            return ps;
        },keys));
        return Objects.requireNonNull(keys.getKey()).longValue();
    }
    public void tell(long user, String subject, String body, String page) {
        write("INSERT INTO inbox_message(user_id,subject,body,page_code) VALUES(?,?,?,?)",user,subject,body,page);
    }
    public void admins(String subject,String body,String page) {
        write("""
            INSERT INTO inbox_message(user_id,subject,body,page_code)
            SELECT userId,?,?,? FROM userProfile WHERE roleCode='ADMIN' AND enabled=TRUE
            """,subject,body,page);
    }
    public static long num(Map<String,Object> row,String name) {
        return ((Number)row.get(name)).longValue();
    }
    public static boolean flag(Object raw) {
        return Boolean.TRUE.equals(raw) || raw instanceof Number n && n.intValue()==1;
    }
    public static void changed(int count) {
        Check.require(count==1,"内容已变更，请刷新后重试");
    }
}
