const chartColors = ['#89324a','#cd866e','#769586','#cba05e','#73869d','#a07e98',
    '#ad7253','#52898c','#665e79','#929a65','#8c837b']
const cents = amount => Math.round(Number(amount) * 100)
const yuan = amount => '¥ ' + money(amount / 100)
const sum = rows => rows.reduce((total,e) => total + cents(e.amount),0)

// 环形图中心空间较小。大额只在圆心缩写，悬停提示、图例和明细始终保留原金额。
function ringAmount(value) {
    if (value < 10000000) return yuan(value)
    const unit = value >= 10000000000 ? 10000000000 : 1000000
    return '¥ ' + Number((value/unit).toFixed(2)) + (unit === 1000000 ? '万' : '亿')
}

function share(percent) {
    if (percent === 0 || percent === 100) return percent + '%'
    if (percent < 0.1) return '<0.1%'
    if (percent > 99.9 && percent < 100) return '>99.9%'
    if (percent > 100 && percent < 100.1) return '>100%'
    return Number(percent.toFixed(1)) + '%'
}

function today(offset = 0) {
    const date = new Date()
    date.setDate(date.getDate()+offset)
    return [date.getFullYear(), String(date.getMonth()+1).padStart(2,'0'), String(date.getDate()).padStart(2,'0')].join('-')
}

function renderSummary() {
    const budget = cents(user.budget)
    const total = sum(expenses)
    const paid = sum(expenses.filter(e => e.status === '已支付'))
    const left = budget - total
    const rate = budget ? total / budget * 100 : 0
    $('#summary').innerHTML = `
        <div class="between"><div class="row">${icon('wallet',19)}婚礼总预算</div>
            <button class="row" id="set-budget">${icon('pencil',14)}${budget ? '修改预算' : '设置预算'}</button></div>
        <strong class="budget-value${budget >= 100000000 ? ' wide-budget' : ''}">${budget ? yuan(budget) : '待设置'}</strong>
        <div class="between cost"><span>已安排 ${yuan(total)}</span><span>${budget ? (rate > 9999 ? '&gt;9,999%' : esc(share(rate))) : ''}</span></div>
        <div class="track"><div style="width:${Math.min(rate,100)}%"></div></div>
        <div class="breakdown${Math.max(budget,total) >= 100000000 ? ' large-values' : ''}">
            <button data-scope="已支付" title="查看已支付的明细">已支付 ${icon('arrow-up-right',13)}<strong>${yuan(paid)}</strong></button>
            <button data-scope="未支付" title="查看未支付的明细">未支付 ${icon('arrow-up-right',13)}<strong>${yuan(total-paid)}</strong></button>
            <div>${budget && left < 0 ? '超出预算' : '剩余预算'}
                <strong class="${left < 0 ? 'over' : ''}">${budget ? yuan(Math.abs(left)) : '—'}</strong></div>
        </div>`
    $$('#summary [data-scope]').forEach(button => {
        button.onclick = () => {
            $('#chart-scope').value = button.dataset.scope
            renderChart()
            showBreakdown(button.dataset.scope)
        }
    })
    $('#set-budget').onclick = editBudget
}

function editBudget() {
    editForm('设置婚礼总预算',
        `<label class="field">总预算（元）${amountInput('budget',user.budget || '')}</label>
        <p class="muted small">剩余预算按总预算减去全部支出计算。填 0 可取消预算上限。</p>`,
        '保存预算', async data => {
            await post('/expense/setBudget',data)
            user.budget = Number(data.budget)
            if (currentPage === 'home') renderPlanner()
            else renderSummary()
            return '婚礼预算已更新'
        },'compact')
}

