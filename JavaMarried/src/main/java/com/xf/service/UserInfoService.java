package com.xf.service;

import com.xf.entity.UserInfo;
import java.util.Map;

public interface UserInfoService {
    UserInfo doLogin(String account, String password);
    String register(String account, String password);
    String reset(String account, String code, String password);
    UserInfo getById(long id);
    UserInfo demo();
    void initialize(String localHash);
    void updateProfile(UserInfo actor, UserInfo data);
    void changePassword(UserInfo actor, String oldPassword, String newPassword);
    void resetUserPassword(long id);
    Map<String,Object> users(String keyword, String state, int page);
    void setEnabled(long id, boolean enabled);
}
