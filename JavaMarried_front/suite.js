// 与主工作台共用登录、原生 dialog、表单保护、按钮和路由。按身份只注册可访问的入口。
const Suite = (() => {
    const page=$('#suite-page')
    const registry=new Map()
    const descriptions={
        together:['共同备婚','ring-pair'],guests:['宾客回执','contact'],seating:['婚宴排座','table-2'],
        timeline:['婚礼当天','clock'],keepsakes:['礼金与纪念','book-heart'],shopdesk:['接单与档期','calendar-check'],
        deals:['优惠中心','tags'],inbox:['站内消息','bell'],chats:['服务咨询','wedding-letter'],
        feedback:['意见反馈','notebook-pen'],reviews:['订单评价','badge-check'],estimate:['智能助手','sparkles']
    }
    const family=['together','guests','seating','timeline','keepsakes']
    const shared=['deals','inbox','chats','feedback','reviews','estimate']
    const communication=()=>user?.communication===true
    const enabled=()=>user?.weddingSuite===true
    // 两个历史版本都没有能力标记。只探测一次公开的 OPTIONS，不读取业务资料或触发模型。
    let legacyMode
    async function capabilities() {
        if (enabled() || legacyMode==='assistant' || legacyMode==='original') return
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),3500)
        try {
            const response=await fetch(baseURL+'/ai/customer/quote',{
                method:'OPTIONS',credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal
            })
            legacyMode=response.ok?'assistant':response.status===404?'original':'unknown'
        } catch {legacyMode='unknown'}
        finally {clearTimeout(timer)}
    }
    const hasAssistant=()=>enabled()||legacyMode==='assistant'
    async function quote(merchant,plan,day) {
        const planNo=plan?.planNo||0
        if(enabled())return get('/market/quote',{merchantId:merchant.id,planNo,date:day})
        if(legacyMode==='assistant') {
            const value=await get('/ai/customer/quote',{id:merchant.id,planNo,eventDate:day})
            return {...value,payable:value.price,title:'套餐限时立减'}
        }
        if(legacyMode==='original')return {payable:plan?.price??merchant.price}
        throw new Error('无法确认服务版本，请刷新后重试')
    }
    const available=key=>PageMenu.allowed(key)&&(key!=='feedback'||communication())
    const routes=()=>enabled()?[...(isCustomer?family:isSeller?['shopdesk']:[]),...shared].filter(available):[]
    const title=route=>route==='estimate'?(isCustomer?'婚礼试算':isSeller?'快速上新':'履约简报'):descriptions[route]?.[0]
    const includes=route=>routes().includes(route)
    const messages=['inbox','chats','feedback','reviews']
    const routeGroup=route=>(family.includes(route)?family:messages.includes(route)?messages:[]).filter(available)
    let counts={inbox:0,chats:0,feedback:0}
    const badge=key=>Object.hasOwn(counts,key)?`<small data-count="${key}" class="suite-count" ${counts[key]?'':'hidden'}>${counts[key]>99?'99+':counts[key]}</small>`:''
    const navLink=(key,extra='')=>`<a href="#${key}" class="${extra}">${icon(descriptions[key][1],19)}<span>${title(key)}</span>${badge(key)}</a>`
    function navigation() {
        for (const el of $$('.suite-home, #invitations .suite-strip')) el.hidden=!enabled()
        $('#suite-legacy').hidden=enabled()
        $('#suite-legacy a').hidden=!['127.0.0.1','localhost'].includes(location.hostname)||apiPort!=='8080'
        if(!enabled()) {
            $('#suite-legacy span').textContent=legacyMode==='unknown'?'暂时无法确认服务版本，预约前请刷新页面。':
                '当前使用旧版服务。共同备婚、宾客回执和商家接单需要新版服务。'
            $('#suite-nav').replaceChildren()
            $('#suite-more').classList.remove('has-unread')
            return
        }
        const keys=isCustomer?['together','deals','inbox']:isSeller?['shopdesk','deals','inbox']:['deals','inbox']
        if (typeof WeddingAssistant==='undefined'||!PageMenu.allowed('assistant')) keys.splice(-1,0,'estimate')
        if(communication()) keys.push('chats','feedback')
        $('#suite-nav').innerHTML=keys.filter(PageMenu.allowed).map(k=>navLink(k,'suite-parent')).join('')
        updateCount()
    }
    function mark(route) {
        const parent=communication()&&['chats','feedback'].includes(route)?route:routeGroup(route)[0]||route
        for (const link of $$('#suite-nav a')) link.setAttribute('aria-current',link.hash==='#'+parent?'page':'false')
        if(route==='estimate'&&!$('#assistant-tab').hidden)$('#assistant-tab').setAttribute('aria-current','page')
        $('#suite-more').setAttribute('aria-pressed',String(includes(route)||PageTools.isCustom(route)||['assistant','invitations','planner','users','pages'].includes(route)))
        if (includes(route)) document.title=title(route)+' · 禧联云'
    }
    function current() {
        page.onclick=null
        page.oninput=null
        page.onchange=null
        page.onsubmit=null
        page.onpointerdown=null
        page.ondragstart=page.ondragover=page.ondrop=page.ondragend=null
    }
    function directory() {
        const old=$$('nav > a').filter(link=>!link.hidden).map(a=>a.outerHTML).join('')
        openDialog('全部功能',`<div class="suite-directory">${old}${routes().map(k=>navLink(k)).join('')}${PageMenu.customLinks()}</div>`,'suite-dialog')
        for (const a of $$('.suite-directory a')) {
            a.removeAttribute('id')
            a.setAttribute('aria-current',a.hash===location.hash?'page':'false')
            a.onclick=()=>dialog.close()
        }
    }
    $('#suite-more').onclick=directory
    let countRequest=0,reading=false
    async function updateCount() {
        if (!currentAccount || sessionEnded || !enabled()) return
        const seq=++countRequest
        try {
            const data=communication()?await get('/community/badges'):{inbox:(await get('/community/unread')).unread,chats:0,feedback:0}
            if (seq!==countRequest || !enabled() || sessionEnded) return
            counts=data
            for (const el of $$('.suite-count[data-count]')) {
                const n=counts[el.dataset.count]||0
                const label=String(n>99?'99+':n)
                if(el.textContent!==label)el.textContent=label
                el.hidden=!n
            }
            $('#suite-more').classList.toggle('has-unread',Object.values(counts).some(n=>n>0))
        } catch { /* 消息接口短暂不可用不阻塞原有页面 */ }
    }
    async function pollCounts() {
        if(document.hidden||reading)return
        reading=true
        try {await updateCount()} finally {reading=false}
    }
    setInterval(pollCounts,5000)
    document.addEventListener('visibilitychange',pollCounts)
    const h=(route,action='',intro='')=>{
        const tabs=routeGroup(route)
        return `<div class="page-heading suite-heading"><div><h1>${title(route)}</h1>${intro?`<p>${esc(intro)}</p>`:''}</div>
            <div class="suite-actions">${action}${button('refresh','刷新','refresh-cw','quiet')}</div></div>
            ${tabs.length?`<div class="suite-tabs" aria-label="相关功能">${tabs.map(k=>`<a href="#${k}" aria-current="${route===k?'page':'false'}">${icon(descriptions[k][1],16)}${title(k)}${badge(k)}</a>`).join('')}</div>`:''}`
    }
    let sequence=0
    async function load(route=currentPage) {
        const token=++sequence,version=routeVersion
        const view=registry.get(route)
        if (!view) throw new Error('该页面尚未准备好')
        const active=()=>token===sequence && version===routeVersion && route===currentPage
        await view(active)
    }
    async function refresh() {
        try { await load() } catch(e) {toast('页面未更新，请刷新核对。'+e.message,true)}
    }
    const register=(key,action)=>registry.set(key,action)
    function button(action,text,symbol='',kind='',id='') {
        return `<button type="button" class="btn ${kind==='primary'?'primary':kind==='quiet'?'suite-quiet':kind==='danger'?'suite-danger':''}"
            data-do="${esc(action)}" data-key="${esc(id)}">${symbol?icon(symbol,16):''}${esc(text)}</button>`
    }
    const link=(route,text)=>`<a class="btn" href="#${route}">${esc(text)}${icon('arrow-right',15)}</a>`
    const empty=(symbol,heading,note,action='')=>`<div class="panel suite-empty"><div class="suite-emblem">${icon(symbol,27)}</div><h2>${esc(heading)}</h2><p>${esc(note)}</p><div class="suite-actions">${action}</div></div>`
    const metrics=rows=>`<div class="suite-stats panel">${rows.map(([key,value,sub])=>`<div><span>${esc(key)}</span><strong>${esc(value)}</strong>${sub?`<small>${esc(sub)}</small>`:''}</div>`).join('')}</div>`
    const field=(key,label,value='',type='text',extra='',wide=false)=>`<label class="field ${wide?'full':''}">${esc(label)}
        <input type="${type}" name="${key}" value="${esc(value)}" ${extra}></label>`
    const area=(key,label,value='',max=400,required=false)=>`<label class="field full">${esc(label)}<textarea name="${key}" maxlength="${max}" ${required?'required':''}>${esc(value)}</textarea></label>`
    const select=(key,label,values,value='',wide=false)=>`<label class="field ${wide?'full':''}">${esc(label)}<select name="${key}">${values.map(v=>{
        const [k,t]=Array.isArray(v)?v:[v,v]
        return `<option value="${esc(k)}" ${String(k)===String(value)?'selected':''}>${esc(t)}</option>`
    }).join('')}</select></label>`
    const notice=text=>`<p class="suite-note full">${esc(text)}</p>`
    const check=(key,label,value=false)=>`<label class="suite-check"><input type="checkbox" name="${key}" value="${key==='category'?esc(label):'on'}" ${value?'checked':''}>${esc(label)}</label>`
    async function guard(fn,btn) {
        if (btn?.disabled) return
        if (btn) btn.disabled=true
        try {return await fn()} catch(e){toast(e.message||'操作未完成，请刷新后重试',true)}
        finally {if (btn && btn.dataset.keepDisabled!=='true') btn.disabled=false}
    }
    function actions(map,host=page) {
        host.onclick=e=>{
            const btn=e.target.closest('[data-do]')
            if(!btn||!host.contains(btn)) return
            const fn=btn.dataset.do==='refresh'?refresh:map[btn.dataset.do]
            if (typeof fn==='function') guard(()=>fn(btn.dataset.key,btn,e),btn)
        }
    }
    function ask(heading,note,label,fn,kind='compact') {
        editForm(heading,`<p>${esc(note)}</p>`,label,fn,kind)
    }
    function fileField(label='添加照片（选填）',required=false) {
        return `<label class="field full">${esc(label)}<input id="suite-file" type="file" accept="image/jpeg,image/png,image/webp" ${required?'required':''}></label>`
    }
    const file=async()=>$('#suite-file')?.files[0]?await readImage($('#suite-file').files[0]):''
    function download(name,text,type='text/csv;charset=utf-8') {
        const url=URL.createObjectURL(new Blob([text],{type}))
        const a=document.createElement('a');a.href=url;a.download=name;a.click()
        setTimeout(()=>URL.revokeObjectURL(url),30000)
    }
    function copyBox(heading,value,note,qr=false) {
        let code=''
        if (qr) {
            const generator=qrcode(0,'M')
            generator.addData(value)
            generator.make()
            code=`<div class="suite-qr">${generator.createSvgTag({cellSize:4,margin:16,scalable:true})}</div>`
        }
        openDialog(heading,`<div class="suite-dialog-body">${code}<p>${esc(note)}</p>
            <input id="suite-copy-value" readonly aria-label="分享内容" value="${esc(value)}">
            <button id="suite-copy" type="button" class="btn primary">${icon('copy',16)}复制${qr?'链接':'邀请码'}</button></div>`,'compact suite-dialog')
        $('#suite-copy').onclick=async()=>{
            const input=$('#suite-copy-value')
            input.select()
            try {await navigator.clipboard.writeText(value);toast('已复制')}
            catch {toast('已选中，请手动复制')}
        }
    }
    function modalActions(map) {
        const body=dialog.querySelector('.suite-dialog-body')
        if (body) actions(map,body)
    }
    async function roomAction(op,data={},msg='已保存') {
        const r=await get('/wedding/room')
        if(!r.joined) {
            ask('先创建共同空间','创建后，你可以选择要与伴侣共享的内容。个人预算和原有订单不会自动导入。','前往创建',async()=>{location.hash='together';return '请填写空间资料'})
            return
        }
        const shared=op==='pick'?r.picks.find(p=>p.id===data.id && p.mine):r.bookings.find(p=>p.id===data.id)
        ask(shared?'取消共享':msg,shared?'将从共同空间移除你的分享，个人记录会保留。':
            op==='pick'?'把这项服务放入共同心选，伴侣也选择后会标记为双方喜欢。':'仅共享商家、套餐、服务日期、订单进度与金额。联系方式和备注保留在个人预约中。',
            shared?'取消共享':'确认共享',async()=>{
                await post('/wedding/room/'+op,{...data,room:r.hostId,share:!shared})
                return shared?'已取消共享':'已添加到共同空间'
            })
    }
    async function applySchedule(day,style,plan=null) {
        const version=routeVersion
        const room=await get('/wedding/room')
        if(version!==routeVersion)return
        if(!room.joined){
            ask('先创建婚礼空间','请先设置共同婚期，之后即可加入婚礼执行流程。','前往共同备婚',async()=>{
                location.hash='together';return '请创建或加入空间'
            })
            return
        }
        if(!day||room.ceremonyDay!==day){
            ask('核对共同婚期','方案日期为 '+(day||'待定')+'，共同婚期为 '+(room.ceremonyDay||'待定')+'。请先确认两处日期相同。','核对婚期',async()=>{
                location.hash='together';return '请核对婚礼资料'
            })
            return
        }
        const steps=await get('/wedding/timeline')
        if(version!==routeVersion)return
        if(steps.length){
            ask('已有婚礼流程','共同空间已有 '+steps.length+' 个环节，将保留原有安排。','查看并编辑',async()=>{
                location.hash='timeline';return '已保留原流程'
            })
            return
        }
        const kind=plan?(/晚宴/.test(style)?'晚宴':'午宴'):(/晚宴|晚餐/.test(style)?'晚宴':/户外|草坪|花园|茶园/.test(style)?'户外':'午宴')
        const source=plan?{fromPlan:true,allDay:!!plan.prefs?.allDay}:{}
        const detail=plan?'按方案中的 5 个时段、分工和执行说明生成共同执行单。':'按'+kind+'安排生成 9 个可编辑环节，包含负责人和现场备选。'
        ask('添加到婚礼当天',day+'，'+detail+'空间成员可见，不会分享个人预算或订单。','确认生成',async()=>{
            await post('/wedding/timeline/generate',{room:room.hostId,style:kind,day,...source})
            location.hash='timeline'
            return '已生成婚礼日流程'
        })
    }
    function assistantTools() {
        if(!enabled())return
        const heading=$('#assistant .ai-heading')
        if(!heading||heading.querySelector('.suite-ai-tools'))return
        const tools=document.createElement('div')
        tools.className='suite-actions suite-ai-tools'
        tools.innerHTML=link('estimate',title('estimate'))
        const reset=heading.querySelector('#ai-reset')
        if(reset)tools.append(reset)
        heading.append(tools)
    }
    return {page,enabled,capabilities,hasAssistant,quote,navigation,mark,current,directory,routes,includes,register,h,load,refresh,actions,button,link,empty,metrics,field,area,assistantTools,applySchedule,
        select,notice,check,guard,ask,fileField,file,download,copyBox,modalActions,roomAction,updateCount}
})()