// 每个分类的颜色固定。两种视图分别展示占总额的比例、该分类自身的付款进度。
let viewChart = 'pie'
function renderProgress(entries) {
    const area = $('#chart-area')
    area.innerHTML = `<div class="payment-chart">
        <div class="progress-labels"><span>支出分类</span><span>已付比例</span><span>已付 / 已记（元）</span></div>
        ${entries.map(item => {
            const percent = item.paid * 100 / item.value
            const rounded = esc(share(percent))
            return `<button data-category="${item.name}" aria-pressed="${$('#bill-category').value === item.name}">
                <span>${item.name}</span>
                <span class="paid-track"><i style="width:${percent}%;background:${item.color}"></i></span>
                <span class="paid-rate">${rounded}</span>
                <span class="amounts"><b>${money(item.paid/100)}</b> / ${money(item.value/100)}</span>
            </button>`
        }).join('')}</div>`
    area.querySelectorAll('button').forEach(button => {
        button.onclick = () => {
            const category = button.dataset.category
            showBreakdown('', $('#bill-category').value === category ? '' : category)
        }
    })
}

function renderChart() {
    const bars = viewChart === 'bar'
    $('#chart-title').textContent = bars ? '分类付款进度' : '支出分布'
    $('#chart-scope').hidden = bars
    $('#pie').setAttribute('aria-pressed',!bars)
    $('#bar').setAttribute('aria-pressed',bars)
    const scope = bars ? '全部支出' : $('#chart-scope').value
    const rows = expenses.filter(e => scope === '全部支出' ||
        (scope === '已支付' ? e.status === '已支付' : e.status !== '已支付'))
    const total = sum(rows)
    const area = $('#chart-area')
    if (!total) {
        const hint = bars ? '添加支出后，这里会显示各分类的付款进度。' : '添加支出后，这里会显示分类占比。'
        area.innerHTML = `<div class="ring empty-ring">${icon(bars ? 'chart-bar' : 'chart-pie',34)}</div>
            <p class="muted">${scope === '全部支出' ? hint : '当前范围内暂无支出'}</p>`
        return
    }
    const totals = new Map()
    for (const e of rows) {
        const name = e.category
        if (!totals.has(name)) totals.set(name,{name, value:0, paid:0, color:chartColors[categories.indexOf(name)]})
        const item = totals.get(name)
        item.value += cents(e.amount)
        if (e.status === '已支付') item.paid += cents(e.amount)
    }
    const entries = Array.from(totals.values()).sort((a,b) => b.value - a.value)
    if (bars) return renderProgress(entries)
    let offset = 0
    const pieces = entries.map((item,index) => {
        const percent = item.value * 100 / total
        item.percent = share(percent)
        const gap = entries.length > 1 ? Math.min(.45,percent/8) : 0
        const piece = `<circle cx="60" cy="60" r="50" pathLength="100" data-entry="${index}"
            stroke="${item.color}" stroke-dasharray="${percent-gap} ${100-percent+gap}"
            stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)">
            <title>${item.name} · ${yuan(item.value)} · ${esc(item.percent)}</title></circle>`
        offset += percent
        return piece
    })
    const legend = entries.map((item,index) =>
        `<button data-entry="${index}" data-category="${item.name}" aria-pressed="${$('#bill-category').value === item.name}" title="查看${item.name}的支出记录">
            <i style="background:${item.color}"></i><span>${item.name}</span>
            <span>${esc(item.percent)}</span><b>${yuan(item.value)}</b></button>`).join('')
    area.innerHTML = `<div class="ring">
            <svg viewBox="0 0 120 120" role="img" aria-label="分类支出占比">${pieces.join('')}</svg>
            <div class="ring-text"><span></span><strong></strong></div>
        </div><div class="legend${entries[0].value >= 100000000 ? ' large-values' : ''}">${legend}</div>`
    function highlight(index) {
        const entry = entries[index]
        $('.ring-text span').textContent = entry ? entry.name : scope
        const amount = entry ? entry.value : total
        $('.ring-text strong').textContent = ringAmount(amount)
        $('.ring').title = yuan(amount)
        area.querySelectorAll('circle').forEach((node,i) => {
            node.style.opacity = !entry || index === i ? 1 : .48
        })
    }
    highlight(-1)
    area.querySelectorAll('[data-entry]').forEach(node => {
        const index = Number(node.dataset.entry)
        node.onmouseenter = node.onfocus = () => highlight(index)
        node.onmouseleave = node.onblur = () => highlight(-1)
        node.onclick = () => {
            const name = entries[index].name
            showBreakdown(scope === '全部支出' ? '' : scope, $('#bill-category').value === name ? '' : name)
        }
    })
}

