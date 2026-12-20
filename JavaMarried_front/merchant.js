const defaultCover = {
    '婚礼场地':'garden','摄影摄像':'vow','花艺布置':'bouquet','婚纱礼服':'gown','化妆造型':'style',
    '婚礼甜品':'cake','婚礼策划':'table','主持演艺':'music','婚车租赁':'motor','珠宝首饰':'rings','其他':'invitation'
}
const searchBox = $('#search input')
const results = $('#results')
const pager = $('#pager')
let view = 'grid'
try {
    if (localStorage.getItem('JavaMarried-view') === 'list') view = 'list'
} catch {}
let category = '', onlyFavorites = false, page = 1
let merchantPage = {items:[], total:0, pageSize:8}
let pendingSearch, timer
let availableOn = '', maxPrice = '', activeIdea = ''
const weddingSlot = () => user.weddingDate >= today() ? user.weddingDate : ''

function cover(image, id) {
    if (image==='custom') return baseURL + '/merchant/image?id=' + id + '&imageKey=' + encodeURIComponent(tab.imageKey)
    const key = Object.hasOwn(coverNames,image) ? image : 'garden'
    return 'images/atelier/'+key+'.webp'
}

// 离线副本缺少个别配图时只回退一次，避免空图和重复请求。自传图不经过此分支。
document.addEventListener('error', event => {
    const image = event.target
    if (!(image instanceof HTMLImageElement)) return
    const match = /^images\/plans\/([a-z][a-z0-9-]*)-[123]\.webp(?:\?|$)/.exec(image.getAttribute('src') || '')
    if (match && Object.hasOwn(coverNames,match[1])) image.src = cover(match[1])
}, true)

const narrow = matchMedia('(max-width: 740px)')
const tiny = matchMedia('(max-width: 380px)')
function drawCategories() {
    const length = tiny.matches ? 2 : narrow.matches ? 3 : 5
    const bar = $('#category-bar')
    const rest = categories.slice(length)
    const other = rest.includes(category)
    // 查询和筛选时保留原控件，避免每次更新都让键盘焦点回到页面开头。
    if (bar.dataset.visible !== String(length)) {
        const first = ['', ...categories.slice(0, length)]
        bar.dataset.visible = String(length)
        bar.innerHTML = first.map(c =>
            `<button data-category="${c}">${c || '全部'}</button>`).join('')
            + `<label class="select-tool">
                <span></span>${icon('chevron-down',14)}
                <select aria-label="更多商家分类"><option value="">全部分类</option>${options(rest,category)}</select>
            </label>`
    }
    for (const button of bar.querySelectorAll('button')) {
        button.setAttribute('aria-pressed',button.dataset.category === category)
    }
    bar.querySelector('label').classList.toggle('active',other)
    bar.querySelector('span').textContent = other ? category : '更多'
    bar.querySelector('select').value = other ? category : ''
}
narrow.onchange = tiny.onchange = drawCategories
function filterCategory(value) {
    if (category!==value && activeIdea) searchBox.value = activeIdea = ''
    category = value
    startSearch()
}
$('#category-bar').onclick = event => {
    const button = event.target.closest('button')
    if (button) filterCategory(button.dataset.category)
}
$('#category-bar').onchange = event => filterCategory(event.target.value)
$('#status').onchange = () => {
    if ($('#status').value !== 'bookable') availableOn=''
    startSearch()
}
$('#sort').onchange = startSearch
$('#choose-date').onclick = () => {
    editForm('查询可预约档期',`<label class="field">服务日期
        <input type="date" name="availableOn" value="${availableOn || weddingSlot() || today()}" required min="${today()}" max="9999-12-31">
        </label>
        <p class="small muted">仅展示已开放预约的商家，排除当天已订满或你已提交申请的档期。最终以审核结果为准。</p>
        ${availableOn?'<button class="link clear-date" type="button">不限日期</button>':''}`,'查看可预约商家',async data=>{
            availableOn=data.availableOn
            $('#status').value='bookable'
            await startSearch()
            return '已按 '+readableDate(availableOn)+' 筛选'
        },'compact')
    const clear = dialog.querySelector('.clear-date')
    if (clear) clear.onclick=()=>{
        dialog.close()
        availableOn=''
        startSearch()
    }
}
$('#favorites').onclick = () => {
    onlyFavorites = !onlyFavorites
    startSearch()
}
for (const type of ['list','grid']) {
    $('#' + type).onclick = () => {
        view = type
        try { localStorage.setItem('JavaMarried-view', type) } catch {}
        renderMerchants()
    }
}

