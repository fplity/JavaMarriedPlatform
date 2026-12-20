// 日程只汇总原始记录。待办可勾选，付款需确认实际日期，预约只从订单操作。
let planTasks = [], planOrders = [], planItems = []
let planDay = '', planMonth = today().slice(0,7), planProgress = 'open', planPage = 1
let planRequest = 0, moneyHidden = false
let privacyOwner = ''
const privacyKey = () => 'JavaMarried-hide-money-' + currentAccount
let agendaArrival = '', renderedDay = ''
const planBusy = new Set()
const planType = {task:'个人待办',bill:'付款计划',order:'商家预约',wedding:'婚礼当天'}
const dateInChinese = (day, fields) => new Intl.DateTimeFormat('zh-CN', fields).format(new Date(day+'T12:00:00'))
const readableDate = day => dateInChinese(day,{year:'numeric',month:'long',day:'numeric'})
const shortDate = day => dateInChinese(day,{month:'long',day:'numeric'})
const weekday = day => dateInChinese(day,{weekday:'long'})
const dayGap = (day, from = today()) => (Date.parse(day) - Date.parse(from)) / 86400000
function dateMark(day) {
    const delta = dayGap(day)
    if (delta === 0) return '今天'
    if (delta === 1) return '明天'
    if (delta === 2) return '后天'
    return (day.slice(0,4) === today().slice(0,4) ? '' : day.slice(0,4) + ' 年 ') + shortDate(day)
}

async function loadPlanner(route, keep = false) {
    const request = ++planRequest
    const version = routeVersion
    if (privacyOwner !== currentAccount) {
        privacyOwner = currentAccount
        moneyHidden = false
        try { moneyHidden = sessionStorage.getItem(privacyKey()) === 'yes' } catch {}
    }
    if (!keep) {
        planDay = route === 'planner' ? agendaArrival : ''
        agendaArrival = ''
        planMonth = (planDay || today()).slice(0,7)
        planProgress = planDay ? 'all' : 'open'
        planPage = 1
        $('#agenda-type').value = ''
    }
    const data = await get('/planner/getAll')
    if (request !== planRequest || version !== routeVersion) return
    planTasks = data.tasks
    planOrders = data.bookings
    expenses = data.expenses
    user.budget = data.budget
    renderPlanner()
    if (route === 'home') loadCuration(version)
}

function collectEvents() {
    const events = [
        ...planTasks.map(task => ({type:'task', id:task.id, day:task.dueDate, title:task.title, done:task.done, notes:task.notes})),
        ...expenses.map(bill => ({type:'bill', id:bill.id, day:bill.payDate, title:bill.title, done:bill.status==='已支付',
            amount:cents(bill.amount), status:bill.status, vendor:bill.merchantName})),
        ...planOrders.map(order => ({type:'order', id:order.id, day:order.daykey, title:order.title, done:order.status==='已完成', status:order.status}))
    ]
    if (user.weddingDate) events.push({type:'wedding', id:0, day:user.weddingDate, title:'我们的婚礼', done:user.weddingDate < today()})
    return events.sort((a,b) => a.day.localeCompare(b.day) || Number(a.done)-Number(b.done) || b.id-a.id)
}

function renderPlanner() {
    planItems = collectEvents()
    const date = today()
    renderedDay = date
    for (const target of $$('.today-label')) {
        target.dateTime = date
        target.textContent = readableDate(date) + '  ' + weekday(date)
    }
    if (currentPage === 'home') {
        renderCountdown()
        renderHomeBudget()
        renderUpcoming()
        renderMonth($('#home-calendar'))
        const n = reminders().length
        $('#reminders').classList.toggle('has-news', n > 0)
        $('#reminders').title = n ? '近期有 ' + n + ' 项提醒' : '近期提醒'
    }
    if (currentPage === 'planner') {
        renderAgenda()
        renderMonth($('#planner-calendar'))
        renderTaskOverview()
    }
}