// 支出列表按分合计，分页仅限制显示行数，统计和导出使用全部命中记录。
const billPageSize = 10
let billPage = 1
let period = ''
let relatedMerchant = null
let pickerVersion = 0
let scrollToBills = false

function clearBillFilters() {
    period = ''
    relatedMerchant = null
    billPage = 1
    $('#bill-query').value = $('#bill-category').value = $('#bill-status').value = ''
}

function showMerchantBills(merchant) {
    clearBillFilters()
    relatedMerchant = merchant
    location.hash = 'budget'
}

function showBreakdown(status, category = '', scroll = true) {
    clearBillFilters()
    $('#bill-category').value = category
    $('#bill-status').value = status
    renderBills()
    if (scroll) $('.records').scrollIntoView({block:'nearest'})
}

function duePeriod(e, start, end) {
    if (e.status === '已支付') return ''
    if (e.payDate < start) return 'late'
    return e.payDate <= end ? 'soon' : ''
}

function filteredBills() {
    const category = $('#bill-category').value
    const status = $('#bill-status').value
    const query = $('#bill-query').value.trim().toLowerCase()
    const start = today(), end = today(7)
    const rows = expenses.filter(e => {
        if (relatedMerchant && e.merchantId !== relatedMerchant.id) return false
        if (period && duePeriod(e,start,end) !== period) return false
        if (category && category !== e.category) return false
        if (status && (status === '未支付' ? e.status === '已支付' : status !== e.status)) return false
        return !query || [e.title,e.merchantName,e.notes].some(text => text?.toLowerCase().includes(query))
    })
    const sort = $('#bill-sort').value
    return rows.sort((a,b) => {
        if (sort === 'high') return b.amount - a.amount || b.id - a.id
        if (sort === 'low') return a.amount - b.amount || b.id - a.id
        const byDate = a.payDate.localeCompare(b.payDate)
        return (sort === 'oldest' ? byDate : -byDate) || b.id-a.id
    })
}

function renderDeadlines() {
    const start = today(), end = today(7)
    const upcoming = $('#upcoming')
    const parts = []
    if (relatedMerchant) parts.push(`<button class="filter-tag" id="unlink-filter" title="移除商家筛选">
        ${icon('store',14)}<span>${esc(relatedMerchant.name)}</span>${icon('x',14)}</button>`)
    for (const key of ['late','soon']) {
        const rows = expenses.filter(e => duePeriod(e,start,end) === key)
        if (!rows.length && key !== period) continue
        const title = key === 'late' ? '已过计划日' : '7 天内到期'
        parts.push(`<button class="filter-tag ${key}" data-period="${key}" aria-pressed="${key === period}">
            ${icon(key === 'late' ? 'circle-alert' : 'calendar-days',15)}
            ${title} · ${rows.length} 笔 <strong>${yuan(sum(rows))}</strong></button>`)
    }
    upcoming.innerHTML = parts.join('')
    $('#clear-bill-query').hidden = !$('#bill-query').value
    const active = !!(relatedMerchant || period || $('#bill-query').value || $('#bill-category').value || $('#bill-status').value)
    $('#reset-bills').hidden = !active
    $('#bill-focus').hidden = !active && !parts.length
}

function billRow(e) {
    const index = categories.indexOf(e.category)
    const pending = e.status !== '已支付'
    const late = pending && e.payDate < today()
    const category = `<span class="category-icon" style="color:${chartColors[index]}">${icon(categoryIcons[index],16)}</span>`
    return `<tr data-id="${e.id}">
        <td><button class="table-name" data-action="edit" title="${esc(e.title)}">${esc(e.title)}</button></td>
        <td><div class="row">${category}${e.category}</div></td>
        <td title="${esc(e.merchantName)}">${esc(e.merchantName || '—')}</td>
        <td class="${late ? 'late-date' : 'muted'}" title="${pending ? '预计付款日期' : '实际支付日期'}">${e.payDate}</td>
        <td><b>¥ ${money(e.amount)}</b></td>
        <td>${label(e.status)}</td>
        <td><div class="row edit-tools">
            ${pending ? iconButton('pay','登记为已支付','circle-check','pay') : ''}
            ${iconButton('edit','编辑支出','pencil')}${iconButton('delete','删除支出','trash-2')}</div></td>
    </tr>`
}

