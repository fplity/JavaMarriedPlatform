// 对话和待接收的答复归当前标签页的登录身份所有，页面切换只影响展示。
const WeddingAssistant = (() => {
    const root = $('#assistant')
    // 模型最多等待 120 秒，反馈批次 125 秒。留出回传时间，断线后只查原任务。
    const answerTimeout=140000, recoveryTimeout=160000
    const roles = {
        ADMIN: { path:'admin', title:'AI 运营助手', nav:'AI 运营', photo:'studio-board',
            heading:'今天，先处理哪件事？', intro:'说「帮我回复反馈」会直接发送。想先看内容，可以说「先拟反馈回复」。',
            example:'帮我回复客户和商家的意见反馈', questions:['看看待回复的反馈','先拟反馈回复','昨天实收多少？','近一小时有没有异常？'] },
        CUSTOMER: { path:'customer', title:'AI 婚礼策划师', nav:'AI 策划', photo:'tea-villa',
            heading:'想办一场怎样的婚礼？', intro:'告诉我预算、人数和最看重的细节，我会从商家套餐里搭配，列出每项升级能多得到什么。',
            example:'按我的预算搭配一套婚礼方案', questions:['按我的预算搭配一套婚礼方案','最近有哪些优惠？','帮我总结筹备进度','推荐两辆婚车，5 小时 60 公里'] },
        MERCHANT: { path:'seller', title:'AI 上新助手', nav:'AI 上新', photo:'jade-car',
            heading:'把一张作品照，变成新服务。', intro:'我能帮你认分类、写宣传词、整理报价。日常上新可以复用本店模板。',
            example:'宣传词再简短一点，报价和服务范围别动。', questions:['帮我总结店铺上新情况','这张图适合怎么写宣传词？','把文案改得更简短','如何发布限时立减活动？'] }
    }
    let epoch=0, identity='', role, state={}, thread=[], prefs={}, activePlan, variant='essential', previousPlan
    let photo, draft, selectedCategory='', templateName='', board='', matches=[], promotions=[]
    let controller, report, lastInput='', reply, lastSeen, feedbackDraft, feedbackSelection, feedbackReceipt, topic, editingPrefs=false
    const busy=()=>!!(controller||reply)
    const el = selector => root.querySelector(selector)
    const many = selector => Array.from(root.querySelectorAll(selector))
    const button = (id,text,symbol='',kind='',value='') =>
        `<button type="button" class="btn ${kind}" data-ai="${id}" data-value="${esc(value)}">${symbol?icon(symbol,16):''}${esc(text)}</button>`
    const link = (id,text,value='') => `<button type="button" class="link" data-ai="${id}" data-value="${esc(value)}">${esc(text)}</button>`
    const field = (label,key,value='',type='text',attrs='') =>
        `<label class="field"><span>${label}</span><input name="${key}" type="${type}" value="${esc(value)}" ${attrs}></label>`
    const amountField = (label,key,value='',zero=false) => field(label,key,value,'number',`min="${zero?'0':'0.01'}" max="9999999999.99" step="0.01" inputmode="decimal"`)
    const select = (label,key,values,chosen='',blank='') =>
        `<label class="field"><span>${label}</span><select name="${key}">${blank?`<option value="">${blank}</option>`:''}${options(values,chosen)}</select></label>`
    const check = (key,text,on=false) => `<label class="ai-check"><input type="checkbox" name="${key}" ${on?'checked':''}>${esc(text)}</label>`
    const subhead=(title,side='')=>`<div class="ai-subhead"><h3>${esc(title)}</h3>${side}</div>`
    const note = text=>`<p class="ai-note">${esc(text)}</p>`
    const area = (label,key,value,max) => `<label class="field ai-wide"><span>${label}</span><textarea rows="2" name="${key}" maxlength="${max}">${esc(value)}</textarea></label>`
    const fmt = n => '¥ '+money(Number(n||0))
    const metric=(name,value,detail='')=>`<div><span>${name}</span><b>${esc(value)}</b>${detail?`<small>${esc(detail)}</small>`:''}</div>`
    const formData = form => Object.fromEntries(new FormData(form))
    const categoryList = (value,blank='自动识别分类')=>select('服务分类','category',categories,value,blank)
    // 与卡片轻倾一样，本机演示默认开启，其他站点默认跟随系统。只影响等待文字。
    const shineMode=$('#ai-shine-mode')
    const shineKey='JavaMarried-ai-shine'
    function setShine(value){
        const fallback=['127.0.0.1','localhost','[::1]'].includes(location.hostname)?'on':'system'
        shineMode.value=root.dataset.shine=['system','on','off'].includes(value)?value:fallback
    }
    let storedShine
    try {storedShine=localStorage.getItem(shineKey)}catch {}
    setShine(storedShine)
    shineMode.onchange=()=>{
        setShine(shineMode.value)
        try {localStorage.setItem(shineKey,shineMode.value)} catch {toast('文字扫光设置仅在当前页面生效')}
    }
    window.addEventListener('storage',event=>{
        if(event.key===shineKey||event.key===null)setShine(event.newValue)
    })
    const owner=()=>tab.tabId+'/'+user.role+'/'+user.account
    function sameLogin(){
        return !sessionEnded && !!tab?.tabId && readTab()?.tabId===tab.tabId &&
            user.account===currentAccount && identity===owner()
    }
    function valid(seq) {
        return seq===epoch && epoch===routeVersion && currentPage==='assistant' && sameLogin()
    }
    function viewing(){
        return valid(epoch) && !root.hidden && !document.hidden && !$('#assistant-tab').hidden
    }
    function requestKey(){
        const crypto=window.crypto
        if(crypto?.randomUUID)return crypto.randomUUID()
        // 局域网 HTTP 页面可能只有 getRandomValues。
        if(!crypto?.getRandomValues)return
        const bytes=crypto.getRandomValues(new Uint8Array(16))
        bytes[6]=(bytes[6]&15)|64
        bytes[8]=(bytes[8]&63)|128
        const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('')
        return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-')
    }
    function reset() {
        clearReply()
        thread=[]; activePlan=null; previousPlan=null; board=''; matches=[]; promotions=[]; prefs={}; photo=null; editingPrefs=false
        draft=null; feedbackDraft=feedbackSelection=feedbackReceipt=topic=undefined; templateName=''; selectedCategory=''; lastInput=''; variant='essential'
    }
    function navigate(seq) {
        // 只取消本页操作。聊天、试算、识图有自己的请求和计时，跨路由继续。
        controller?.abort(); controller=null; epoch=seq
        const firstVisit=owner()!==identity
        if(firstVisit) {
            reset(); root.replaceChildren(); state={}; report=null; lastSeen=undefined; identity=owner()
        } else if(currentPage==='assistant' && root.childElementCount)capture()
        role=roles[user.role]
        $('#assistant-tab span').textContent=role.nav
        if(user.pendingAssistant && !reply && user.pendingAssistant!==lastSeen && !$('#assistant-tab').hidden){
            // 整页刷新或浏览器回收标签页后，只查询原任务，绝不重新提交提问或图片。
            const job=watchReply({id:user.pendingAssistant,label:'正在恢复回复…',origin:null})
            recoverReply(job)
        }
        showActivity()
        if(isCustomer)for(const [key,text] of Object.entries({home:'工作台',planner:'日程',invitation:'喜帖',vendor:'商家',booking:'预约',budget:'预算'})){
            const tabLink=$('#'+key+'-tab')
            if(tabLink) {
                tabLink.dataset.short=text
                tabLink.setAttribute('aria-label',tabLink.textContent.trim())
            }
        }
    }
    async function query(path,data={},extra={},job) {
        const form=new URLSearchParams({...extra,data:JSON.stringify(data),expectedAccount:currentAccount})
        if(job?.id)form.set('replyId',job.id)
        const res=await http.post('/ai/'+role.path+'/'+path,form,{timeout:job?answerTimeout:61000,
            signal:(job?.controller||controller)?.signal,headers:{'X-Requested-With':'XMLHttpRequest'},
            onDownloadProgress:job?event=>{
                if(reply!==job||job.done||!event.loaded||job.receiving)return
                job.receiving=true
                if(viewing())paintWait()
            }:undefined})
        return res.data
    }
    function showActivity(){
        const tabLink=$('#assistant-tab')
        const status=reply && !viewing() && !tabLink.hidden ?
            (reply.done?(reply.error?'未完成':'已回复'):'思考中'):''
        for(const link of [tabLink,...$$('.suite-directory a[href="#assistant"]')]){
            link.title=role.title+(status?' · '+status:'')
            if(status)link.dataset.aiStatus=status
            else delete link.dataset.aiStatus
        }
        const more=$('#suite-more')
        if(status)more.dataset.aiStatus=status
        else delete more.dataset.aiStatus
        more.setAttribute('aria-label',status?'更多功能，'+role.nav+status:'更多功能')
    }
    function paintWait(){
        const row=el('.ai-thinking'), label=el('.ai-thinking-label'), clock=el('.ai-elapsed')
        if(!row)return
        row.hidden=!busy()
        if(!reply){
            delete row.dataset.phase
            label.textContent=busy()?'正在处理…':''
            clock.textContent=''
            return
        }
        // 页面重建后重新找节点，按原发送时刻算用时，不依赖后台标签页的计时器频率。
        const seconds=Math.round((performance.now()-reply.started)/1000)
        const phase=reply.receiving?'receiving':seconds>=6?'long':'waiting'
        const text=reply.receiving?'正在接收回复…':reply.label
        if(label.textContent!==text)label.textContent=text
        if(row.dataset.phase!==phase)row.dataset.phase=phase
        clock.textContent=seconds>0?'已等待 '+seconds+' 秒':''
    }
    function clearReply(){
        if(!reply)return
        clearInterval(reply.timer)
        if(!reply.done)reply.controller.abort()
        reply=null
    }
    function watchReply(info){
        const job={controller:new AbortController(),started:performance.now(),...info}
        reply=job
        job.timer=setInterval(()=>{
            if(reply!==job)return
            if(!sameLogin()){clearReply();return}
            if(viewing())paintWait()
            if(job.poll)recoverReply(job)
        },1000)
        return job
    }
    async function recoverReply(job){
        if(reply!==job)return
        if(!sameLogin()){clearReply();return}
        job.poll=false
        try{
            const saved=await post('/ai/reply',{id:job.id})
            if(reply!==job)return
            if(!sameLogin()){clearReply();return}
            if(saved.state==='missing'){
                job.error=job.networkError||'上次回复已过期，无法恢复。请重新提问。'
            }else{
                job.started=performance.now()-Math.max(0,Number(saved.elapsed)||0)
                job.label=saved.photo?'AI 正在识图…':'AI 正在思考…'
                job.receiving=false
                if(!thread.length && saved.question){
                    thread.push({who:'me',text:saved.question})
                    if(valid(epoch) && !root.hidden)renderChat()
                }
                if(saved.state==='pending'){job.poll=true;return}
                if(saved.state==='ready')job.result=saved.result
                else job.error='上次提问未能完成，请稍后重试。'
                job.received=true
            }
        }catch(err){
            if(reply!==job)return
            if(!sameLogin()){clearReply();return}
            if(!err.status && performance.now()-job.started<recoveryTimeout){
                job.label='正在重新连接…'
                job.receiving=false
                job.poll=true
                return
            }
            job.error=err.message||'暂时无法读取回复，请稍后刷新。'
        }
        finishReply(job)
    }
    async function ask(path,data,extra={}){
        if(busy()||!valid(epoch))return
        const actions={plan:'正在试算婚礼方案…',offer:'正在查询优惠…',search:'正在查找套餐…'}
        const job=watchReply({origin:epoch,id:user.assistantRecovery?requestKey():undefined,
            label:path==='photo'?'AI 正在识图…':actions[data.action]||'AI 正在思考…',
            photoComment:path==='photo'?data.message:null})
        renderChat()
        try {
            job.result=await query(path,data,extra,job)
            job.received=true
        } catch(err){
            if(job.id && !err.status && !axios.isCancel(err) && reply===job && sameLogin()){
                job.networkError=err.message
                return recoverReply(job)
            }
            job.received=!!err.status
            job.error=err.message||'操作未完成，请稍后重试'
        }
        finishReply(job)
    }
    function finishReply(job){
        clearInterval(job.timer)
        if(reply!==job)return
        if(!sameLogin()){clearReply();return}
        if(!job.error && (!job.result||typeof job.result!=='object'||Array.isArray(job.result)))
            job.error='暂时无法显示回复，请稍后重试。'
        job.done=true
        if(isAdmin && job.result?.sent>0)Suite.updateCount?.()
        if(viewing())return deliverReply(job.origin===epoch)
        showActivity()
    }
    function deliverReply(foreground=false){
        if(!reply?.done||!viewing())return
        const job=reply, result=job.result
        clearReply()
        showActivity()
        if(job.error){
            if(isCustomer && board==='plan'){board='';renderBoard()}
            message('answer',job.error,'请核对')
            if(foreground)toast(job.error,true)
        }else{
            if(isSeller && (result.draft||result.published)){
                photo=null
                if(result.published)draft=null
                const input=el('#ai-input')
                if(job.photoComment && input.value.trim()===job.photoComment)input.value=lastInput=''
            }
            displayResult(result,job.origin!==epoch)
            if(foreground && (result.plan||result.options||result.changes||result.draft||result.published))focusBoard()
            if(result.draft||result.published)refreshShopBoard(epoch)
        }
        // 已展示才确认。路由切换时 /user/me 可能与确认交错返回，不能重复插入同一条消息。
        if(job.id && job.received){
            lastSeen=job.id
            post('/ai/reply',{id:job.id,seen:true}).catch(()=>{ /* 回执会过期，不重发原问题 */ })
        }
    }
    async function refreshShopBoard(seq){
        try{
            await loadState(seq)
            if(valid(seq)){capture();renderBoard()}
        }catch(err){if(valid(seq))toast(err.message,true)}
    }
    function shown(){
        if(!viewing())return
        showActivity()
        if(reply?.done)deliverReply()
        else if(reply)paintWait()
        const list=el('#ai-messages')
        if(list)showLatestTurn(list)
    }
    async function loadState(seq) {
        const next=await get('/ai/'+role.path+'/'+(isAdmin?'briefing':'home'))
        if(!valid(seq))return
        const before=state
        state=next
        if(isAdmin)report=next
        if(!isCustomer)return
        const base=personalPrefs(next)
        if(!Object.keys(prefs).length)prefs={...base,reserve:'',guests:'',style:''}
        else if(!activePlan || board!=='plan')prefs=refreshDefaults(prefs,personalPrefs(before),base)
        // 用户在预算、个人资料或预约页改过记录。只刷新本地报价，不重发聊天，不覆盖待恢复的回复。
        if(!reply && board==='plan' && stalePlan(activePlan)){
            const plan=activePlan
            const values=refreshDefaults(prefs,planDefaults(plan),base)
            try {
                const priced=await query('plan',{action:'plan',prefs:values,variant,previous:plan.key})
                if(valid(seq) && activePlan===plan && priced.plan)acceptPlan(priced)
            }catch(err){
                if(valid(seq)){prefs=values;board='';toast(err.message||'资料有变化，请核对条件后重新试算。',true)}
            }
        }
    }
    function personalPrefs(info){
        return {city:info.city||'',eventDate:info.eventDate>=today()?info.eventDate:'',budget:Number(info.budget)||''}
    }
    function planDefaults(plan){
        return personalPrefs({city:plan.profileCity,eventDate:plan.profileDate,budget:plan.profileBudget})
    }
    function refreshDefaults(values,old,latest){
        const next={...values}
        for(const key of ['city','eventDate','budget']){
            const equal=key==='budget'?cents(values[key]||0)===cents(old[key]||0):(values[key]||'')===old[key]
            if(equal || values[key]===undefined)next[key]=latest[key]
        }
        if(cents(next.budget||0)!==cents(values.budget||0))delete next.spendLimit
        return next
    }
    function stalePlan(plan){
        return !!(plan?.projectRevision && state.projectRevision && plan.projectRevision!==state.projectRevision)
    }
    function acceptPlan(result){
        if(activePlan)previousPlan={plan:activePlan,variant}
        activePlan=result.plan
        editingPrefs=false
        prefs={...(result.prefs||activePlan.prefs)}
        const choices=planTiers(activePlan)
        variant=choices.includes(result.variant)?result.variant:choices.includes(activePlan.recommended)?activePlan.recommended:choices[0]
        board='plan'
    }
    function capture(){
        if(el('#ai-input'))lastInput=el('#ai-input').value
        if(isCustomer && el('#ai-prefs'))readPrefs()
        if(isSeller && el('#ai-draft'))draft={...draft,...readDraft()}
        if(isSeller && el('#ai-photo-form')) {
            selectedCategory=el('#ai-photo-form').elements.category.value
            templateName=el('#ai-photo-form').elements.template.value
        }
    }
    function message(who,text,meta='',records=''){
        if(!text)return
        thread.push({who,text,meta,...(records?{records}:{})})
        if(thread.length>30)thread.splice(0,thread.length-30)
        renderChat()
    }
    function showLatestTurn(list){
        list.scrollTop=list.scrollHeight
        // 长回复从第一行开始展示，预算、推荐档位不能被自动滚动藏在上方。
        const last=list.lastElementChild
        if(last?.classList.contains('answer')&&last.offsetHeight>list.clientHeight)
            list.scrollTop+=last.getBoundingClientRect().top-list.getBoundingClientRect().top
    }
    function renderChat(){
        const list=el('#ai-messages')
        if(!list)return
        list.innerHTML=thread.map(turn=>`<div class="ai-turn ${turn.who}"><strong>${turn.who==='me'?'我':['生成失败','报价已试算','请核对','需要登录','操作回执','业务记录'].includes(turn.meta)?'系统提示':esc(role.title)}
            ${turn.meta?`<small>${esc(turn.meta)}</small>`:''}</strong><p>${esc(turn.text)}</p>${turn.records?`<details><summary>核对明细</summary><p>${esc(turn.records)}</p></details>`:''}</div>`).join('')
        el('.ai-intro').hidden=thread.length>0
        el('.ai-prompts').hidden=thread.length>0
        list.hidden=!thread.length
        showLatestTurn(list)
        paintWait()
        const locked=busy(), panel=el('#ai-board')
        const prior=el('#ai-prior-quote')
        if(prior)prior.hidden=!reply
        panel.inert=locked
        if(locked)panel.setAttribute('aria-busy','true')
        else panel.removeAttribute('aria-busy')
        el('#ai-reset').disabled=locked || (!thread.length && !activePlan && !draft && !photo)
        renderAttachment()
        for(const control of many('#ai-compose button'))control.disabled=locked
    }
    function renderAttachment(){
        el('#ai-send').innerHTML=busy()?(reply?'回复中':'处理中'):`${photo?'识图预览':'发送'} ${icon('arrow-right',16)}`
        if(isAdmin){
            el('#ai-input').placeholder=feedbackDraft?'输入「确认发送」发送刚才的草稿':feedbackSelection?'输入「回复这些」只处理上面这几条':role.example
            const active={ALL:'客户和商家',CUSTOMER:'客户',MERCHANT:'商家'}[report?.autoReply]
            const tip=active?`${active}新反馈自动回复已开启。发「关闭反馈自动回复」可停用。`:'发「开启反馈自动回复」可处理新反馈。'
            el('.ai-privacy').textContent=tip+'聊天会调用外部 AI，可能产生费用。查反馈时会提供经过筛查的内容。'
            return
        }
        const attached=el('#ai-attached')
        if(!attached)return
        attached.hidden=!photo
        attached.innerHTML=photo?`<img src="${esc(photo.image)}" alt="已选图片"><span>随提问发送图片，仅生成预览</span>${link('clear-photo','移除')}`:''
        el('#ai-input').placeholder=photo?'例如，按婚车租赁分类，文案简短些。':role.example
        el('#ai-attach').hidden=!!(draft||photo)
    }
    function shell(){
        const description=isAdmin?'反馈回复 · 经营数据 · 异常巡检':isSeller?'本店资料 · 确认后才公开':'本人婚礼 · 预约需单独确认'
        root.innerHTML=`<div class="page-heading ai-heading"><div class="row"><h1>${role.title}</h1>
            <span class="today-label">${description}</span></div>${button('reset','新对话','square-pen','','')}</div>
            <div class="ai-layout"><aside class="panel ai-chat">
                <div class="ai-landscape" style="background-image:url('images/atelier/${role.photo}.webp')">
                    <span>${icon('sparkles',15)} 禧联云 AI</span></div>
                <div class="ai-conversation">
                    <div class="ai-intro"><h2>${role.heading}</h2><p>${role.intro}</p></div>
                    <div class="ai-prompts">${role.questions.map(q=>`<button type="button" data-ai="suggest" data-value="${esc(q)}">${esc(q)}${icon('arrow-up-right',15)}</button>`).join('')}</div>
                    <div id="ai-messages" role="log" aria-live="polite"></div>
                    <div class="ai-thinking" hidden>${icon('sparkles',17)}
                        <span class="ai-thinking-label" role="status" aria-atomic="true"></span>
                        <span class="ai-elapsed" aria-hidden="true"></span>
                    </div>
                    <form id="ai-compose">${isSeller?'<div id="ai-attached" hidden></div>':''}<textarea id="ai-input" rows="3" maxlength="1000" aria-label="向助手提问" placeholder="${esc(role.example)}">${esc(lastInput)}</textarea>
                    <div><span class="ai-composer-tools">${isSeller?`<button class="link" id="ai-attach" type="button" data-ai="pick">${icon('image-plus',16)} 选图</button>`:''}${link('prompt',isSeller?'示例文案':'填入示例')}</span><button id="ai-send" class="btn primary" type="submit">发送 ${icon('arrow-right',16)}</button></div></form>
                    <p class="ai-privacy">${isAdmin?'':(user.account==='体验账号'?'请登录个人账号使用 AI 对话。':'聊天会调用外部 AI，可能产生费用，请勿输入私人信息。')+'报价与操作结果以页面记录为准。'}</p>
                </div></aside>
                <div class="ai-board" id="ai-board" tabindex="-1"></div>
            </div>`
        el('[data-ai="reset"]').id='ai-reset'
        if(typeof Suite!=='undefined')Suite.assistantTools()
        renderChat()
        el('#ai-compose').onsubmit=e=>{ e.preventDefault(); sendMessage() }
        const messages=el('#ai-messages')
        messages.onscroll=()=>{
            messages.dataset.reading=messages.scrollHeight-messages.clientHeight-messages.scrollTop>3?'history':'latest'
        }
        el('#ai-input').onkeydown=e=>{
            if(e.key==='Enter' && !e.shiftKey && !e.isComposing && e.keyCode!==229 && !matchMedia('(pointer:coarse)').matches){
                e.preventDefault();sendMessage()
            }
        }
        renderBoard()
    }
    async function open(seq) {
        await loadState(seq)
        if(!valid(seq))return
        shell()
    }
    function renderBoard(){
        const box=el('#ai-board')
        if(!box)return
        box.innerHTML=isAdmin?adminView():isCustomer?customerView():sellerView()
        if(isSeller) {bindUpload(); syncDraftFields();renderAttachment()}
        for(const form of box.querySelectorAll('form'))form.onsubmit=e=>e.preventDefault()
    }
    function focusBoard() {
        const box=el('#ai-board')
        if(matchMedia('(max-width:900px)').matches||box?.getBoundingClientRect?.().top<0)
            box?.scrollIntoView?.({block:'start'})
    }
    async function running(fn){
        if(busy())return
        const seq=epoch
        capture();controller=new AbortController()
        renderChat()
        try {await fn(seq)}
        catch(err) {
            if(valid(seq)&&!axios.isCancel(err)){
                const text=err.message||'操作未完成，请稍后重试'
                message('answer',text,'请核对')
                toast(text,true)
            }
        } finally {
            if(valid(seq)){
                controller=null
                renderChat()
            }
        }
    }
    function displayResult(result,returned=false) {
        // 仅保留服务器为本轮婚礼咨询返回的脱敏摘要。报表、反馈回执、账号信息和草稿不进入追问。
        topic=result.topic
        if(isAdmin) {
            // 回复反馈时保留当前报表和已展开的明细，只在明确查询经营数据后更新右侧。
            feedbackDraft=result.feedbackDraft
            feedbackSelection=result.feedbackSelection
            // 明细只有服务器签发的本次发送标识。收件人和文案不从网页回传。
            if(result.feedbackReceipt)feedbackReceipt=result.feedbackReceipt
            if(result.report)report=result.report
            if(result.autoReply&&report)report.autoReply=result.autoReply
            const source=result.source==='unavailable'?'生成失败':result.source==='receipt'||result.source==='status'?'操作回执':
                result.source==='model'||result.online?(result.feedback&&(result.feedbackDraft||result.sent)?'AI 撰写':'AI 生成'):'系统记录'
            message('answer',result.text||result.notice,source,result.records)
            if(result.report)renderBoard()
            return
        }
        const failed=result.source==='unavailable'||result.notice&&!result.online
        const source=result.source==='login-required'?'需要登录':failed?(result.plan?'报价已试算':'生成失败'):result.source==='model'?'AI 生成':result.online?'AI 建议':'业务记录'
        const notice=failed&&result.plan?'\nAI 文字建议未生成。已按本次条件和商家报价试算，可在方案中核对。':''
        message('answer',failed?(result.notice||result.text||'未收到模型答复。')+notice:result.text,source,result.records)
        if(isCustomer && failed && !result.plan && board==='plan'){board='';renderBoard()}
        if(result.guidance || isSeller && result.topic?.kind==='offer')return
        if(result.prefs)prefs=result.prefs
        if(result.report)report=result.report
        if(result.plan)acceptPlan(result)
        if(result.options){matches=result.options;promotions=result.upcoming||[];board='offers'}
        // 返回时已经取过最新的账本、预约和已保存版本，不能用离开前的快照覆盖。
        if(result.home){if(!returned)state=result.home;board=''}
        if(result.draft){draft=result.draft;photo=null}
        if(result.changes && draft)draft={...draft,...result.changes}
        if(result.plans&&!returned)state.plans=result.plans
        renderBoard()
    }
    async function sendMessage(text) {
        const q=(text||el('#ai-input').value).trim()
        if(busy() || (!q && !photo))return el('#ai-input').focus()
        capture()
        if(isSeller && photo)return recognize(false,q)
        message('me',q);lastInput='';el('#ai-input').value=''
        const payload={message:q}
        if(topic)payload.topic=topic
        if(isCustomer)Object.assign(payload,{prefs,variant,previous:activePlan?.key,editingPrefs:editingPrefs&&!!el('#ai-prefs')})
        if(isAdmin) {
            Object.assign(payload,{span:report.span,day:report.span==='day'?report.period:'',feedbackDraft,feedbackSelection,feedbackReceipt})
            feedbackDraft=feedbackSelection=undefined
        }
        if(isSeller && draft)payload.key=draft.key
        return ask('chat',payload)
    }
    async function morning(seq){
        try {
            const r=await get('/ai/admin/briefing')
            if(seq!==routeVersion||currentPage!=='overview'||!isAdmin)return
            const heading=$('#overview .page-heading')
            if(!heading)return
            $('#ai-morning')?.remove()
            heading.insertAdjacentHTML('afterend',`<a href="#assistant" id="ai-morning">${icon('sparkles',19)}
                <div><b>昨日经营简报</b><span>${esc(r.text)}</span></div>${icon('chevron-right',18)}</a>`)
        } catch { /* 日报不可用时不打断原来的经营概览 */ }
    }
    function adminView(){
        const r=report, log=r.incidents
        const tabs=[['day','昨日'],['today','今天'],['week','上周'],['hour','近一小时巡检']]
        const pending=r.tasks.filter(row=>row.status==='待审核')
        const urgent=pending.filter(row=>row.daykey>=today() && row.daykey<=calendarDay(6))
        const queue=(rows,empty)=>rows.length?rows.map(row=>`<button class="ai-queue" data-ai="order" data-value="${row.id}">
            <span><b>${esc(row.title)}</b><small>${orderNo(row.id)} · ${row.daykey}${row.conflict?' · 同日冲突待核':''}</small></span>
            <strong>${row.status==='待审核'?(row.daykey<today()?'已过期，待审':'待审核'):'待收 '+fmt(row.balance)}</strong>${icon('chevron-right',15)}</button>`).join(''):note(empty)
        return `<section class="ai-card panel">
            <div class="ai-bar">${tabs.map(([key,name])=>`<button type="button" data-ai="report" data-value="${key}" aria-pressed="${r.span===key}">${name}</button>`).join('')}</div>
            <div class="ai-subhead"><h2>${r.span==='hour'?'今日经营':esc(r.title)}</h2><input type="date" aria-label="选择日报日期" id="ai-day" max="${today()}" value="${r.span==='day'?esc(r.period):''}"></div>
            <p class="ai-muted">${esc(r.period)}　·　更新于 ${esc(timeText(r.asOf))}</p>
            <div class="ai-metrics">${metric('提交预约',r.orders+' 笔',r.orderChange)}${metric('实际收款',fmt(r.receipts),r.cashChange)}${metric('当前待审',r.pending+' 笔','近 7 天 '+r.urgent+' 笔')}</div>
            ${note(r.text)}
            <details class="ai-disclosure"><summary>按品类和当前状态核对</summary>
            ${r.breakdown.map(g=>`<p>${esc(g.category)} · ${esc(g.status)}　${g.total} 笔</p>`).join('')||note('该时段没有新提交的预约。')}
            <p>提交数含后来取消或拒绝的申请。实收按实际收款日逐笔计算，不按合同总额计算。</p></details>
        </section>
        <section class="ai-card panel">${subhead('应用异常巡检',button('report','刷新','refresh-cw','',r.span))}
            <p class="ai-muted">${esc(log.from)} 至 ${esc(log.until)} · ${esc(log.coverage)}</p>
            <div class="ai-metrics">${metric('服务异常',log.errors+' 次')}${metric('表单校验',log.validation+' 次')}${metric('身份校验',log.auth+' 次')}</div>
            ${log.gaps.length?note('未覆盖时段：'+log.gaps.join('，')+'。不能据此判断全天正常。'):''}
            ${log.groups.map(g=>`<div class="ai-line"><b>${esc(g.route)} · ${esc(g.type)} × ${g.count}</b><small>${esc(g.first)} — ${esc(g.last)}</small></div>`).join('')}
            <p>可关联 ${log.intents} 次预约提交，${log.recovered} 次随后成功，${log.unresolved} 次待查。另有 ${log.uncorrelated} 次错误无法关联。</p>
            ${log.errors?note('先查预约是否已生成，再检查连接状态和异常时段。请勿直接重放请求。'):''}
            <p class="ai-muted">${esc(log.source)}。不读取外部日志文件，不显示原始请求或客户信息。</p>
        </section>
        <section class="ai-card panel">${subhead('待审核预约 · '+pending.length,link('orders','进入预约管理'))}
            ${urgent.length?`<p class="ai-muted">优先核对未来 7 天的 ${urgent.length} 笔，含今天。同一服务同日有多笔申请时，请先确认档期。</p>`:''}
            <div class="ai-scroll">${queue([...urgent,...pending.filter(row=>!urgent.includes(row))],'当前没有待审预约。')}</div>
            ${subhead('已确认待收 · '+fmt(r.outstanding))}
            <div class="ai-scroll">${queue(r.tasks.filter(row=>row.status==='已确认'),'当前没有未收款的已确认预约。')}</div>
        </section>`
    }

    function calendarDay(offset){
        const d=new Date(today()+'T00:00:00Z')
        d.setUTCDate(d.getUTCDate()+offset)
        return d.toISOString().slice(0,10)
    }
    const preferenceGroups=['场地餐饮','摄影摄像','妆造','礼服','花艺布置','仪式主持','甜品','回礼','婚车','婚戒']
    const tierNames={essential:'经济版',quality:'品质版',complete:'臻享版'}
    function planTiers(plan){
        const keys=plan.variants||['essential','complete']
        const shown=Object.keys(tierNames).filter(key=>keys.includes(key)&&plan[key])
        return shown.length?shown:['essential']
    }
    function preferenceOptions(key){
        return `<div class="ai-interest-list">${preferenceGroups.map(group=>`<label>
            <input type="checkbox" name="${key}" value="${group}" ${prefs[key]?.includes(group)?'checked':''}><span>${group}</span>
        </label>`).join('')}</div>`
    }
    function itemLimits(v){
        const entries=Object.entries(v.limits||{})
        const photo=v.photoNeeds||{}
        const minimum=[photo.cameras&&esc(photo.cameras)+' 机位',photo.duration&&esc(photo.duration)+' 小时',photo.photos&&'精修 '+esc(photo.photos)+' 张'].filter(Boolean)
        const specs=minimum.length?`<div class="ai-wide ai-note ai-subhead"><span>拍摄至少 · ${minimum.join('、')}</span>${link('drop-photo','取消拍摄要求')}</div>`:''
        if(!entries.length)return specs
        return specs+`<div class="ai-wide ai-note">待选套餐上限（按优惠后价格）${entries.map(([name,amount])=>
            `<div class="ai-subhead"><span>${esc(name)} · ${fmt(amount)}</span>${link('drop-limit','取消上限',name)}</div>`).join('')}</div>`
    }
    function readPrefs(){
        const f=el('#ai-prefs')
        if(!f)return
        const data=new FormData(f),values=Object.fromEntries(data)
        for(const name of ['priorities','economize'])values[name]=data.getAll(name)
        for(const name of ['allDay','car','rings','favorites','includeLedger'])values[name]=f.elements[name].checked
        if(cents(values.budget||0)!==cents(prefs.budget||0))delete prefs.spendLimit
        if(values.priorities.join()!==(prefs.priorities||[]).join() && prefs.level==='essential')delete prefs.level
        if(values.car||values.rings)values.omit=(prefs.omit||[]).filter(label=>!(label==='婚车'&&values.car||label==='婚戒'&&values.rings))
        prefs={...prefs,...values}
        if(!values.category)delete prefs.category
        if(!values.style)delete prefs.style
    }
    function prefForm(){
        const v=prefs
        return `<form id="ai-prefs" class="ai-form">
            ${field('婚礼城市','city',v.city||'','text','maxlength="40" placeholder="如 杭州"')}
            ${field('婚礼日期','eventDate',v.eventDate||'','date',`min="${today()}" max="9998-12-31"`)}
            ${field('用餐人数（含新人）','guests',v.guests||'','number','min="1" max="5000" placeholder="待确认"')}
            ${field('婚礼偏好','style',v.style||'','text','maxlength="55" placeholder="茶园午宴、草坪婚礼…"')}
            ${amountField('本次试算预算（元）','budget',v.budget||'',true)}
            ${amountField('预留备用金（元）','reserve',v.reserve||'',true)}
            <fieldset class="ai-wide ai-interests">
                <legend>重点升级 <small>可多选，留空则均衡搭配</small></legend>
                ${preferenceOptions('priorities')}
                <details class="ai-disclosure">
                    <summary>从简项目${v.economize?.length?' · '+esc(v.economize.join('、')):''}</summary>
                    ${preferenceOptions('economize')}
                </details>
            </fieldset>
            ${itemLimits(v)}
            ${v.spendLimit!=null?`<div class="ai-wide ai-choices">节省目标 · 总支出不超过 ${fmt(v.spendLimit)} ${link('clear-limit','取消目标')}</div>`:''}
            <div class="ai-wide ai-choices">${check('car','含婚车',v.car)}${check('rings','含婚戒',v.rings)}${check('allDay','全天跟妆',v.allDay)}
                ${check('includeLedger','计入个人账本的已付和未付支出',v.includeLedger!==false)}</div>
            <div class="ai-wide ai-actions">${button('plan',activePlan?'更新婚礼方案':'一键生成婚礼方案','sparkles','primary')}${link('sample','试用 32 人茶园午宴')}</div>
            <div class="ai-wide ai-search">
            ${subhead('查优惠与套餐')}
            <div class="ai-form">${categoryList(v.category||'','全部分类')}${amountField('单项最高价（元）','ceiling',v.ceiling||'',true)}</div>
            <div class="ai-choices">${check('favorites','只看我的收藏',v.favorites)}${button('offer','近期优惠','tags')}${button('search','查找套餐','search')}</div>
            </div>
        </form>`
    }
    function accountLine(){
        const budget=Number(state.budget)||0
        const arranged=(cents(state.spent||0)+cents(state.unpaid||0))/100
        const balance=(cents(budget)-cents(arranged))/100
        return `<p class="ai-muted">${link('budget','我的预算')}　${budget?fmt(budget):'未设置'}　·　已安排 ${fmt(arranged)}${budget?'　·　'+(balance<0?'超出 ':'剩余 ')+fmt(Math.abs(balance)):''}</p>`
    }
    function customerView(){
        const saved=state.plans||[]
        const form=`<section class="ai-card panel">${subhead('你的婚礼需求',link('profile','个人资料'))}
            <p class="ai-muted">默认使用个人资料。试算可另填预算，不会修改账本。</p>${prefForm()}</section>`
        const top=board?`<div class="ai-board-tools">${button('settings','调整条件','sliders-horizontal')}${activePlan&&board!=='plan'?button('backplan','返回方案','arrow-left'):''}
            ${button('offer','查看优惠','tags')}${board==='plan'?button('plan','重新核价','refresh-cw'):''}
            ${board==='plan'&&previousPlan?link('previous','对照上一版'):''}</div>`:''
        const history=saved.length?`<section class="ai-card panel">${subhead('保存的版本')}
            ${saved.map(p=>`<button class="ai-queue" type="button" data-ai="restore" data-value="${esc(p.itemkey)}"><span><b>${esc(p.title)}</b>
                <small>${esc(timeText(p.changedat))} 保存 · 打开时重新核价</small></span>${icon('chevron-right',16)}</button>`).join('')}</section>`:''
        if(board==='plan'&&activePlan)return top+planView()+history
        if(board==='offers')return top+`<section class="ai-card panel">${subhead('可选套餐',link('settings','调整筛选'))}
            <p class="ai-muted">${esc(prefs.eventDate||'婚期待定')}　·　${esc(prefs.category||'全部分类')}　·　仅显示可预约的合作商家</p>
            ${!prefs.eventDate?note('补充婚期后才能确定档期和适用优惠。'):''}
            ${matches.length&&!matches.some(v=>v.discount)?note('下列为普通报价，暂未计入优惠。'):''}
            ${matches.map((o,i)=>serviceRow(o,i,'match')).join('')}
            ${promotions.length?subhead('待核对的活动 · 暂按原价')+promotions.map((o,i)=>serviceRow(o,matches.length+i,'match')).join(''):''}
            ${!matches.length&&!promotions.length?note('暂时没有匹配的套餐。可以放宽价格或分类限制。'):''}
            </section>`+history
        return `<section class="ai-card panel ai-summary">${subhead('筹备进度',link('agenda','查看日程'))}
            <div class="ai-metrics">${metric('待办',state.pending+' 项')}${metric('账本已付',fmt(state.spent))}${metric('账本待付',fmt(state.unpaid))}</div>
            ${accountLine()}
            ${state.next?`<p class="ai-muted">接下来 · ${esc(state.next)}</p>`:''}</section>`+form+
            (activePlan?button('backplan','查看上次试算','arrow-left'):'')+history
    }
    function serviceRow(o,i,place){
        const ref=place+':'+i
        return `<article class="ai-service">
            <div class="ai-service-top">${o.image?`<img src="${esc(quoteCover(o))}" alt="" loading="lazy">`:''}
                <div><small>${esc(o.label)}${o.priority?' · 重点':''}${o.pinned?' · 已固定':''}</small><h3>${esc(o.name)}</h3><span>${esc(o.title)}</span></div>
                <div class="ai-amount"><b>${fmt(o.price)}</b>${o.discount?`<small>立减 ${fmt(o.discount)}</small>`:''}</div></div>
            ${o.summary?`<p class="ai-muted">${esc(o.summary)}</p>`:''}
            ${o.why?`<p class="ai-reason">${esc(o.why)}</p>`:''}
            ${o.delta!=null?`<p class="ai-muted">${o.from?'经济版为「'+esc(o.from)+'」':'比经济版新增'} · 套餐价${o.delta===0?'相同':(o.delta>0?'增加 ':'减少 ')+fmt(Math.abs(o.delta))}</p>`:''}
            ${o.paid?note('已付约 '+fmt(o.paid)+'，待付 '+fmt(o.due)):''}
            ${o.rule?note((o.reason?o.reason+' · ':'原价 '+fmt(o.original)+' · ')+o.rule):''}
            ${o.detail||o.notice?`<details class="ai-disclosure"><summary>包含内容与商家说明</summary><p>${esc(o.detail)}</p><p>${esc(o.notice)}</p></details>`:''}
            <div class="ai-actions">
            ${o.locked?'已确认订单 · 本次保留':`${link('detail','查看详情',ref)}
            ${o.alternatives?.length?link('alternate','更换套餐',ref):''}
            ${place==='plan'?link(o.pinned?'unpin':'pin',o.pinned?'解除固定':'固定此项',o.pinned?o.label:ref):''}
            ${place==='plan'?link('omit','移出方案',ref):''}
            ${button('book','核对并预约','calendar-plus','',ref)}`}</div>
        </article>`
    }
    function planView(){
        const plan=activePlan, cost=plan[variant], diff=(cents(cost.total)-cents(plan.essential.total))/100
        const keys=planTiers(plan),v=plan.prefs
        const names=plan.variants?tierNames:{essential:'基础版',complete:'完整版'}
        const choice=key=>`<button type="button" data-ai="variant" data-value="${key}" aria-pressed="${variant===key}">
            <span>${names[key]}${keys.length>1&&plan.recommended===key&&!v.level?'<em>推荐</em>':''}</span>
            <strong>${fmt(plan[key].total)}</strong><small>${plan[key].items.length} 项</small></button>`
        const remaining=cost.remaining==null?'预算待定':cost.remaining<0?'还差 '+fmt(-cost.remaining):(plan.incomplete||!plan.guests?'未分配 ':'可用 ')+fmt(cost.remaining)
        const notes=[...new Set([...(plan.gaps||[]),...(cost.notes||[]),...(plan.warnings||[])])]
        const highlights=cost.highlights||[]
        const prefsLine=[v.priorities?.length?'重点 · '+v.priorities.join('、'):'',v.economize?.length?'从简 · '+v.economize.join('、'):''].filter(Boolean)
        const missingPins=Object.keys(v.pinned||{}).filter(label=>!cost.items.some(item=>item.label===label&&item.pinned))
        const changes=list=>list.map(t=>`<li>${esc(t)}</li>`).join('')
        const explanation=plan.incomplete?'部分服务待补价，仅统计已知费用。':cost.remaining<0?'现有报价已超出可用预算，请先调整条件。':
            cost.remaining==null?'补充总预算后，可按偏好匹配升级项目。':keys.length===1?'按当前条件只列出一档报价。':
            variant==='essential'?'保留必选和已固定项目，优先控制总支出。':`比${names.essential}增加 ${fmt(diff)}${highlights.length?'，共调整 '+highlights.length+' 项。':'。'}`
        return `<section class="ai-card panel">
            <p class="ai-note" id="ai-prior-quote" ${reply?'':'hidden'}>正在处理新请求，以下是上次试算。</p>
            ${stalePlan(plan)?note('这是历史试算，个人资料、预约或账本已有变化。请按最新资料重新核价。'):''}
            ${subhead((plan.guests?plan.guests+' 人':'人数待定')+' · '+(plan.style||'婚礼方案'),`<small>${esc(plan.date||'婚期待定')}</small>`)}
            <p class="ai-muted">${esc(plan.prefs.city||'城市待定')}　·　${plan.budget?'本次试算预算 '+fmt(plan.budget):'预算待定'}　·　${link('items','逐项报价')}</p>
            ${accountLine()}
            ${cents(plan.budget||0)!==cents(state.budget||0)||v.includeLedger===false||stalePlan(plan)?
                `<p class="ai-muted">${v.includeLedger===false?'本次未计入个人账本。':''}试算不会改动个人预算。 ${link('use-profile','按我的资料重算')}</p>`:''}
            ${prefsLine.length?`<div class="ai-preferences">${prefsLine.map(t=>`<span>${esc(t)}</span>`).join('')}</div>`:''}
            ${itemLimits(v)}
            <div class="ai-variants" role="group" aria-label="选择婚礼方案">${keys.map(choice).join('')}</div>
            <div class="ai-upgrades" aria-live="polite">
                <p>${explanation}</p>
                ${!plan.guests?'<p>请补充含新人的用餐人数，才能核对餐费和场地容量。</p>':''}
                ${plan.budget>0 && cost.remaining>plan.budget*0.3?'<p>预算是支出上限。当前只汇总匹配的报价，余款未分配。</p>':''}
                ${highlights.length?`<ul>${changes(highlights.slice(0,3))}</ul>`:''}
                ${highlights.length>3?`<details class="ai-disclosure"><summary>其余 ${highlights.length-3} 项变化</summary><ul>${changes(highlights.slice(3))}</ul></details>`:''}
                ${v.spendLimit!=null?`<p>节省目标 · 总支出不超过 ${fmt(v.spendLimit)}　${link('clear-limit','取消目标')}</p>`:''}
            </div>
            <div class="ai-cost"><div><span>商家资源库 · 套餐小计</span><b>${fmt(cost.subtotal)}</b></div>
            ${cost.discount?`<div><span>已计入活动优惠</span><b>${fmt(cost.discount)}</b></div>`:''}
            <div><span>其他已付支出</span><b>${plan.prefs.includeLedger===false?'未计入':fmt(cost.other)}</b></div>
            ${v.includeLedger===false?'':`<div><span>其他未付支出</span><b>${fmt(cost.otherUnpaid)}</b></div>`}
            <div><span>预计总支出</span><b>${fmt(cost.total)}</b></div>
            <div><span>套餐已付估计 / 待付</span><b>${fmt(cost.paid)} / ${fmt(cost.due)}</b></div>
            ${cost.held?`<div><span>押金 · 暂占预算</span><b>${fmt(cost.held)}</b></div>`:''}
            ${cost.unmatched?`<div><span>未关联付款 · 暂占预算</span><b>${fmt(cost.unmatched)}</b></div>`:''}
            <div><span>试算结余${plan.reserve?' · 已预留 '+fmt(plan.reserve):''}</span><b class="${cost.remaining<0?'ai-warning':''}">${remaining}</b></div></div>
            ${notes.length?`<div class="ai-note">${notes.map(t=>`<p>${esc(t)}</p>`).join('')}</div>`:''}
            ${missingPins.length?`<div class="ai-actions">${missingPins.map(label=>link('unpin','解除固定 · '+label,label)).join('')}</div>`:''}
            <div class="ai-actions">${button('save-plan','确认保存此版','bookmark','primary')}${button('timeline','查看流程','clock')}${button('tasks','选择待办','tasks')}</div>
         </section>
         <section class="ai-card panel" id="ai-timeline">${subhead('婚礼当天 · 建议流程',Suite.enabled()?link('apply-schedule','生成共同执行单'):'')}
             ${(cost.timeline||plan.timeline).map(t=>`<div class="ai-time"><b>${esc(t.time)}</b><div><strong>${esc(t.who)}</strong><p>${esc(t.text)}</p></div></div>`).join('')}
         </section>
         <section class="ai-card panel" id="ai-tasks">${subhead('婚前与婚后 · 选择待办',link('select-all','全选 / 取消'))}
            ${plan.tasks.map((task,i)=>`<label class="ai-task"><input type="checkbox" data-task="${i}" ${task.exists||!task.date?'disabled':''}>
                <span><b>${esc(task.title)}</b><small>${esc(task.date||'请先填写婚期')} · ${esc(task.who)}${task.exists?' · 已存在':''}</small></span></label>`).join('')}
            <div class="ai-actions">${button('import','确认导入所选待办','calendar-check','primary') }${link('agenda','筹备日程')}</div>
            <p class="ai-muted">导入只新增本人待办，不会预约或记账。</p>
         </section>
         <section class="ai-card panel" id="ai-items">${subhead('逐项报价',prefs.omit?.length?link('restore-items','恢复移除项'):'')}
            <p class="ai-muted">固定想保留的项目，调整其他套餐时就不会更换。报价会随婚期、活动和档期重新核对。</p>
            ${cost.items.map((o,i)=>serviceRow(o,i,'plan')).join('')||note('请调整条件，或先向商家询价。')}</section>`
    }
    function serviceFor(ref){
        const [part,i]=ref.split(':')
        return part==='plan'?activePlan[variant].items[Number(i)]:[...matches,...promotions][Number(i)]
    }
    function planAction(action,override) {
        return ask(action==='plan'?'plan':'chat',{action,prefs:override||prefs,variant:override?'essential':variant,previous:override?undefined:activePlan?.key})
    }
    function alternative(o) {
        openDialog('更换'+o.label,`<div class="ai-alt">${o.alternatives.map((v,i)=>`<button class="ai-queue" data-alt="${i}">
            <span><b>${esc(v.name)} · ${esc(v.title)}</b><small>${esc(v.summary)}</small></span><strong>${fmt(v.price)}</strong></button>`).join('')}</div>`)
        dialog.querySelectorAll('[data-alt]').forEach(btn=>btn.onclick=()=>{
            const next=o.alternatives[btn.dataset.alt]
            dialog.close()
            prefs.pinned={...prefs.pinned,[o.label]:next.id+':'+next.planNo}
            planAction('plan')
        })
    }
    async function book(o,seq) {
        const merchant=await get('/merchant/getById',{id:o.id})
        if(!valid(seq))return
        const plan=plansFor(merchant).find(p=>p.planNo===o.planNo)
        if((o.planNo && (!plan||plan.revision!==o.revision))||(!o.planNo && (merchant.versionNo||'').toString()!==o.revision)
            || cents(plan?.price??merchant.price)!==cents(o.original))throw new Error('方案或价格有变，请先重新核价。')
        const day=board==='plan'?activePlan.date:prefs.eventDate
        if(day) {
            const latest=await get('/ai/customer/quote',{id:o.id,planNo:o.planNo,eventDate:day})
            if(!valid(seq))return
            if(cents(latest.price)!==cents(o.price)||(latest.promotionId||'')!==(o.promotionId||'')||(latest.campaignId||0)!==(o.campaignId||0))throw new Error('优惠条件已变化，请先重新查询。')
        }
        bookMerchant(merchant,plan,day)
    }

    function shopContact(p){
        return `${field('公开联系人','contact',p.contact,'text','maxlength="40" required')}
            ${field('业务电话','phone',p.phone,'tel','maxlength="25" required')}
            <div class="ai-wide">${field('服务地区或地址','address',p.address,'text','maxlength="100" required')}</div>`
    }
    function sellerView(){
        const p=state.profile
        const recent=(state.drafts||[]).filter(d=>d.itemkey!==draft?.key)
        const tlist=p.templates||[]
        const heading=`<section class="ai-card panel ai-shop-summary">
          ${subhead(user.displayName||'本店资料',button('templates','公开资料与模板','sliders-horizontal'))}
          <p class="ai-muted">${p.revision?esc(p.contact)+' · '+esc(p.phone)+' · '+tlist.length+' 个报价模板':'首次使用请确认公开联系人、业务电话及服务地区。'}</p>
          <div class="ai-actions">${link('catalog','我的服务 · '+state.services.length)}${link('new-offer','为现有套餐发活动')}${link('manual','手动发布')}</div>
        </section>`
        const upload=`<section class="ai-card panel">
          ${subhead('上传作品或宣传海报',photo?link('clear-photo','重新选择'):'')}
          <form class="ai-form" id="ai-photo-form">
            <button type="button" id="ai-drop" class="ai-wide" data-ai="pick">${photo?`<img src="${photo.image}" alt="待识别的商户作品"><span>更换图片</span>`:
                `<span>${icon('cloud-upload',29)}</span><b>点选图片，或拖到这里</b><small>JPG、PNG、WebP，最大 10 MB</small>`}</button>
            <input id="ai-file" hidden type="file" accept="image/jpeg,image/png,image/webp">
            ${categoryList(selectedCategory)}
            <label class="field">本店报价模板<select name="template"><option value="">按分类自动匹配</option>
            ${options(tlist.map(t=>t.name),templateName)}</select></label>
            <div class="ai-choices ai-wide">${link('use-sample','使用礼车样图','jade-car')}${link('use-sample','鲜果挞样图','tart')}${link('use-sample','湖畔花艺样图','azure')}</div>
            <p class="ai-muted ai-wide">选择识别或随提问发送后，压缩图片会发送至外部模型。请使用有权发布的图片，避免包含私人信息。</p>
            <div class="ai-actions ai-wide">${button('preview','识图生成预览','scan-line','primary')}${tlist.some(t=>t.automatic)?button('direct','传图并发布','upload'):link('templates','设置自动发布模板')}</div>
            <p class="ai-muted ai-wide">普通预览不会公开。直接发布需匹配一份已授权模板，缺价、模糊或资料有冲突时保留草稿。</p>
          </form></section>`
        const history=`${recent.length?`<section class="ai-card panel">${subhead('最近草稿','<small>保留 30 天</small>')}
             ${recent.map(r=>`<button class="ai-queue" data-ai="draft" data-value="${r.itemkey}"><span><b>${esc(r.title)}</b><small>${esc(timeText(r.changedat))}</small></span>${icon('chevron-right',17)}</button>`).join('')}</section>`:''}
            ${state.offers.length?`<section class="ai-card panel">${subhead('本店活动',link('new-offer','新建活动'))}
            ${state.offers.map((o,i)=>`<div class="ai-line"><b>${esc(o.name)} · ${esc(o.title||'单项服务')}</b>
            <span>${!o.current?'套餐已变化，需重新核准':o.orderEnd<today()||o.eventEnd<today()?'已到期':o.orderStart>today()?'即将开始':'活动中'} · 立减 ${fmt(o.discount)}</span>
            <small>下单 ${esc(o.orderStart)} 至 ${esc(o.orderEnd)} · 服务 ${esc(o.eventStart)} 至 ${esc(o.eventEnd)}${o.exclusions?' · 排除 '+esc(o.exclusions):''}</small>
            ${link('end-offer','结束活动',i)}</div>`).join('')}</section>`:''}
            ${state.published.length?`<section class="ai-card panel">${subhead('上新记录')}
            ${state.published.map(p=>`<div class="ai-queue"><span><b>${esc(p.title)}</b><small>服务 #${p.linkedid}</small></span>${link('published','查看详情',p.linkedid)}</div>`).join('')}</section>`:''}`
        return heading+(draft?draftView():upload)+history
    }
    function templateCard(t={}){
        return `<div class="ai-template">
            ${field('模板名称','name',t.name||'','text','required maxlength="30" placeholder="如 复古单车"')}
            ${categoryList(t.category||'','请选择分类')}
            ${amountField('套餐总价（元）','price',t.price)}
            ${field('报价包含内容','scope',t.scope||'','text','required maxlength="180" placeholder="如 1 辆 · 4 小时 · 50 公里"')}
            ${check('automatic','允许此模板传图直接发布',t.automatic)}
            <button type="button" class="link" data-remove-template>移除模板</button>
        </div>`
    }
    function templates(){
        const p=state.profile, seq=epoch
        editForm('本店公开资料与报价模板',`<div class="ai-form">${shopContact(p)}</div>
            <p class="small muted">只复用本店明确确认的资料。联系人和电话会公开在新服务详情中。</p>
            <div id="ai-templates">${p.templates.map(templateCard).join('')}</div>
            <button type="button" class="btn" id="ai-add-template">${icon('plus',16)}添加常用模板</button>
            <p class="small muted">模板可选。关闭自动发布后，上传同类图片只生成预览。普通聊天不自动上架。</p>`,
            '保存资料',async()=>{
                const area=$('#editor')
                const values={revision:p.revision,templates:[]}
                for(const key of ['contact','phone','address'])values[key]=area.querySelector('[name="'+key+'"]').value
                for(const group of area.querySelectorAll('.ai-template')){
                    const t={}
                    for (const el of group.querySelectorAll('input,select'))t[el.name]=el.type==='checkbox'?el.checked:el.value
                    values.templates.push(t)
                }
                const saved=await query('settings',values)
                if(valid(seq)){
                    state.profile=saved
                    if(draft)Object.assign(draft,{contact:saved.contact,phone:saved.phone,address:saved.address})
                    if(!saved.templates.some(t=>t.name===templateName))templateName=''
                    renderBoard()
                }
                return '已保存本店资料与模板'
            },'ai-editor')
        $('#ai-add-template').onclick=()=>{
            if($$('.ai-template').length>=12)return toast('最多保存 12 个常用模板',true)
            $('#ai-templates').insertAdjacentHTML('beforeend',templateCard({category:selectedCategory}))
            $('#ai-templates').lastElementChild.querySelector('input').focus()
        }
        $('#ai-templates').onclick=e=>e.target.closest('[data-remove-template]')?.closest('.ai-template')?.remove()
    }
    function activityFields(p={}){
        const dateAttrs='min="2000-01-01" max="9999-12-31"'
        return `${amountField('每单立减（元）','discount',p.discount)}
          <div class="ai-info">一次立减，不与其他活动叠加</div>
          ${field('下单开始','orderStart',p.orderStart,'date',dateAttrs)}
          ${field('下单截止（含当天）','orderEnd',p.orderEnd,'date',dateAttrs)}
          ${field('服务开始','eventStart',p.eventStart,'date',dateAttrs)}
          ${field('服务截止（含当天）','eventEnd',p.eventEnd,'date',dateAttrs)}
          <div class="ai-wide">${field('排除的服务日期（选填）','exclusions',p.exclusions,'text','placeholder="多个日期用逗号分隔，如 2027-05-20" maxlength="480"')}</div>`
    }
    function newOffer(seed={}) {
        const items=state.services.filter(s=>s.published)
            .flatMap(s=>(s.plans.length?s.plans:[{planNo:0,price:s.price,title:'单项服务'}]).map(p=>({s,p})))
        if(!items.length)return toast('本店还没有在售服务，请先上架一项服务。',true)
        const seq=epoch
        editForm('发布套餐立减活动',`<div class="ai-form">
            <label class="field ai-wide">活动适用套餐<select name="idx" required>
            <option value="">请选择本店套餐</option>${items.map(({s,p},i)=>`<option value="${i}">${esc(s.name)} · ${esc(p.title)} · ${fmt(p.price)}</option>`).join('')}</select></label>
            ${activityFields(seed)}</div><p class="ai-note" id="ai-preview-price">请选择套餐并填写立减金额。</p>
            <p class="small muted">按北京时间核对下单日与服务日。发布后符合条件的客户可以使用，已提交订单不变。</p>`,'确认发布活动',async data=>{
                const {s,p}=items[Number(data.idx)]
                const result=await query('offer',{...data,planNo:p.planNo,original:p.price,serviceVersion:s.version},{id:s.id})
                if(valid(seq)){await loadState(seq);if(valid(seq))renderBoard()}
                return '活动已发布，符合条件时应付 '+fmt(result.price)
            },'ai-editor')
        $('#editor').oninput=()=>{
            const f=formData($('#editor')), it=items[f.idx]
            $('#ai-preview-price').textContent=it&&Number(f.discount)>0&&cents(f.discount)<cents(it.p.price)?
                '活动应付 '+yuan(cents(it.p.price)-cents(f.discount)):'请选择套餐，立减额需小于原价。'
        }
    }
    function pricePlan(p={}){
        return `<div class="ai-template ai-price-plan">
           ${field('套餐名称','title',p.title,'text','maxlength="30"')}
           ${amountField('总价（元）','price',p.price)}
           ${field('规格','summary',p.summary,'text','maxlength="70"')}
           ${field('明细','details',p.details,'text','maxlength="260"')}
           ${link('remove-tier','移除这档')}</div>`
    }
    function draftView(){
        const d=draft
        return `<section class="ai-card panel">
            ${subhead('检查上新内容',link('leave-draft','返回上传'))}
            <div class="ai-proof"><img alt="商户上传的封面" src="${d.image}"><div>
            <small>${esc(d.source)}</small><h2>${esc(d.name)}</h2><p>${esc(d.description)}</p></div></div>
            ${d.warning?note(d.warning):''}
            <form id="ai-draft" class="ai-form">
              ${field('服务名称','name',d.name,'text','required maxlength="60"')}${categoryList(d.category,'请选择分类')}
              ${d.candidates?.length>1?`<div class="ai-choices ai-wide">${d.candidates.map(c=>link('category-choice',c,c)).join('')}</div>`:''}
              ${area('宣传短句','copy',d.copy,120)}${area('实际服务内容及规格','scope',d.scope,230)}
              <div class="ai-wide" id="ai-single-price" ${d.plans?.length?'hidden':''}>${amountField('整套报价（元）','price',d.price)}</div>
              <div class="ai-wide" id="ai-tiers">${(d.plans||[]).map(pricePlan).join('')}</div>
              <div class="ai-wide">${link('add-tier','添加多档报价（最多 3 套）')}</div>
              <details class="ai-wide ai-disclosure" ${!d.contact||!d.phone||!d.address||!state.profile.revision?'open':''}><summary>公开资料 · ${esc(d.contact||'请补充联系人')} ${esc(d.phone)}</summary>
                <div class="ai-form">${shopContact(d)}
                    <div class="ai-wide">${check('remember','上架时将这三项保存为本店默认资料',d.remember??!state.profile.revision)}</div>
                </div>
              </details>
              <div class="ai-wide ai-actions">${check('deal','同时发布限时立减活动',!!d.promo)}
                ${state.services.length?link('offer-existing','用于已有套餐'):''}</div>
              <div class="ai-form ai-wide" id="ai-deal" ${d.promo?'':'hidden'}>
                <div class="ai-wide" id="ai-promo-tier" ${d.plans?.length?'':'hidden'}>${field('活动档位（按价格升序，1 为最低价）','planNo',d.promo?.planNo||1,'number','min="1" max="3"')}</div>
                ${activityFields(d.promo)}
              </div>
              ${d.similar?`<div class="ai-wide ai-actions">${link('edit-existing','编辑原服务 #'+d.similar,d.similar)}${check('confirmNew','确认为另一项新服务')}</div>`:''}
              <div class="ai-actions ai-wide">${button('publish','确认并上架','upload','primary')}${button('save-draft','保存草稿','bookmark')}${link('discard','删除草稿')}</div>
              <p class="ai-wide ai-muted">公开前请核实图片、价格及承诺。只生成文案不会修改原有服务。</p>
            </form></section>`
    }
    function readDraft(){
        const f=el('#ai-draft')
        const data={key:draft.key,revision:draft.revision}
        for(const key of ['category','name','scope','copy','contact','phone','address','price'])data[key]=f.querySelector('[name="'+key+'"]').value
        data.plans=many('.ai-price-plan').map(box=>Object.fromEntries(Array.from(box.querySelectorAll('input')).map(el=>[el.name,el.value])))
        data.promo=f.elements.deal.checked?Object.fromEntries(many('#ai-deal input').map(el=>[el.name,el.value])):null
        if(data.promo&&!data.plans.length)data.promo.planNo=0
        data.confirmNew=!!f.elements.confirmNew?.checked
        data.remember=!!f.elements.remember?.checked
        data.profileRevision=state.profile.revision
        return data
    }
    function syncDraftFields(){
        const f=el('#ai-draft')
        if(!f)return
        const tiered=!!el('#ai-tiers').children.length
        el('#ai-single-price').hidden=tiered
        el('#ai-promo-tier').hidden=!tiered
        el('#ai-deal').hidden=!f.elements.deal.checked
        for(const input of f.querySelectorAll('#ai-deal input,#ai-single-price input')){
            input.disabled=!!input.closest('#ai-single-price[hidden],#ai-deal[hidden],#ai-promo-tier[hidden]')
            if(input.name==='planNo' && +input.value<1)input.value=1
            input.required=!input.disabled && input.name!=='exclusions'
        }
    }
    function bindUpload(){
        const drop=el('#ai-drop')
        if(!drop)return
        el('#ai-file').onchange=e=>pickFile(e.target.files[0])
        drop.ondragover=e=>{e.preventDefault();drop.classList.add('ai-target')}
        drop.ondragleave=()=>drop.classList.remove('ai-target')
        drop.ondrop=e=>{e.preventDefault();drop.classList.remove('ai-target');pickFile(e.dataTransfer.files[0])}
    }
    async function pickFile(file) {
        if(!file||busy())return
        await running(async seq=>{
            const image=await readImage(file)
            if(valid(seq)){photo={image,key:requestKey()};renderBoard()}
        })
    }
    function recognize(publish,comment=''){
        if(!photo)return toast('请先选择一张作品照或样图',true)
        const data={key:photo.key,category:selectedCategory,template:templateName,publish,profileVersion:state.profile.revision,message:comment}
        message('me',(publish?'传图并发布 · ':'识图生成预览 · ')+(selectedCategory||'自动分类')+(comment?'\n'+comment:''))
        return ask('photo',data,{image:photo.image})
    }
    async function syncShopResult(result,seq) {
        if(!valid(seq))return
        if(result.published){draft=null;photo=null}
        displayResult(result)
        if(result.draft||result.published){
            await loadState(seq)
            if(!valid(seq))return
            renderBoard()
            focusBoard()
        }
    }

    function confirmAction(title,description,label,fn) {
        editForm(title,`<p>${esc(description)}</p>`,label,fn,'compact')
    }
    function setPrompt(text){
        el('#ai-input').value=text
        el('#ai-input').focus()
    }
    root.addEventListener('change',e=>{
        if(e.target.id==='ai-day' && e.target.value)return loadReport('day',e.target.value)
        if(e.target.name==='deal')syncDraftFields()
        if(e.target.closest('#ai-photo-form')&&e.target.name==='template'){
            const t=state.profile.templates.find(t=>t.name===e.target.value)
            if(t)el('#ai-photo-form').elements.category.value=t.category
        }
        if(e.target.closest('#ai-photo-form')&&e.target.name==='category')el('#ai-photo-form').elements.template.value=''
        if(e.target.closest('#ai-prefs') && e.target.name==='category'){
            delete prefs.cars;delete prefs.hours;delete prefs.km
        }
        if(e.target.closest('#ai-prefs')){
            editingPrefs=true
            const {name,value,checked}=e.target
            const toggles={婚车:'car',婚戒:'rings'}
            if(checked && ['priorities','economize'].includes(name)){
                for(const box of many('.ai-interests input'))if(box.name!==name&&box.value===value)box.checked=false
                if(toggles[value])el('#ai-prefs').elements[toggles[value]].checked=true
                if(name==='priorities'){
                    const groups={'场地餐饮':['场地与餐饮'],'妆造':['新娘妆造'],'礼服':['新娘礼服','新郎礼服'],'花艺布置':['现场花艺','随身花艺']}
                    prefs.omit=(prefs.omit||[]).filter(label=>!(groups[value]||[value]).includes(label))
                }
            }
            if(!checked && ['car','rings'].includes(name)){
                for(const box of many('.ai-interests input'))if(toggles[box.value]===name)box.checked=false
                const label=name==='car'?'婚车':'婚戒'
                prefs.pinned={...prefs.pinned};delete prefs.pinned[label]
            }
            const simple=many('input[name="economize"]:checked').map(box=>box.value)
            el('.ai-interests summary').textContent='从简项目'+(simple.length?' · '+simple.join('、'):'')
        }
    })
    function loadReport(span,day=''){
        return running(async seq=>{
            const res=await get('/ai/admin/briefing',{span,day})
            if(valid(seq)){report=res;renderBoard()}
        })
    }
    function changeTier(add,target){
        const tiers=el('#ai-tiers')
        if(add){
            if(tiers.children.length>=3)return toast('最多 3 套服务方案',true)
            tiers.insertAdjacentHTML('beforeend',pricePlan())
        }else target.closest('.ai-price-plan').remove()
        syncDraftFields()
    }
    root.addEventListener('click',async e=>{
        const target=e.target.closest('[data-ai]')
        if(!target||busy())return
        const action=target.dataset.ai, value=target.dataset.value
        const seq=epoch
        capture()
        try {
            switch(action){
                case 'suggest': return sendMessage(value)
                case 'prompt': return setPrompt(isAdmin&&feedbackDraft?'确认发送':isAdmin&&feedbackSelection?'回复这些':role.example)
                case 'reset': reset();await open(seq);return
                case 'report': return loadReport(value,value===report.span&&value==='day'?report.period:'')
                case 'orders': return openOrders('待审核')
                case 'order': return await viewOrder(Number(value))
                case 'profile': return $('#my-profile').click()
                case 'budget': location.hash='budget';return
                case 'use-profile': {
                    const values={...prefs,...personalPrefs(state),includeLedger:true}
                    delete values.spendLimit
                    message('me','用我的城市、婚期、个人预算和账本重新试算')
                    return planAction('plan',values)
                }
                case 'agenda': location.hash='planner';return
                case 'catalog': location.hash='services';return
                case 'settings': board='';renderBoard();focusBoard();return
                case 'backplan': prefs={...activePlan.prefs,level:variant};board='plan';renderBoard();focusBoard();return
                case 'previous': {
                    if(!previousPlan)return
                    const before={plan:activePlan,variant}
                    activePlan=previousPlan.plan;variant=previousPlan.variant;previousPlan=before
                    prefs={...activePlan.prefs,level:variant};board='plan';renderBoard();focusBoard()
                    return toast('已切换到另一版试算，预约前会再次核价')
                }
                case 'sample': {
                    const day=calendarDay(150)
                    const sample={city:'杭州',guests:32,budget:35000,reserve:3000,style:'茶园午宴',eventDate:weddingSlot()||day,includeLedger:false}
                    message('me','试算 32 人茶园午宴，预算 35,000 元，留 3,000 元备用。示例不带入个人账本。')
                    return planAction('plan',sample)
                }
                case 'offer': case 'search': case 'plan':{
                    if(el('#ai-prefs')&&!el('#ai-prefs').reportValidity())return
                    message('me',action==='plan'?'按当前预算和偏好搭配婚礼方案':action==='offer'?'查找近期优惠':'查找可选套餐')
                    return planAction(action)
                }
                case 'variant': {
                    if(!activePlan||!planTiers(activePlan).includes(value)||value===variant)return
                    variant=value;prefs={...prefs,level:value};renderBoard()
                    el('.ai-variants [aria-pressed="true"]')?.focus({preventScroll:true})
                    return
                }
                case 'drop-photo': {
                    prefs.photoNeeds={}
                    if(board==='plan')return planAction('plan')
                    renderBoard();return
                }
                case 'drop-limit': {
                    prefs.limits={...prefs.limits};delete prefs.limits[value]
                    if(board==='plan')return planAction('plan')
                    renderBoard();return
                }
                case 'clear-limit': {
                    delete prefs.spendLimit
                    if(board==='plan')return planAction('plan')
                    renderBoard();return
                }
                case 'apply-schedule':{
                    const allDay=activePlan[variant].allDay??activePlan.prefs.allDay
                    return await Suite.applySchedule(activePlan.date,activePlan.style,{...activePlan,prefs:{...activePlan.prefs,allDay}})
                }
                case 'items': case 'tasks': case 'timeline': el('#ai-'+action).scrollIntoView({block:'start'});return
                case 'select-all': {
                    const list=many('[data-task]:not(:disabled)'),all=list.every(b=>b.checked)
                    list.forEach(b=>b.checked=!all);return
                }
                case 'save-plan': return running(async s=>{
                    const r=await query('save',{key:activePlan.key,variant})
                    if(valid(s)){state.plans=r.plans;message('answer',r.text,'保存成功');renderBoard();toast(r.text)}
                })
                case 'import': {
                    const boxes=many('[data-task]:checked')
                    if(!boxes.length)return toast('请先勾选要导入的待办',true)
                    const selected=boxes.map(b=>Number(b.dataset.task))
                    return confirmAction('导入 '+selected.length+' 项待办','仅新增已选项目，同名待办会自动跳过。不会提交预约或修改账本。','确认导入',async()=>{
                        const r=await query('import',{key:activePlan.key,selected})
                        if(valid(seq)){
                            selected.forEach(i=>activePlan.tasks[i].exists=true)
                            message('answer',r.text,'日程');renderBoard()
                        }
                        return r.text
                    })
                }
                case 'restore': return running(async s=>{const r=await query('restore',{key:value});if(valid(s)){displayResult(r);focusBoard()}})
                case 'detail': {const o=serviceFor(value);return await detail(o.id,{revision:o.revision})}
                case 'alternate': return alternative(serviceFor(value))
                case 'pin': {
                    const o=serviceFor(value)
                    if(!o||o.locked)return
                    prefs.pinned={...prefs.pinned,[o.label]:o.id+':'+o.planNo}
                    return planAction('plan')
                }
                case 'unpin': {
                    prefs.pinned={...prefs.pinned};delete prefs.pinned[value]
                    return planAction('plan')
                }
                case 'omit': {
                    const o=serviceFor(value);prefs.omit=[...new Set([...(prefs.omit||[]),o.label])]
                    prefs.pinned={...prefs.pinned};delete prefs.pinned[o.label]
                    prefs.required=(prefs.required||[]).filter(item=>item!==o.label)
                    if(o.label==='婚车')prefs.car=false
                    if(o.label==='婚戒')prefs.rings=false
                    return planAction('plan')
                }
                case 'restore-items':
                    if(prefs.omit?.includes('婚车'))prefs.car=true
                    if(prefs.omit?.includes('婚戒'))prefs.rings=true
                    prefs.omit=[];return planAction('plan')
                case 'book': return running(s=>book(serviceFor(value),s))
                case 'templates':return templates()
                case 'pick':return el('#ai-file').click()
                case 'clear-photo':photo=null;renderBoard();return
                case 'use-sample':{
                    const res=await fetch('images/atelier/'+value+'.webp')
                    if(!res.ok)throw new Error('样图未能加载，请选择本地文件')
                    const blob=await res.blob()
                    if(valid(seq))return pickFile(new File([blob],value+'.webp',{type:'image/webp'}))
                    return
                }
                case 'manual': {
                    const profile=state.profile
                    editService({category:selectedCategory,contact:profile.contact,image:photo?.image})
                    const form=$('#editor')
                    if(form){
                        if(photo)$('#preview').src=photo.image
                        if(profile.address)form.elements.address.value=profile.address
                        if(profile.phone)form.elements.phone.value=profile.phone
                        if(selectedCategory)form.elements.category.value=selectedCategory
                        form.dispatchEvent(new Event('input',{bubbles:true}))
                    }
                    return
                }
                case 'direct':case 'preview':return recognize(action==='direct',action==='preview'?el('#ai-input').value.trim():'')
                case 'category-choice':el('#ai-draft').elements.category.value=value;return
                case 'remove-tier':case 'add-tier':return changeTier(action==='add-tier',target)
                case 'leave-draft':return running(async s=>{
                    const saved=await query('save',readDraft())
                    if(!valid(s))return
                    draft=null;await loadState(s)
                    if(valid(s)){renderBoard();toast(saved.text)}
                })
                case 'published':return await detail(Number(value))
                case 'edit-existing': {
                    const old=await get('/merchant/getById',{id:value})
                    if(valid(seq))editService(old)
                    return
                }
                case 'draft':return running(async s=>{const d=await query('draft',{key:value});if(valid(s)){draft=d;photo=null;renderBoard();focusBoard()}})
                case 'save-draft':return running(async s=>syncShopResult(await query('save',readDraft()),s))
                case 'publish':{
                    const payload=readDraft()
                    if(!payload.name||!payload.category||!payload.scope||!payload.copy)return toast('请补齐名称、分类、宣传短句及实际服务范围',true)
                    if(!payload.plans.length && !(Number(payload.price)>0))return toast('请核对整套服务的正数报价',true)
                    if(!payload.contact||!payload.phone||!payload.address)return toast('请展开公开资料，补充联系人、电话和服务地区',true)
                    if(!el('#ai-draft').reportValidity())return
                    return confirmAction('确认上架服务',payload.name+' · '+payload.category+' · '+(payload.plans.length?payload.plans.length+' 套报价':fmt(payload.price))+
                        (payload.promo?'，同时发布限时优惠。':'。')+'客户将看到封面、服务介绍和公开联系方式。'+
                        (payload.remember?'本次联系人、电话和地区也会保存为本店默认资料。':''),'确认上架',async()=>{
                        const result=await query('publish',payload)
                        await syncShopResult(result,seq)
                        return result.text
                    })
                }
                case 'discard':return confirmAction('删除这份草稿？','草稿和临时封面将被删除，已上架服务不变。','确认删除',async()=>{
                    await query('discard',{key:draft.key})
                    if(valid(seq)){draft=null;await loadState(seq);if(valid(seq))renderBoard()}
                    return '已删除草稿'
                })
                case 'new-offer':return newOffer()
                case 'offer-existing':return newOffer(readDraft().promo||{})
                case 'end-offer':{
                    const offer=state.offers[Number(value)]
                    return confirmAction('结束这项活动？','新预约将不再享受本次立减，既有订单保留原报价。','确认结束',async()=>{
                        await query('stopOffer',{},{id:offer.merchantId,promotionId:offer.promotionId})
                        await loadState(seq);if(valid(seq))renderBoard()
                        return '活动已结束'
                    })
                }
            }
        }catch(err){if(valid(seq))toast(err.message,true)}
    })
    document.addEventListener('visibilitychange',()=>{
        if(!document.hidden && reply)shown()
    })
    window.addEventListener('resize',()=>{
        if(!viewing())return
        const list=el('#ai-messages')
        if(list && list.dataset.reading!=='history')showLatestTurn(list)
    })
    window.addEventListener('pagehide',event=>{
        if(event.persisted)return
        controller?.abort(); controller=null; epoch=-1
        reset();root.replaceChildren()
    })
    return {open,navigate,morning,shown}
})()