// 未设置婚期、婚礼当天和纪念日都保留清晰的编辑入口。
function renderCountdown() {
    const when = user.weddingDate
    const days = when ? dayGap(when) : 0
    const date = when ? readableDate(when)+'  '+ weekday(when) : '设置婚期'
    const city = user.city ? `<span class="wedding-city">${icon('map-pin',14)}${esc(user.city)}</span>` : ''
    const message = !when ? '定下我们的婚期' : !days ? '今天，我们结婚了' :
        `${days>0?'距离婚礼还有':'婚礼至今已过'}<strong class="${Math.abs(days)>999?'long-date':''}">${money(Math.abs(days))}</strong>天`
    $('#countdown').innerHTML = `
        <div class="ribbon-script" lang="en">Our Wedding</div>
        <h2 class="count-line ${!days?'count-title':''}">${message}</h2>
        <div class="day-details row">
            <button class="wedding-date row ${when?'':'choose-date'}" data-plan="profile" aria-label="${when?'修改婚期':'设置婚期'}">
                ${icon('calendar-days',16)}<span>${date}</span>${icon(when?'pencil':'chevron-right',14)}
            </button>${when ? city : ''}
        </div>`
}

function renderHomeBudget() {
    const budget = cents(user.budget)
    const paid = sum(expenses.filter(b => b.status==='已支付'))
    const arranged = sum(expenses)
    const remaining = budget - arranged
    const percent = budget ? arranged*100/budget : 0
    const display = moneyHidden ? '•••' : !budget ? '未设置' : percent>999 ? '999%+' : esc(share(percent))
    const painted = Math.min(100,percent)
    const amount = value => moneyHidden ? '••••' : ringAmount(value)
    const line = (name, val, hint, kind) => `<button class="finance-line ${kind}" data-plan="${hint}" ${!moneyHidden && val != null?`title="${yuan(val)}"`:''}>
        <span>${name}</span><b>${val == null?'—':amount(val)}</b></button>`
    $('#home-finance').innerHTML = `<div class="between block-head"><div class="row">
        <h2>预算概览</h2><button class="icon-btn eye-toggle" data-plan="money" aria-label="${moneyHidden?'显示':'隐藏'}工作台金额" title="${moneyHidden?'显示':'隐藏'}工作台金额">
        ${icon(moneyHidden?'eye-off':'eye',16)}</button></div>
        <button class="more-link" data-plan="budget">查看明细 ${icon('chevron-right',15)}</button></div>
        <div class="finance-figure">
            <button class="use-ring" data-plan="limit" title="${budget?'修改预算':'设置预算'}" aria-label="${budget?'修改预算':'设置预算'}">
                <svg viewBox="0 0 124 124" aria-hidden="true">
                    <circle cx="62" cy="62" r="52" class="base-circle" />
                    <circle cx="62" cy="62" r="52" class="ink-circle" pathLength="100" stroke-dasharray="${painted} ${100-painted}" transform="rotate(-90 62 62)" ${!painted||moneyHidden?'style="display:none"':''}/>
                </svg>
            <span><b class="${budget?'':'need-limit'}">${display}</b><small>${!budget?'点击设置':!moneyHidden && remaining<0?'已超支':'已安排'}</small></span>
            </button>
            <div class="finance-key">
                ${line('总预算',budget || null,'limit','total')}
                ${line('已支付',paid,'paid','paid')}
                ${line('未支付',arranged-paid,'unpaid','unpaid')}
                ${line(budget && remaining<0?'超出预算':'剩余预算',budget ? Math.abs(remaining) : null,'budget',budget && remaining<0?'excess':'remaining')}
            </div>
        </div>`
}

