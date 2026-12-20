// 每个标签页从当前登录身份读取一次菜单。同浏览器只广播“有更新”，不传递账号或页面内容。
const PageMenu=(()=>{
    const {route,isCustom,available,enabled,address,article}=PageTools
    const target=$('#custom-page'),previewBox=$('#page-preview'),notice=$('#page-menu-note')
    const empty=()=>({revision:0,hidden:[],custom:[]})
    let state=empty(),checking=false,pending=false,channel,displayed
    const managed=()=>user?.pageManagement===true
    const allowed=key=>available(key,state)
    const routes=()=>state.custom.map(item=>route(item.id))
    const canRead=()=>managed()&&!isAdmin&&!!currentAccount&&!sessionEnded
    async function requestMenu() {
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4000)
        try {
            const next=await get('/pages/menu',{revision:state.revision},controller.signal)
            if(!Number.isInteger(next?.revision)||next.revision<1||
                (next.revision!==state.revision&&(!Array.isArray(next.custom)||!Array.isArray(next.hidden))))
                throw new Error('菜单数据不可用')
            return next
        } finally {clearTimeout(timer)}
    }
    async function read(version) {
        if(!canRead()) {state=empty();notice.hidden=true;return}
        try {
            const next=await requestMenu()
            if(version!==routeVersion)return
            if(next.custom)state=next
            notice.hidden=true
        } catch(e) {
            if(version!==routeVersion)return
            if(e.status===401||e.status===403||sessionEnded)throw e
            state=PageTools.coreMenu()
            notice.hidden=false
        }
    }
    function picture(item,size=19) {
        if(!item.iconSvg)return icon(item.iconCode||'file-text',size)
        const src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(item.iconSvg)
        return `<img class="page-svg" alt="" width="${size}" height="${size}" src="${esc(src)}">`
    }
    const customLinks=()=>state.custom.map(item=>`<a href="#${route(item.id)}" class="page-nav-link" title="${esc(item.title)}">
        ${picture(item)}<span>${esc(item.title)}</span></a>`).join('')
    function navigation() {
        $('#pages-tab').hidden=!isAdmin||!managed()
        $('#invitation-tab').hidden=$('#quick-invitation').hidden=!isCustomer||!allowed('invitations')
        $('#assistant-tab').hidden=!Suite.hasAssistant()||typeof WeddingAssistant==='undefined'||!allowed('assistant')
        const nav=$('#page-nav')
        nav.hidden=!state.custom.length
        nav.innerHTML=nav.hidden?'':'<span class="nav-group">更多服务</span>'+customLinks()
        document.body.dataset.unlisted=state.hidden.join(' ')
        for(const a of $$('.suite-home a'))a.hidden=!allowed(a.hash.slice(1))
    }

    function render(host,item) {
        const title=esc(item.title)
        if(item.pageType==='ARTICLE') {
            host.innerHTML=`<article class="panel page-article">
                ${item.coverImage?`<img class="page-cover" src="${esc(item.coverImage)}" alt="">`:''}
                <div class="page-copy"><h1>${title}</h1>${article(item.articleBody,esc)}</div></article>`
            return
        }
        const url=address(item.pageUrl)
        if(!url)throw new Error('页面地址无效，请联系管理员检查')
        const link=enabled(item.hideOpen)?'':`<a class="btn" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"
            href="${esc(url.href)}">${icon('arrow-up-right',16)}新窗口打开</a>`
        const heading=`<div class="page-heading page-web-head"><div><h1>${title}</h1>
            <small class="muted">${esc(url.host)}</small></div>
            <div class="row"><button type="button" class="icon-btn" title="重新载入网页" aria-label="重新载入网页" data-frame-refresh>${icon('refresh-cw',17)}</button>${link}</div></div>`
        const note=link?'如果网站不允许嵌入，可在新窗口打开。':'如果网页无法显示，请联系管理员检查网站的嵌入设置。'
        // 只改名称或打开方式时，保留访客在网页里填写的表单和阅读位置。
        const frame=host.querySelector('iframe')
        if(frame&&frame.src===url.href) {
            host.querySelector('.page-web-head').outerHTML=heading
            host.querySelector('.page-embed-note').textContent=note
            frame.title=item.title
        } else {
            host.innerHTML=heading+`<div class="panel page-frame"></div><p class="page-embed-note">${note}</p>`
            mount()
        }
        function mount() {
            const frame=document.createElement('iframe')
            frame.title=item.title
            frame.referrerPolicy='no-referrer'
            frame.setAttribute('sandbox','allow-scripts allow-forms')
            frame.setAttribute('allow',"camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'")
            frame.src=url.href
            host.querySelector('.page-frame').replaceChildren(frame)
        }
        host.querySelector('[data-frame-refresh]').onclick=mount
    }
    async function open(key,version) {
        const item=state.custom.find(row=>route(row.id)===key)
        if(!item)throw new Error('此页面暂不可用')
        const data=await get('/pages/view',{id:item.id})
        if(version!==routeVersion||!allowed(key))return
        render(target,data)
        displayed=data
        document.title=data.title+' · 禧联云'
    }
    function preview(item) {
        previewBox.innerHTML=`<div class="dialog-head between"><h2 id="page-preview-title">页面预览</h2>
            <button type="button" class="icon-btn" aria-label="关闭预览">${icon('x',18)}</button></div><div class="page-proof"></div>`
        previewBox.querySelector('.dialog-head button').onclick=()=>previewBox.close()
        render(previewBox.querySelector('.page-proof'),item)
        previewBox.showModal()
        previewBox.scrollTop=0
    }
    previewBox.addEventListener('close',()=>previewBox.replaceChildren())
    const clear=()=>{
        displayed=null
        target.replaceChildren()
        if(previewBox.open)previewBox.close()
    }

    async function sync() {
        if(!canRead())return
        if(checking||!$('#loading').hidden||saving||unsaved()||discard.open) {pending=true;return}
        const version=routeVersion
        checking=true;pending=false
        try {
            const next=await requestMenu()
            if(version!==routeVersion||!next.custom||next.revision===state.revision)return
            if(saving||unsaved()||discard.open){pending=true;return}
            const changed=key=>allowed(key)!==available(key,next)
            const refreshView=!available(currentPage,next)
                ||(currentPage==='guests'&&(changed('invitations')||changed('seating')))
                ||(currentPage==='bookings'&&changed('reviews'))
                ||(currentPage==='inbox'&&state.hidden.join()!==next.hidden.join())
                ||(document.querySelector('#suite-page:not([hidden]) .suite-welcome')
                    &&['invitations','seating','timeline','keepsakes'].some(changed))
            const directory=!!dialog.querySelector('.suite-directory')&&dialog.open
            if(refreshView&&dialog.open&&!directory) {pending=true;return}
            if(!refreshView&&isCustom(currentPage)&&displayed) {
                const latest=await get('/pages/view',{id:displayed.id})
                if(version!==routeVersion)return
                if(!PageTools.sameContent(displayed,latest)) {
                    render(target,latest)
                    displayed=latest
                }
            }
            state=next
            notice.hidden=true
            if(refreshView) {
                await showPage()
                return
            }
            navigation()
            Suite.navigation()
            markNavigation(currentPage)
            if(directory)Suite.directory()
        } catch { /* 连接中断时保留已验证的菜单，恢复前写操作仍由服务端检查。 */ }
        finally {checking=false;if(pending&&!saving&&!dialog.open&&$('#loading').hidden)checkSoon()}
    }
    function checkSoon() {if(pending)setTimeout(sync,0)}
    if(typeof BroadcastChannel!=='undefined') {
        try {
            channel=new BroadcastChannel('wedding-pages-'+apiPort)
            channel.onmessage=sync
        } catch { /* 禁用跨页通信时仍会在切换窗口和定时检查时更新。 */ }
    }
    const notify=()=>channel?.postMessage('changed')
    dialog.addEventListener('close',checkSoon)
    window.addEventListener('focus',sync)
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync()})
    setInterval(()=>{if(!document.hidden)sync()},20000)
    window.addEventListener('page-unavailable',()=>{pending=true;checkSoon()})
    return {read,allowed,managed,routes,open,clear,navigation,customLinks,picture,notify,preview,checkSoon}
})()
