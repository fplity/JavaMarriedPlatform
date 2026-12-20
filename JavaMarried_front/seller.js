// 店铺服务按登录账号分页。公开资源库和店内清单各自保留筛选条件。
const shopResults = $('#shop-results')
const shopCategory = $('#shop-category')
const shopKeyword = $('#shop-keyword')
const shopPager = $('#shop-pager')
let shopPage = 1, shopLive = '', shopItems = []
let shopTimer, shopRequest

function cancelShopSearch() {
    clearTimeout(shopTimer)
    shopRequest?.abort()
    shopRequest = null
    shopResults.inert = shopPager.inert = false
    shopResults.setAttribute('aria-busy','false')
}

function clearShopFilters() {
    shopKeyword.value = shopCategory.value = shopLive = ''
    shopPage = 1
}

function firstService() {
    return `<div class="shop-welcome panel">
        <div class="welcome-copy">
            <p class="shop-signature row">${icon('store',17)}<span>${esc(user.displayName)}</span></p>
            <h2>发布你的第一项服务</h2>
            <p>选好分类，配上作品图片和报价。发布后，新人就能在商家资源库联系你、预约服务。</p>
            <button class="btn primary" data-action="publish">${icon('plus',18)}发布服务</button>
        </div>
        <div class="welcome-picture"><img src="images/atelier/studio-board.webp" alt="婚礼设计手稿与花材"></div>
    </div>
    <section class="shop-guide" aria-label="发布准备">
        <div>${icon('image',20)}<div><h3>作品封面</h3><p>上传一张实拍图，或从分类图库选图。</p></div></div>
        <div>${icon('tags',20)}<div><h3>服务报价</h3><p>可以只填一个价格，也可以列出最多三套方案。</p></div></div>
        <div>${icon('phone',20)}<div><h3>业务联系</h3><p>填写可以公开的联系人和电话，方便新人咨询。</p></div></div>
    </section>`
}

function serviceCard(m) {
    const count = plansFor(m).length
    const live = m.published
    const status = live ? '<span class="badge green">已上架</span>' : '<span class="badge gray">已下架</span>'
    return `<div data-tilt><article class="merchant-card shop-card" data-id="${m.id}">
        <div class="cover-photo">
            <img src="${cover(m.image,m.id)}" alt="" loading="lazy">
            <span class="category-label">${icon(categoryIcons[categories.indexOf(m.category)],14)}<span>${esc(m.category)}</span></span>
        </div>
        <div class="card-info">
            <div class="between">
                <button class="name" data-action="preview" title="查看 ${esc(m.name)}">${esc(m.name)}</button>${status}
            </div>
            <div class="location">${icon('phone',14)}<span>${esc(m.contact)} · ${esc(m.phone)}</span><small class="vendor-id">#${m.id}</small></div>
            <div class="between shop-quote">
                <strong class="price${m.price >= 10000000 ? ' wide-price' : ''}"><small>¥</small> ${money(m.price)}${count>1 ? '<small class="price-from">起</small>' : ''}</strong>
                <span>${count ? count + ' 套方案' : '单一报价'}</span>
            </div>
            ${live && m.status !== '已合作' ? `<p class="small muted">${esc(m.status)}，暂未开放预约</p>` : ''}
            <div class="between card-foot shop-actions">
                <button class="row" data-action="edit">${icon('pencil',15)}编辑</button>
                <button class="row" data-action="visibility">${live ? '下架' : '重新上架'}</button>
                <button class="row link" data-action="preview">查看详情${icon('chevron-right',14)}</button>
            </div>
        </div>
    </article></div>`
}