function cancelSearch() {
    clearTimeout(timer)
    pendingSearch?.abort()
    pendingSearch = null
    setBusy(false)
}
let searchDelay, previousCount
function setBusy(value) {
    clearTimeout(searchDelay)
    results.setAttribute('aria-busy', String(value))
    results.inert = pager.inert = value
    const count = $('#total-count')
    if (value) {
        // 快速请求不闪烁。连续输入或切页会取消旧提示，已返回的新数量优先。
        searchDelay = setTimeout(() => {
            previousCount = count.textContent
            count.textContent = '查询中…'
        }, 220)
    } else if (count.textContent === '查询中…') {
        count.textContent = previousCount
    }
}

function queryParams() {
    const status = $('#status').value
    const bookable = status==='bookable' && isCustomer
    return {
        page, keyword:searchBox.value.trim(), category, maxPrice:maxPrice || undefined, status:bookable?'':status,
        favorite:onlyFavorites, sort:$('#sort').value, bookable, availableOn:bookable && availableOn || undefined
    }
}

// 兼容已启动的旧版课堂接口。新版直接使用 MyBatis 分页返回的对象。
function pageFromArray(list, query) {
    const exact = /^#\d+$/.test(query.keyword)
    const filtered = list.filter(m => (!exact || m.id === Number(query.keyword.slice(1)))
        && (!query.category || m.category === query.category)
        && (!query.maxPrice || Number(m.price)<=Number(query.maxPrice))
        && (!query.status || m.status === query.status) && (!query.favorite || m.favorite) && (!query.bookable || canBook(m)))
    if (query.sort !== 'newest') {
        const direction = query.sort === 'priceAsc' ? 1 : -1
        filtered.sort((a,b) => (a.price-b.price)*direction || b.id-a.id)
    }
    const size = 8
    const current = Math.min(query.page, Math.max(1,Math.ceil(filtered.length/size)))
    return {page:current,pageSize:size,total:filtered.length,items:filtered.slice((current-1)*size,current*size)}
}

async function searchMerchants() {
    cancelSearch()
    if (availableOn && availableOn<today()) availableOn=''
    const request = new AbortController()
    pendingSearch = request
    const query = queryParams()
    updateToolbar()
    setBusy(true)
    try {
        let data = await get('/merchant/getAll',query,request.signal)
        if (Array.isArray(data) && /^#\d+$/.test(query.keyword)) {
            data = await get('/merchant/getAll',{keyword:query.keyword.slice(1)},request.signal)
        }
        if (request.signal.aborted) return
        merchantPage = Array.isArray(data) ? pageFromArray(data,query) : data
        merchantPage.keyword = query.keyword
        page = merchantPage.page
        renderMerchants()
    } finally {
        if (pendingSearch === request) {
            pendingSearch = null
            setBusy(false)
        }
    }
}

// 写入已成功时，即使刷新失败也不要求用户重复提交。
async function refreshMerchants() {
    try {
        await searchMerchants()
    } catch (e) {
        if (axios.isCancel(e)) return
        pager.hidden = true
        $('#total-count').textContent = '—'
        results.innerHTML = emptyState('circle-alert','商家加载失败',esc(e.message),'retry','重新加载')
    }
}

function startSearch() {
    page = 1
    return refreshMerchants()
}

$('#search').onsubmit = event => { event.preventDefault(); startSearch() }
searchBox.oninput = event => {
    activeIdea = ''
    cancelSearch()
    $('#clear').hidden = !searchBox.value
    if (!event.isComposing) timer = setTimeout(startSearch, 220)
}
searchBox.addEventListener('compositionend', () => {
    clearTimeout(timer)
    timer = setTimeout(startSearch, 220)
})
$('#clear').onclick = () => { searchBox.value = activeIdea = ''; startSearch(); searchBox.focus() }
$('#reset-vendors').onclick = () => resetFilters()