function renderBills() {
    const rows = filteredBills()
    // 在明细中选择支付状态时，保持上方环形图的统计范围一致。
    const status = $('#bill-status').value
    const scope = !status ? '全部支出' : status === '已支付' ? '已支付' : '未支付'
    if ($('#chart-scope').value !== scope) {
        $('#chart-scope').value = scope
        renderChart()
    }
    $('#bill-count').textContent = rows.length + ' 笔'
    $('#export').disabled = rows.length === 0
    renderDeadlines()
    $$('#chart-area button[data-category]').forEach(button => {
        button.setAttribute('aria-pressed', button.dataset.category === $('#bill-category').value)
    })
    billPage = Math.min(billPage, Math.max(1,Math.ceil(rows.length / billPageSize)))
    drawPager($('#bill-pager'),billPage,rows.length,billPageSize,'笔', next => {
        billPage = next
        renderBills()
        $('.records').scrollIntoView({block:'start'})
    })
    if (!rows.length) {
        $('#bills').innerHTML = !expenses.length ?
            emptyState('receipt-text','暂无支出记录','添加场地定金、婚纱租赁等费用，开始管理预算。','add','新增支出') :
            emptyState('search','暂无匹配的支出','更换关键词、分类或支付状态后再试。','reset','清空筛选')
        return
    }
    const visible = rows.slice((billPage-1)*billPageSize, billPage*billPageSize)
    $('#bills').innerHTML = `<div class="table-wrap"><table><thead><tr>
        <th>支出项目</th><th>分类</th><th>关联商家</th><th>日期</th><th>金额</th><th>状态</th><th>操作</th>
        </tr></thead><tbody>${visible.map(billRow).join('')}</tbody></table></div>
        <div class="subtotal">当前明细合计 <strong>${yuan(sum(rows))}</strong></div>`
}

function renderBudget() {
    renderSummary()
    renderChart()
    renderBills()
}

// 从日程按支出编号定位，不用标题查找，避免同名的定金或尾款混在一起。
function showPaymentPlan(item) {
    const paid = item.status === '已支付'
    const fields = [
        [paid?'支付日期':'预计付款',readableDate(item.payDate)],
        ['支出分类',item.category],['关联商家',item.merchantName || '未关联'],['备注',item.notes || '—']
    ]
    openDialog(paid?'支付记录':'付款计划',`<div class="detail-body payment-plan">
        <div class="between"><h2>${esc(item.title)}</h2>${label(item.status)}</div>
        <strong>${yuan(cents(item.amount))}</strong>
        <dl>${fields.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
        </div><div class="form-actions">
            <button class="btn ${paid?'primary':''}" id="edit-plan">${icon('pencil',16)}编辑支出</button>
            ${paid?'':'<button class="btn primary" id="pay-plan">登记已支付</button>'}
        </div>`,'compact')
    $('#edit-plan').onclick = () => editExpense(item)
    if (!paid) $('#pay-plan').onclick = () => recordPayment(item)
}

function recordPayment(item) {
    editForm('登记已支付', `
        <p>将「${esc(item.title)}」的 <b>${yuan(cents(item.amount))}</b> 记为已支付。</p>
        <label class="field">实际支付日期<input type="date" name="payDate" required min="1000-01-01" value="${today()}" max="${today()}"></label>
        <p class="small muted">只更新本笔支出的支付状态和日期，不会发起实际扣款。</p>`,
        '确认登记', async data => {
            const {id,title,category,amount,notes,merchantId} = item
            await post('/expense/update',{id,title,category,amount,notes,merchantId:merchantId || '',markPaid:true,
                status:'已支付',payDate:data.payDate})
            item.status = '已支付'
            item.payDate = data.payDate
            if (['home','planner'].includes(currentPage)) renderPlanner()
            else renderBudget()
            return '已登记付款'
        },'compact')
}