async function loadShop() {
    cancelShopSearch()
    const request = new AbortController()
    shopRequest = request
    const query = {page:shopPage, category:shopCategory.value, keyword:shopKeyword.value.trim(), published:shopLive || undefined}
    shopResults.inert = shopPager.inert = true
    shopResults.setAttribute('aria-busy','true')
    $('#shop-clear').hidden = !shopKeyword.value
    for (const tab of $$('#shop-scopes button')) tab.setAttribute('aria-pressed',tab.dataset.live === shopLive)
    try {
        const data = await get('/seller/services',query,request.signal)
        if (request.signal.aborted) return
        const first = !data.total && !query.category && !query.keyword && !shopLive && !shopKeyword.value
        shopPage = data.page
        shopItems = data.items
        $('#shop-count').textContent = data.total + ' 项'
        $('.shop-tools').hidden = $('#shop-add').hidden = first
        shopResults.innerHTML = first ? firstService() : data.total ?
            `<div class="card-grid">${shopItems.map(serviceCard).join('')}</div>` :
            emptyState('search','没有符合条件的服务','换个关键词，或清空筛选查看店内全部服务。','clear','清空筛选')
        drawPager(shopPager,shopPage,data.total,data.pageSize,'项服务',next => {
            shopPage = next
            refreshShop()
            window.scrollTo(0,0)
        })
    } finally {
        if (shopRequest === request) {
            shopRequest = null
            shopResults.inert = shopPager.inert = false
            shopResults.setAttribute('aria-busy','false')
        }
    }
}

// 写入成功后若列表请求失败，只重试读取，避免重复发布。
async function refreshShop() {
    try { await loadShop() }
    catch (error) {
        if (axios.isCancel(error)) return
        shopPager.hidden = true
        $('#shop-count').textContent = '—'
        shopResults.innerHTML = emptyState('circle-alert','服务加载失败',esc(error.message),'retry','重新加载')
    }
}

function searchShop() {
    shopPage = 1
    return refreshShop()
}

function locateService(m) {
    openCatalog({categoryName:m.category,keyword:'#'+m.id})
}

function confirmVisibility(m) {
    const verb = m.published ? '下架' : '重新上架'
    const message = m.published ? '下架后，资源库和客户收藏会暂时隐藏这项服务。已有预约不受影响，之后可以重新上架。' :
        `服务将重新显示在商家资源库的「${esc(m.category)}」分类中。${m.status === '已合作' ? '客户可以按当前报价预约。' : '当前合作状态暂未开放预约。'}`
    editForm(verb + '服务',`<p>确认${verb}「${esc(m.name)}」吗？</p><p class="muted">${message}</p>`,'确认' + verb,async () => {
        await post('/seller/visibility',{id:m.id,versionNo:m.versionNo,published:!m.published})
        await refreshShop()
        return m.published ? '服务已下架' : '服务已重新上架'
    },'compact')
}