function resetFilters(resetOrder = false) {
    searchBox.value = $('#status').value = category = ''
    availableOn = maxPrice = activeIdea = ''
    onlyFavorites = false
    if (resetOrder) $('#sort').value = 'newest'
    return startSearch()
}

function updateToolbar() {
    drawCategories()
    drawServiceFilters()
    const query = queryParams()
    $('#clear').hidden = !searchBox.value
    $('#status-text').textContent = query.bookable ? '可预约' : query.status || '全部状态'
    $('#status').parentElement.classList.toggle('active', !!query.status || query.bookable)
    $('#choose-date span').textContent = query.availableOn ? shortDate(query.availableOn) : '查档期'
    $('#choose-date').setAttribute('aria-label',query.availableOn ? '修改档期，当前为'+readableDate(query.availableOn) : '查档期')
    $('#choose-date').classList.toggle('active',!!query.availableOn)
    $('#sort-text').textContent = {newest:'最新添加',priceAsc:'起价升序',priceDesc:'起价降序'}[query.sort]
    $('#sort').parentElement.classList.toggle('active', query.sort !== 'newest')
    $('#favorites').setAttribute('aria-pressed', onlyFavorites)
    $('#saved-link').setAttribute('aria-pressed',onlyFavorites)
    const slot = query.availableOn ? readableDate(query.availableOn)+' 可预约' : query.bookable?'可预约':query.status
    const filters = [query.keyword ? '“' + query.keyword + '”' : '', category, slot, maxPrice ? '¥'+money(maxPrice)+' 以内' : '', onlyFavorites ? '仅收藏' : ''].filter(Boolean)
    $('#vendor-filter-note').hidden = !filters.length || (filters.length===1 && !!category)
    $('#filter-summary').textContent = filters.join(' · ')
}


function favoriteButton(m) {
    if (!isCustomer) return ''
    const title = m.favorite ? '取消收藏' : '收藏商家'
    return `<button class="icon-btn favorite" data-action="favorite" title="${title}"
        aria-label="${title}" aria-pressed="${m.favorite}">${icon('heart',17)}</button>`
}

function canBook(m) {
    return m.platform && m.status === '已合作' && m.published !== false && m.sellerEnabled !== false
}

function merchantActions(m) {
    if (!isAdmin) {
        if (plansFor(m).length) return `<button class="card-book view-plans" data-action="detail" aria-haspopup="dialog">${cardButtonLabel(m)}${icon('chevron-right',15)}</button>`
        const open = isCustomer && canBook(m)
        const text = !m.platform ? '私人存档' : open ? '立即预约' : '查看详情'
        return `<button class="card-book ${open ? 'ready' : ''}" data-action="${open ? 'book' : 'detail'}">${icon(open ? 'calendar-days' : 'arrow-up-right',15)}${text}</button>`
    }
    return `<div class="row edit-tools">${iconButton('edit','编辑商家','pencil')}${iconButton('delete','删除商家','trash-2')}</div>`
}

function merchantStatus(m) {
    if (m.sellerEnabled === false) return label('已停用')
    if (m.published === false) return '<span class="badge gray">已下架</span>'
    return isAdmin ? label(m.status) : !m.platform ? '<span class="badge gray">私人存档</span>' :
        canBook(m) ? '<span class="badge green">可预约</span>' : label(m.status)
}

function shopByline(m) {
    return m.shopName ? `<p class="shop-byline" title="${esc(m.shopName)}">${icon('store',14)}<span>${esc(m.shopName)}</span></p>` : ''
}
function merchantCard(m) {
    const plan=displayPlan(m)
    const price=plan?.price ?? m.price
    return `<div class="card-slot" data-tilt><article class="merchant-card${plan && plan.planNo!==1?' has-choice':''}" data-id="${m.id}" aria-label="${esc(m.name)}" aria-live="off">
        <div class="cover-photo">
            <img src="${planCover(m,plan)}" alt="" loading="lazy">
            ${cardCoverTools(m,plan)}
        </div>
        <div class="card-info">
            <div class="between">
                <button class="name" data-action="detail" aria-haspopup="dialog" aria-description="查看详情，编号 ${m.id}">${esc(m.name)}</button>
                ${merchantStatus(m)}
            </div>
            <div class="location">${icon('map-pin',14)}<span>${esc(m.address || '暂未填写地址')}</span><small class="vendor-id">#${m.id}</small></div>
            ${shopByline(m)}
            ${plan ? `<p class="card-spec" title="${esc(plan.title)} · ${esc(plan.summary)}">${esc(plan.summary)}</p>` : ''}
            <div class="between card-foot"><strong class="price${price >= 10000000 ? ' wide-price' : ''}">${cardPrice(m,plan)}</strong>${merchantActions(m)}</div>
        </div>
    </article></div>`
}

