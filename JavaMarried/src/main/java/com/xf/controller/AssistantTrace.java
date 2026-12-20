package com.xf.controller;

import com.xf.service.assistant.AssistantData;
import com.xf.service.assistant.IncidentJournal;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataAccessException;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;

import java.util.UUID;

/** 只采集项目内已匹配处理方法的类别和状态，绝不读取请求正文、URL 参数串或异常消息。 */
public class AssistantTrace implements HandlerInterceptor {
    @Autowired IncidentJournal journal;
    @Override public void afterCompletion(HttpServletRequest req,HttpServletResponse res,Object handler,Exception error) {
        if (!(handler instanceof HandlerMethod method) || "OPTIONS".equals(req.getMethod())) return;
        String route=method.getBeanType().getSimpleName().replace("Controller","")+"."+method.getMethod().getName();
        try {
            int code=res.getStatus();
            String token="";
            boolean booking="Booking.add".equals(route);
            if (booking && req.getAttribute("userId") instanceof Long owner) {
                String request=req.getParameter("requestId");
                if(request!=null && request.matches("[a-fA-F0-9-]{36}")) token=AssistantData.digest(owner+"/"+request);
            }
            String kind;
            if (code==503 || error instanceof DataAccessException) kind="数据库不可用";
            else if(error!=null || code>=500) kind="服务异常";
            else if(code==401 || code==403) kind="身份校验";
            else if (code>=400) kind="表单校验";
            else if (booking && !token.isBlank()) kind="提交成功";
            else return;
            journal.record(UUID.randomUUID().toString(),token,route,kind);
        } catch (RuntimeException ignored) {
            // 诊断失败不影响用户请求，也不输出原始异常。
        }
    }
}