function renderMonth(container) {
    const [y,m] = planMonth.split('-').map(Number)
    const start = new Date(y,m-1,1,12)
    const offset = (start.getDay()+6)%7
    const days = new Date(y,m,0).getDate()
    const slots = Math.max(35, Math.ceil((days+offset)/7)*7)
    const marks = new Map()
    for (const event of planItems) {
        if (!marks.has(event.day)) marks.set(event.day, new Set())
        marks.get(event.day).add(event.done?'done':event.type)
    }
    const cells = []
    const activeDay = planDay.startsWith(planMonth) ? planDay : today().startsWith(planMonth) ? today() : planMonth + '-01'
    const visibleTypes = new Set()
    for (let i=0;i<slots;i++) {
        const date = new Date(y,m-1,i-offset+1,12)
        const day = [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-')
        if (date.getFullYear()<1000 || date.getFullYear()>9999) { cells.push('<span></span>'); continue }
        const selected = day===planDay, current = day===today()
        const kinds = [...(marks.get(day) || [])].sort((a,b)=>Number(a==='done')-Number(b==='done'))
        kinds.forEach(k=>visibleTypes.add(k))
        const names = kinds.map(type=>planType[type] || '已完成').join('、')
        const extra = date.getMonth()!==m-1
        cells.push(`<button data-day="${day}" class="month-day${extra?' extra-day':''}${current?' is-today':''}${day===user.weddingDate?' big-day':''}"
            tabindex="${day===activeDay?0:-1}" aria-label="${readableDate(day)}${current?'，今天':''}${names?'，'+names:''}" ${current?'aria-current="date"':''} aria-pressed="${selected}">
            <span>${date.getDate()}</span><i>${kinds.slice(0,3).map(k=>`<b class="pin ${k}"></b>`).join('')}</i></button>`)
    }
    container.innerHTML = `<div class="between month-head">
        <h2 aria-live="polite">${y} 年 ${m} 月</h2>
        <div class="row">
            <button class="to-today" data-plan="today">今天</button>
            <button class="icon-btn" aria-label="上个月" data-month="-1" ${planMonth==='1000-01'?'disabled':''}>${icon('chevron-left',16)}</button>
            <button class="icon-btn" aria-label="下个月" data-month="1" ${planMonth==='9999-12'?'disabled':''}>${icon('chevron-right',16)}</button>
        </div></div>
        <div class="week-labels">${[...'一二三四五六日'].map(c=>`<span>${c}</span>`).join('')}</div>
        <div class="month-days" role="group" aria-label="选择日期，方向键移动，翻页键切换月份">${cells.join('')}</div>
        <div class="month-key"><span><i class="pin task"></i>待办</span><span><i class="pin bill"></i>付款</span><span><i class="pin order"></i>预约</span>
            ${visibleTypes.has('wedding')?'<span><i class="pin wedding"></i>婚期</span>':''}
            ${visibleTypes.has('done')?'<span><i class="pin done"></i>已完成</span>':''}</div>`
}

// 月历只占用一个 Tab 停靠点，方向键可连续跨月，按回车再实际筛选。
function moveCalendarFocus(event) {
    const button = event.target.closest('[data-day]')
    if (!button || event.ctrlKey || event.metaKey || event.altKey) return
    const date = new Date(button.dataset.day + 'T12:00:00Z')
    const col = (date.getUTCDay()+6)%7
    const step = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7,Home:-col,End:6-col}
    const key = event.key
    if (key === 'PageUp' || key === 'PageDown') {
        const n = date.getUTCDate()
        date.setUTCMonth(date.getUTCMonth()+(key==='PageUp'?-1:1),1)
        const last = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate()
        date.setUTCDate(Math.min(n,last))
    } else if (Object.hasOwn(step,key)) date.setUTCDate(date.getUTCDate()+step[key])
    else return
    event.preventDefault()
    if (date.getUTCFullYear()<1000 || date.getUTCFullYear()>9999) return
    const next = date.toISOString().slice(0,10)
    const root = button.closest('.month-card')
    if (!next.startsWith(planMonth)) {
        planMonth=next.slice(0,7)
        renderMonth(root)
    }
    root.querySelector('[data-day][tabindex="0"]').tabIndex=-1
    const target = root.querySelector(`[data-day="${next}"]`)
    target.tabIndex=0
    target.focus()
}
for (const calendar of $$('.month-card')) calendar.onkeydown=moveCalendarFocus