function merchantRow(m) {
    const plan=displayPlan(m)
    const price=plan?.price ?? m.price
    return `<tr data-id="${m.id}">
        <td class="muted">#${m.id}</td>
        <td><div class="row"><img class="thumb" alt="" src="${planCover(m,plan)}">
            <button class="table-name" data-action="detail" title="${esc(m.name)}">${esc(m.name)}${m.shopName ? `<small class="list-shop">${esc(m.shopName)}</small>` : ''}</button></div></td>
        <td>${m.category}</td><td class="list-price${price >= 10000000 ? ' wide-price' : ''}">${cardPrice(m,plan,true)}</td><td>${merchantStatus(m)}</td>
        <td title="${esc(m.contact)}">${esc(m.contact || '—')}</td>
        <td><div class="row edit-tools">${compareToggle(m)}${favoriteButton(m)}${merchantActions(m)}</div></td></tr>`
}

function renderMerchants() {
    const {total, items, pageSize} = merchantPage
    renderComparisonTray()
    $('#card-readout').textContent = ''
    $('#total-count').textContent = total + ' 项'
    $('#grid').setAttribute('aria-pressed', view === 'grid')
    $('#list').setAttribute('aria-pressed', view === 'list')
    if (!total) {
        results.innerHTML = maxPrice ? emptyState('search','当前预算内没有匹配的商家','可以放宽报价上限，其他筛选条件会保留。','no-limit','取消报价上限') :
            onlyFavorites ? emptyState('heart','没有符合条件的收藏','查看本次筛选下的所有商家，点照片上的爱心即可收藏。','all-shops','不限收藏') :
            $('#vendor-filter-note').hidden && !category ?
            (isAdmin ? emptyState('store','资源库还是空的','先添加一家婚礼商家，记录报价和合作进度。','add','新增商家') :
                emptyState('store','暂时还没有商家','平台上架商家后，就可以在这里查看和预约。','retry','刷新列表')) :
            availableOn ? emptyState('calendar-days','这一天没有匹配的商家','可以换个日期，或清空筛选查看全部商家。','choose-day','换个日期') :
                emptyState('search','没有匹配的商家','试试其他关键词，或清空当前筛选条件。','reset','清空筛选')
    } else if (view === 'grid') {
        results.innerHTML = `<div class="card-grid">${items.map(merchantCard).join('')}</div>`
    } else {
        results.innerHTML = `<div class="table-wrap panel merchant-list"><table><thead><tr><th>编号</th><th>商家名称</th><th>分类</th>
            <th>报价</th><th>状态</th><th>联系人</th><th>操作</th></tr></thead>
            <tbody>${items.map(merchantRow).join('')}</tbody></table></div>`
    }
    drawPager(pager,page,total,pageSize,'项资源',async next => {
        page = next
        await refreshMerchants()
        window.scrollTo(0,0)
    })
}

// 单一报价和多套方案共用操作区。商家只有在自己的服务页才能进入编辑。
function detailActions(m) {
    if (isAdmin) return `<button id="merchant-orders" class="btn">${icon('calendar-days',16)}查看预约</button>
        <button id="detail-edit" class="btn primary">${icon('pencil',16)}编辑商家</button>`
    if (isSeller) return currentPage === 'services' ?
        `${m.published ? '<button class="btn" id="shop-locate">在资源库查看</button>' : ''}
        <button class="btn primary" id="detail-edit">${icon('pencil',16)}编辑服务</button>` :
        '<button class="btn" data-action="close">关闭</button>'
    return `<button id="bill" class="btn">${icon('plus',16)}记录支出</button>
        ${canBook(m) ? `<button id="book-now" class="btn primary">${icon('calendar-days',16)}${plansFor(m).length ? '预约此方案' : '立即预约'}</button>` : ''}`
}
function bindManagementActions(m) {
    if (isAdmin) {
        $('#detail-edit').onclick = () => editMerchant(m)
        $('#merchant-orders').onclick = () => openOrders('',m)
    } else if (isSeller && currentPage === 'services') {
        $('#detail-edit').onclick = () => editService(m)
        if (m.published) $('#shop-locate').onclick = () => locateService(m)
    }
}

