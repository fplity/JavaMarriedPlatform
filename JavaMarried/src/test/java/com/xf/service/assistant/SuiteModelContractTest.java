package com.xf.service.assistant;

import com.alibaba.fastjson2.JSON;
import org.junit.jupiter.api.Test;
import java.net.URI;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

/** 使用内存中的模拟响应验证模型协议，不读取桌面配置或请求真实模型。 */
class SuiteModelContractTest {
    @Test void handlesBothApiFormatsAndRejectsPartialReplies() {
        String advice=JSON.toJSONString(Map.of("advice","先核对当天的场地和接驳。"));
        var responses=Map.of("output",List.of(Map.of("type","message","content",
                List.of(Map.of("type","output_text","text",advice)))));
        var chat=Map.of("choices",List.of(Map.of("message",Map.of("content",advice))));
        for(var reply:List.of(responses,chat,Map.of("output_text",advice)))
            assertEquals("先核对当天的场地和接驳。",AssistantModel.parse(JSON.toJSONString(reply)).getString("advice"));
        assertNull(AssistantModel.parse(JSON.toJSONString(Map.of("status","incomplete","output_text",advice))));
        assertNull(AssistantModel.parse("{\"output_text\":\"请确认\"}"));
        assertNull(AssistantModel.parse("invalid response"));
    }
    @Test void modelRequestUsesConfiguredProtocolAndRemovesPrivateText() {
        var full=URI.create("https://example.invalid/v1/chat/completions");
        assertEquals(full,AssistantModel.target(full));
        assertEquals(URI.create("https://example.invalid/v1/responses"),AssistantModel.target(URI.create("https://example.invalid/v1/")));
        String result=AssistantModel.privateText("联系 13000000000 或 test@example.invalid，预约日期 2028-05-12，32 位。");
        assertFalse(result.contains("13000000000"));
        assertFalse(result.contains("@"));
        assertTrue(result.contains("2028-05-12"));
        assertTrue(result.contains("32 位"));
    }
}