function eventRow(event, full = false) {
    const {type,id,day,title,done} = event
    const isLate = !done && day<today()
    const flag = type==='task' ? '待办' : type==='order' ? '预约' : type==='bill' ? '付款' : '婚期'
    const symbol = {bill:'wallet',order:'book-heart',wedding:'ring-pair'}[type]
    const head = type==='task' ?
        `<button class="task-check" role="checkbox" aria-checked="${done}" aria-label="${done?'恢复':'完成'}待办「${esc(title)}」" data-check="${id}" ${planBusy.has(id)?'disabled':''}><span>${done?icon('check',14):''}</span></button>` :
        `<span class="event-icon">${icon(symbol,18)}</span>`
    const info = type==='order'?event.status:
        type==='bill'?(moneyHidden && currentPage==='home'?'••••':ringAmount(event.amount)):type==='wedding'?weekday(day):''
    const detail = full ? (event.notes || event.vendor || (type==='order'?orderNo(id):'')) : ''
    const time = isLate ? (type==='order'?'服务日已过':'逾期 '+Math.abs(dayGap(day))+' 天') : dateMark(day)
    return `<div class="event-row ${type} ${done?'finished':''}" data-kind="${type}" data-key="${id}">
        ${head}
        <button class="event-open" data-event="open" title="${esc(title)} · ${readableDate(day)}">
            <span class="event-title"><b>${esc(title)}</b>${detail?`<small>${esc(detail)}</small>`:''}</span>
            ${info?`<span class="event-info" ${type==='bill' && info!=='••••'?`title="${yuan(event.amount)}"`:''}>${info}</span>`:''}
            <span class="event-type">${flag}</span>
            <time datetime="${day}" class="${isLate?'is-late':day===today()&&!done?'due-now':''}">${time}</time>
            ${icon('chevron-right',15)}
        </button>
        ${full&&type==='task'?iconButton('remove-task','删除待办「'+esc(title)+'」','trash-2'):''}
    </div>`
}

function emptyPlan(filtered) {
    if (!planDay && !filtered && !planTasks.length) {
        return `<div class="empty-plan">${icon('calendar-check',25)}<strong>先挑几件要做的事</strong>
            <p>从清单中选择合适的待办，计划日期可以自己调整。</p>
            <button class="link row" data-plan="checklist">${icon('plus',15)}按清单添加</button></div>`
    }
    const title = planDay ? '这一天还没有安排' : filtered ? '没有符合条件的日程' : '还没有待处理的安排'
    const hint = planDay ? '为 ' + shortDate(planDay) + ' 添加一件待办。' : filtered ? '切换进度或类型，查看其他安排。' : '先记下一件想做的事，预约与付款计划也会出现在这里。'
    return `<div class="empty-plan">${icon('calendar-check',25)}<strong>${title}</strong><p>${hint}</p>
        <button class="link row" data-plan="${filtered&&!planDay?'reset':'add-task'}">${filtered&&!planDay?'清空筛选':icon('plus',15)+'新增待办'}</button></div>`
}

function renderUpcoming() {
    const items = planItems.filter(event => planDay ? event.day===planDay : !event.done)
    if (!planDay && !planTasks.length && !expenses.length && !planOrders.length &&
        (!user.weddingDate || user.weddingDate>today())) {
        renderFirstSteps()
        return
    }
    const title = planDay ? shortDate(planDay)+'的安排' : '近期安排'
    const suggest = !planDay && !planTasks.length && items.length>0 && items.length<4
    const invitation = user.weddingDate && user.weddingDate<=today()?'挑选婚后待办':'从清单挑选筹备待办'
    $('#home-events').innerHTML = `<div class="between block-head">
        <div class="row"><h2>${title}</h2>${planDay?
            `<button class="icon-btn" data-plan="reset" title="清除日期" aria-label="清除日期">${icon('x',15)}</button>`:
            `<button class="icon-btn small-add" data-plan="add-task" aria-label="新增待办" title="新增待办">${icon('plus',16)}</button>`}</div>
        <button class="more-link" data-plan="${planDay?'selected-day':'all'}">${planDay?'当日日程':'全部日程'} ${icon('chevron-right',15)}</button></div>
        <div class="event-stack" aria-live="polite">${items.length ? items.slice(0,4).map(e=>eventRow(e)).join('') : emptyPlan(false)}
            ${suggest?`<button class="checklist-entry" data-plan="checklist">
                <span>${icon('calendar-check',17)}</span>${invitation}${icon('chevron-right',15)}
            </button>`:''}
        </div>`
}

// 只在尚未建立任何筹备记录时显示。资料和预算直接使用原有入口，点击日期仍可查看当日安排。
function renderFirstSteps() {
    const start = (step, plan, name, hint, value) => `<button class="first-step" data-plan="${plan}">
        <span class="step-index ${value?'set':''}">${value?icon('check',17):step}</span>
        <span><b>${name}</b><small>${hint}</small></span>
        <span class="step-value">${value || '去设置'}</span>${icon('chevron-right',15)}
    </button>`
    $('#home-events').innerHTML = `<div class="between block-head">
        <h2>开始筹备</h2><button class="more-link" data-plan="all">全部日程 ${icon('chevron-right',15)}</button></div>
        <div class="first-steps">
        ${start('01','profile','定下婚期','查看倒计时，按日期查档期',user.weddingDate?readableDate(user.weddingDate):'')}
        ${start('02','limit','设定婚礼预算','记录支出，随时掌握余量',Number(user.budget)>0 ? (moneyHidden?'••••':ringAmount(cents(user.budget))):'')}
        <button class="first-step" data-plan="checklist">
            <span class="step-index">03</span><span><b>挑选筹备清单</b><small>选择需要的待办，调整计划日期</small></span>
            <span class="step-value">选待办</span>${icon('chevron-right',15)}
        </button></div>`
}

