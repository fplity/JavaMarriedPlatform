package com.xf.service;

import com.xf.entity.Invitation;
import java.util.Map;

public interface InvitationService {
    Map<String, Object> list(long owner, String keyword, int page);
    long add(long owner, Invitation item);
    void update(long owner, Invitation item);
    void delete(long owner, long id, int version);
}
