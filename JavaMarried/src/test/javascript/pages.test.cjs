const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')
const front=path.resolve(__dirname,'../../../../JavaMarried_front')
const read=name=>fs.readFileSync(path.join(front,name),'utf8')
const PageTools=require(path.join(front,'page-tools.js'))
const {route,isCustom,available,address,article,matches,matchesName,sameContent,samePage,copyTitle}=PageTools
const noop={use(){}}
const encode=vm.runInNewContext(read('common.js')+'\n;escapeHTML',{
    document:{querySelectorAll:()=>[],addEventListener(){}},location:{protocol:'http:',hostname:'localhost'},
    axios:{create:()=>({interceptors:{request:noop,response:noop}})}
})

test('只允许当前角色已上架的自定义路由，内置关停不改变默认工作台',()=>{
    const menu={hidden:['invitations','reviews'],custom:[{id:15,title:'说明'}]}
    assert.equal(route(15),'page-15')
    for (const key of ['page-15','home','bookings','shopdesk'])assert.ok(available(key,menu))
    for (const key of ['page-5','page-151','invitations','reviews'])assert.equal(available(key,menu),false)
    for (const key of ['page-0','page-015','page--1','page-15?edit=1','page-15#','page-X','home'])assert.equal(isCustom(key),false)
})
test('嵌入地址限制为完整 HTTPS 或本机 HTTP，拒绝凭据和伪造地址',()=>{
    for(const url of ['https://example.org/guide?a=1&b=2#top','http://localhost:8080/','http://[::1]:4040/index',
        'http://127.0.0.1:18888/page','https://example.com/%E5%A9%9A%E7%A4%BC'])assert.ok(address(url))
    for(const url of ['//example.com','https:example.com','/relative','file:///C:/index.html','javascript:void(0)',
        'data:text/plain,abc','https://name:pw@example.org/','http://localhost.example.org','http://127.0.0.1.example.com',
        'https://example.org:0','https://a\\x','https://example.org\n/path','http://example.org'])assert.equal(address(url),null,url)
})
test('页面标题、列表、段落和尖括号正文都通过工作台文本转义',()=>{
    const html=article('## <介绍>\r\n- 第一点\n- A&B\n1. 到场\n2. 合影\n\n<script>bad()</script>\n# 结束',encode)
    assert.equal(html,'<h2>&lt;介绍&gt;</h2><ul><li>第一点</li><li>A&amp;B</li></ul><ol><li>到场</li><li>合影</li></ol><p>&lt;script&gt;bad()&lt;/script&gt;</p><h2>结束</h2>')
    assert.equal(article('- 一\n\n- 二',encode),'<ul><li>一</li></ul><ul><li>二</li></ul>')
})
test('角色、上架状态和名称或网址可组合筛选，兼容两种数据库布尔值',()=>{
    const both={title:'婚宴路线',pageUrl:'https://example.org/Guide',audience:'BOTH',published:1}
    const shop={title:'结算帮助',audience:'MERCHANT',published:false}
    assert.ok(matches(both,'CUSTOMER','live','路线'))
    assert.ok(matches(both,'MERCHANT','live',' guide '))
    assert.equal(matches(shop,'CUSTOMER','off',''),false)
    assert.ok(matches(shop,'MERCHANT','off','结算'))
    assert.equal(matches(shop,'','live',''),false)
    assert.ok(matches({...shop,published:true},'','live','帮助'))
})
test('调整其他页面和排序不重建当前嵌入网页，改地址、正文或封面会更新',()=>{
    const first={id:4,pageType:'WEB',pageUrl:'https://example.org',title:'酒店',hideOpen:false}
    assert.ok(sameContent(first,{...first,sortNo:7,revision:14}))
    for(const change of [{id:8},{pageUrl:'https://example.com'},{title:'婚宴'},{hideOpen:true},{pageType:'ARTICLE'}])
        assert.equal(sameContent(first,{...first,...change}),false)
    const article={id:8,pageType:'ARTICLE',coverImage:'a',articleBody:'原内容'}
    assert.equal(sameContent(article,{...article,articleBody:'改内容'}),false)
    assert.equal(sameContent(article,{...article,coverImage:'b'}),false)
})
test('工作台所有新增脚本可解析，内置页面与自定义图标均在本地图标库',()=>{
    const main=read('main.html'),sprite=read('assets/icons.svg')
    for(const name of ['page-menu','page-tools','page-admin']){
        assert.ok(main.includes('src="'+name+'.js?'))
        new vm.Script(read(name+'.js'))
    }
    const icons=read('page-admin.js').split('const icons=')[1].split('let state')[0]
    for(const [,name] of icons.matchAll(/\['([a-z0-9-]+)','/g))assert.ok(sprite.includes('id="'+name+'"'),name)
    for(const [,name] of main.matchAll(/data-icon="([^"]+)"/g))assert.ok(sprite.includes('id="'+name+'"'),name)
    assert.match(main,/id="pages-tab" hidden/)
    assert.match(main,/id="page-nav" hidden/)
})
test('并发编辑区分原页变化与排序变化，另存副本不覆盖同名页面',()=>{
    const first={id:1,title:'活动说明',audience:'MERCHANT',articleBody:'门店须知',published:true,iconCode:'store'}
    assert.ok(samePage(first,{...first,sortNo:5}))
    for(const edit of [{published:false},{audience:'BOTH'},{iconCode:'bell'},{articleBody:'服务说明'}])
        assert.equal(samePage(first,{...first,...edit}),false)
    assert.equal(copyTitle('活动说明',[{title:'活动说明（副本）'}]),'活动说明（副本2）')
    const long=copyTitle('一'.repeat(15)+'🌹花园试妆',[])
    assert.ok(long.length<=20)
    assert.equal(long,'一'.repeat(15)+'（副本）')
})
test('管理端可以用常见的请帖别名、大小写和不同空格搜索内置页',()=>{
    for(const term of ['请帖','电子请帖','请柬','邀请函','喜帖'])
        assert.ok(matchesName('invitations','电子喜帖',term))
    assert.equal(matchesName('estimate','快速上新','请帖'),false)
    assert.ok(matchesName('assistant','AI 上新','ai上新'))
})
test('菜单读取失败只开放核心功能，恢复后重新获取可见页面且不吞登录错误',async()=>{
    const elements=new Map(),listener={addEventListener(){}}
    const select=key=>{
        if(!elements.has(key))elements.set(key,{...listener,hidden:true})
        return elements.get(key)
    }
    const server=fs.readFileSync(path.join(__dirname,'../../main/java/com/xf/service/PageService.java'),'utf8')
    const features=[...server.matchAll(/new Feature\("([a-z]+)"/g)].map(x=>x[1])
    assert.deepEqual([...PageTools.coreMenu().hidden].sort(),features.sort())
    let response=new Error('菜单服务暂不可用')
    const revisions=[]
    const context={PageTools,$:select,document:listener,window:listener,dialog:listener,
        setInterval(){},setTimeout,clearTimeout,AbortController,routeVersion:1,
        user:{pageManagement:true},currentAccount:'customer',sessionEnded:false,isAdmin:false,
        get:async(path,params)=>{
            assert.equal(path,'/pages/menu')
            revisions.push(params.revision)
            if(response instanceof Error)throw response
            return response
        }}
    const menu=vm.runInNewContext(read('page-menu.js')+'\n;PageMenu',context)
    await menu.read(1)
    for(const key of [...features,'page-1'])assert.equal(menu.allowed(key),false)
    for(const key of ['home','services','bookings','planner','guests','budget','inbox','shopdesk'])assert.ok(menu.allowed(key))
    assert.equal(select('#page-menu-note').hidden,false)
    response={revision:9,hidden:['invitations'],custom:[{id:1}]}
    await menu.read(1)
    response={revision:9}
    await menu.read(1)
    assert.equal(menu.allowed('invitations'),false)
    assert.ok(menu.allowed('assistant')&&menu.allowed('page-1'))
    assert.equal(select('#page-menu-note').hidden,true)
    assert.deepEqual(revisions,[0,0,9])
    response=Object.assign(new Error('登录已过期'),{status:401})
    await assert.rejects(menu.read(1),{status:401})
})
