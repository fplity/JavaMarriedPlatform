package com.xf.service;

import com.xf.util.Check;
import com.xf.util.WeddingForm;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;
import org.xml.sax.helpers.DefaultHandler;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import java.io.StringReader;
import java.net.URI;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

import static com.xf.util.Check.require;

/** 编辑和预览走同一套校验。只保存静态图形，站内图文页永远按文本显示。 */
record PageContent(String title, String audience, String type, String url, String body, String cover,
                   String icon, String svg, boolean hideOpen) {
    private static final Set<String> ICONS = Set.of("file-text","book-heart","wedding-letter","flower-2",
            "heart","compass","calendar-days","map-pin","camera","tags","wallet","circle-help",
            "store","sparkles","bell","notebook-pen","layers");
    private static final Pattern INVISIBLE = Pattern.compile("[\\p{Cc}\\p{Cf}]");
    static PageContent read(WeddingForm f) {
        String title=f.text("title","菜单名称",20);
        require(!INVISIBLE.matcher(title).find(),"菜单名称中不能包含换行或不可见字符");
        String audience=f.choice("audience","CUSTOMER","MERCHANT","BOTH");
        String type=f.choice("pageType","WEB","ARTICLE");
        String icon=f.value("iconCode");
        require(ICONS.contains(icon),"请选择菜单图标");
        String svg=validateSvg(f.value("iconSvg"));
        boolean web=type.equals("WEB");
        String url=web?validateUrl(f.text("pageUrl","页面地址",2048)):"";
        String body=web?"":f.text("articleBody","页面正文",10000);
        String cover=web?"":f.jpeg("coverImage");
        return new PageContent(title,audience,type,url,body,cover,icon,svg,web && f.on("hideOpen"));
    }

    // 只让浏览器按地址嵌入，不在后端代取外站内容。HTTP 仅留给回环地址调试。
    static String validateUrl(String value) {
        String message="请输入完整的 HTTPS 网页地址，不能包含账号或密码。仅本机地址可用 HTTP";
        URI uri;
        try { uri=URI.create(value); }
        catch (IllegalArgumentException ex) { throw new IllegalArgumentException(message); }
        String host=uri.getHost();
        require(host!=null && uri.getRawUserInfo()==null && uri.getPort()!=0 && uri.getPort()<=65535
                && !INVISIBLE.matcher(value).find() && !uri.getRawAuthority().endsWith(":"),message);
        boolean local=Set.of("localhost","127.0.0.1","[::1]").contains(host.toLowerCase(Locale.ROOT));
        require("https".equalsIgnoreCase(uri.getScheme()) || (local && "http".equalsIgnoreCase(uri.getScheme())),message);
        String url=uri.toASCIIString();
        require(url.length()<=2048,"编码后的网页地址不能超过 2048 个字符");
        return url;
    }

    private static final String SVG_ERROR="请选择 16 KB 以内的静态 SVG 图标，使用基本图形或路径，不含脚本、样式表或外部引用";
    private static final Set<String> SHAPES=Set.of("g","path","circle","ellipse","rect","line","polyline","polygon","title","desc");
    private static final Set<String> ATTRS=Set.of("viewBox","width","height","x","y","x1","x2","y1","y2","cx","cy","r","rx","ry",
            "d","points","fill","fill-opacity","fill-rule","stroke","stroke-width","stroke-linejoin","stroke-linecap",
            "stroke-opacity","stroke-miterlimit","stroke-dasharray","stroke-dashoffset","opacity","transform",
            "clip-rule","preserveAspectRatio","vector-effect","version","id","class","aria-hidden","role","focusable");
    private static final String SVG_NS="http://www.w3.org/2000/svg";

    static String validateSvg(String value) {
        if (value.isEmpty()) return "";
        require(value.getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=16384,SVG_ERROR);
        try {
            var factory=DocumentBuilderFactory.newInstance();
            factory.setNamespaceAware(true);
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING,true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl",true);
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD,"");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA,"");
            factory.setExpandEntityReferences(false);
            factory.setXIncludeAware(false);
            var builder=factory.newDocumentBuilder();
            builder.setErrorHandler(new DefaultHandler());
            var document=builder.parse(new InputSource(new StringReader(value)));
            for (Node node=document.getFirstChild();node!=null;node=node.getNextSibling())
                require(node==document.getDocumentElement() || node.getNodeType()==Node.COMMENT_NODE,SVG_ERROR);
            Element root=document.getDocumentElement();
            require("svg".equals(root.getTagName()) && SVG_NS.equals(root.getNamespaceURI()),SVG_ERROR);
            validateShape(root,0);
            return value;
        } catch (Exception ex) {
            throw new IllegalArgumentException(SVG_ERROR);
        }
    }

    private static void validateShape(Element el,int depth) {
        require(depth<=16 && (depth==0 || SHAPES.contains(el.getTagName())) && SVG_NS.equals(el.getNamespaceURI()),SVG_ERROR);
        var attrs=el.getAttributes();
        for (int i=0;i<attrs.getLength();i++) {
            Node attr=attrs.item(i);
            String name=attr.getNodeName(),value=attr.getNodeValue();
            if ("xmlns".equals(name) && SVG_NS.equals(value)) continue;
            require(ATTRS.contains(name) && !value.toLowerCase(Locale.ROOT).contains("url")
                    && !value.contains("\\") && !value.contains(":") && !value.contains("/"),SVG_ERROR);
        }
        for (Node node=el.getFirstChild();node!=null;node=node.getNextSibling()) {
            if (node instanceof Element child) validateShape(child,depth+1);
            else require(node.getNodeType()==Node.TEXT_NODE || node.getNodeType()==Node.COMMENT_NODE,SVG_ERROR);
        }
    }
}