function renderAgenda() {
    const filter = $('#agenda-type').value
    const items = planItems.filter(e => (!planDay || planDay===e.day) && (!filter || e.type===filter)
        && (planProgress==='all' || (planProgress==='done')===e.done))
    if (planProgress==='done') items.reverse()
    $$('#agenda-scopes button').forEach(b=>b.setAttribute('aria-pressed', b.dataset.progress===planProgress))
    $('#agenda-selected').hidden = !planDay
    $('#agenda-selected').innerHTML = planDay ? `<button class="filter-tag" data-plan="reset-date">${icon('calendar-days',14)} ${readableDate(planDay)} ${icon('x',14)}</button>` : ''
    const perPage = 10
    planPage = Math.min(Math.max(1,Math.ceil(items.length/perPage)),planPage)
    const slice = items.slice((planPage-1)*perPage,planPage*perPage)
    $('#agenda-rows').innerHTML = slice.length ? slice.map(e=>eventRow(e,true)).join('') : emptyPlan((filter && (filter!=='task' || planTasks.length)) || planProgress!=='open')
    drawPager($('#agenda-pager'),planPage,items.length,perPage,'项日程',n=>{
        planPage=n
        renderAgenda()
        $('.agenda-list').scrollIntoView({block:'start'})
    })
    $('#planner [data-plan="export"]').disabled = !items.length
    $('#planner [data-plan="export"]').title = '导出当前筛选的 ' + items.length + ' 项日程（含其他页）'
    $('#planner [data-plan="export"]').onclick = () => downloadCalendar(items)
}
function renderTaskOverview() {
    const finished = planTasks.filter(t=>t.done).length
    const percent = planTasks.length?finished*100/planTasks.length:0
    $('#task-overview').innerHTML = `<div class="between"><h2>待办进度</h2><span>${finished} / ${planTasks.length}</span></div>
        <div class="task-meter"><span style="width:${percent}%"></span></div>
        <p class="small muted">${planTasks.length?'仅统计个人待办。付款和预约按实际处理结果更新。':'记录试纱、寄请柬、确认宾客人数等准备事项。'}</p>
        <button data-plan="checklist" class="link row">${icon('calendar-check',16)}按清单添加</button>`
}

