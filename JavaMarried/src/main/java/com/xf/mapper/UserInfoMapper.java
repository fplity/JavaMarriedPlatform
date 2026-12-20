package com.xf.mapper;

import com.xf.entity.UserInfo;
import org.apache.ibatis.annotations.Param;
import java.math.BigDecimal;
import java.util.List;

public interface UserInfoMapper {
    UserInfo getByAccount(String account);
    UserInfo getById(long id);
    int add(UserInfo user);
    int addProfile(UserInfo user);
    int fillProfiles();
    int importFavorites();
    int updateProfile(UserInfo user);
    int changePassword(UserInfo user);
    int resetWithCode(UserInfo user);
    int allowServerLogin(long id);
    int setEnabled(@Param("id") long id, @Param("enabled") boolean enabled);
    int revokeSessions(long id);
    int countUsers(@Param("keyword") String keyword, @Param("state") String state);
    List<UserInfo> users(@Param("keyword") String keyword, @Param("state") String state,
                         @Param("offset") int offset, @Param("limit") int limit);
    int setBudget(@Param("id") long id, @Param("budget") BigDecimal budget);
}
