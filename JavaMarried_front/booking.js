// 客户提交自己的预约，管理员审核、登记收款和确认服务完成。
const orderStates = ['','待审核','已确认','已完成','已拒绝','已取消']
let orderState = '', orderPage = 1, orderTimer, orderRequest = 0, orderMerchant = null
let orders = []
let orderCustomer = null

function bookMerchant(m,plan=selectedPlan(m),requestedDate='') {
    if (!isCustomer || !canBook(m)) return
    const date = requestedDate || (currentPage==='merchants' && availableOn>=today() ? availableOn : weddingSlot())
    const withOffers=Suite.enabled()
    let quote=null
    const requestId=crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(18)),b=>b.toString(16).padStart(2,'0')).join('')
    const budgetLimit=currentPage==='merchants' && maxPrice!=='' ? cents(maxPrice) : null
    editForm('预约商家',`
        <div class="full booked-vendor row">
            <img class="thumb" src="${planCover(m,plan)}" alt="">
            <div><strong>${esc(m.name)}</strong>${shopByline(m)}<p>${esc(m.category)} · <span id="booking-price"></span>${plan?.sample?' · 示例商家':''}</p></div>
        </div>
        ${plan ? `<label class="field full">服务方案<select name="planNo">${planOptions(m,plan)}</select></label>
        <div class="full booking-includes" aria-live="polite">
            <strong></strong><p></p><small hidden></small>
            ${m.notes?`<details><summary>商家说明</summary><p>${esc(m.planNotice ?? m.notes)}</p></details>`:''}
        </div>`:''}
        <label class="field full">服务日期<input type="date" required name="eventDate" min="${today()}" max="9999-12-31" value="${date}" aria-describedby="slot-note"></label>
        <div id="slot-note" class="full" role="status" hidden></div>
        <label class="field">联系人<input name="contactName" required maxlength="40" placeholder="请输入联系人姓名" value="${esc(user.displayName)}"></label>
        <label class="field">联系电话<input type="tel" name="phone" required maxlength="25" placeholder="方便确认预约" value="${esc(user.phone)}"></label>
        <label class="field full">预约需求<textarea name="notes" maxlength="400" placeholder="婚礼场地、人数、时间或其他需求（选填）"></textarea></label>
        <p class="small muted full">${user.account === '体验账号' ? '体验账号多人共享，请使用虚构的联系人和电话。' : ''}${withOffers?'入驻商家接单时可查看预约需求，请勿在备注中填写私人信息。订单按店铺类型进入商家接单或平台审核':'提交后由平台审核'}，订单会保留本次报价${plan?'和方案内容':''}。不会自动扣款或写入个人预算。</p>`,
        '提交预约',async data => {
            const details=plan ? {planNo:plan.planNo,planRevision:plan.revision} : {}
            if (!quote || quote.day!==data.eventDate || quote.planNo!==(plan?.planNo||0)) throw new Error('请重新核对活动价和档期')
            const offerFields=Suite.hasAssistant()?{promotionId:quote.promotionId||'',requestId}:{}
            if(withOffers)offerFields.campaignId=quote.campaignId
            const result = await post('/booking/add',{...data,...details,...offerFields,merchantId:m.id,price:quote.payable})
            openOrders()
            return '预约 ' + orderNo(result.id) + ' 已提交，等待审核'
        })
    const editor = $('#editor')
    const dateInput = editor.elements.eventDate
    const note = $('#slot-note')
    const submit = editor.querySelector('[type="submit"]')
    let request = 0
    function showQuote() {
        $('#booking-price').textContent='¥ '+money(plan?.price ?? m.price)
        if (!plan) return
        $('.booking-includes strong').textContent=plan.summary
        $('.booking-includes p').textContent=plan.details
        const tip=$('.booking-includes small')
        const gap=budgetLimit===null?0:cents(plan.price)-budgetLimit
        tip.hidden=gap<=0
        tip.textContent=gap>0?'此方案超出筛选上限 '+yuan(gap):''
    }
    // 切换套餐不重建表单，保留刚输入的日期、联系人和需求。
    if (plan) editor.elements.planNo.onchange=event=>{
        plan=rememberPlan(m,event.target.value)
        updatePlanPhoto(editor.querySelector('.booked-vendor img'),m,plan)
        showQuote()
        checkSlot()
    }
    // 输入期间只展示最新一次查询结果。提交和审核时，服务端仍会在事务内锁定并重查。
    async function checkSlot() {
        const seq = ++request
        quote=null
        showQuote()
        const day=dateInput.value
        note.hidden = !dateInput.validity.valid
        submit.disabled=true
        if (note.hidden) return
        note.className='full muted'
        note.textContent='正在核对档期…'
        submit.disabled=true
        try {
            const [data,rate] = await Promise.all([
                get('/merchant/getAll',{page:1,availableOn:day,keyword:'#'+m.id}),
                Suite.quote(m,plan,day)
            ])
            if (!editor.isConnected || seq!==request || !dialog.open) return
            const merchant = data.items?.find(shop=>shop.id===m.id)
            const offer=plan && merchant && plansFor(merchant).find(p=>p.planNo===plan.planNo)
            const changed=merchant && (plan ? !offer || offer.revision!==plan.revision || cents(offer.price)!==cents(plan.price)
                : plansFor(merchant).length>0 || cents(merchant.price)!==cents(m.price))
            note.className = 'full ' + (merchant && !changed?'slot-available':'slot-unavailable')
            note.textContent = !merchant?'当天已被预订、已申请或商家已暂停预约。请换一天，或在「我的预约」查看。':
                changed?'方案或报价已更新，请重新打开商家详情核对。':'该日期可提交申请，档期以审核结果为准。'
            if (merchant && !changed) {
                if(!Number.isFinite(Number(rate.payable))||Number(rate.payable)<=0)throw new Error('无法确认报价')
                quote={...rate,day,planNo:plan?.planNo||0}
                if (rate.discount>0) {
                    $('#booking-price').textContent='¥ '+money(rate.payable)+' · 原价 ¥ '+money(rate.original)
                    note.textContent=rate.title+' · 已减 ¥ '+money(rate.discount)+(withOffers?'，已选取当日最大优惠。':'。')+(rate.rule||'')
                }
            }
            submit.disabled=!merchant || changed
        } catch {
            if (!editor.isConnected || seq!==request) return
            note.textContent='暂时无法核对价格或档期，请重新选择日期后再试。'
            submit.disabled=true
        }
    }
    dateInput.oninput=checkSlot
    showQuote()
    checkSlot()
}
function resetOrderSearch() {
    orderPage = 1
    orderState = ''
    orderMerchant = null
    orderCustomer = null
    $('#order-query').value = $('#order-date').value = ''
}
function openOrders(status = '', merchant = null, customer = null) {
    resetOrderSearch()
    orderState = status
    orderMerchant = merchant
    orderCustomer = customer
    if (location.hash === '#bookings') refreshOrders()
    else location.hash = 'bookings'
}
function orderNo(id) {
    return '#' + String(id).padStart(4,'0')
}
function timeText(value) {
    return String(value || '').replace('T',' ').slice(0,16)
}
// 预约列表与经营概览使用同一套状态判断，入口始终先展示原订单供管理员核对。
function nextOrderStep(status, date, due) {
    if (status==='待审核') return date<today()?'处理过期预约':'审核档期'
    if (status==='已确认') {
        if (due>0) return '登记收款'
        if (date<=today()) return '完成订单'
    }
    return '查看详情'
}
function orderRow(order) {
    const due = cents(order.price) - cents(order.received)
    const active = order.status === '已确认'
    const paid = active || order.status === '已完成'
    const subtitle = isAdmin ? order.contactName + ' · ' + order.phone : order.category
    const expired=order.status==='待审核' && order.eventDate<today()
    const progress=expired?'服务日期已过':order.stepCode==='SELLER'?'待商家接单':order.stepCode==='CUSTOMER'?'待客户确认报价':'待平台审核'
    const primary = expired ? (isAdmin?'处理过期预约':'查看详情') :
        order.status==='待审核' && order.stepCode==='CUSTOMER' ? (isAdmin?'等待客户':'确认报价') :
        order.status==='待审核' && order.stepCode==='SELLER' ? '等待接单' :
        isAdmin ? nextOrderStep(order.status,order.eventDate,due) : '查看详情'
    return `<article class="panel order-row" data-id="${order.id}">
        <div class="date-tile">
            <span>${order.eventDate.slice(0,4)} 年</span><strong>${order.eventDate.slice(5).replace('-',' / ')}</strong>
        </div>
        <div class="order-name">
            <small>预约 ${orderNo(order.id)} · ${esc(subtitle)}</small>
            <h3>${esc(order.merchantName)}</h3>
            <p class="muted small">${order.planTitle?esc(order.planTitle)+' · ':''}${timeText(order.createdAt)} 提交</p>
        </div>
        <div class="order-amount"><small>${order.status==='待审核'&&order.proposedPrice!=null?'商家报价':'订单金额'}</small><strong>¥ ${money(order.status==='待审核'?order.proposedPrice??order.price:order.price)}</strong></div>
        <div class="order-progress">
            <div>${label(order.status)}</div>
            <span class="small muted">${paid ? (due ? (isAdmin ? '待收 ' : '待付 ') + yuan(due) : '已结清') :
                order.status === '待审核' ? progress : '预约已结束'}</span>
        </div>
        <button class="btn ${isAdmin && order.status==='待审核' ? 'primary' : ''}" data-action="details">${primary}${icon('chevron-right',15)}</button>
    </article>`
}
function firstAppointment() {
    const steps = isAdmin ? [
        ['开放预约','将可接单的商家设为「已合作」。'],
        ['核对档期','收到预约后，确认服务日期或说明拒绝原因。'],
        ['登记与结单','记录实际收款，服务完成且结清后再结单。']
    ] : [
        ['选定商家','对比报价、服务内容和地址，选择已合作的商家。'],
        ['提交预约',Suite.enabled()?'填写日期和联系方式。入驻商家接单后，请在审核通过后确认报价。':'填写服务日期和联系方式，等待平台审核。'],
        ['跟进进度','在这里查看审核结果、订单金额和每笔收款记录。']
    ]
    return `<section class="panel first-appointment">
        <div class="booking-guide">
            <img class="guide-ornament" src="assets/fleur.svg" alt="">
            <h2>${isAdmin?'还没有收到预约':'从第一笔预约开始'}</h2>
            <ol>${steps.map(([title,help],i)=>`<li><span>0${i+1}</span><div><strong>${title}</strong><p>${help}</p></div></li>`).join('')}</ol>
            <button class="btn primary" data-action="vendors">${isAdmin?'管理商家':'浏览可预约商家'}${icon('arrow-right',16)}</button>
        </div>
        <div class="booking-still" aria-hidden="true"></div>
    </section>`
}
async function loadOrders() {
    const request = ++orderRequest
    const route = routeVersion
    const query = {page:orderPage,status:orderState,keyword:$('#order-query').value.trim(),
        eventDate:$('#order-date').value,merchantId:orderMerchant?.id,customerId:orderCustomer?.id}
    const data = await get('/booking/getAll',query)
    if (request !== orderRequest || route !== routeVersion) return
    orderPage = data.page
    orders = data.items
    $('#booking-count').textContent = data.total + ' 笔'
    $('#order-tabs').innerHTML = orderStates.map(status=>
        `<button aria-pressed="${orderState === status}" data-state="${status}">${status || '全部'}</button>`).join('')
    const source = orderMerchant || orderCustomer
    $('#order-related').hidden = !source
    $('#order-related').innerHTML = source ? `<button class="filter-tag" title="取消关联筛选">${icon(orderMerchant?'store':'user-round',15)}${esc(orderMerchant?.name || orderCustomer?.account)}${icon('x',14)}</button>` : ''
    const filtered = orderState || query.keyword || query.eventDate || source
    $('#clear-orders').disabled = !filtered
    const empty = !filtered && !orders.length
    $('.order-filters').hidden = empty
    $('#go-shop').hidden = isAdmin || empty
    const blank = filtered ? emptyState('search','没有匹配的预约','可以更换状态、服务日期或关键词。','reset','清空筛选') :
        empty ? firstAppointment() : ''
    $('#order-rows').innerHTML = orders.length ? orders.map(orderRow).join('') : blank
    drawPager($('#order-pager'),data.page,data.total,data.pageSize,'笔',n => {
        orderPage = n
        refreshOrders()
        window.scrollTo(0,0)
    })
}
async function refreshOrders() {
    clearTimeout(orderTimer)
    try { await loadOrders() }
    catch (error) {
        $('#order-pager').hidden = true
        $('#order-rows').innerHTML = emptyState('circle-alert','无法读取预约',esc(error.message),'retry','重新加载')
    }
}
function filterOrders() {
    orderPage = 1
    refreshOrders()
}
$('#order-tabs').onclick = event => {
    const btn = event.target.closest('button')
    if (!btn) return
    orderState = btn.dataset.state
    filterOrders()
}
$('#order-related').onclick = () => {
    orderMerchant = null
    orderCustomer = null
    filterOrders()
}
$('#order-query').oninput = () => {
    clearTimeout(orderTimer)
    orderTimer = setTimeout(filterOrders,220)
}
$('#order-date').onchange = filterOrders
$('#clear-orders').onclick = () => openOrders()
$('#refresh-orders').onclick = refreshOrders
$('#go-shop').onclick = event => {
    event.preventDefault()
    availableCatalog()
}