let detailSequence = 0
async function detail(id,preferred,origin) {
    const sequence = ++detailSequence
    const version = routeVersion
    // 快速收藏后立即查看，等写入完成再请求详情，避免看到尚未更新的爱心。
    if (savingFavorites.has(id)) await savingFavorites.get(id).catch(()=>{})
    const [m, data] = await Promise.all([
        get('/merchant/getById',{id}), isCustomer ? get('/expense/getAll',{merchantId:id}) : null
    ])
    if (version !== routeVersion || sequence !== detailSequence || dialog.open || (origin && (!origin.isConnected || results.inert))) return
    const bills = data ? data.items.filter(e => e.merchantId === id) : []
    const paid = sum(bills.filter(e => e.status === '已支付'))
    const recorded = sum(bills)
    if (plansFor(m).length) return showServiceDetail(m,bills,paid,recorded,preferred)
    const amounts = !isCustomer ? `<div class="detail-rate between">
            <span>${m.shopName ? '服务报价' : '平台报价'}</span><strong>¥ ${money(m.price)}</strong></div>` :
        `<section class="vendor-money">
            <div class="vendor-values${Math.max(m.price,recorded/100) >= 1000000 ? ' large-values' : ''}">
                <div>商家报价<strong>¥ ${money(m.price)}</strong></div>
                <div>已记支出<strong>${yuan(recorded)}</strong></div>
                <div>已支付<strong>${yuan(paid)}</strong></div>
            </div>
            ${bills.length ? `<button id="open-bills" class="link between"><span>查看 ${bills.length} 笔支出 · 未付 ${yuan(recorded-paid)}</span>${icon('arrow-right',15)}</button>` : ''}
        </section>`
    openDialog(m.shopName ? '服务详情' : '商家详情', `<div class="detail-body">
        <div class="detail-picture">${detailPhoto(m)}
            <div class="photo-tools">${compareToggle(m)}${favoriteButton(m)}</div></div>
        <div class="between"><h2>${esc(m.name)}</h2>${merchantStatus(m)}</div>
        ${shopByline(m)}
        <p class="muted">${m.category} · 编号 #${m.id}${m.platform ? '' : ' · 私人存档，仅自己可见'}</p>
        ${amounts}
        ${MarketUI.extras(m)}
        <dl>${[['地址',m.address],['联系人',m.contact],['联系电话',m.phone],[m.shopName ? '服务介绍' : '备注',m.notes]].map(([key,value]) =>
                `<dt>${key}</dt><dd>${esc(value || '—')}</dd>`).join('')}</dl>
        ${isCustomer && !canBook(m) ? '<p class="availability muted small">该商家尚未开放平台预约，可以关联个人支出。</p>' : ''}
        </div><div class="form-actions">
        ${detailActions(m)}
        </div>`, 'detail')
    MarketUI.bind(m)
    if (!isCustomer) bindManagementActions(m)
    else {
        $('.detail .compare-toggle').onclick = () => toggleComparison(m)
        $('.detail .favorite').onclick = event => setFavorite(m,event.currentTarget)
        if (bills.length) $('#open-bills').onclick = () => showMerchantBills(m)
        if (canBook(m)) $('#book-now').onclick = () => bookMerchant(m)
        $('#bill').onclick = () => editExpense(null,m,bills)
    }
}