// 日期只是建议。客户可以调整或取消任意一项，只有点击提交才会创建记录。
function openChecklist() {
    const date = user.weddingDate
    const past = date && date<=today()
    const options = suggestedTasks(today(),date)
    const existing = new Set(planTasks.map(t=>t.title))
    const count = options.filter(item=>!existing.has(item.title)).length
    const hint = past ? '婚礼后的几件小事，按接下来一周安排。' :
        date ? '按 '+readableDate(date)+' 的婚期倒排，日期可以调整。' : '还没定婚期也没关系，先按未来六周安排。'
    if (!count) {
        openDialog('筹备清单',`<div class="empty-plan">${icon('calendar-check',25)}
            <strong>清单中的待办都已加入</strong><p>你可以在筹备日程中调整日期或勾选完成。</p></div>
            <div class="form-actions"><button class="btn primary" data-action="close">知道了</button></div>`,'compact')
        return
    }
    editForm(past?'婚后清单':'筹备清单',`
        <div class="checklist-intro full between">
            <p>${hint}</p><button type="button" class="link" id="pick-all">取消全选</button>
        </div>
        <div class="checklist-rows full">${options.map(({title,dueDate},index)=>{
            const inPlan = existing.has(title)
            return `<div class="checklist-row">
                <label><input type="checkbox" name="pick${index}" ${inPlan?'disabled':'checked'}><span>${esc(title)}</span></label>
                ${inPlan?'<span class="existing-task">已在日程</span>':`<input type="date" name="day${index}" required min="1000-01-01" max="9999-12-31"
                    value="${dueDate}" aria-label="${esc(title)}的计划日期">`}
            </div>`
        }).join('')}</div>
        <p class="full checklist-note">同名待办会自动跳过，已有日期和完成状态会保留。</p>`,
        '添加 '+count+' 项待办',async data=>{
            const form = new URLSearchParams()
            for (const [i,item] of options.entries()) {
                if (data['pick'+i]) {
                    form.append('title',item.title)
                    form.append('dueDate',data['day'+i])
                }
            }
            const result = await post('/planner/checklist',form)
            planTasks = result.tasks
            resetAgenda()
            return result.added?'已添加 '+result.added+' 项待办，可在筹备日程中调整':'这些待办已在日程中'
        },'checklist-editor')
    const choices = $$('.checklist-row input[type="checkbox"]:enabled')
    const selectAll = $('#pick-all')
    const submit = $('#editor [type="submit"]')
    function sync() {
        const n = choices.filter(el=>el.checked).length
        choices.forEach(el=>{ el.closest('.checklist-row').querySelector('input[type="date"]').disabled = !el.checked })
        selectAll.textContent = n===count?'取消全选':'全选'
        submit.disabled = !n
        submit.textContent = n?'添加 '+n+' 项待办':'请选择待办'
    }
    selectAll.onclick = () => {
        const all = choices.every(el=>el.checked)
        choices.forEach(el=>{el.checked=!all})
        sync()
    }
    choices.forEach(el=>{el.onchange=sync})
}

function editTask(task) {
    const editing = !!task
    editForm(editing?'编辑待办':'新增待办',`
        <label class="field full">待办名称<input name="title" required maxlength="80" placeholder="例如，确认最终宾客人数" value="${esc(task?.title)}"></label>
        ${!editing?`<div class="task-ideas full" aria-label="常用待办">
            ${['预约试纱','确认婚礼菜单','寄送请柬','核对宾客名单'].map(name=>`<button type="button">${name}</button>`).join('')}
        </div>`:''}
        <label class="field full">计划日期<input name="dueDate" type="date" min="1000-01-01" max="9999-12-31" required value="${task?.dueDate || planDay || today()}"></label>
        ${notesInput(task?.notes)}`, editing?'保存修改':'添加待办',async data=>{
            if (!data.title.trim()) throw new Error('请填写待办名称')
            const saved = await post(editing?'/planner/update':'/planner/add',
                editing ? {...data,id:task.id,versionNo:task.versionNo} : data)
            const next = {id:task?.id || saved.id, title:data.title.trim(), dueDate:data.dueDate, notes:data.notes.trim(),
                done:task?.done || false, versionNo:editing?task.versionNo+1:1}
            planTasks = [...planTasks.filter(t=>t.id!==next.id),next]
            if (planDay || (currentPage==='planner' && (!editing || next.dueDate!==task.dueDate))) {
                planDay = next.dueDate
                planMonth = planDay.slice(0,7)
            }
            if (!editing) {
                planPage = 1
                planProgress = 'open'
                $('#agenda-type').value = ''
            }
            renderPlanner()
            return editing?'待办已更新':'已添加到 '+dateMark(next.dueDate)+'的日程'
        },'task-editor')
    if (!editing) {
        const title = $('#editor input[name="title"]')
        $('.task-ideas').onclick = event => {
            const idea = event.target.closest('button')
            if (!idea) return
            title.value=idea.textContent
            title.focus()
            $('.task-ideas').hidden=true
        }
        title.oninput=()=>{ $('.task-ideas').hidden=!!title.value.trim() }
    }
}

function removeTask(task) {
    editForm('删除待办',`<p>确认删除「${esc(task.title)}」？</p>
        <p class="muted">仅移除这件个人待办，删除后无法恢复。</p>`,'确认删除',async()=>{
            await post('/planner/delete',{id:task.id,version:task.versionNo})
            planTasks = planTasks.filter(t=>t.id!==task.id)
            renderPlanner()
            return '已删除待办'
        },'compact destructive')
}

