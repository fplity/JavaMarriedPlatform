// 管理端没有客户的预算数据。营业额来自真实登记的收款，订单按提交时间计数。
let trendMetric = 'revenue'
let overviewData

function metricCard(key,symbol,title,value,unit,note) {
    return `<button class="panel metric ${key}" data-report="${key}">
        <span class="between"><span class="row"><i>${icon(symbol,18)}</i>${title}</span>${icon('arrow-up-right',16)}</span>
        <strong>${money(value)} <small>${unit}</small></strong>
        <span class="muted small">${note}</span>
    </button>`
}
function renderTrend() {
    const isMoney = trendMetric === 'revenue'
    const data = overviewData.trend
    const peak = Math.max(...data.map(d=>d[trendMetric]))
    const amount = data.reduce((sum,item)=>sum+(isMoney ? cents(item.revenue) : item.orders),0)
    const unit = isMoney ? '元' : '笔'
    const description = isMoney ? '按实际收款日期统计' : '按预约提交日期统计，含已取消和已拒绝'
    $('#trend-label').textContent = isMoney ? '近半年营业额' : '近半年订单量'
    $('#trend-subtotal').textContent = isMoney ? yuan(amount) : money(amount)+' 笔'
    $('#trend-description').textContent = description
    $$('#overview [data-metric]').forEach(btn=>btn.setAttribute('aria-pressed',btn.dataset.metric===trendMetric))
    const top = peak > 0 ? (isMoney ? peak*1.2 : Math.ceil(peak*1.2)) : 1
    const axis = [1,.75,.5,.25,0].map(part=>
        `<div class="tick" style="bottom:${part*100}%"></div>`).join('')
    const bars = data.map(d=>{
        const val = d[trendMetric]
        const date = d.month.split('-')
        const short = isMoney && val>=100000 ? ringAmount(cents(val)).replace('¥ ','') : money(val)
        return `<div class="trend-column" title="${date[0]} 年 ${Number(date[1])} 月 · ${money(val)} ${unit}">
            <div class="trend-bar" style="height:${100*val/top}%"><b>${short}</b></div>
            <span>${Number(date[1])} 月</span>
        </div>`
    }).join('')
    $('#trend-plot').innerHTML = `<div class="trend-grid">${axis}${bars}</div>`
    $('#no-trend').hidden = !!peak
    $('#no-trend').textContent = isMoney ? '登记收款后即可查看各月营业额' : '暂无预约，收到订单后将在这里显示'
}

