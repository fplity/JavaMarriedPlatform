// 自定义页面的格式规则。站内文章只识别标题、列表、段落，所有正文按纯文本编码。
const PageTools=(()=>{
    const enabled=value=>value===true||value===1
    const roles={CUSTOMER:'客户端',MERCHANT:'商户端',BOTH:'两端可见'}
    const route=id=>'page-'+id
    const isCustom=key=>/^page-[1-9]\d*$/.test(key)
    // 菜单接口暂时不可用时不猜测扩展页权限，核心业务仍可打开。
    const coreMenu=()=>({revision:0,custom:[],hidden:['invitations','assistant','estimate','deals','reviews','seating','timeline','keepsakes']})
    const available=(key,menu)=>isCustom(key)
        ?menu.custom.some(item=>route(item.id)===key):!menu.hidden.includes(key)
    function address(raw) {
        let value
        try {value=new URL(raw)} catch {return null}
        const local=['localhost','127.0.0.1','[::1]'].includes(value.hostname)
        if(value.protocol!=='https:' && !(local&&value.protocol==='http:'))return null
        if(value.username||value.password||value.port==='0'||!/^(https?):\/\/[^/]/i.test(raw)||/[\s\\]/.test(raw))return null
        return value
    }
    function article(body,encode) {
        const out=[]
        let list=''
        function endList(){
            if(list)out.push('</'+list+'>')
            list=''
        }
        for(const raw of body.replaceAll('\r','').split('\n')) {
            const line=raw.trim()
            const bullet=line.match(/^([-*•]|\d+[.、])\s+(.+)$/)
            if(bullet) {
                const kind=/^\d/.test(bullet[1])?'ol':'ul'
                if(kind!==list) {endList();list=kind;out.push('<'+kind+'>')}
                out.push('<li>'+encode(bullet[2])+'</li>')
            } else {
                endList()
                if (!line)continue
                const heading=line.match(/^#{1,3}\s+(.+)$/)
                out.push(heading?'<h2>'+encode(heading[1])+'</h2>':'<p>'+encode(line)+'</p>')
            }
        }
        endList()
        return out.join('')
    }
    function matches(item,role,status,query) {
        if(role&&item.audience!=='BOTH'&&item.audience!==role)return false
        if(status&&enabled(item.published)!==(status==='live'))return false
        return [item.title,item.pageUrl].some(text=>String(text||'').toLowerCase().includes(query.trim().toLowerCase()))
    }
    function matchesName(code,name,query) {
        const aliases=code==='invitations'?['电子请帖','请柬','邀请函']:[]
        const normalize=text=>text.toLowerCase().replace(/\s/g,'')
        return [name,...aliases].some(text=>normalize(text).includes(normalize(query)))
    }
    // 调整菜单顺序或其他角色的开关，不应重置当前网页中的表单和阅读位置。
    const sameContent=(a,b)=>!!a&&!!b&&['id','pageType','pageUrl','title','hideOpen','articleBody','coverImage']
        .every(key=>a[key]===b[key])
    const samePage=(a,b)=>sameContent(a,b)&&['published','audience','iconCode','iconSvg'].every(key=>a[key]===b[key])
    function copyTitle(title,items) {
        const used=new Set(items.map(i=>i.title.toLowerCase()))
        for(let n=1;;n++) {
            const suffix=n===1?'（副本）':'（副本'+n+'）'
            let prefix=title.trim().slice(0,20-suffix.length).replace(/[\uD800-\uDBFF]$/,'')
            const value=prefix+suffix
            if(!used.has(value.toLowerCase()))return value
        }
    }
    return {roles,enabled,route,isCustom,available,coreMenu,address,article,matches,matchesName,sameContent,samePage,copyTitle}
})()
if(typeof module!=='undefined')module.exports=PageTools