const savingFavorites = new Map()
async function setFavorite(m,button) {
    if (savingFavorites.has(m.id)) return
    button.setAttribute('aria-busy','true')
    const delayed = setTimeout(() => cardNotice(button,'正在保存…',true),220)
    try {
        const value = !m.favorite
        const request = post('/merchant/favorite', {id:m.id,value})
        savingFavorites.set(m.id,request)
        await request
        clearTimeout(delayed)
        m.favorite=value
        const record = merchantPage.items.find(row=>row.id===m.id)
        if (record) record.favorite=value
        for (const el of new Set([button,...$$(`#results [data-id="${m.id}"] .favorite`)])) {
            el.setAttribute('aria-pressed',value)
            el.title = value ? '取消收藏' : '收藏商家'
            el.setAttribute('aria-label',el.title)
        }
        if (onlyFavorites && currentPage==='merchants') await refreshMerchants()
        if (currentPage==='home') loadCuration(routeVersion)
        const message=value?'已收藏':'已取消收藏'
        if (!cardNotice(button,message) && (button.isConnected || onlyFavorites)) toast(message)
    } catch(error) { toast(error.message,true) }
    finally {
        clearTimeout(delayed)
        button.closest('.merchant-card')?.querySelector('.card-notice.pending')?.classList.remove('pending','shown')
        savingFavorites.delete(m.id)
        button.removeAttribute('aria-busy')
    }
}

results.onclick = async event => {
    if (wasCardSwipe(event)) return
    const step = event.target.closest('[data-step]')
    if (step) {
        if (event.detail) step.setAttribute('data-used','')
        return cycleCard(step.closest('.merchant-card'), Number(step.dataset.step))
    }
    const button = event.target.closest('[data-action]')
    if (!button) return
    const action = button.dataset.action
    if (action === 'retry') return refreshMerchants()
    if (action === 'reset') return resetFilters()
    if (action === 'no-limit') { maxPrice=''; return startSearch() }
    if (action === 'all-shops') { onlyFavorites=false; return startSearch() }
    if (action === 'choose-day') return $('#choose-date').click()
    if (action === 'add') return editMerchant()
    const id = Number(button.closest('[data-id]').dataset.id)
    const m = merchantPage.items.find(item => item.id === id)
    if (!m) return
    if (button.closest('[data-id]').getAttribute('aria-busy') === 'true') return
    try {
        if (action === 'favorite') await setFavorite(m,button)
        if (action === 'compare') {
            const adding = !picks.some(p=>p.id===m.id)
            const choice = displayPlan(m)
            if (adding && choice && picks.length < 3) rememberPlan(m,choice.planNo)
            if (toggleComparison(m)) cardNotice(button,adding ? '已加入对比 · '+picks.length+'/3' : '已移出对比')
        }
        if (action === 'book') bookMerchant(m)
        if (action === 'detail') await openCardDetail(button,m)
        if (action === 'edit') editMerchant(m)
        if (action === 'delete') removeRecord('merchant',m)
    } catch (error) {
        toast(error.message,true)
    }
}


function coverPicker(m, preview = '') {
    const image = m.image || (preview ? 'studio-board' : defaultCover[categories[0]])
    return `<div class="image-picker full">
            ${preview || `<img id="preview" src="${cover(image,m.id)}" alt="商家封面预览">`}
            <div><div class="row"><button type="button" class="btn" id="upload">${icon('image-plus',16)}上传图片</button>
            <button type="button" class="link" id="change-cover" aria-expanded="false" aria-controls="cover-library">选用内置封面</button></div>
            <input type="hidden" name="image" value="${esc(image)}">
            <input type="file" id="file" accept="image/jpeg,image/png,image/webp" hidden>
            <p class="small muted">JPG、PNG 或 WebP，最大 10 MB</p></div>
        </div>
        <div class="full" id="cover-library" hidden>
            <label class="row">内置封面<select id="cover-group" aria-label="封面分类">${options(categories,m.category)}</select></label>
            <div id="covers" aria-label="内置封面"></div>
        </div>`
}