// 打开支出表单时才取下拉选项，预算首页不用加载任何商家资料。
async function editExpense(item, vendor, existing = []) {
    const version = ++pickerVersion
    const route = routeVersion
    const sourceDialog = dialog.open
    const trigger = sourceDialog ? (vendor ? $('#bill') : $('#edit-plan')) :
        currentPage === 'home' ? $('#home [data-plan="add-bill"]') : $('#add-expense')
    if (!trigger || trigger.disabled) return
    trigger.disabled = true
    let choices
    try {
        choices = await get('/merchant/getAll',{brief:true})
    } catch (error) {
        if (sourceDialog && dialog.open) {
            trigger.textContent = '加载失败，点击重试'
        } else toast(error.message,true)
        return
    } finally {
        trigger.disabled = false
    }
    if (version !== pickerVersion || route !== routeVersion || sourceDialog !== dialog.open || !trigger.isConnected || discard.open) return
    const editing = !!item
    const current = item || {}
    const vendorId = current.merchantId || vendor?.id
    if (vendorId && !choices.some(m => m.id === vendorId)) {
        if (!editing) return toast('服务已下架或不存在，请重新选择',true)
        choices.unshift({id:vendorId,name:current.merchantName || '原关联服务',category:current.category,unavailable:true})
    }
    const selectedDay = currentPage === 'home' && !vendor ? planDay : ''
    const merchantOptions = choices.map(m =>
        `<option value="${m.id}" ${m.id === vendorId ? 'selected' : ''}>${esc(m.name)} · #${m.id}</option>`).join('')
    editForm(editing ? '编辑支出' : '新增支出', `
        <label class="field full">支出项目<input name="title" required maxlength="60" placeholder="如场地定金"
            value="${esc(current.title || vendor?.name)}"></label>
        ${choices.length > 16 ? '<label class="field full"><span id="lookup-label" aria-live="polite">搜索关联商家</span><input id="find-merchant" placeholder="商家名称、分类或 #编号" autocomplete="off" maxlength="100"></label>' : ''}
        <label class="field full">关联商家<select name="merchantId">
            <option value="">不关联商家</option>${merchantOptions}</select></label>
        <label class="field full" id="expense-offers" hidden>参考方案<select></select></label>
        <div class="full quote-note" id="quote-note" hidden aria-live="polite"></div>
        <label class="field">支出分类<select name="category">${options(categories,current.category || vendor?.category)}</select></label>
        <label class="field">金额（元）${amountInput('amount',current.amount,'0.01')}</label>
        <label class="field">支付状态<select name="status">${options(['待支付','已支付','待结算'],current.status)}</select></label>
        <label class="field"><span id="date-label"></span><input type="date" name="payDate" required min="1000-01-01" max="9999-12-31" value="${current.payDate || selectedDay || today()}"></label>
        ${notesInput(current.notes)}`,editing ? '保存修改' : '确认新增', async data => {
            if (editing) data.id = current.id
            const saved = await post(editing ? '/expense/update' : '/expense/add',data)
            const linked = choices.find(m => m.id === Number(data.merchantId))
            const updated = {...data, title:data.title.trim(), notes:data.notes.trim(), amount:Number(data.amount),
                id:current.id || saved.id, merchantId:linked?.id, merchantName:linked?.name}
            expenses = [updated,...expenses.filter(e => e.id !== updated.id)]
            if (currentPage === 'home' || currentPage === 'planner') {
                if (planDay) {
                    planDay = updated.payDate
                    planMonth = planDay.slice(0,7)
                }
                renderPlanner()
            } else if (location.hash !== '#budget') {
                clearBillFilters()
                location.hash = 'budget'
            } else {
                if (!editing) clearBillFilters()
                renderBudget()
            }
            return editing ? '支出已更新' : '已添加支出'
        })
    const editor = $('#editor')
    const fields = editor.elements
    const note = $('#quote-note')
    const submit = editor.querySelector('[type="submit"]')
    const lookup = $('#find-merchant')
    if (lookup) {
        lookup.oninput = () => {
            const text = lookup.value.trim().toLowerCase()
            const selected = fields.merchantId.value
            let matches = 0
            const shown = choices.filter(m => {
                const found = m.name.toLowerCase().includes(text) || m.category.includes(text)
                    || '#' + m.id === text || String(m.id) === text
                if (found) matches++
                return found || String(m.id) === selected
            })
            fields.merchantId.innerHTML = '<option value="">不关联商家</option>' + shown.map(m =>
                `<option value="${m.id}">${esc(m.name)} · #${m.id}</option>`).join('')
            fields.merchantId.value = selected
            $('#lookup-label').textContent = text ? '搜索关联商家 · 匹配 ' + matches + ' 家' : '搜索关联商家'
        }
    }
    // 预计日和实际付款日分别保留，来回切换状态时不丢失刚填写的日期。
    let paid = fields.status.value === '已支付'
    let plannedDate = paid ? today() : fields.payDate.value
    let paidDate = paid ? fields.payDate.value : today()
    fields.status.onchange = () => {
        if (paid) paidDate = fields.payDate.value
        else plannedDate = fields.payDate.value
        paid = fields.status.value === '已支付'
        fields.payDate.value = paid ? paidDate : plannedDate
        fields.payDate.max = paid ? today() : '9999-12-31'
        $('#date-label').textContent = paid ? '实际支付日期' : '预计付款日期'
    }
    fields.status.onchange()

    // 先减去这家商家已有的账目，录尾款时不再默认填整份报价。
    // 编辑旧账、手动输入过金额时，保留用户的输入。
    let manualAmount = editing
    let calculation = 0
    let selectedPrice, otherCosts
    fields.amount.oninput = () => {
        manualAmount = true
        quoteNote()
    }
    function quoteNote() {
        if (selectedPrice == null) return
        const left = selectedPrice - otherCosts
        const over = cents(fields.amount.value) - left
        note.classList.toggle('warning', over > 0)
        note.textContent = '报价 ' + yuan(selectedPrice) + ' · ' + (editing ? '其他账目 ' : '已记 ') + yuan(otherCosts)
        if (over > 0) note.textContent += ' · 合计超报价 ' + yuan(over)
        else if (left > 0) note.textContent += ' · 可记余额 ' + yuan(left)
        else note.textContent += ' · 报价已全部记入'
    }
    let manualTitle=editing
    fields.title.oninput=()=>{ manualTitle=true }
    const offerBox=$('#expense-offers')
    const offerSelect=offerBox.querySelector('select')
    function expenseTitle(shop,plan) {
        const label=shop.name+(plan?' · '+plan.title:'')
        return label.length<=60?label:shop.name
    }
    async function updateQuote(first = false) {
        const seq = ++calculation
        const selected = choices.find(m => m.id === Number(fields.merchantId.value))
        note.hidden = !selected
        offerBox.hidden=true
        offerSelect.replaceChildren()
        offerSelect.onchange=null
        selectedPrice = null
        submit.disabled = false
        if (!manualAmount) fields.amount.value = ''
        if (!manualTitle) fields.title.value = selected?.name || ''
        if (!selected) return
        if (selected.unavailable) {
            note.classList.remove('warning')
            note.textContent = '这项服务暂未上架。可以保留原关联，或另选服务。'
            return
        }
        if (!first || !editing) fields.category.value = selected.category
        note.textContent = '正在核对方案与已记金额…'
        note.classList.remove('warning')
        submit.disabled=true
        let shop, rows
        try {
            // 详情页已加载当家商户的完整方案和支出，预算页只为当前选择请求详情。
            const fromDetail=selected.id===vendor?.id
            ;[shop,rows]=await Promise.all([
                fromDetail?vendor:get('/merchant/getById',{id:selected.id}),
                !vendor?expenses:fromDetail?existing:get('/expense/getAll',{merchantId:selected.id}).then(data=>data.items)
            ])
        } catch {
            if (seq===calculation) note.textContent='暂时无法核对商家方案与已记金额，请手动填写。'
            return
        } finally {
            if (seq===calculation) submit.disabled=false
        }
        if (seq!==calculation || !editor.isConnected) return
        otherCosts = sum(rows.filter(e => e.merchantId === selected.id && e.id !== current.id))
        const plans=plansFor(shop)
        function useQuote(plan) {
            if (plans.length && !plan) {
                selectedPrice=null
                note.textContent='其他账目 '+yuan(otherCosts)+' · 可选择方案核对报价'
                return
            }
            selectedPrice=cents(plan?.price ?? shop.price)
            if (!manualTitle) fields.title.value=expenseTitle(shop,plan)
            if (!manualAmount) fields.amount.value=selectedPrice>otherCosts?(selectedPrice-otherCosts)/100:''
            quoteNote()
        }
        let plan=selectedPlan(shop)
        if (plans.length) {
            // 旧支出可能是定金、尾款或自定义项目，不能把当前起价当作当时的成交价。
            if (first && editing) plan=plans.find(p=>current.title===shop.name+' · '+p.title)
            offerSelect.innerHTML=(plan?'':'<option value="">按需选择方案</option>')+planOptions(shop,plan)
            offerBox.hidden=false
            offerSelect.onchange=()=>useQuote(rememberPlan(shop,offerSelect.value))
        }
        useQuote(plan)
    }
    fields.merchantId.onchange = () => updateQuote()
    await updateQuote(true)
    if (editor.isConnected && vendor) initialForm = formSnapshot()
}

