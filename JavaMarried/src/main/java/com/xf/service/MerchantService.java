package com.xf.service;

import com.xf.entity.Merchant;
import com.xf.entity.MerchantQuery;
import com.xf.entity.UserInfo;
import java.util.List;
import java.util.Map;

public interface MerchantService {
    List<Merchant> getAll(long userId, MerchantQuery query);
    Map<String,Object> getPage(long userId, MerchantQuery query);
    List<Map<String,Object>> getOptions(long userId);
    Merchant getById(long userId, long id);
    byte[] getImage(long userId, long id);
    long add(UserInfo actor, Merchant merchant);
    void update(UserInfo actor, Merchant merchant);
    void delete(UserInfo actor, long id);
    void setPublished(UserInfo actor, long id, int version, boolean published);
    void favorite(long userId, long id, boolean value);
}
