package com.xf.mapper;

import com.xf.entity.Invitation;
import org.apache.ibatis.annotations.Param;
import java.util.List;

public interface InvitationMapper {
    int count(@Param("owner") long owner, @Param("keyword") String keyword);
    List<Invitation> list(@Param("owner") long owner, @Param("keyword") String keyword,
                          @Param("offset") int offset, @Param("limit") int limit);
    int add(@Param("owner") long owner, @Param("item") Invitation item);
    int update(@Param("owner") long owner, @Param("item") Invitation item);
    int delete(@Param("owner") long owner, @Param("id") long id, @Param("version") int version);
}
