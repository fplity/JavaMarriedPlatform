package com.xf.util;

import java.math.BigDecimal;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Base64;
import java.util.Set;
import javax.imageio.ImageIO;
import javax.imageio.stream.MemoryCacheImageInputStream;

/** 表单的服务端校验，所有金额使用十进制定点数。 */
public final class Check {
    private Check() {}
    public static final String JPEG_PREFIX = "data:image/jpeg;base64,";

    /** 商家封面与个人喜帖均由浏览器缩放为 JPEG，服务端校验真实格式和像素尺寸。 */
    public static void uploadedJpeg(String image) {
        require(image != null && image.startsWith(JPEG_PREFIX) && image.length() <= 700000,
                "请重新选择图片");
        var reader = ImageIO.getImageReadersByFormatName("jpeg").next();
        try (var input = new MemoryCacheImageInputStream(
                new ByteArrayInputStream(Base64.getDecoder().decode(image.substring(JPEG_PREFIX.length()))))) {
            reader.setInput(input);
            require(reader.getWidth(0) <= 1600 && reader.getHeight(0) <= 1600, "图片尺寸过大");
            reader.read(0);
        } catch (IOException | IllegalArgumentException ex) {
            throw new IllegalArgumentException("图片无效或尺寸过大");
        } finally {
            reader.dispose();
        }
    }

    public static void require(boolean ok, String message) {
        if (!ok) throw new IllegalArgumentException(message);
    }

    public static void updated(int rows) {
        require(rows == 1, "记录不存在或已被删除，请刷新后重试");
    }

    public static String text(String value, String label, int limit, boolean required) {
        String result = value == null ? "" : value.strip();
        require(!required || !result.isBlank(), "请填写" + label);
        require(result.length() <= limit, label + "不能超过" + limit + "个字符");
        return result;
    }

    public static String phone(String raw, boolean required) {
        String value = text(raw, "联系电话", 25, required);
        require(value.isEmpty() || (value.matches("[0-9+() -]{5,25}") && value.replaceAll("[^0-9]", "").length() >= 5),
                "联系电话格式不正确");
        return value;
    }

    public static void category(String value) {
        require(Set.of("婚礼场地","摄影摄像","花艺布置","婚纱礼服","化妆造型","婚礼甜品",
                "婚礼策划","主持演艺","婚车租赁","珠宝首饰","其他").contains(value), "请选择有效分类");
    }

    public static void money(BigDecimal value, boolean allowZero) {
        require(value != null && value.scale() <= 2 && value.signum() >= (allowZero ? 0 : 1)
                && value.compareTo(new BigDecimal("9999999999.99")) <= 0,
                "金额" + (allowZero ? "不能为负" : "必须大于零") + "，最多十位整数、两位小数");
    }
}