$('#bill-category').innerHTML = '<option value="">全部分类</option>' + options(categories)
function filterBills() {
    billPage = 1
    renderBills()
}
$('#bill-category').onchange = $('#bill-sort').onchange = filterBills
$('#bill-status').onchange = () => {
    period = ''
    filterBills()
}
$('#bill-query').oninput = filterBills
$('#clear-bill-query').onclick = () => {
    $('#bill-query').value = ''
    filterBills()
    $('#bill-query').focus()
}
$('#reset-bills').onclick = () => {
    clearBillFilters()
    $('#chart-scope').value = '全部支出'
    $('#bill-sort').value = 'newest'
    renderBudget()
}
$('#upcoming').onclick = event => {
    const clicked = event.target.closest('button')
    if (!clicked) return
    if (clicked.id === 'unlink-filter') {
        relatedMerchant = null
    } else {
        const key = clicked.dataset.period
        const reset = period === key
        clearBillFilters()
        if (!reset) {
            period = key
            $('#bill-status').value = '未支付'
            $('#bill-sort').value = 'oldest'
        }
    }
    filterBills()
}
$('#chart-scope').onchange = () => {
    showBreakdown($('#chart-scope').value === '全部支出' ? '' : $('#chart-scope').value,'',false)
    renderChart()
}
$('#pie').onclick = () => { viewChart = 'pie'; renderChart() }
$('#bar').onclick = () => { viewChart = 'bar'; renderChart() }
$('#add-expense').onclick = () => editExpense()
$('#bills').onclick = event => {
    const button = event.target.closest('[data-action]')
    if (!button) return
    const action = button.dataset.action
    if (action === 'add') return editExpense()
    if (action === 'reset') return $('#reset-bills').click()
    const item = expenses.find(row => row.id === Number(button.closest('tr').dataset.id))
    if (action === 'edit') editExpense(item)
    if (action === 'delete') removeRecord('expense',item)
    if (action === 'pay') recordPayment(item)
}

$('#export').onclick = () => {
    const items = filteredBills()
    const url = URL.createObjectURL(new Blob([expenseCSV(items)],{type:'text/csv;charset=utf-8'}))
    const link = document.createElement('a')
    link.href = url
    link.download = '禧联云-支出明细-' + today() + '.csv'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url),1000)
    toast('已生成 '+items.length+' 笔支出明细')
}