function orderButton(action,text,primary = false) {
    return `<button data-order-action="${action}" class="btn ${primary ? 'primary' : ''}">${text}</button>`
}
function orderActions(order) {
    const unpaid = cents(order.price) - cents(order.received)
    const pending = order.status === '待审核'
    const confirmed = order.status === '已确认'
    if (!isAdmin) {
        if ((pending || confirmed) && !cents(order.received)) return orderButton('cancel','取消预约')+
            (pending && order.stepCode==='CUSTOMER' && order.eventDate>=today()?orderButton('accept','确认报价',true):'')
        if (Suite.enabled() && PageMenu.allowed('reviews') && order.status==='已完成' && order.merchantId) return orderButton(order.reviewed?'reviews':'review',order.reviewed?'查看评价':'评价服务',true)
        return ''
    }
    if (pending) {
        const approve = order.eventDate >= today() && (!order.stepCode || order.stepCode==='ADMIN') ? orderButton('approve','确认预约',true) : ''
        return orderButton('decline','拒绝预约') + approve
    }
    if (!confirmed) return ''
    const cancel = cents(order.received) ? '' : orderButton('cancel','取消预约')
    if (unpaid) return cancel + orderButton('receive','登记收款',true)
    return cancel + (order.eventDate <= today() ? orderButton('finish','完成订单',true) : '')
}