function editMerchant(m = {}) {
    const editing = !!m.id
    const service = m.versionNo != null
    editForm(editing ? (service ? '编辑服务' : '编辑商家') + ' · #' + m.id : '新增商家', `
        ${coverPicker(m)}
        ${service ? `<p class="full small muted">所属店铺 · ${esc(m.shopName)}　${m.published ? '已上架' : '已下架'}</p>` : ''}
        <label class="field full">${service ? '服务名称' : '商家名称'}<input name="name" maxlength="60" placeholder="请输入名称" required value="${esc(m.name)}"></label>
        <label class="field">商家分类<select name="category">${options(categories,m.category)}</select></label>
        <label class="field">合作状态<select name="status">${options(['待合作','待审核','已合作'],m.status)}</select></label>
        <p class="small full muted publish-hint">${service ? '店铺正常且服务已上架时，选择「已合作」可开放预约。' : '选择「已合作」后客户可以预约。'}其他状态仅供浏览，已有订单保留原报价。</p>
        <label class="field">报价（元）${amountInput('price',m.price,service ? '0.01' : '0')}</label>
        <label class="field">商家地址<input name="address" maxlength="100" placeholder="城市或详细地址" value="${esc(m.address)}"></label>
        <label class="field">联系人<input name="contact" maxlength="40" ${service ? 'required' : 'placeholder="选填"'} value="${esc(m.contact)}"></label>
        <label class="field">联系电话<input type="tel" name="phone" maxlength="25" ${service ? 'required' : 'placeholder="选填"'} value="${esc(m.phone)}"></label>
        ${notesInput(m.notes)}
        ${planEditor()}`, editing ? '保存修改' : '确认新增', async data => {
        if (editing) data.id = m.id
        if (service) data.versionNo = m.versionNo
        collectPlans(data)
        const saved = await post(editing ? '/merchant/update' : '/merchant/add',data)
        if (editing) await refreshMerchants()
        else await resetFilters(true)
        return editing ? '商家信息已更新' : '商家已添加，编号 #' + saved.id
    })
    bindCoverAndPlans(m)
}

function bindCoverAndPlans(m) {
    const file = $('#file')
    const preview = $('#preview')
    const editor = $('#editor')
    bindPlanEditor(editor,m)
    const gallery = $('#cover-library')
    const group = $('#cover-group')
    let image = editor.elements.image.value
    let chosen = !!m.id || !!m.image?.startsWith('data:image/jpeg;base64,')
    function chooseCover(name) {
        image = name
        editor.elements.image.value = image
        preview.src = name.startsWith('data:') ? name : cover(name,m.id)
        editor.querySelector('.error-text').hidden = true
        gallery.hidden = true
        $('#change-cover').setAttribute('aria-expanded','false')
        $('#change-cover').textContent = '选用内置封面'
    }
    editor.elements.category.onchange = event => {
        group.value=event.target.value || categories[0]
        if (!chosen) chooseCover(defaultCover[group.value] || 'garden')
        if (!gallery.hidden) drawCovers()
    }
    $('#upload').onclick = () => file.click()
    $('#change-cover').onclick = event => {
        gallery.hidden = !gallery.hidden
        event.currentTarget.setAttribute('aria-expanded', !gallery.hidden)
        event.currentTarget.textContent = gallery.hidden ? '选用内置封面' : '收起封面'
        if (!gallery.hidden) drawCovers()
    }
    group.onchange=drawCovers
    function drawCovers() {
        $('#covers').innerHTML = Object.entries(coverGroups[group.value]).map(([name,title]) =>
            `<button type="button" data-cover="${name}" aria-label="${title}" aria-pressed="${image === name}" title="${title}">
                <img src="${cover(name)}" alt="" loading="lazy">${image === name ? icon('check',15) : ''}</button>`).join('')
    }
    $('#covers').onclick = event => {
        const button = event.target.closest('button')
        if (!button) return
        chosen = true
        chooseCover(button.dataset.cover)
        $('#change-cover').focus()
    }
    file.onchange = async () => {
        if (!file.files.length) return
        const error = editor.querySelector('.error-text')
        const buttons = editor.querySelectorAll('#upload,#change-cover,#cover-group,#covers button,[name="category"],[type="submit"]')
        const upload = editor.querySelector('#upload')
        const original = upload.innerHTML
        upload.textContent = '处理中…'
        buttons.forEach(b => b.disabled = true)
        try {
            const value = await readImage(file.files[0])
            if (!editor.isConnected || !dialog.open) return
            chosen = true
            chooseCover(value)
        } catch (e) {
            error.textContent = e.name === 'InvalidStateError' ? '图片无法读取，请重新选择' : e.message
            error.hidden = false
            error.scrollIntoView({block:'nearest'})
        } finally {
            buttons.forEach(b => b.disabled = false)
            upload.innerHTML = original
            file.value = ''
        }
    }
}
$('#add').onclick = () => editMerchant()
