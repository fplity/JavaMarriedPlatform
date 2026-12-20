// 站内通知、服务咨询与产品反馈分别计数。仅刷新当前列表和已打开的会话。
const Communication=(()=>{
    const {page,h,button:B,link,actions,register,empty,select,area,notice,guard,refresh,updateCount}=Suite
    const {mergeMessages,feedbackState}=SuiteTools
    const yes=v=>v===true||v===1
    const dot='<i class="suite-dot" aria-hidden="true"></i>'
    const badge=(text,attention=false)=>`<span class="msg-state ${attention?'attention':''}">${attention?dot:''}${text}</span>`
    let watch=null,checking=false
    async function sync() {
        if(!watch||checking||sessionEnded||document.hidden||dialog.open||saving)return
        checking=true
        try {await watch()} catch { /* 断线保留已加载的列表，下次重试 */ }
        finally {checking=false}
    }
    setInterval(sync,5000)
    document.addEventListener('visibilitychange',sync)
    dialog.addEventListener('close',sync)
    // 相同快照不重绘，避免干扰键盘浏览和屏幕阅读器。对话和反馈编辑期间不替换底层表单。
    async function live(active,request,render) {
        let snapshot=''
        const load=async first=>{
            if(!active())return
            const data=await request()
            if(!active()||(!first&&(dialog.open||saving)))return
            const next=JSON.stringify(data)
            if(snapshot===next)return
            render(data)
            snapshot=next
        }
        watch=null
        await load(true)
        if(active())watch=()=>load(false)
    }
    let inboxPage=1
    register('inbox',active=>live(active,()=>get('/community/inbox',{page:inboxPage}),data=>{
        page.innerHTML=h('inbox',data.unread?B('all','全部已读','check-check'):'',data.unread+' 条未读通知 · 标为已读会保留待回复提醒')+
            (data.items.length?`<div class="suite-list">${data.items.map(r=>`<article class="panel suite-row">
            <div class="suite-grow"><small>${timeText(r.createdAt)}</small><h3>${!yes(r.opened)?dot:''}${esc(r.subject)}</h3>
            <p>${esc(r.body)}</p></div>${B('go',r.merchantId?'打开对话':PageMenu.allowed(r.pageCode)?'查看':'标为已读','arrow-right','',r.id)}</article>`).join('')}</div>
            <div id="inbox-pages" class="between pager"></div>`:empty('bell','还没有新消息','预约、活动、咨询和共同备婚的更新会集中在这里。'))
        if($('#inbox-pages'))drawPager($('#inbox-pages'),inboxPage,data.total,20,'条',n=>{inboxPage=n;refresh()})
        actions({all:async()=>{
            await post('/community/read')
            if(active())await refresh()
            updateCount()
        },go:async key=>{
            const r=data.items.find(r=>r.id==key)
            if(r.pageCode==='chats'&&r.merchantId)return chat(r)
            await post('/community/read',{id:key})
            updateCount()
            if(!active())return
            if(!PageMenu.allowed(r.pageCode)){await refresh();return toast('消息已读，相关页面暂未开放')}
            if(r.pageCode==='bookings')openOrders()
            else location.hash=r.pageCode
        }})
    }))

    function order(row) {
        return chat({...row,name:row.merchantName,context:[orderNo(row.id),row.eventDate,row.planTitle].filter(Boolean).join(' · ')})
    }
    async function chat(thread) {
        const version=routeVersion,source=dialog.querySelector('.dialog-head'),fromDetail=dialog.open
        const ids={merchantId:thread.merchantId}
        if(!isCustomer)ids.customerId=thread.customerId
        let rows=await get('/community/history',ids)
        if(version!==routeVersion||sessionEnded||source!==dialog.querySelector('.dialog-head')||dialog.open!==fromDetail)return
        const peer=isCustomer?(thread.ownerRole==='ADMIN'?'平台管理员':'商家'):'客户 #'+thread.customerId
        const title=isCustomer?thread.name:peer+' · '+thread.name
        const initial=thread.context||(isCustomer&&thread.ownerRole==='ADMIN'?'平台自营服务，由平台管理员接收并回复。':
            isCustomer&&thread.shopName?'对话店铺 · '+thread.shopName:'可在这里确认档期、服务内容和费用。')
        openDialog(title,`<form id="editor" class="msg-editor">
            <div class="msg-context">${esc(initial)}</div>
            <div class="msg-log" id="suite-messages" tabindex="0" aria-label="聊天记录">
                <button class="link msg-earlier" type="button" hidden>查看更早消息</button>
                <div class="msg-lines" role="log" aria-live="polite" aria-relevant="additions"></div>
            </div>
            <div class="msg-compose">
                <div class="between"><label for="msg-body">新消息</label>
                    <button type="button" class="link msg-latest" hidden>有新消息，回到底部 ↓</button>
                    <small class="msg-status" role="status"></small></div>
                <textarea name="body" id="msg-body" maxlength="500" required rows="3" placeholder="输入要和${esc(peer)}商量的细节…"></textarea>
                <p class="error-text" role="alert" hidden></p>
                <div class="between"><small class="muted">最多 500 字 · 请勿发送密码或支付资料</small>
                <button class="btn primary" type="submit" title="Ctrl + Enter 发送">发送</button></div>
            </div></form>`,'suite-dialog msg-dialog')
        const editor=$('#editor'),box=$('#suite-messages'),lines=$('.msg-lines'),earlier=$('.msg-earlier')
        const input=editor.elements.body,submit=editor.querySelector('[type=submit]'),error=editor.querySelector('.error-text'),status=$('.msg-status')
        const visible=()=>box.isConnected&&dialog.open&&version===routeVersion&&!sessionEnded
        initialForm=formSnapshot()
        const latest=editor.querySelector('.msg-latest'),bubbles=new Map()
        let cursor=rows[0]?.id||0,seen=0,loading=false,offline=false,following=true,marking=false
        const nearEnd=()=>box.scrollHeight-box.clientHeight-box.scrollTop<40
        function bottom() {
            box.scrollTop=box.scrollHeight
            following=true
            latest.hidden=true
        }
        earlier.hidden=!user.communication||rows.length<100
        function draw(jump=false,prepend=false) {
            const height=box.scrollHeight,position=box.scrollTop
            const follow=jump||nearEnd()
            if(!rows.length)lines.innerHTML=`<p class="msg-welcome">${icon('wedding-letter',28)}<strong>发起对话</strong>发送第一条消息后，对方会收到站内提醒。</p>`
            else {
                lines.querySelector('.msg-welcome')?.remove()
                // 只插入缺失的消息。发送回执和轮询可能乱序返回，按服务端编号去重。
                let next=null
                for(const row of rows) {
                    let bubble=bubbles.get(row.id)
                    if(!bubble) {
                        const mine=yes(row.fromShop)!==isCustomer
                        bubble=document.createElement('div')
                        bubble.className='suite-bubble'+(mine?' mine':'')
                        bubble.dataset.message=row.id
                        bubble.innerHTML=`<small>${mine?'我':esc(peer)} · ${timeText(row.createdAt)}</small><p>${esc(row.body)}</p>`
                        lines.insertBefore(bubble,next)
                        bubbles.set(row.id,bubble)
                    }
                    next=bubble
                }
            }
            if(prepend)box.scrollTop=position+box.scrollHeight-height
            else if(follow)bottom()
            else latest.hidden=false
            showStatus()
        }
        function showStatus() {
            const pending=rows.length&&yes(rows[0].fromShop)===isCustomer
            status.textContent=offline?'连接中断，正在重试':!rows.length?'':pending?'待我回复':'已发送'
            status.classList.toggle('pending',!!pending&&!offline)
        }
        async function acknowledge() {
            if(!user.communication||document.hidden||!visible()||!nearEnd()||marking||!cursor||cursor<=seen)return
            const through=cursor
            marking=true
            try {
                await post('/community/seen',{...ids,through})
                seen=through
                updateCount()
            } finally {marking=false}
        }
        async function poll() {
            if(!visible()||document.hidden||loading)return
            loading=true
            try {
                do {
                    const news=await get('/community/history',user.communication?{...ids,after:cursor}:ids)
                    if(!visible())return
                    if(news.length&&news[0].id>cursor) {
                        rows=mergeMessages(rows,news)
                        cursor=news[0].id
                        draw()
                    }
                    if(!user.communication||news.length<100)break
                } while(!document.hidden)
                await acknowledge()
                offline=false
            } catch {offline=true}
            finally {loading=false;if(visible())showStatus()}
        }
        draw(true)
        latest.onclick=bottom
        box.onscroll=()=>{
            following=nearEnd()
            if(following) {
                latest.hidden=true
                acknowledge().catch(()=>{offline=true;showStatus()})
            }
        }
        const resize=new ResizeObserver(()=>{if(following&&visible())bottom()})
        resize.observe(box)
        acknowledge().catch(()=>{offline=true;showStatus()})
        const timer=setInterval(poll,2500)
        document.addEventListener('visibilitychange',poll)
        dialog.addEventListener('close',()=>{
            clearInterval(timer)
            resize.disconnect()
            document.removeEventListener('visibilitychange',poll)
        },{once:true})
        earlier.onclick=()=>guard(async()=>{
            const past=await get('/community/history',{...ids,before:rows.at(-1).id})
            if(!visible())return
            rows=mergeMessages(rows,past)
            draw(false,true)
            earlier.hidden=past.length<100
        },earlier)
        input.onkeydown=e=>{
            if(!e.isComposing&&e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();editor.requestSubmit()}
        }
        editor.onsubmit=async e=>{
            e.preventDefault()
            if(saving||!visible())return
            const body=input.value.trim()
            if(!body){error.textContent='请填写消息';error.hidden=false;input.focus();return}
            saving=submit.disabled=input.readOnly=true
            error.hidden=true
            try {
                const sent=await post('/community/send',{...ids,body})
                if(!visible())return
                input.value=''
                initialForm=formSnapshot()
                if(sent.id){rows=mergeMessages(rows,[sent]);draw(true)}
                updateCount()
                poll()
            } catch(e) {
                error.textContent=e.message||'发送未确认，请核对聊天记录后重试。'
                error.hidden=false
            } finally {
                saving=submit.disabled=input.readOnly=false
                if(visible())input.focus({preventScroll:true})
            }
        }
    }
    let pendingOnly=false
    register('chats',active=>live(active,()=>get('/community/threads'),data=>{
        const pending=data.filter(r=>r.pending).length
        const visible=pendingOnly?data.filter(r=>r.pending):data
        const intro=pending?pending+' 个对话等你回复 · 打开后仍会保留红点':isCustomer?'与商家商量档期、服务内容和费用。':
            isSeller?'在这里回复咨询，也可以从「接单与档期」主动联系客户。':'这里显示客户对平台自营服务的咨询。'
        page.innerHTML=h('chats',isCustomer?link('merchants','选择商家'):isSeller?link('shopdesk','查看预约'):'',intro)+
            (user.communication&&data.length?`<div class="row suite-switch" role="group" aria-label="筛选对话">
                <button data-do="threads" data-key="all" aria-pressed="${!pendingOnly}">全部对话</button>
                <button data-do="threads" data-key="pending" aria-pressed="${pendingOnly}">待我回复 ${pending}</button></div>`:'')+
            (visible.length?`<div class="suite-list">${visible.map(r=>`<article class="panel suite-row msg-thread">
            <div class="suite-grow"><small>${timeText(r.createdAt)} · ${isCustomer?(r.ownerRole==='ADMIN'?'平台自营':esc(r.shopName||'入驻商家')):'客户 #'+r.customerId}</small>
            <h3>${esc(r.name)} ${r.pending?badge('待我回复',true):''}</h3>
            <p class="msg-preview">${yes(r.fromShop)===isCustomer?(isCustomer?(r.ownerRole==='ADMIN'?'平台管理员':'商家'):'客户'):'我'} · ${esc(r.body)}</p></div>
            ${B('chat','打开对话','wedding-letter',r.pending?'primary':'',r.id||r.merchantId+'-'+r.customerId)}</article>`).join('')}</div>`:
            pendingOnly&&data.length?empty('check-check','暂无待回复对话','切换到「全部对话」可以回看之前的消息。'):
            empty('wedding-letter','暂无咨询',isCustomer?'在商家详情中选择「咨询商家」或「咨询平台」，即可发起对话。':isSeller?'收到咨询后可以直接回复。已有预约也可以从订单联系客户。':'平台自营服务的咨询会显示在这里。'))
        actions({chat:key=>chat(data.find(r=>(r.id||r.merchantId+'-'+r.customerId)==key)),
            threads:key=>{pendingOnly=key==='pending';return refresh()}})
    }))

    let scope='all',feedbackPage=1
    function compose() {
        editForm('提交意见反馈',select('category','反馈类型',['功能建议','使用问题','界面体验','其他'],'功能建议',true)+
            area('body','反馈内容','',1000,true)+notice('管理员可使用外部 AI 根据反馈内容拟稿或自动回复。请勿填写姓名、联系方式、密码或支付资料。'),
            '提交反馈',async fields=>{
                await post('/community/feedback',fields)
                scope='all';feedbackPage=1
                await refresh()
                return '反馈已提交，可在意见反馈中查看回复'
            },'suite-dialog')
        $('#editor textarea').placeholder='例如，希望在预约日历里同时查看几家商户的空闲档期。'
    }
    async function viewFeedback(row) {
        const state=feedbackState(row,isAdmin)
        const original=`<section class="msg-letter full"><small>${esc(row.category)} · ${timeText(row.createdAt)}</small>
            <p>${esc(row.body)}</p></section>`
        if(isAdmin&&!row.repliedAt) {
            editForm('回复反馈 · #'+row.id,original+area('reply','管理员回复','',1000,true)+notice('提交后对方将收到提醒。请核对回复内容，发出后不能覆盖。'),
                '发送回复',async fields=>{
                    await post('/community/feedback/reply',{id:row.id,reply:fields.reply})
                    feedbackPage=1
                    await refresh()
                    updateCount()
                    return '已回复提交人'
                },'suite-dialog')
            return
        }
        const answer=row.repliedAt?`<section class="msg-letter answer full"><small>管理员回复 · ${timeText(row.repliedAt)}</small>
            <p>${esc(row.reply)}</p></section>`:notice('管理员尚未回复。收到回复后，意见反馈入口会显示红点。')
        openDialog('反馈详情 · #'+row.id,`<div class="suite-dialog-body">${original}${answer}</div>`,'suite-dialog')
        if(state.unread) {
            await post('/community/feedback/seen',{id:row.id})
            updateCount()
            if(currentPage==='feedback')await refresh()
        }
    }
    register('feedback',active=>live(active,async()=>{
        const data=await get('/community/feedback',{scope,page:feedbackPage})
        // 其他管理员处理了最后一页的建议，回到仍有记录的页码。
        if(active()&&feedbackPage>1&&!data.items.length) {
            feedbackPage=Math.max(1,Math.ceil(data.total/12))
            return get('/community/feedback',{scope,page:feedbackPage})
        }
        return data
    },data=>{
        const options=[['all','全部'],['pending','待回复'],['replied','已回复']]
        const caption=isAdmin?'处理客户和商家对禧联云的使用建议。待回复的反馈排在前面。':'把使用问题和改进建议发给管理员，在这里查看回复。'
        page.innerHTML=h('feedback',isAdmin?'':B('compose','提交反馈','plus','primary'),caption)+
            `<div class="between msg-filter"><div class="row suite-switch" role="group" aria-label="反馈状态">${options.map(([key,label])=>
                `<button type="button" data-do="filter" data-key="${key}" aria-pressed="${scope===key}">${label}</button>`).join('')}</div>
                <small class="muted">共 ${data.total} 条</small></div>`+
            (data.items.length?`<div class="suite-list">${data.items.map(r=>{
                const state=feedbackState(r,isAdmin)
                const author=isAdmin?(r.authorRole==='MERCHANT'?'商家':'客户')+' · '+esc(r.authorName)+' · ':''
                return `<article class="panel suite-row msg-feedback"><div class="suite-grow">
                    <small>${author}${timeText(r.createdAt)} · #${r.id}</small>
                    <h3>${esc(r.category)} ${badge(state.text,state.attention)}</h3>
                    <p class="msg-preview">${esc(r.body)}</p></div>
                    ${B('view',state.action,'',state.attention?'primary':'',r.id)}</article>`
            }).join('')}</div><div id="feedback-pages" class="between pager"></div>`:
            empty('notebook-pen',scope==='all'?'还没有反馈':'没有符合条件的反馈',scope!=='all'?'可以切换到全部查看其他记录。':
                isAdmin?'客户和商家提交的反馈会显示在这里。':'点击「提交反馈」，告诉我们你的想法。'))
        if($('#feedback-pages'))drawPager($('#feedback-pages'),feedbackPage,data.total,12,'条',n=>{feedbackPage=n;refresh()})
        actions({compose,filter:key=>{scope=key;feedbackPage=1;return refresh()},view:key=>viewFeedback(data.items.find(r=>r.id==key))})
    }))
    return {chat,order}
})()