async function viewOrder(id) {
    const route = routeVersion
    const data = await get('/booking/getById',{id})
    if (route !== routeVersion || dialog.open) return
    const {order:o,payments} = data
    const due = cents(o.price) - cents(o.received)
    const active = o.status === '已确认'
    const ending = ['已拒绝','已取消'].includes(o.status)
    const lastStatus = ending ? o.status : '已完成'
    const hint = o.status==='待审核' && o.eventDate<today()?'服务日期已过，请取消此预约后重新选日期。':
        o.status==='待审核' && o.stepCode==='SELLER'?'商家正在核对档期。接单后将送交平台审核。':
        o.status==='待审核' && o.stepCode==='CUSTOMER'?'平台已审核并预留档期，等待客户确认最终报价。':
        o.status === '待审核' ? (o.eventDate < today() ? '预约日期已过，无法再确认此档期。' : isAdmin ? '请核实服务日期及报价。通过后占用当日一个名额，入驻商家的报价须由客户确认。' : '正在等待管理员确认档期。')
        : active && !due && o.eventDate > today() ? '已结清，服务日期到达后可完成订单。'
        : active && !isAdmin && o.received > 0 ? '已有收款记录，如需变更请联系管理员。' : ''
    const info = [['服务日期',o.eventDate],['联系人',o.contactName],['联系电话',o.phone],['预约需求',o.notes || '无']]
    if (isAdmin) info.unshift(['客户账号',o.account])
    if (o.discount>0) info.push(['活动优惠',(o.offerTitle||'套餐限时立减')+' · 原价 ¥ '+money(o.listPrice??o.originalPrice)+'，立减 ¥ '+money(o.discount)+'。'+(o.ruleText||'')])
    if (o.proposedPrice!=null) info.push(['商家报价','¥ '+money(o.proposedPrice)+'（下单价 ¥ '+money((cents(o.listPrice)-cents(o.discount))/100)+'）'])
    if (o.sellerNote) info.push(['接单说明',o.sellerNote])
    if (o.reply) info.push(['处理说明',o.reply])
    const steps = ending ? ['已提交',lastStatus] : ['已提交','已确认','已结清',lastStatus]
    const stage = ending ? 1 : o.status === '已完成' ? 3 : active ? (due ? 1 : 2) : 0
    const buttons = orderActions(o)
    openDialog('预约详情 · ' + orderNo(o.id), `<div class="order-detail">
        <div class="between"><h2>${esc(o.merchantName)}</h2>${label(o.status)}</div>
        <p class="muted small">${esc(o.category)} · ${timeText(o.createdAt)} 提交</p>
        <ol class="steps">${steps.map((name,i)=>`<li class="${i<=stage ? 'done' : ''}">${icon(i<=stage?'circle-check':'clock',16)}${name}</li>`).join('')}</ol>
        <div class="vendor-money"><div class="vendor-values ${o.price>=1000000?'large-values':''}">
            <div>${o.status==='待审核'&&o.proposedPrice!=null?'商家报价':'订单金额'}<strong>¥ ${money(o.status==='待审核'?o.proposedPrice??o.price:o.price)}</strong></div>
            <div>${isAdmin?'已收':'已付'}金额<strong>¥ ${money(o.received)}</strong></div>
            <div>${isAdmin?'待收':'待付'}金额<strong>${ending || o.status==='待审核' ? '—' : yuan(due)}</strong></div>
        </div></div>
        ${o.planTitle?`<section class="order-offer"><h3>${esc(o.planTitle)}</h3>
            <strong>${esc(o.planSummary)}</strong><p>${esc(o.planDetails)}</p>
            ${o.planNotice?`<p class="muted">商家说明 · ${esc(o.planNotice)}</p>`:''}
        </section>`:''}
        ${isCustomer && Suite.enabled()?`<div class="suite-actions">
            ${o.merchantId&&user.communication?`<button type="button" class="link suite-order-share" id="order-chat">${icon('wedding-letter',15)} 联系商家</button>`:''}
            <button type="button" class="link suite-order-share" id="order-share">共享到我们的婚礼</button></div>`:''}
        <dl>${info.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        ${payments.length ? `<h3>收款记录</h3>${payments.map(p=>`<div class="receipt-line"><span>${p.paidOn}</span>
            <span>${esc(p.notes || '已登记')}</span><strong>¥ ${money(p.amount)}</strong></div>`).join('')}` : ''}
        ${hint ? `<p class="muted small order-hint">${hint}</p>` : ''}
        </div><div class="form-actions">${buttons || '<button class="btn" data-action="close">关闭</button>'}</div>`,'booking-detail')
    if ($('#order-chat')) $('#order-chat').onclick=()=>Suite.guard(()=>Communication.order(o))
    if ($('#order-share')) $('#order-share').onclick=()=>Suite.guard(()=>Suite.roomAction('booking',{id:o.id},'共享这笔预约'))
    dialog.querySelectorAll('[data-order-action]').forEach(btn => {
        btn.onclick = () => {
            const action=btn.dataset.orderAction
            if (action==='receive') return receivePayment(o)
            if (action==='reviews') {dialog.close();location.hash='reviews';return}
            if (action==='review') return MarketUI.review(o)
            if (action==='accept') return Suite.ask('确认最终报价',o.merchantName+' · '+o.eventDate+' · ¥ '+money(o.proposedPrice)+'。确认后将按此金额登记收款，不会自动扣款。','确认报价',async()=>{
                await post('/market/confirm',{id:o.id,version:o.versionNo});await refreshOrderContext();return '订单已确认'
            })
            changeOrder(o,action)
        }
    })
}
function changeOrder(o,action) {
    const title = {approve:'确认预约',decline:'拒绝预约',cancel:'取消预约',finish:'完成订单'}[action]
    const required = action === 'decline' || action === 'cancel'
    const description = {approve:o.proposedPrice!=null?'预留档期后，需客户确认商家报价 ¥ '+money(o.proposedPrice)+'。':'确认后，将为这笔预约保留该商家当天的档期。',decline:'客户可查看拒绝原因，并重新选择档期。',
        cancel:'取消后无法恢复，可以重新提交预约。',finish:'请确认服务已经完成且款项已结清。'}[action]
    editForm(title,`<div><b>${esc(o.merchantName)}${o.planTitle?' · '+esc(o.planTitle):''}</b><p class="small muted">${orderNo(o.id)} · ${o.eventDate} · ¥ ${money(o.price)}</p></div>
        <p>${description}</p>
        ${isAdmin ? `<label class="field">${required ? '处理原因' : '处理说明（选填）'}<textarea name="reply" maxlength="400" ${required?'required':''} placeholder="客户可以看到这段说明"></textarea></label>` : ''}`,
        '确认' + (action === 'approve' ? '档期' : action === 'finish' ? '完成' : action === 'cancel' ? '取消预约' : '拒绝'),async data => {
            const fields = {id:o.id,version:o.versionNo}
            if (isAdmin) await post('/admin/review',{...fields,action,reply:data.reply})
            else await post('/booking/cancel',fields)
            await refreshOrderContext()
            return {approve:o.proposedPrice!=null?'平台已通过，等待客户确认报价':'预约已确认',decline:'预约已拒绝',cancel:'预约已取消',finish:'订单已完成'}[action]
        },'compact')
}
function receivePayment(o) {
    const due = cents(o.price) - cents(o.received)
    editForm('登记收款',`<div><b>${esc(o.merchantName)}${o.planTitle?' · '+esc(o.planTitle):''}</b><p class="muted">${orderNo(o.id)} · 待收 ${yuan(due)}</p></div>
        <label class="field">本次实收（元）<input type="number" name="amount" step="0.01" min="0.01" max="${due/100}" required inputmode="decimal" placeholder="可分次登记定金与尾款"></label>
        <label class="field">实际收款日期<input type="date" name="paidOn" min="${String(o.createdAt).slice(0,10)}" max="${today()}" required value="${today()}"></label>
        <label class="field">备注（选填）<input name="notes" maxlength="160" placeholder="如场地定金"></label>
        <p class="small muted">请核对实收金额。登记后将计入营业额，客户可以查看收款记录，不会发起扣款。</p>`,
        '确认登记',async data => {
            await post('/admin/receive',{...data,bookingId:o.id,version:o.versionNo})
            await refreshOrderContext()
            return '收款已登记'
        },'compact')
}
async function refreshOrderContext() {
    // 写入已经成功。若刷新失败，应提醒刷新页面，避免再次提交付款。
    try {
        if (currentPage === 'overview') await loadOverview()
        else if (currentPage === 'assistant') await WeddingAssistant.open(routeVersion)
        else if (['home','planner'].includes(currentPage)) await loadPlanner(currentPage, true)
        else await refreshOrders()
    } catch {
        $('#'+currentPage).hidden = true
        $('#loading').hidden = false
        $('#loading').innerHTML = '操作已保存，页面数据未能同步。<button class="btn" id="retry">重新加载</button>'
        $('#retry').onclick = showPage
    }
}
$('#order-rows').onclick = async event => {
    const btn = event.target.closest('[data-action]')
    if (!btn) return
    const action = btn.dataset.action
    if (action === 'reset') return openOrders()
    if (action === 'retry') return refreshOrders()
    if (action === 'vendors') return isAdmin?openCatalog():availableCatalog()
    btn.disabled = true
    try { await viewOrder(Number(btn.closest('[data-id]').dataset.id)) }
    catch (error) { toast(error.message,true) }
    finally { btn.disabled = false }
}
