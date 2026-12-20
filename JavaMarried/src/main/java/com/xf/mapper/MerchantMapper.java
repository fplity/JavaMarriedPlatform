package com.xf.mapper;

import com.xf.entity.Merchant;
import com.xf.entity.MerchantQuery;
import com.xf.entity.ServicePlan;
import org.apache.ibatis.annotations.Param;
import java.util.List;
import java.util.Map;

public interface MerchantMapper {
    List<Merchant> getAll(@Param("userId") long userId, @Param("q") MerchantQuery query);
    int count(@Param("userId") long userId, @Param("q") MerchantQuery query);
    List<Map<String,Object>> getOptions(long userId);
    Merchant getById(@Param("userId") long userId, @Param("id") long id);
    String getImage(@Param("userId") long userId, @Param("id") long id);
    int add(Merchant merchant);
    int addPublication(long merchantId);
    int updatePublication(@Param("id") long id, @Param("version") int version,
                          @Param("published") Boolean published);
    int update(Merchant merchant);
    int delete(@Param("userId") long userId, @Param("id") long id);
    int addFavorite(@Param("userId") long userId, @Param("id") long id);
    int removeFavorite(@Param("userId") long userId, @Param("id") long id);
    Merchant lockPlatform(long id);
    int activeBookings(long id);
    Long originalSample(Merchant merchant);
    int transferSample(@Param("id") long id,@Param("owner") long owner);
    Long publicSample(@Param("name") String name, @Param("image") String image);
    Long lockOwner(long userId);
    String installed(String edition);
    int markInstalled(String edition);
    int transferCatalog(long shopId);
    int publishCatalog(long shopId);
    Long originalPlatformSample(Merchant merchant);
    int hasPlatformName(String name);
    List<ServicePlan> plans(@Param("ids") List<Long> ids);
    int addPlans(Merchant merchant);
    int removePlans(long merchantId);
}
