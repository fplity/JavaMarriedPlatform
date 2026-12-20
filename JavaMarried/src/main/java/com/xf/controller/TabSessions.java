package com.xf.controller;

import com.xf.entity.UserInfo;
import com.xf.service.assistant.AdminFeedbackAssistant;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;

import java.io.Serializable;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.UUID;

/** Tomcat 的 HttpOnly Cookie 确认浏览器，每个标签页只能选择这个会话内的一条登录记录。 */
final class TabSessions implements Serializable {
    private static final String ATTRIBUTE = TabSessions.class.getName();
    private static final String HEADER = "X-Wedding-Tab";
    private final Map<String, Login> entries = new HashMap<>();

    static final class Login implements Serializable {
        final long userId;
        final int version;
        final String imageKey = UUID.randomUUID().toString();
        long lastAccess = System.currentTimeMillis();
        // 一个登录标签最多保留一条未读答复，绝不随容器会话序列化到磁盘。
        private transient AssistantReply reply;
        private transient AdminFeedbackAssistant.Preview feedback;
        private transient LinkedHashSet<String> adminRequests;

        synchronized AdminFeedbackAssistant.Preview feedbackPreview() {
            if(feedback==null)feedback=new AdminFeedbackAssistant.Preview();
            return feedback;
        }

        synchronized AssistantReply reply(String role) {
            if (reply!=null && (reply.expired(System.currentTimeMillis()) || !reply.role.equals(role))) reply=null;
            return reply;
        }
        synchronized void begin(AssistantReply next) {
            var old=reply(next.role);
            if (old!=null && !old.done()) throw new IllegalArgumentException("上一条提问还在处理中，请稍后查看");
            // 已读回执会被移除，旧请求重放也不能命中新提交的反馈或重新开启自动回复。
            if ("ADMIN".equals(next.role)) {
                if(adminRequests==null)adminRequests=new LinkedHashSet<>();
                if(!adminRequests.add(next.id))throw new IllegalArgumentException("这次提问已受理，请查看原回复");
                if(adminRequests.size()>128)adminRequests.remove(adminRequests.iterator().next());
            }
            reply=next;
        }
        synchronized void seen(AssistantReply value) {
            if (reply==value && value.done()) reply=null;
        }

        Login(UserInfo user) {
            userId = user.getId();
            version = user.getVersionNo();
        }
    }

    // 未使用标签页协议的课堂 HTTP 客户端保留一个独立位置，不会自动选中网页账号。
    private static String key(String tab) {
        return tab == null ? "default" : "tab:" + tab;
    }

    static void start(HttpServletRequest request, UserInfo user, Map<String,Object> profile) {
        HttpSession session = request.getSession();
        String previous = request.getHeader(HEADER);
        synchronized (session) {
            TabSessions tabs = (TabSessions) session.getAttribute(ATTRIBUTE);
            if (tabs == null) {
                if (!session.isNew()) request.changeSessionId();
                tabs = new TabSessions();
                session.setAttribute(ATTRIBUTE, tabs);
            }
            tabs.removeExpired(session);
            tabs.entries.remove(key(previous));
            Login login = new Login(user);
            String id = previous == null ? null : UUID.randomUUID().toString();
            tabs.entries.put(key(id), login);
            if (id != null) {
                profile.put("tabId", id);
                profile.put("imageKey", login.imageKey);
            }
        }
    }

    static Login current(HttpServletRequest request) {
        HttpSession session = request.getSession(false);
        if (session == null) return null;
        synchronized (session) {
            TabSessions tabs = (TabSessions) session.getAttribute(ATTRIBUTE);
            if (tabs == null) return null;
            tabs.removeExpired(session);
            String imageKey = request.getParameter("imageKey");
            Login login;
            // img 标签无法添加请求头。图片专用编号不授予任何其他接口权限。
            if (imageKey != null && "/merchant/image".equals(request.getServletPath())) {
                login = tabs.entries.values().stream().filter(item -> item.imageKey.equals(imageKey))
                        .findFirst().orElse(null);
            } else {
                login = tabs.entries.get(key(request.getHeader(HEADER)));
            }
            if (login != null) login.lastAccess = System.currentTimeMillis();
            return login;
        }
    }

    static void end(HttpServletRequest request, Login login) {
        HttpSession session = request.getSession(false);
        if (session == null || login == null) return;
        synchronized (session) {
            TabSessions tabs = (TabSessions) session.getAttribute(ATTRIBUTE);
            if (tabs != null) tabs.entries.values().remove(login);
        }
    }

    private void removeExpired(HttpSession session) {
        int seconds = session.getMaxInactiveInterval();
        if (seconds <= 0) return;
        long cutoff = System.currentTimeMillis() - seconds * 1000L;
        entries.values().removeIf(login -> login.lastAccess <= cutoff);
    }
}
