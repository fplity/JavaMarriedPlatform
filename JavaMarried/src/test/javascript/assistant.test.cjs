// 复用页面脚本，使用内存中的简化 DOM 与本地回执。不会读取外部配置或请求模型。
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const path=require('node:path')
const front=path.resolve(__dirname,'../../../../JavaMarried_front')
const read=name=>fs.readFileSync(path.join(front,name),'utf8')
const inert={use(){}}
const common=vm.runInNewContext(read('common.js')+'\n;({esc:escapeHTML,icon})',{
    axios:{create:()=>({interceptors:{request:inert,response:inert}})},
    document:{querySelectorAll:()=>[],addEventListener(){}}, location:{protocol:'http:',hostname:'localhost'}
})
function page(role='CUSTOMER'){
    const requests=[], listeners={}, elements=new Map()
    const timers=new Set(), settings=new Map()
    let now=0
    const node=selector=>{
        if(!elements.has(selector))elements.set(selector,{
            value:'',innerHTML:'',textContent:'',dataset:{},childElementCount:0,
            addEventListener:(type,fn)=>listeners[type]=fn,setAttribute(){},removeAttribute(){},
            replaceChildren(){this.innerHTML=''},querySelector:sub=>node(sub),
            querySelectorAll:()=>[],focus(){},insertAdjacentHTML(_,html){this.innerHTML+=html}
        })
        return elements.get(selector)
    }
    node('#assistant').querySelector=selector=>['#ai-prefs','#ai-photo-form','#ai-draft'].includes(selector)?null:node(selector)
    node('#assistant').querySelectorAll=selector=>selector==='#ai-compose button'?[node('#ai-send')]:[]
    const events={addEventListener:(event,fn)=>listeners[event]=fn}
    const ctx={...common,$:node,$$:()=>[],window:events,document:{...events,hidden:false},user:{account:'sample',role},
        location:{hostname:'localhost'},localStorage:{getItem:key=>settings.get(key),setItem:(key,value)=>settings.set(key,value)},
        performance:{now:()=>now},setInterval:fn=>{timers.add(fn);return fn},clearInterval:fn=>timers.delete(fn),
        AbortController,axios:{isCancel:err=>err.name==='AbortError'},toast(){},
        tab:{tabId:'tabA'},readTab:()=>ctx.tab,sessionEnded:false,currentAccount:'sample',currentPage:'home',
        isAdmin:role==='ADMIN',isSeller:role==='MERCHANT',isCustomer:role==='CUSTOMER',
        http:{post:async(url,form,options)=>{requests.push({url,form,options});return {data:{}}}},URLSearchParams,
        routeVersion:1,today:()=>'2028-02-28',money:n=>Number(n).toFixed(2),quoteCover:()=>'/safe.webp',
        Suite:{enabled:()=>false,assistantTools(){}},weddingSlot:()=>'',get:async()=>({plans:[],pending:0}),matchMedia:()=>({matches:false}),
        cents:n=>Math.round(Number(n)*100),options:()=>'',categories:[],timeText:String}
    const script=read('assistant.js').replace('return {open,navigate,morning,shown}',[
        'return {open,navigate,morning,shown,query,ask,sendMessage,running,calendarDay,valid,serviceRow,reset,displayResult,',
        'setDraft:x=>draft=x, getDraft:()=>draft, draftView,readThread:()=>thread, message,',
        'setState:x=>state=x,sellerView,adminView,setReport:x=>report=x,readPrefs,prefForm,serviceFor,getPrefs:()=>prefs}'
    ].join(''))
    const api=vm.runInNewContext(script+'\n;WeddingAssistant',ctx)
    api.navigate(1)
    ctx.currentPage='assistant'
    node('#assistant').childElementCount=1
    const advance=ms=>{now+=ms;for(const fn of timers)fn()}
    const visit=async route=>{
        node('#assistant').hidden=true
        api.navigate(++ctx.routeVersion)
        ctx.currentPage=route
        if(route==='assistant'){
            await api.open(ctx.routeVersion)
            node('#assistant').hidden=false
            api.shown()
        }
    }
    return {api,ctx,node,listeners,requests,timers,advance,visit}
}
function slowPage(role){
    const fixture=page(role)
    fixture.ctx.http.post=(url,form,options)=>new Promise((resolve,reject)=>{
        fixture.requests.push({url,form,options,resolve:data=>resolve({data}),reject})
    })
    return fixture
}
test('婚礼追问只附上上一轮的咨询摘要，离题提醒和新对话都会清除摘要',async()=>{
    for(const role of ['CUSTOMER','MERCHANT','ADMIN']){
        const {api,ctx,requests,node}=slowPage(role)
        if(role==='ADMIN')api.setReport({span:'today',period:'2027-03-01'})
        if(role==='MERCHANT')api.setState({profile:{revision:0,templates:[]},services:[],drafts:[],offers:[],published:[]})
        const first=api.sendMessage('户外婚礼下雨怎么办？')
        const topic={kind:'advice',question:'户外婚礼下雨怎么办？',answer:'先确认备用厅。'}
        requests[0].resolve({guidance:true,text:topic.answer,topic,online:true})
        await first
        const follow=api.sendMessage('那没有室内厅呢？')
        const payload=JSON.parse(requests[1].form.get('data'))
        assert.deepEqual(payload.topic,topic)
        assert.equal(payload.message,'那没有室内厅呢？')
        assert.equal(payload.thread,undefined)
        requests[1].resolve({guidance:true,text:'可先问场地方借用餐厅。',topic,online:false,notice:'暂时离线'})
        await follow
        assert.doesNotMatch(node('#ai-messages').innerHTML,/已保留本地查询结果/)
        const news=api.sendMessage('今天有什么新闻')
        requests[2].resolve({guidance:true,text:'请说说你想咨询的具体婚礼问题。'})
        await news
        assert.match(node('#ai-messages').innerHTML,/具体婚礼问题/)
        const deal=api.sendMessage('近期有优惠吗')
        assert.equal(JSON.parse(requests[3].form.get('data')).topic,undefined)
        requests[3].resolve({text:'近期有两项活动',topic:{kind:'offer',category:'婚车租赁'}})
        await deal
        api.reset()
        const fresh=api.sendMessage('新的婚礼问题')
        assert.equal(JSON.parse(requests[4].form.get('data')).topic,undefined)
        requests[4].resolve({guidance:true,text:'新回答'})
        await fresh
        assert.equal(ctx.user.role,role)
    }
})
test('商户打开草稿后可查优惠和咨询，不覆盖未提交的字段',async()=>{
    const {api,requests}=slowPage('MERCHANT')
    api.setState({profile:{revision:0,templates:[]},services:[],drafts:[],offers:[],published:[]})
    const draft={key:'original',name:'草坪花艺',price:888,plans:[],copy:'尚未保存',image:''}
    api.setDraft(draft)
    const pending=api.sendMessage('今天有什么新闻？')
    requests[0].resolve({guidance:true,text:'可以问我本店优惠或婚礼服务问题。'})
    await pending
    assert.equal(api.getDraft(),draft)
    const next=api.sendMessage('查一下近期有没有优惠')
    requests[1].resolve({text:'本店目前没有公开优惠。',topic:{kind:'offer',category:''}})
    await next
    assert.equal(api.getDraft(),draft)
    assert.equal(api.getDraft().copy,'尚未保存')
})
test('提问立即有反馈，等待按实际时间计时，收到数据后提速，回复后恢复发送',async()=>{
    const {api,node,requests,timers,advance}=slowPage()
    const pending=api.sendMessage('请推荐一套婚礼流程')
    assert.equal(node('.ai-thinking').hidden,false)
    assert.equal(node('.ai-thinking-label').textContent,'AI 正在思考…')
    assert.equal(node('#ai-send').disabled,true)
    assert.equal(node('#ai-send').innerHTML,'回复中')
    assert.doesNotMatch(node('#ai-messages').innerHTML,/正在思考/)
    await api.sendMessage('不应重复发送')
    assert.equal(requests.length,1)
    advance(5000)
    assert.equal(node('.ai-thinking').dataset.phase,'waiting')
    advance(1200)
    assert.equal(node('.ai-elapsed').textContent,'已等待 6 秒')
    assert.equal(node('.ai-thinking').dataset.phase,'long')
    requests[0].options.onDownloadProgress({loaded:2})
    advance(2000)
    assert.equal(node('.ai-thinking').dataset.phase,'receiving')
    assert.equal(node('.ai-thinking-label').textContent,'正在接收回复…')
    requests[0].resolve({text:'这是婚礼流程。'})
    await pending
    assert.equal(node('.ai-thinking').hidden,true)
    assert.equal(node('.ai-elapsed').textContent,'')
    assert.equal(node('#ai-send').disabled,false)
    assert.equal(api.readThread().at(-1).text,'这是婚礼流程。')
    assert.equal(timers.size,0)
})
test('后台出错也保留明确的失败原因，返回时解锁发送，不自动重试',async()=>{
    const {api,node,requests,timers,visit}=slowPage()
    const first=api.sendMessage('第一次提问')
    await visit('budget')
    requests[0].reject(new Error('请求超时'))
    await first
    assert.equal(node('#assistant-tab').dataset.aiStatus,'未完成')
    assert.equal(timers.size,0)
    await visit('assistant')
    assert.equal(api.readThread().at(-1).text,'请求超时')
    assert.equal(node('.ai-thinking').hidden,true)
    assert.equal(node('#ai-send').disabled,false)
    assert.equal(requests.length,1)
})
test('来回切换商家、预算和助手保留同一请求、计时、草稿和输入锁',async()=>{
    const {api,node,requests,timers,advance,visit}=slowPage()
    const pending=api.sendMessage('六万元婚礼如何安排？')
    node('#ai-input').value='我再补充人数'
    advance(2000)
    await visit('merchants')
    await visit('budget')
    assert.equal(node('#assistant-tab').dataset.aiStatus,'思考中')
    assert.equal(requests[0].options.signal.aborted,false)
    advance(6000)
    await visit('assistant')
    assert.equal(node('.ai-elapsed').textContent,'已等待 8 秒')
    assert.equal(node('.ai-thinking').dataset.phase,'long')
    assert.match(node('#assistant').innerHTML,/我再补充人数/)
    assert.equal(node('#ai-board').inert,true)
    assert.equal(node('#ai-send').disabled,true)
    assert.equal(node('#ai-reset').disabled,true)
    await api.sendMessage('不要重发')
    assert.equal(timers.size,1)
    assert.equal(requests.length,1)
    requests[0].options.onDownloadProgress({loaded:10})
    assert.equal(node('.ai-thinking').dataset.phase,'receiving')
    requests[0].resolve({text:'完整答复'})
    await pending
    assert.equal(api.readThread().at(-1).text,'完整答复')
    assert.equal(node('#ai-board').inert,false)
    assert.equal(timers.size,0)
})
test('回复落在切页读取菜单的间隙也能取回，不覆盖新草稿和刚更新的预算',async()=>{
    const {api,ctx,node,requests,timers,visit}=slowPage()
    const pending=api.sendMessage('原问题')
    node('#ai-input').value='下一条消息'
    ctx.routeVersion++
    node('#assistant').hidden=true
    requests[0].resolve({text:'此时已离开原页面',home:{spent:900,pending:1}})
    await pending
    api.navigate(ctx.routeVersion)
    ctx.currentPage='budget'
    assert.equal(node('#assistant-tab').dataset.aiStatus,'已回复')
    ctx.get=async()=>({pending:2,spent:1250})
    await visit('assistant')
    assert.equal(api.readThread().length,2)
    assert.equal(api.readThread()[1].text,'此时已离开原页面')
    assert.match(node('#assistant').innerHTML,/下一条消息/)
    assert.match(node('#ai-board').innerHTML,/1250.00/)
    assert.equal(node('#assistant-tab').dataset.aiStatus,undefined)
    assert.equal(timers.size,0)
})
test('离开后答完，回到助手只放入一次，新查询结果也能恢复到右侧',async()=>{
    const {api,ctx,node,requests,visit}=slowPage()
    const pending=api.sendMessage('附近有哪些套餐？')
    await visit('merchants')
    const old=node('#ai-board').innerHTML
    requests[0].resolve({text:'套餐查询结果',options:[]})
    await pending
    assert.equal(ctx.currentPage,'merchants')
    assert.equal(node('#ai-board').innerHTML,old)
    assert.equal(node('#suite-more').dataset.aiStatus,'已回复')
    await visit('planner')
    await visit('assistant')
    assert.match(node('#ai-board').innerHTML,/可选套餐/)
    await visit('budget')
    await visit('assistant')
    assert.equal(api.readThread().length,2)
    assert.equal(node('#suite-more').dataset.aiStatus,undefined)
    assert.equal(requests.length,1)
})
test('后台标签和浏览器往返缓存均不中断，回到前台才展示结果',async()=>{
    const {api,ctx,node,requests,listeners,timers}=slowPage()
    const pending=api.sendMessage('切到其他窗口')
    ctx.document.hidden=true
    listeners.visibilitychange()
    listeners.pagehide({persisted:true})
    assert.equal(requests[0].options.signal.aborted,false)
    requests[0].resolve({text:'已在后台完成'})
    await pending
    assert.equal(timers.size,0)
    assert.equal(api.readThread().length,1)
    ctx.document.hidden=false
    listeners.visibilitychange()
    listeners.visibilitychange()
    assert.equal(api.readThread().length,2)
    assert.equal(node('#ai-send').disabled,false)
})
function recoverable(){
    const f=slowPage(), checks=[]
    const id='12345678-1234-4123-8123-123456789012'
    f.ctx.window.crypto={randomUUID:()=>id}
    f.ctx.user.assistantRecovery=true
    f.ctx.post=(url,data)=>new Promise((resolve,reject)=>checks.push({url,data,resolve,reject}))
    return {...f,id,checks}
}
const settle=()=>new Promise(resolve=>setImmediate(resolve))
test('普通答复离开页面后不轮询，真正展示才确认，迟到的菜单数据不会重复恢复',async()=>{
    const {api,ctx,id,checks,requests,visit,node}=recoverable()
    const pending=api.sendMessage('原问题')
    assert.equal(requests[0].form.get('replyId'),id)
    ctx.user.pendingAssistant=id
    await visit('merchants')
    requests[0].resolve({text:'只显示一份'})
    await pending
    await visit('budget')
    assert.equal(checks.length,0)
    await visit('assistant')
    assert.match(node('#ai-messages').innerHTML,/只显示一份/)
    assert.equal(checks[0].url,'/ai/reply')
    assert.equal(checks[0].data.id,id)
    assert.equal(checks[0].data.seen,true)
    await visit('budget')
    await visit('assistant')
    assert.equal(checks.length,1)
    assert.equal(api.readThread().length,2)
    checks[0].resolve({})
})
test('整页重载后找回进行中的问题、原始时间和未读结果，只查询不重发',async()=>{
    const {api,ctx,node,id,checks,requests,advance,visit,timers}=recoverable()
    ctx.user.pendingAssistant=id
    await visit('budget')
    assert.equal(node('#assistant-tab').dataset.aiStatus,'思考中')
    advance(2000)
    assert.equal(checks.length,1)
    assert.equal(checks[0].data.id,id)
    checks[0].resolve({state:'pending',question:'原提问',elapsed:8500})
    await settle()
    await visit('assistant')
    assert.equal(node('#ai-send').disabled,true)
    assert.equal(node('.ai-elapsed').textContent,'已等待 9 秒')
    assert.match(node('#ai-messages').innerHTML,/原提问/)
    node('#ai-input').value='新的输入'
    advance(1000)
    advance(1000)
    assert.equal(checks.length,2)
    await visit('merchants')
    checks[1].resolve({state:'ready',question:'原提问',elapsed:10500,result:{text:'原答案'}})
    await settle()
    assert.equal(node('#assistant-tab').dataset.aiStatus,'已回复')
    assert.equal(timers.size,0)
    assert.equal(checks.length,2)
    await visit('assistant')
    assert.equal(api.readThread().map(t=>t.text).join('|'),'原提问|原答案')
    assert.match(node('#assistant').innerHTML,/新的输入/)
    assert.equal(node('#ai-send').disabled,false)
    assert.equal(checks[2].data.seen,true)
    assert.equal(requests.length,0)
    checks[2].resolve({})
})
test('慢回复超过原有时限仍可重连取回，只提交一次模型请求',async()=>{
    const {api,id,node,requests,checks,advance,timers}=recoverable()
    const pending=api.sendMessage('你好')
    assert.ok(requests[0].options.timeout>125000)
    advance(96000)
    requests[0].reject(new Error('连接中断'))
    await settle()
    checks[0].reject(new Error('暂时离线'))
    await pending
    advance(1000)
    assert.equal(checks[1].data.id,id)
    assert.equal(node('#ai-send').disabled,true)
    checks[1].resolve({state:'ready',elapsed:97000,question:'你好',result:{text:'欢迎聊聊婚礼安排。',source:'model',online:true}})
    await settle()
    assert.equal(requests.length,1)
    assert.equal(api.readThread().at(-1).text,'欢迎聊聊婚礼安排。')
    assert.equal(node('#ai-send').disabled,false)
    assert.equal(timers.size,0)
    checks[2].resolve({})
})
test('断线后恢复原任务，不重复提交计费请求，恢复期间离开或换账号也安全',async()=>{
    const {api,id,checks,requests,advance,visit,timers,node}=recoverable()
    const pending=api.sendMessage('我的问题')
    requests[0].reject(new Error('网络中断'))
    await settle()
    checks[0].reject(new Error('仍离线'))
    await pending
    advance(1000)
    assert.equal(node('.ai-thinking-label').textContent,'正在重新连接…')
    assert.equal(checks[1].data.id,id)
    await visit('budget')
    checks[1].resolve({state:'ready',question:'我的问题',result:{text:'恢复的回答'}})
    await settle()
    await visit('assistant')
    assert.equal(requests.length,1)
    assert.equal(timers.size,0)
    assert.equal(api.readThread().length,2)
    assert.equal(api.readThread()[1].text,'恢复的回答')
    checks[2].resolve({})
    const other=recoverable()
    other.ctx.user.pendingAssistant=other.id
    await other.visit('assistant')
    other.ctx.sessionEnded=true
    other.checks[0].reject(new Error('登录过期'))
    await settle()
    assert.equal(other.timers.size,0)
    assert.equal(other.api.readThread().length,0)
})
test('刷新后已完成、失败和过期均能结束等待，隐藏的入口不拉取答复',async()=>{
    for(const state of ['ready','failed','missing']){
        const {api,ctx,node,id,checks,requests,visit,timers}=recoverable()
        ctx.user.pendingAssistant=id
        node('#assistant-tab').hidden=true
        await visit('budget')
        assert.equal(checks.length,0)
        node('#assistant-tab').hidden=false
        await visit('assistant')
        checks[0].resolve({state,elapsed:4000,question:'原提问',result:{text:'已完成'}})
        await settle()
        const text=api.readThread().at(-1).text
        assert.match(text,state==='ready'?/已完成/:state==='failed'?/未能完成/:/已过期/)
        assert.equal(node('#ai-send').disabled,false)
        assert.equal(node('#ai-board').inert,false)
        assert.equal(timers.size,0)
        assert.equal(requests.length,0)
        assert.equal(checks.length,state==='missing'?1:2)
        checks[1]?.resolve({})
    }
})
test('局域网浏览器可用随机字节标识提问，后台完成在手机回到前台时不抢滚动',async()=>{
    const {api,ctx,node,requests,checks,listeners}=recoverable()
    ctx.window.crypto={getRandomValues:bytes=>bytes.fill(123)}
    ctx.matchMedia=()=>({matches:true})
    let jumps=0
    node('#ai-board').scrollIntoView=()=>jumps++
    const pending=api.sendMessage('套餐')
    assert.match(requests[0].form.get('replyId'),/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/)
    ctx.document.hidden=true
    requests[0].resolve({text:'查询完成',options:[]})
    await pending
    assert.equal(checks.length,0)
    ctx.document.hidden=false
    listeners.visibilitychange()
    assert.equal(jumps,0)
    assert.equal(checks.length,1)
    assert.equal(node('#ai-send').disabled,false)
    checks[0].resolve({})
})
test('商家识图离开后完成，返回可核对预览，图片不重传',async()=>{
    const {api,ctx,node,requests,visit}=slowPage('MERCHANT')
    ctx.get=async()=>({profile:{revision:0,templates:[]},services:[],drafts:[],offers:[],published:[]})
    const pending=api.ask('photo',{key:'local-test',message:'整理预览'},{image:'test-image'})
    assert.equal(requests[0].url,'/ai/seller/photo')
    assert.equal(requests[0].form.get('image'),'test-image')
    await visit('services')
    requests[0].resolve({text:'已生成预览',draft:{name:'花园婚礼',copy:'花园',plans:[],image:''}})
    await pending
    assert.equal(node('#assistant-tab').dataset.aiStatus,'已回复')
    assert.equal(api.getDraft(),null)
    await visit('assistant')
    assert.equal(api.getDraft().name,'花园婚礼')
    assert.match(node('#ai-board').innerHTML,/检查上新内容/)
    assert.equal(requests.length,1)
})
test('管理端代回复只显示一行实发结果，刷新红点，保留已展开的报表',async()=>{
    const {api,ctx,node,requests}=slowPage('ADMIN')
    let refreshed=0
    ctx.Suite.updateCount=()=>refreshed++
    api.setReport({span:'day',period:'2026-12-15'})
    node('#ai-board').innerHTML='<details open>原来展开的明细</details>'
    const pending=api.sendMessage('帮我回复客户和商家的意见反馈')
    await api.sendMessage('帮我回复客户和商家的意见反馈')
    assert.equal(requests.length,1)
    assert.equal(JSON.parse(requests[0].form.get('data')).message,'帮我回复客户和商家的意见反馈')
    requests[0].resolve({text:'已回复客户 1 条、商家 1 条。',feedback:true,sent:2,online:true,advice:'长篇总结',notice:'采集时段不完整'})
    await pending
    assert.equal(refreshed,1)
    assert.equal(api.readThread().at(-1).text,'已回复客户 1 条、商家 1 条。')
    assert.doesNotMatch(node('#ai-messages').innerHTML,/采集时段|长篇总结|AI 建议|业务记录|本地结果/)
    assert.equal(node('#ai-board').innerHTML,'<details open>原来展开的明细</details>')
})
test('管理员能区分模型草稿、核价建议、历史回执与未发送原因',async()=>{
    const {api,node,requests}=slowPage('ADMIN')
    api.setReport({span:'day',period:'2026-12-15'})
    const turns=[
        ['先拟反馈回复',{text:'给您拟一份预览',feedback:true,online:true,source:'model',feedbackDraft:'example'},'AI 撰写'],
        ['帮我回复反馈',{text:'未发送 · 模型不可用',feedback:true,sent:0},'系统记录'],
        ['近期优惠',{text:'请核对下单日期。',records:'花艺早鸟礼 · 立减 150 元',source:'model',topic:{kind:'offer'},online:true},'AI 生成'],
        ['户外婚礼怎么安排',{text:'本次未获得模型答复。',source:'unavailable',guidance:true,online:false},'生成失败']
    ]
    for(const [q,result,label] of turns){
        const pending=api.sendMessage(q)
        requests.at(-1).resolve(result)
        await pending
        assert.equal(api.readThread().at(-1).meta,label)
        assert.ok(node('#ai-messages').innerHTML.includes(result.text))
        if(result.records)assert.ok(node('#ai-messages').innerHTML.includes(result.records))
    }
})
test('查看意见反馈显示模型原话，原始记录独立转义且不会随下一问外发',async()=>{
    const {api,node,requests}=slowPage('ADMIN')
    api.setReport({span:'day',period:'2026-12-15'})
    const q='给我看一下意见反馈记录有什么'
    const pending=api.sendMessage(q)
    const answer='客户想按桌号整理回执，这条已有答复。'
    requests[0].resolve({text:answer,feedback:true,online:true,source:'model',records:'客户「未公开账号」 #17 <b>原文</b>'})
    await pending
    assert.equal(api.readThread().at(-1).text,answer)
    assert.equal(api.readThread().at(-1).meta,'AI 生成')
    assert.match(node('#ai-messages').innerHTML,/核对明细.*&lt;b&gt;原文/)
    const again=api.sendMessage(q)
    assert.doesNotMatch(requests[1].form.get('data'),/原文|未公开账号|按桌号整理/)
    requests[1].resolve({source:'unavailable',feedback:true,online:false,text:'无法连接模型。'})
    await again
    assert.equal(api.readThread().at(-1).meta,'生成失败')
    assert.equal(api.readThread().at(-1).text,'无法连接模型。')
    assert.doesNotMatch(node('#ai-messages').innerHTML,/没有待回复的反馈|请换个说法|已保留本地/)
})
test('管理员离开助手后收到反馈回执，不会重发，也不会把新反馈当作已处理',async()=>{
    const {api,ctx,node,requests,visit}=slowPage('ADMIN')
    const daily={span:'day',period:'2026-12-15',tasks:[],breakdown:[],incidents:{gaps:[],groups:[]}}
    ctx.get=async()=>daily
    let refreshed=0
    ctx.Suite.updateCount=()=>refreshed++
    api.setReport(daily)
    const pending=api.sendMessage('帮我回复商家反馈')
    await visit('feedback')
    requests[0].resolve({text:'已回复 1 条商家反馈。',sent:1,feedback:true})
    await pending
    assert.equal(refreshed,1)
    assert.equal(ctx.currentPage,'feedback')
    await visit('assistant')
    assert.equal(requests.length,1)
    assert.equal(api.readThread().at(-1).text,'已回复 1 条商家反馈。')
    const preview=api.sendMessage('只拟反馈草稿')
    requests[1].resolve({text:'草稿（未发送）\n客户 #3 · <img src=x onerror=oops>',feedback:true})
    await preview
    assert.equal(refreshed,1)
    assert.doesNotMatch(node('#ai-messages').innerHTML,/<img src=x/)
    assert.match(node('#ai-messages').innerHTML,/草稿（未发送）/)
})
test('代回反馈展示真实的收件人与原话，跨页追问只传回执标识，新对话清除它',async()=>{
    const {api,ctx,node,requests,visit}=slowPage('ADMIN')
    const daily={span:'day',period:'2026-12-15',tasks:[],breakdown:[],incidents:{gaps:[],groups:[]}}
    ctx.get=async()=>daily
    await visit('assistant')
    const body='已回复客户 1 条、商家 1 条。\n客户「初夏」 #1\n备婚时，你最想加个什么功能？\n\n商家「花舍」 #2\n平时接单、排档期，哪一步最需要我们帮忙？'
    const sent=api.sendMessage('帮我回复客户和商家的意见反馈')
    requests[0].resolve({text:body,feedback:true,sent:2,feedbackReceipt:'batch-1'})
    await sent
    assert.equal(api.readThread().at(-1).text,body)
    assert.match(node('#ai-messages').innerHTML,/客户「初夏」 #1\n备婚时/)
    assert.match(node('#ai-messages').innerHTML,/商家「花舍」 #2\n平时接单/)
    await visit('feedback')
    await visit('assistant')
    const follow=api.sendMessage('刚才给商家回复了什么？')
    const payload=JSON.parse(requests[1].form.get('data'))
    assert.equal(payload.feedbackReceipt,'batch-1')
    assert.doesNotMatch(JSON.stringify(payload),/初夏|花舍|备婚时|平时接单/)
    requests[1].resolve({text:'商家「花舍」 #2\n平时接单、排档期，哪一步最需要我们帮忙？',feedback:true,feedbackReceipt:'batch-1'})
    await follow
    assert.doesNotMatch(api.readThread().at(-1).text,/初夏/)
    api.reset()
    const again=api.sendMessage('刚才给谁回复了什么？')
    assert.equal(JSON.parse(requests[2].form.get('data')).feedbackReceipt,undefined)
    requests[2].resolve({text:'当前对话没有可回看的发送明细。',feedback:true})
    await again
})
test('反馈预览和自动回复状态只作用于本次对话，确认只带草稿编号',async()=>{
    const {api,ctx,node,requests,visit}=slowPage('ADMIN')
    const daily={span:'day',period:'2026-12-15',tasks:[],breakdown:[],incidents:{gaps:[],groups:[]},autoReply:'OFF'}
    ctx.get=async()=>({...daily})
    await visit('assistant')
    assert.match(node('.ai-privacy').textContent,/开启反馈自动回复/)
    const activate=api.sendMessage('开启商家反馈自动回复')
    requests[0].resolve({text:'已开启商家新反馈自动回复。',autoReply:'MERCHANT',feedback:true})
    await activate
    assert.match(node('.ai-privacy').textContent,/商家新反馈自动回复已开启/)
    const draft=api.sendMessage('先拟反馈回复')
    requests[1].resolve({text:'草稿（未发送）\n客户 #8 · 在我的预约查看。',feedbackDraft:'preview-1',feedback:true})
    await draft
    assert.match(node('#ai-input').placeholder,/确认发送/)
    await visit('overview');await visit('assistant')
    const confirm=api.sendMessage('确认发送')
    const payload=JSON.parse(requests[2].form.get('data'))
    assert.equal(payload.feedbackDraft,'preview-1')
    assert.doesNotMatch(JSON.stringify(payload),/在我的预约|客户 #8/)
    requests[2].resolve({text:'已发送 1 条回复。',feedback:true,sent:1})
    await confirm
    assert.doesNotMatch(node('#ai-input').placeholder,/确认发送/)
    api.displayResult({text:'另一份草稿',feedbackDraft:'preview-2'})
    api.reset()
    const fresh=api.sendMessage('确认发送')
    assert.equal(JSON.parse(requests[3].form.get('data')).feedbackDraft,undefined)
    requests[3].resolve({text:'没有可发送的草稿。'})
    await fresh
})
test('管理员跨页拿到原问题的经营报告，运营页未被自动切走',async()=>{
    const {api,ctx,node,requests,visit}=slowPage('ADMIN')
    const daily={span:'day',period:'2026-12-15',tasks:[],breakdown:[],incidents:{gaps:[],groups:[]}}
    ctx.get=async()=>daily
    api.setReport(daily)
    const pending=api.sendMessage('上周的经营情况')
    await visit('overview')
    requests[0].resolve({text:'上周汇总',report:{...daily,span:'week',title:'上一周经营情况'}})
    await pending
    assert.equal(ctx.currentPage,'overview')
    assert.equal(requests[0].url,'/ai/admin/chat')
    await visit('assistant')
    assert.match(node('#ai-board').innerHTML,/上一周经营情况/)
    assert.equal(api.readThread().at(-1).text,'上周汇总')
    assert.equal(node('#ai-send').disabled,false)
})
test('注销、身份变化与普通页面操作仍然隔离，迟到的答复不能覆盖新会话',async()=>{
    for(const change of ['tab','account','role','logout']){
        const {api,ctx,requests,timers,node}=slowPage()
        const pending=api.sendMessage('旧会话')
        if(change==='tab')ctx.tab={tabId:'other'}
        if(change==='account')ctx.currentAccount=ctx.user.account='other'
        if(change==='role')ctx.user.role='ADMIN'
        if(change==='logout')ctx.sessionEnded=true
        else api.navigate(++ctx.routeVersion)
        if(change!=='logout')assert.equal(requests[0].options.signal.aborted,true)
        requests[0].resolve({text:'绝不能回填'})
        await pending
        assert.equal(timers.size,0)
        assert.ok(!api.readThread().some(turn=>turn.text==='绝不能回填'))
        assert.doesNotMatch(node('#ai-messages').innerHTML,/绝不能回填/)
    }
    const {api,requests,visit}=slowPage()
    const pending=api.running(()=>api.query('save'))
    await visit('budget')
    assert.equal(requests[0].options.signal.aborted,true)
    requests[0].resolve({})
    await pending
})
test('图片、试算和日常操作使用对应的等待提示，关闭扫光后仍可计时',async()=>{
    const {api,node,requests,timers,advance}=slowPage()
    const mode=node('#ai-shine-mode')
    assert.equal(mode.value,'on')
    mode.value='off';mode.onchange()
    assert.equal(node('#assistant').dataset.shine,'off')
    for(const [path,data,label] of [['photo',{},'AI 正在识图…'],['chat',{action:'plan'},'正在试算婚礼方案…'],['save',{},'正在处理…']]){
        const pending=path==='save'?api.running(()=>api.query(path,data)):api.ask(path,data)
        assert.equal(node('.ai-thinking-label').textContent,label)
        advance(2000)
        assert.equal(node('.ai-elapsed').textContent,path==='save'?'':'已等待 2 秒')
        requests.at(-1).resolve({})
        await pending
        assert.equal(timers.size,0)
    }
})
test('不同身份只发送本角色路径、预期账号和表单内容',async()=>{
    for(const [role,scope] of [['MERCHANT','seller'],['ADMIN','admin'],['CUSTOMER','customer']]){
        const {api,requests}=page(role)
        await api.query('chat',{message:'杭州 32 人'})
        assert.equal(requests.length,1)
        const {url,form,options}=requests[0]
        assert.equal(url,'/ai/'+scope+'/chat')
        assert.equal(form.get('expectedAccount'),'sample')
        assert.deepEqual(JSON.parse(form.get('data')),{message:'杭州 32 人'})
        assert.equal(options.headers['X-Requested-With'],'XMLHttpRequest')
        assert.deepEqual([...form.keys()].sort(),['data','expectedAccount'])
    }
})
test('页面局部更新继续校验路由与身份，同一对话最多暂存 30 条',()=>{
    const {api,ctx}=page()
    for(let n=0;n<31;n++)api.message('me','消息 '+n)
    assert.equal(api.readThread().length,30)
    assert.equal(api.readThread()[0].text,'消息 1')
    assert.equal(api.valid(1),true)
    ctx.routeVersion++;assert.equal(api.valid(1),false)
    ctx.currentPage='home';ctx.tab={tabId:'tabB'}
    api.navigate(2);assert.equal(api.readThread().length,0)
    ctx.currentPage='assistant';assert.equal(api.valid(2),true)
    ctx.sessionEnded=true;assert.equal(api.valid(2),false)
})
test('商家字段、模型宣传词、聊天与套餐说明都按文本显示',()=>{
    const {api,node}=page('MERCHANT')
    const text='<svg onload="alert(1)">&'
    api.message('answer',text)
    assert.doesNotMatch(node('#ai-messages').innerHTML,/<svg onload/)
    assert.match(node('#ai-messages').innerHTML,/&lt;svg/)
    api.setState({profile:{revision:0,templates:[]},services:[],drafts:[],offers:[],published:[]})
    api.setDraft({image:'data:image/jpeg;base64,AA==',name:text,copy:text,description:text,scope:text,plans:[],warning:text})
    const draft=api.draftView()
    assert.doesNotMatch(draft,/<svg onload/);assert.match(draft,/&lt;svg/)
    const row=api.serviceRow({label:text,title:text,summary:text,name:text,price:3680,discount:300,original:3980,rule:text},0,'match')
    assert.doesNotMatch(row,/<svg onload/);assert.match(row,/3680\.00/);assert.match(row,/300\.00/)
    assert.match(row,/核对并预约/);assert.doesNotMatch(row,/移出方案/)
})
test('授权开关决定是否出现传图直接发布，草稿和活动只取本店回执',()=>{
    const {api}=page('MERCHANT')
    const store={profile:{templates:[{name:'复古单车',automatic:false}]},services:[],drafts:[],offers:[],published:[]}
    api.setState(store)
    assert.doesNotMatch(api.sellerView(),/data-ai="direct"/)
    store.profile.templates[0].automatic=true
    assert.match(api.sellerView(),/data-ai="direct"/)
    assert.match(api.sellerView(),/data-ai="preview"/)
    assert.match(api.sellerView(),/普通预览不会公开/)
})
test('中文日期按日历日跨过闰日，页面引用的本地样图与图标都存在',()=>{
    const {api}=page()
    assert.equal(api.calendarDay(1),'2028-02-29')
    assert.equal(api.calendarDay(2),'2028-03-01')
    const svg=read('assets/icons.svg')
    for(const image of ['jade-car','tea-villa','studio-board','tart','azure'])
        assert.ok(fs.statSync(path.join(front,'images/atelier',image+'.webp')).size>1024)
    for(const [,name] of read('assistant.js').matchAll(/(?:icon\('|button\('[^']+','[^']+',')([a-z0-9-]+)'/g))
        assert.ok(svg.includes('id="'+name+'"'),name)
    assert.match(read('main.html'),/id="assistant-tab"/)
})
function quoteResult(){
    const prefs={budget:60000,reserve:3000,city:'杭州',priorities:['摄影摄像','花艺布置'],economize:['礼服'],omit:[],pinned:{}}
    const cost=(total,no,title)=>({total,subtotal:total,paid:0,due:total,remaining:57000-total,held:0,other:0,items:[
        {id:42,planNo:no,label:'摄影摄像',title,name:'示例影像',price:total,priority:true,why:'含亲友合影',...(no>1?{delta:total-30000,from:'双机纪实'}:{})}],
        highlights:no>1?['增加拍摄时长','多一位摄影师','增加精修','仪式全片']:[],notes:['核实交付'],
        timeline:[{time:'10:00',who:'摄影',text:'第 '+no+' 档流程'}]})
    return {variant:'quality',prefs,text:'已按总预算搭配',plan:{prefs,key:'preview-a',style:'午宴',budget:60000,reserve:3000,
        variants:['essential','quality','complete'],recommended:'quality',warnings:['核实交付','核对档期'],tasks:[],timeline:[],
        essential:cost(30000,1,'双机纪实'),quality:cost(41000,2,'三机记录'),complete:cost(52000,3,'四机记录')}}
}
function choose(f,ai,value=''){
    return f.listeners.click({target:{closest:()=>({dataset:{ai,value}})}})
}
test('整套20万方案即使文字建议失败也显示新报价，原预算和试算余额各自标明',async()=>{
    const f=slowPage(),{api,ctx,node,requests,visit}=f
    ctx.get=async()=>({budget:96000,city:'南京',eventDate:'2029-05-10',spent:1980,unpaid:3200,plans:[],pending:0})
    await visit('assistant')
    const board=()=>node('#ai-board').innerHTML
    assert.equal(api.getPrefs().budget,96000)
    assert.equal(api.getPrefs().style,'')
    assert.equal(api.getPrefs().eventDate,'2029-05-10')
    assert.doesNotMatch(node('#ai-input').placeholder,/茶园|6 万|杭州|32 人/)
    const old=quoteResult();old.plan.guests=32;old.plan.style='茶园午宴'
    api.displayResult(old)
    const pending=api.sendMessage('帮我写出一整套20万的方案')
    assert.equal(node('#ai-prior-quote').hidden,false)
    const current=quoteResult()
    Object.assign(current,{source:'unavailable',online:false,text:'未收到完整回复。'})
    Object.assign(current.prefs,{budget:200000,city:'南京',includeLedger:true})
    Object.assign(current.plan,{key:'twenty',budget:200000,style:'',guests:0})
    Object.assign(current.plan.quality,{other:1980,otherUnpaid:3200,total:46180,remaining:150820})
    requests[0].resolve(current);await pending
    assert.match(board(),/本次试算预算 ¥ 200000.00/)
    assert.match(board(),/我的预算.*96000.00.*已安排 ¥ 5180.00.*剩余 ¥ 90820.00/)
    assert.match(board(),/其他未付支出.*3200.00/)
    assert.match(board(),/人数待定/);assert.doesNotMatch(board(),/茶园午宴/)
    assert.match(node('#ai-messages').innerHTML,/系统提示\s*<small>报价已试算[\s\S]*AI 文字建议未生成/)
    const again=choose(f,'use-profile')
    const payload=JSON.parse(requests[1].form.get('data'))
    assert.equal(requests[1].url,'/ai/customer/plan');assert.equal(payload.prefs.budget,96000)
    assert.equal(payload.prefs.city,'南京');assert.equal(payload.prefs.eventDate,'2029-05-10')
    assert.equal(payload.prefs.includeLedger,true)
    requests[1].resolve(quoteResult());await again
    const failed=api.sendMessage('再做一套');requests[2].reject(new Error('断开连接'));await failed
    assert.doesNotMatch(board(),/ai-variants/);assert.match(board(),/查看上次试算/)
    assert.equal(requests.length,3)
})
test('返回助手会更新个人默认值，保留自定上限，账本变更仅调用本地核价',async()=>{
    const f=page(),{api,node,visit,ctx}=f
    let current={budget:60000,city:'杭州',spent:1000,unpaid:2000,projectRevision:'A',plans:[],pending:0}
    ctx.get=async()=>current
    await visit('assistant')
    await visit('budget');current={...current,budget:70000,projectRevision:'B'}
    await visit('assistant');assert.equal(api.getPrefs().budget,70000)
    const result=quoteResult()
    Object.assign(result.plan,{budget:70000,profileBudget:70000,profileCity:'杭州',projectRevision:'B'})
    result.prefs.budget=70000
    api.displayResult(result)
    const calls=[]
    ctx.http.post=async(url,form)=>{
        assert.equal(url,'/ai/customer/plan')
        const {prefs}=JSON.parse(form.get('data'));calls.push(prefs)
        const next=quoteResult()
        Object.assign(next.plan,{profileBudget:current.budget,profileCity:current.city,projectRevision:current.projectRevision,budget:prefs.budget})
        next.prefs=next.plan.prefs=prefs
        return {data:next}
    }
    await visit('budget');current={...current,budget:128000,unpaid:3000,city:'苏州',projectRevision:'C'}
    await visit('assistant');assert.equal(calls[0].budget,128000);assert.equal(calls[0].city,'苏州')
    assert.match(node('#ai-board').innerHTML,/已安排 ¥ 4000.00.*剩余 ¥ 124000.00/)
    await visit('budget');await visit('assistant');assert.equal(calls.length,1)
    api.getPrefs().budget=200000
    await visit('budget');current={...current,budget:150000,projectRevision:'D'}
    await visit('assistant');assert.equal(calls[1].budget,200000)
    assert.match(node('#ai-board').innerHTML,/本次试算预算 ¥ 200000.00/)
    assert.match(node('#ai-board').innerHTML,/我的预算.*150000.00/)
})
test('预算档位按回执展示，切换更新报价和流程，重新核价保留所选档位',async()=>{
    const f=page(),{api,node,requests}=f
    api.displayResult(quoteResult())
    const board=()=>node('#ai-board').innerHTML
    assert.match(board(),/品质版<em>推荐/)
    assert.match(board(),/重点 · 摄影摄像、花艺布置/)
    assert.match(board(),/从简 · 礼服/)
    assert.match(board(),/比经济版增加 ¥ 11000\.00/)
    assert.match(board(),/其余 1 项变化/)
    assert.equal(board().match(/核实交付/g).length,1)
    assert.equal(api.serviceFor('plan:0').planNo,2)
    await choose(f,'variant','complete')
    assert.match(board(),/第 3 档流程/);assert.match(board(),/套餐价增加 ¥ 22000\.00/)
    assert.match(board(),/四机记录/);assert.equal(api.serviceFor('plan:0').planNo,3)
    await choose(f,'variant','unknown')
    assert.equal(api.serviceFor('plan:0').planNo,3)
    await choose(f,'plan')
    const sent=JSON.parse(requests[0].form.get('data'))
    assert.equal(sent.variant,'complete');assert.equal(sent.prefs.level,'complete');assert.equal(sent.previous,'preview-a')
    assert.equal(sent.action,'plan');assert.equal(requests.length,1)
    assert.equal(requests[0].url,'/ai/customer/plan')
})
test('固定和解除仅向后端提交商家及套餐编号，移除时释放固定和必选条件',async()=>{
    const f=page(),{api,requests}=f
    api.displayResult(quoteResult())
    await choose(f,'pin','plan:0')
    const body=i=>JSON.parse(requests[i].form.get('data'))
    assert.deepEqual(body(0).prefs.pinned,{'摄影摄像':'42:2'})
    assert.equal(body(0).price,undefined)
    await choose(f,'unpin','摄影摄像');assert.deepEqual(body(1).prefs.pinned,{})
    const prev=quoteResult();prev.prefs.pinned={'摄影摄像':'42:2'};prev.prefs.required=['摄影摄像']
    api.displayResult(prev)
    await choose(f,'omit','plan:0')
    assert.deepEqual(body(2).prefs.pinned,{});assert.deepEqual(body(2).prefs.required,[])
    assert.deepEqual(body(2).prefs.omit,['摄影摄像'])
    await choose(f,'restore-items')
    assert.deepEqual(body(3).prefs.omit,[])
})
test('无预算、缺项和合并档位不会显示不存在的版本，并兼容旧两档',async()=>{
    const f=page(),{api,node}=f,r=quoteResult()
    const board=()=>node('#ai-board').innerHTML
    r.plan.variants=['essential'];r.plan.recommended='essential'
    r.plan.budget=0;r.plan.essential.remaining=null
    api.displayResult(r)
    assert.match(board(),/补充总预算/)
    assert.doesNotMatch(board(),/品质版|臻享版|比经济版增加/)
    assert.equal(api.serviceFor('plan:0').planNo,1)
    r.plan.incomplete=true;r.prefs.pinned={'现场花艺':'8:1'}
    api.displayResult(r)
    assert.match(board(),/部分服务待补价/);assert.match(board(),/解除固定 · 现场花艺/)
    const old=quoteResult();delete old.plan.variants;delete old.plan.quality;old.variant='complete'
    api.displayResult(old);assert.match(board(),/基础版/);assert.match(board(),/完整版/)
})
test('跨页返回仍正确展示品质版，升级依据、价格说明和固定项都按文本显示',async()=>{
    const {api,node,requests,visit}=slowPage(),r=quoteResult()
    const unsafe='<img src=x onerror="alert(1)">'
    r.plan.quality.items[0].why=unsafe;r.plan.quality.items[0].from=unsafe
    r.plan.quality.highlights.push(unsafe);r.plan.quality.notes.push(unsafe)
    r.prefs.pinned[unsafe]='5:1'
    const pending=api.sendMessage('预算六万')
    await visit('merchants');requests[0].resolve(r);await pending
    assert.equal(node('#assistant-tab').dataset.aiStatus,'已回复')
    await visit('assistant')
    const html=node('#ai-board').innerHTML
    assert.match(html,/品质版/);assert.match(html,/三机记录/)
    assert.match(html,/&lt;img/);assert.doesNotMatch(html,/<img src=x/)
    assert.equal(api.readThread().length,2);assert.equal(requests.length,1)
})
test('表单保留多项重点和从简，取消勾选后清空旧值',()=>{
    const {api,ctx,node}=page(),r=quoteResult()
    api.displayResult(r)
    assert.match(api.prefForm(),/name="priorities" value="摄影摄像" checked/)
    assert.match(api.prefForm(),/name="economize" value="礼服" checked/)
    const old=node('#assistant').querySelector
    const form={elements:Object.fromEntries(['allDay','car','rings','favorites','includeLedger'].map(k=>[k,{checked:false}]))}
    node('#assistant').querySelector=selector=>selector==='#ai-prefs'?form:old(selector)
    const entries=[['priorities','摄影摄像'],['priorities','仪式主持'],['economize','妆造'],['budget','60000']]
    ctx.FormData=class {
        constructor(f){assert.equal(f,form)}
        [Symbol.iterator](){return entries[Symbol.iterator]()}
        getAll(name){return entries.filter(([key])=>key===name).map(([,v])=>v)}
    }
    api.readPrefs()
    assert.deepEqual([...api.getPrefs().priorities],['摄影摄像','仪式主持'])
    assert.deepEqual([...api.getPrefs().economize],['妆造'])
    entries.splice(0,3);api.readPrefs()
    assert.deepEqual([...api.getPrefs().priorities],[]);assert.deepEqual([...api.getPrefs().economize],[])
})
test('活动减免和单项上限分开显示，解除一项后仍保留其余条件',async()=>{
    const f=page(),r=quoteResult()
    r.prefs.limits={'摄影摄像':10000,'礼服':5000}
    r.plan.quality.discount=300
    f.api.displayResult(r)
    const html=f.node('#ai-board').innerHTML
    assert.match(html,/已计入活动优惠/);assert.match(html,/摄影摄像 · ¥ 10000\.00/)
    assert.match(html,/待选套餐上限/)
    await choose(f,'drop-limit','摄影摄像')
    const sent=JSON.parse(f.requests[0].form.get('data'))
    assert.deepEqual(sent.prefs.limits,{'礼服':5000});assert.equal(sent.prefs.budget,60000)
})
test('取消拍摄最低规格只清除机位、时长和精修条件，保留重点、总预算和单项上限',async()=>{
    const f=page(),r=quoteResult()
    r.prefs.photoNeeds={cameras:3,duration:12,photos:120}
    r.prefs.limits={'摄影摄像':10000,'礼服':5000}
    f.api.displayResult(r)
    const html=f.node('#ai-board').innerHTML
    assert.match(html,/拍摄至少 · 3 机位、12 小时、精修 120 张/)
    assert.match(html,/取消拍摄要求/)
    await choose(f,'drop-photo')
    assert.equal(f.requests.length,1)
    assert.equal(f.requests[0].url,'/ai/customer/plan')
    const {prefs}=JSON.parse(f.requests[0].form.get('data'))
    assert.deepEqual(prefs.photoNeeds,{})
    assert.deepEqual(prefs.limits,{'摄影摄像':10000,'礼服':5000})
    assert.deepEqual(prefs.priorities,['摄影摄像','花艺布置'])
    assert.equal(prefs.budget,60000)
})

