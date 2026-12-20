package com.xf.service;

import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import static org.junit.jupiter.api.Assertions.*;

class InvitationSchemaTest {
    @Test void upgradesOnceWithoutChangingTheOriginalLetter() {
        var source=new DriverManagerDataSource("jdbc:h2:mem:oldletter;MODE=MySQL;DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1","sa","");
        var sql=new JdbcTemplate(source);
        sql.execute("CREATE TABLE weddingInvitation(id BIGINT PRIMARY KEY, photo MEDIUMTEXT, versionNo INT)");
        sql.update("INSERT INTO weddingInvitation VALUES (1,?,4)","原有照片占位");
        InvitationSchema.upgrade(source);
        assertEquals(50,sql.queryForObject("SELECT photoPosition FROM weddingInvitation",Integer.class));
        sql.update("UPDATE weddingInvitation SET photoPosition=22");
        InvitationSchema.upgrade(source);
        var row=sql.queryForMap("SELECT * FROM weddingInvitation WHERE id=1");
        assertEquals(22,row.get("photoPosition"));
        assertEquals(4,row.get("versionNo"));
        assertEquals("原有照片占位",sql.queryForObject("SELECT photo FROM weddingInvitation",String.class));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,
                ()->sql.update("UPDATE weddingInvitation SET photoPosition=101"));
    }
}