async function toggleTask(task, withUndo = true) {
    if (!task || planBusy.has(task.id)) return
    const route = routeVersion
    planBusy.add(task.id)
    const focused = document.activeElement
    const nextFocus = focused?.closest('.event-row')?.nextElementSibling?.dataset.key
    const keyboard = focused?.matches(':focus-visible')
    try {
        const done = !task.done
        await post('/planner/done',{id:task.id,version:task.versionNo,done})
        if (route!==routeVersion) {
            if (['home','planner'].includes(currentPage)) await loadPlanner(currentPage,true)
            return
        }
        const updated = {...task,done,versionNo:task.versionNo+1}
        planTasks = planTasks.map(t=>t.id===task.id ? updated : t)
        planBusy.delete(task.id)
        renderPlanner()
        if (keyboard) {
            const root = $('#'+currentPage)
            const target = root.querySelector(`[data-check="${task.id}"]`) || root.querySelector(`[data-check="${nextFocus}"]`) ||
                root.querySelector('.event-open') || root.querySelector('[data-plan="add-task"]')
            target?.focus({preventScroll:true})
        }
        toast(done?'待办已完成':'已恢复为未完成',false,withUndo?()=>toggleTask(updated,false):null)
    } catch(error) {
        toast(error.message,true)
    } finally { planBusy.delete(task.id) }
}

function reminders() {
    return planItems.filter(e=>!e.done && e.day<=today(7))
}
function showReminders() {
    const items = reminders()
    const late = items.filter(e=>e.day<today()).length
    const text = late?`有 ${late} 项已过计划日，其余安排在未来 7 天内。`:'今天到未来 7 天内需要关注的事项。'
    openDialog('近期提醒', `<div class="reminder-list"><p class="muted small">${text}</p>${
        items.length ? items.map(e=>eventRow(e)).join('') :
        '<div class="empty-plan"><strong>近期没有未完成的安排</strong><p>可以在筹备日程查看更远的计划。</p></div>'
    }</div><div class="form-actions"><button class="btn primary" data-plan="all">查看全部日程</button></div>`,'reminder-dialog')
}

function resetAgenda(clearAll = true) {
    planDay = ''
    planPage = 1
    if (clearAll) {
        planProgress = 'open'
        planMonth = today().slice(0,7)
        $('#agenda-type').value = ''
    }
    renderPlanner()
}
function selectDay(day) {
    planDay = planDay===day?'':day
    planMonth = day.slice(0,7)
    planProgress = planDay ? 'all' : 'open'
    planPage = 1
    $('#agenda-type').value = ''
    renderPlanner()
    if (matchMedia('(max-width:740px)').matches) {
        const list = currentPage==='home' ? $('#home-events') : $('.agenda-list')
        list.scrollIntoView({block:'nearest'})
    }
}

function goToBudget(status = '') {
    clearBillFilters()
    $('#bill-status').value = status
    $('#bill-sort').value = status==='未支付'?'oldest':'newest'
    scrollToBills = !!status
    location.hash='budget'
}

function openPlannedEvent(row) {
    const id = Number(row.dataset.key)
    if (row.dataset.kind==='task') return editTask(planTasks.find(t=>t.id===id))
    if (row.dataset.kind==='order') return viewOrder(id)
    if (row.dataset.kind==='wedding') return editProfile()
    const bill = expenses.find(e=>e.id===id)
    if (bill) showPaymentPlan(bill)
}