function editService(m = {}) {
    const editing = !!m.id
    const preview = `<figure class="shop-preview" aria-label="资源库卡片预览">
        <div class="cover-photo"><img id="preview" src="${cover(m.image || 'studio-board',m.id)}" alt="服务封面预览">
            <span class="category-label" id="preview-category"></span>
        </div>
        <figcaption>
            <strong id="preview-name"></strong>
            <div class="between">${shopByline({shopName:user.displayName})}<b id="preview-price"></b></div>
        </figcaption>
    </figure>`
    editForm(editing ? '编辑服务' : '发布服务',`
        <div class="shop-art">
            <h3>服务封面</h3>
            ${coverPicker(m,preview)}
            <p class="shop-destination" id="shop-destination" aria-live="polite"></p>
        </div>
        <div class="shop-fields">
            <label class="field full">服务名称
                <input name="name" required maxlength="60" value="${esc(m.name)}" placeholder="如 法式花园婚礼布置" autocomplete="off">
            </label>
            <label class="field">服务分类
                <select name="category" required><option value="" disabled ${m.category ? '' : 'selected'}>请选择分类</option>${options(categories,m.category)}</select>
            </label>
            <label class="field">报价（元）${amountInput('price',m.price,'0.01')}</label>
            <label class="field full"><span>服务介绍 <small>选填</small></span>
                <textarea name="notes" maxlength="400" placeholder="介绍服务内容、适用场景和报价包含的项目">${esc(m.notes)}</textarea>
            </label>
            <label class="field full"><span>服务地区或地址 <small>选填</small></span>
                <input name="address" maxlength="100" value="${esc(editing ? m.address : user.city)}" placeholder="如 杭州市西湖区">
            </label>
            <label class="field">联系人
                <input name="contact" required maxlength="40" value="${esc(m.contact)}" placeholder="业务联系人">
            </label>
            <label class="field">联系电话
                <input name="phone" type="tel" required maxlength="25" value="${esc(editing ? m.phone : user.phone)}" placeholder="手机或固定电话">
            </label>
            <p class="full small muted shop-disclosure">${icon('eye',15)}联系人和电话会显示在服务详情中。</p>
        </div>
        ${planEditor()}`,editing ? '保存修改' : '确认发布',async data => {
            if (editing) Object.assign(data,{id:m.id,versionNo:m.versionNo})
            collectPlans(data)
            await post(editing ? '/seller/update' : '/seller/publish',data)
            if (!editing || (shopCategory.value && shopCategory.value !== data.category) || shopKeyword.value) clearShopFilters()
            if (currentPage==='services') await refreshShop()
            else location.hash='services'
            if (!editing) window.scrollTo(0,0)
            return m.published === false ? '服务已保存，仍为下架状态' :
                (editing ? '服务已更新' : '已发布到商家资源库') + ' · ' + data.category
        },'shop-editor')
    bindCoverAndPlans(m)
    const editor = $('#editor')
    const fields = editor.elements
    function previewListing() {
        const category = fields.category.value
        $('#preview-category').innerHTML = category ?
            icon(categoryIcons[categories.indexOf(category)],14) + esc(category) : '待选分类'
        $('#preview-name').textContent = fields.name.value.trim() || '服务名称'
        $('#preview-price').textContent = fields.price.validity.valid && fields.price.value ?
            '¥ ' + money(fields.price.value) + (editor.querySelectorAll('.plan-edit-row').length > 1 ? ' 起' : '') : '待报价'
        const destination = m.published === false ? '已下架，保存后不会自动上架。' :
            category ? (editing ? '保存至' : '发布至') + ' · 商家资源库 · ' + category : '选择分类后，服务会出现在对应栏目。'
        if ($('#shop-destination').textContent !== destination) $('#shop-destination').textContent = destination
    }
    for (const input of [fields.name, fields.contact, fields.phone]) {
        input.addEventListener('input',()=>input.setCustomValidity(''))
    }
    function checkRequired(input,label) {
        input.setCustomValidity(input.value.trim() ? '' : '请填写' + label)
    }
    fields.name.addEventListener('change',()=>checkRequired(fields.name,'服务名称'))
    fields.contact.addEventListener('change',()=>checkRequired(fields.contact,'联系人'))
    fields.phone.addEventListener('change',()=>{
        const value=fields.phone.value.trim()
        fields.phone.setCustomValidity(!value || (value.replace(/\D/g,'').length >= 5 && /^[0-9+() -]+$/.test(value)) ?
            '' : '请填写正确的手机或固定电话')
    })
    editor.addEventListener('input',previewListing)
    editor.addEventListener('change',previewListing)
    $('#add-plan').addEventListener('click',previewListing)
    $('#plan-rows').addEventListener('click',event=>{ if (event.target.closest('button')) previewListing() })
    previewListing()
}

shopCategory.insertAdjacentHTML('beforeend',options(categories,''))
shopCategory.onchange = searchShop
$('#shop-profile').onclick = () => editProfile()
$('#shop-add').onclick = () => editService()
$('#shop-search').onsubmit = event => { event.preventDefault(); searchShop() }
shopKeyword.oninput = event => {
    cancelShopSearch()
    $('#shop-clear').hidden = !shopKeyword.value
    if (!event.isComposing) shopTimer = setTimeout(searchShop,220)
}
shopKeyword.oncompositionend = () => {
    clearTimeout(shopTimer)
    shopTimer = setTimeout(searchShop,220)
}
$('#shop-clear').onclick = () => {
    shopKeyword.value = ''
    searchShop()
    shopKeyword.focus()
}
$('#shop-scopes').onclick = event => {
    const button = event.target.closest('[data-live]')
    if (!button) return
    shopLive = button.dataset.live
    searchShop()
}
shopResults.onclick = async event => {
    const button = event.target.closest('[data-action]')
    if (!button) return
    const action = button.dataset.action
    if (action === 'publish') return editService()
    if (action === 'retry') return refreshShop()
    if (action === 'clear') { clearShopFilters(); return refreshShop() }
    const item = shopItems.find(m=>m.id === Number(button.closest('[data-id]').dataset.id))
    if (!item) return
    if (action === 'edit') return editService(item)
    if (action === 'visibility') return confirmVisibility(item)
    if (action === 'preview') {
        try { await detail(item.id) }
        catch (error) { toast(error.message,true) }
    }
}