function statusLinks(data) {
    const rows = [['待审核',data.pending,'clock'],['已确认',data.confirmed,'check-check'],
        ['已完成',data.completed,'badge-check'],['已拒绝',data.declined,'circle-alert'],['已取消',data.cancelled,'x']]
    return rows.map(([state,value,symbol])=>`<button data-order-status="${state}" class="status-item">
        <span>${icon(symbol,17)}${state}</span><strong>${money(value)}</strong>${icon('chevron-right',16)}</button>`).join('')
}
function priorityList(rows) {
    if (!rows.length) return `<div class="queue-empty">${icon('circle-check',17)}
        ${overviewData.summary.orders?'当前没有需要审核、登记收款或结单的预约。':'收到预约后，可在这里核对档期、登记收款和完成订单。'}</div>`
    return `<div class="priority-list">
        <h3>待处理预约</h3>
        ${rows.map(row=>{
            const pending = row.status==='待审核'
            const balance = cents(row.balance)
            const next = nextOrderStep(row.status,row.daykey,balance)
            const sub = pending ? (row.daykey<today()?'档期已过':'待核实档期') : balance?'待收 '+yuan(balance):'款项已结清'
            return `<button data-priority="${row.id}" class="priority-row">
                <span class="priority-merchant"><small>${orderNo(row.id)}</small> <b>${esc(row.title)}</b></span>
                <time datetime="${row.daykey}">${row.daykey} <small>服务</small></time>
                ${label(row.status)}
                <span class="priority-note">${sub}</span>
                <span class="priority-action">${next} ${icon('chevron-right',15)}</span>
            </button>`
        }).join('')}
    </div>`
}
function renderOverview() {
    const s = overviewData.summary
    const categoriesReport = overviewData.categories.map(row=>{
        const i = categories.indexOf(row.category)
        const pct = row.total * 100/s.merchants
        return `<button class="category-stat" data-catalog="${esc(row.category)}">
            <span>${icon(categoryIcons[i],16)}${esc(row.category)}</span>
            <span class="paid-track"><i style="width:${pct}%;background:${chartColors[i]}"></i></span>
            <b>${row.total} 项</b>
        </button>`
    }).join('')
    const date = new Intl.DateTimeFormat('zh-CN',{month:'long',day:'numeric',weekday:'long'}).format(new Date())
    $('#overview').innerHTML = `
        <div class="page-heading admin-title">
            <div class="row"><h1>经营概览</h1><span class="muted">${date}</span></div>
            <button id="refresh-report" class="btn">${icon('refresh-cw',15)}刷新数据</button>
        </div>
        <div class="metrics">
            <div class="panel metric revenue">
                <span class="row">${icon('wallet',18)}累计营业额</span>
                <strong title="¥ ${money(s.revenue)}">${ringAmount(cents(s.revenue))}</strong>
                <span class="small">已确认订单待收 ${yuan(cents(s.outstanding))}</span>
            </div>
            ${metricCard('orders','calendar-days','预约订单',s.orders,'笔','待审核 '+s.pending+' 笔 · 已完成 '+s.completed+' 笔')}
            ${metricCard('vendors','store','公开资源',s.merchants,'项','开放预约 '+s.bookable+' 项')}
            ${metricCard('people','user-round','客户账号',s.customers,'人','正常使用 '+(s.customers-s.disabled)+' 人')}
        </div>
        <section class="panel queue">
            <div class="between">
                <h2>预约进度</h2>
                <button data-report="orders" class="link row">全部预约 ${icon('arrow-right',15)}</button>
            </div>
            <div class="status-grid">${statusLinks(s)}</div>
            ${priorityList(overviewData.priorities || [])}
        </section>
        <div class="insights">
            <section class="panel trend-report">
                <div class="between">
                    <h2 id="trend-label"></h2>
                    <div class="switch-metric row" role="group" aria-label="统计指标">
                        <button data-metric="revenue">营业额</button><button data-metric="orders">订单量</button>
                    </div>
                </div>
                <strong id="trend-subtotal"></strong>
                <p class="muted small" id="trend-description"></p>
                <div class="plot-wrap"><div id="trend-plot"></div><span id="no-trend" class="small muted" hidden></span></div>
                <div class="contract-totals">
                    <span>已确认及已完成订单总额</span><strong>¥ ${money(s.contracted)}</strong>
                </div>
            </section>
            <section class="panel categories-report">
                <div class="between"><h2>公开资源分类</h2>
                    <button class="link row" data-report="vendors">商家管理 ${icon('arrow-right',15)}</button></div>
                <div class="category-stats">${categoriesReport || '<p class="muted">暂无平台商家</p>'}</div>
            </section>
        </div>
        <p class="report-foot muted small">${icon('circle-alert',14)}营业额只统计订单实收款，客户的婚礼预算与个人支出不计入营业额。客户数与订单数包含体验账号数据。</p>`
    renderTrend()
}
async function loadOverview() {
    const route = routeVersion
    const result = await get('/admin/overview')
    if (route !== routeVersion) return
    overviewData = result
    renderOverview()
}
$('#overview').onclick = async event => {
    const button = event.target.closest('button')
    if (!button) return
    if (button.id === 'refresh-report') {
        button.disabled = true
        try { await loadOverview() }
        catch(error) { toast(error.message,true) }
        finally { button.disabled = false }
    }
    const {metric,orderStatus,report,catalog,priority} = button.dataset
    if (priority) {
        button.disabled=true
        try { await viewOrder(Number(priority)) }
        catch (error) { toast(error.message,true) }
        finally { button.disabled=false }
        return
    }
    if (metric) {
        trendMetric = metric
        renderTrend()
    }
    if (orderStatus || report === 'orders') openOrders(orderStatus || '')
    if (report === 'people') {
        peoplePage = 1
        $('#user-state').value = $('#user-query').value = ''
        location.hash = 'users'
    }
    if (report === 'vendors' || catalog) {
        page = 1
        onlyFavorites = false
        category = catalog || ''
        $('#status').value = searchBox.value = ''
        location.hash = 'merchants'
    }
}