async function planClick(event) {
    const button = event.target.closest('button')
    if (!button || button.disabled) return
    const {plan,progress,day,month,check,action} = button.dataset
    const row = button.closest('.event-row')
    if (dialog.open && !dialog.classList.contains('reminder-dialog')) return
    if (dialog.open && (row || plan)) dialog.close()
    if (check) return toggleTask(planTasks.find(t=>t.id===Number(check)))
    if (row) {
        if (action==='remove-task') return removeTask(planTasks.find(t=>t.id===Number(row.dataset.key)))
        try { await openPlannedEvent(row) }
        catch (e) { toast(e.message,true) }
        return
    }
    const keypress = button.matches(':focus-visible')
    if (month) {
        const [y,m] = planMonth.split('-').map(Number)
        const date = new Date(y,m-1+Number(month),1,12)
        planMonth = date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')
        const root = button.closest('.month-card')
        renderMonth(root)
        if (keypress) root.querySelector(`[data-month="${month}"]`)?.focus()
        return
    }
    if (day) {
        selectDay(day)
        if (keypress) $('#'+currentPage+` [data-day="${day}"]`)?.focus({preventScroll:true})
        return
    }
    if (progress) {
        planProgress=progress
        planPage=1
        renderAgenda()
        return
    }
    if (!plan) return
    quick.open=false
    switch (plan) {
        case 'selected-day': agendaArrival=planDay; location.hash='planner'; break
        case 'all': agendaArrival=''; location.hash='planner'; break
        case 'reset': resetAgenda(); break
        case 'reset-date': resetAgenda(false); break
        case 'today': planDay=''; selectDay(today()); break
        case 'money':
            moneyHidden = !moneyHidden
            try {
                if (moneyHidden) sessionStorage.setItem(privacyKey(),'yes')
                else sessionStorage.removeItem(privacyKey())
            } catch {}
            renderPlanner()
            if (keypress) $('#home-finance .eye-toggle').focus()
            break
        case 'add-task': editTask(); break
        case 'checklist': openChecklist(); break
        case 'add-bill': editExpense(); break
        case 'find-vendor': availableCatalog(); break
        case 'profile': editProfile(); break
        case 'limit': editBudget(); break
        case 'budget': goToBudget(); break
        case 'paid': goToBudget('已支付'); break
        case 'unpaid': goToBudget('未支付'); break
    }
}
for (const root of [$('#home'),$('#planner'),dialog]) root.addEventListener('click',planClick)
$('#reminders').onclick=showReminders
$('#agenda-type').onchange=()=>{ planPage=1; renderAgenda() }

// 工作台长时间留在后台时，回到页面便校准倒计时、逾期提示和日期。
function checkCalendarDate() {
    if (document.hidden || !renderedDay || !['home','planner'].includes(currentPage) || renderedDay===today()) return
    if (!planDay && planMonth===renderedDay.slice(0,7)) planMonth=today().slice(0,7)
    renderPlanner()
}
document.addEventListener('visibilitychange',checkCalendarDate)
setInterval(checkCalendarDate,60000)

// 桌面工作台显示收藏过的商家。初次使用时改为展示当前已开放的商家。
async function loadCuration(version) {
    const host = $('#curation')
    host.hidden = true
    try {
        let source = await get('/merchant/getAll',{page:1,favorite:true})
        const saved = source.total>0
        if (!saved) source = await get('/merchant/getAll',{page:1,bookable:true,availableOn:weddingSlot() || undefined})
        if (version!==routeVersion) return
        const cards = source.items.filter(m=>saved||canBook(m)).slice(0,3)
        if (!cards.length) return
        host.hidden = false
        host.innerHTML = `<div class="between block-head">
            <div class="row"><h2>${saved?'我的收藏':'可预约商家'}</h2>${saved?`<span class="saved-amount">${source.total} 家</span>`:''}</div>
            <button class="more-link" data-gallery="all">${saved?'全部收藏':'浏览商家'}${icon('chevron-right',15)}</button>
            </div>
            <div class="gallery">${cards.map(m=>`<div data-tilt><button class="folio" data-gallery="${m.id}" title="查看 ${esc(m.name)}">
                <img loading="lazy" alt="" src="${cover(m.image,m.id)}">
                <span class="folio-info"><span><small>${esc(m.category)}</small><strong>${esc(m.name)}</strong></span>
                <i>${icon('arrow-up-right',17)}</i></span>
            </button></div>`).join('')}</div>`
        host.onclick = async event => {
            const b = event.target.closest('[data-gallery]')
            if (!b) return
            if (b.dataset.gallery==='all') return saved?openCatalog({favorites:true}):availableCatalog()
            try { await detail(Number(b.dataset.gallery)) }
            catch(error) { toast(error.message,true) }
        }
    } catch {
        if (version !== routeVersion) return
        host.hidden = false
        host.innerHTML = '<button class="link" data-reload>收藏加载失败，点击重试</button>'
        host.querySelector('[data-reload]').onclick=()=>loadCuration(routeVersion)
    }
}

function downloadCalendar(items) {
    const href = URL.createObjectURL(new Blob([calendarText(items,planType)],{type:'text/calendar;charset=utf-8'}))
    const link = document.createElement('a')
    link.href = href
    link.download = '禧联云-筹备日程-'+today()+'.ics'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(href),1000)
    toast('已生成 '+items.length+' 项日程，可导入系统日历')
}
