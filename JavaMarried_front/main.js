const categories = ['婚礼场地','摄影摄像','花艺布置','婚纱礼服','化妆造型','婚礼甜品','婚礼策划','主持演艺','婚车租赁','珠宝首饰','其他']
const categoryIcons = ['church','camera','flower-2','shirt','palette','cake-slice','notebook-pen','music','car-front','gem','tags']
const dialog = $('#dialog')
const esc = escapeHTML
let user, expenses = []
let isAdmin = false, isSeller = false, isCustomer = false
const discard = $('#discard')
let initialForm = ''
let saving = false
let editingURL = ''
let currentPage = ''
$('.skip').onclick = event => {
    event.preventDefault()
    $('#page-content').focus()
}

const integerFormat = new Intl.NumberFormat('zh-CN')
const decimalFormat = new Intl.NumberFormat('zh-CN', {minimumFractionDigits:2, maximumFractionDigits:2})
function money(value) {
    const amount = Number(value)
    return (Number.isInteger(amount) ? integerFormat : decimalFormat).format(amount)
}

// 商家和支出共用分页器。数据再多也只生成首尾页及相邻页的按钮。
function drawPager(box, current, total, size, unit, go) {
    const pages = Math.ceil(total / size)
    box.hidden = pages <= 1
    if (box.hidden) return
    const buttons = [1, current-1, current, current+1, pages]
        .filter((n,i,a) => n >= 1 && n <= pages && a.indexOf(n) === i)
    box.innerHTML = `<span>共 ${total} ${unit}</span><div class="row">
        <button class="icon-btn" data-page="${current-1}" aria-label="上一页" ${current === 1 ? 'disabled' : ''}>${icon('chevron-left',16)}</button>
        ${buttons.map((n,i) => (i && n > buttons[i-1]+1 ? '…' : '') +
            `<button class="icon-btn" data-page="${n}" aria-label="第 ${n} 页" aria-current="${current === n ? 'page' : 'false'}">${n}</button>`).join('')}
        <button class="icon-btn" data-page="${current+1}" aria-label="下一页" ${current === pages ? 'disabled' : ''}>${icon('chevron-right',16)}</button>
    </div>`
    box.onclick = event => {
        const button = event.target.closest('button')
        if (!button || button.disabled || Number(button.dataset.page) === current) return
        go(Number(button.dataset.page))
    }
}

function options(values, selected) {
    return values.map(value => `<option ${selected === value ? 'selected' : ''}>${esc(value)}</option>`).join('')
}

function label(status) {
    const color = {'已合作':'green','待审核':'gold','待合作':'rose','已支付':'green','待支付':'gold','待结算':'rose','已确认':'green','已完成':'green','已拒绝':'rose','已取消':'gray','正常使用':'green','已停用':'rose'}
    return `<span class="badge ${color[status]}">${esc(status)}</span>`
}

function iconButton(action, title, symbol, extra = '') {
    return `<button type="button" class="icon-btn ${extra}" data-action="${action}" title="${title}" aria-label="${title}">${icon(symbol,17)}</button>`
}

function emptyState(symbol, title, subtitle, action, button) {
    return `<div class="blank"><span>${icon(symbol,28)}</span><h3>${title}</h3><p>${subtitle}</p>
        <button class="btn" data-action="${action}">${button}</button></div>`
}

// 使用原生 dialog，表单和确认操作共用弹窗。
function openDialog(title, body, kind = '') {
    if (discard.open) return
    clearToast()
    if (dialog.contains($('#toast'))) document.body.append($('#toast'))
    dialog.className = kind
    dialog.innerHTML = `<div class="dialog-head between"><h2 id="dialog-title">${esc(title)}</h2>
        ${iconButton('close','关闭','x')}</div>${body}`
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    if (matchMedia('(pointer:fine) and (min-width:741px)').matches) {
        const fields = dialog.querySelectorAll('input:not([type="hidden"],[type="file"],:disabled)')
        const target = Array.from(fields).find(input=>input.required && !input.value) || fields[0]
        target?.focus({preventScroll:true})
    }
}
dialog.addEventListener('close', () => {
    if (!dialog.open && dialog.contains($('#toast'))) {
        clearToast()
        document.body.append($('#toast'))
    }
})
function formSnapshot() {
    const form = $('#editor')
    return form ? JSON.stringify(Array.from(new FormData(form))) : ''
}

function unsaved() {
    return dialog.open && !!$('#editor') && initialForm !== formSnapshot()
}

function requestClose() {
    if (saving) return
    if (unsaved()) {
        discard.returnValue = ''
        discard.showModal()
    } else dialog.close()
}
discard.onclose = () => {
    const leave = discard.returnValue === 'discard'
    if (leave) dialog.close()
    if (editingURL) {
        if (leave) showPage()
        else history.pushState(null,'',editingURL)
        editingURL = ''
    }
}
dialog.addEventListener('click', event => {
    if (event.target.closest('[data-action="close"]')) requestClose()
})
dialog.oncancel = event => {
    event.preventDefault()
    requestClose()
}
window.addEventListener('beforeunload', event => {
    if (sessionEnded || (!unsaved() && !saving)) return
    event.preventDefault()
    event.returnValue = ''
})

function editForm(title, content, text, onSave, kind = '') {
    openDialog(title, `<form id="editor">
        <div class="form-body">${content}</div>
        <p class="error-text" role="alert" hidden></p>
        <div class="form-actions">
            <button class="btn" type="button" data-action="close">取消</button>
            <button class="btn primary" type="submit">${text}</button>
        </div></form>`, kind)
    const editor = $('#editor')
    initialForm = formSnapshot()
    editor.onsubmit = async event => {
        event.preventDefault()
        const submit = event.submitter || editor.querySelector('[type="submit"]')
        if (submit.disabled || saving) return
        const formData = Object.fromEntries(new FormData(editor))
        const originalLabel = submit.textContent
        saving = true
        submit.disabled = true
        submit.textContent = '处理中…'
        editor.querySelector('.form-body').inert = true
        const error = editor.querySelector('.error-text')
        error.hidden = true
        try {
            const message = await onSave(formData,submit)
            if (editor.isConnected) dialog.close()
            toast(message)
        } catch (e) {
            error.hidden = false
            error.textContent = e.message
            error.scrollIntoView({block:'nearest'})
        } finally {
            saving = false
            editor.querySelector('.form-body').inert = false
            submit.textContent = originalLabel
            submit.disabled = false
        }
    }
}

function removeRecord(type, item) {
    const vendor = type === 'merchant'
    const name = vendor ? '商家' : '支出'
    const warning = vendor ? '未结束的预约需要先处理，历史订单和客户已记的支出会保留。' : '预算统计会同步更新。'
    editForm('删除' + name, `<p>确认删除${name} #${item.id}「${esc(vendor ? item.name : item.title)}」？</p>
        <p class="muted">${warning}删除后无法恢复。</p>`, '确认删除', async () => {
        await post('/' + type + '/delete', {id:item.id})
        if (vendor) {
            await refreshMerchants()
        } else {
            expenses = expenses.filter(e => e.id !== item.id)
            renderBudget()
        }
        return name + '已删除'
    }, 'compact destructive')
}

function amountInput(name, value, min = '0') {
    return `<input name="${name}" type="number" step="0.01" min="${min}" max="9999999999.99"
        required value="${esc(value)}" placeholder="0.00" inputmode="decimal">`
}

function notesInput(value) {
    return `<label class="field full">备注<textarea name="notes" maxlength="400" placeholder="补充说明（选填）">${esc(value)}</textarea></label>`
}

const menu = $('#account-menu')
const quick = $('.quick-menu')
document.addEventListener('click', event => {
    if (!menu.contains(event.target)) menu.open = false
    if (!quick.contains(event.target)) quick.open = false
})
document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
        for (const popup of [menu,quick]) {
            if (!popup.open) continue
            popup.open = false
            popup.querySelector('summary').focus()
        }
    }
})
for (const popup of [menu, quick]) popup.addEventListener('focusout', event => {
    if (event.relatedTarget && !popup.contains(event.relatedTarget)) popup.open = false
})
$('#logout').onclick = async () => {
    try {
        await post('/user/logout')
        endSession()
    } catch (error) {
        toast(error.message, true)
    }
}

let routeVersion = 0
function displayIdentity() {
    const name = user.displayName || user.account
    $('#avatar').textContent = Array.from(name)[0].toUpperCase()
    $('#account').textContent = name
    $('#account-role').textContent = isAdmin ? '平台管理员' : isSeller ? '商家账号' : user.account === '体验账号' ? '共享体验' : '个人账号'
    $('#account-info').textContent = user.account === '体验账号' ? '共享示例，请勿填写私人信息' :
        (isAdmin ? '管理员 · ' : isSeller ? '商家 · ' : '客户 · ') + user.account
    $('#my-profile span').textContent = isSeller ? '店铺资料' : '个人资料'
    $('#change-password').hidden = user.account === '体验账号'
}

function setNavigation() {
    document.body.classList.toggle('admin',isAdmin)
    document.body.classList.toggle('seller',isSeller)
    $('#account-menu').hidden = $('nav').hidden = false
    $('#overview-tab').hidden = $('#users-tab').hidden = !isAdmin
    $('#role-badge').hidden = isCustomer
    $('#role-badge').textContent = isSeller ? '商家端' : '管理端'
    $('#services-tab').hidden = !isSeller
    $('#booking-tab').hidden = isSeller
    for (const id of ['home-tab','planner-tab','invitation-tab','budget-tab','go-shop','favorites','nav-tools','choose-date','bookable-only','compare-open','mobile-favorites','mobile-compare']) {
        $('#' + id).hidden = !isCustomer
    }
    $('#add').hidden = !isAdmin
    $('#nav-heading').textContent = isAdmin ? '平台运营' : isSeller ? '店铺管理' : '婚礼筹备'
    $('.brand').href = isAdmin ? '#overview' : isSeller ? '#services' : '#home'
    $('#vendor-tab span').textContent = $('#vendors h1').textContent = isAdmin ? '商家管理' : '商家资源库'
    $('#booking-tab span').textContent = $('#booking-title').textContent = isAdmin ? '预约管理' : '我的预约'
    displayIdentity()
    Suite.navigation()
    PageMenu.navigation()
    if (isCustomer) initComparison()
}

function markNavigation(route) {
    for (const link of $$('nav a')) {
        const current = link.hash === '#' + route
        link.setAttribute('aria-current',current ? 'page' : 'false')
        if (current) document.title = link.querySelector('span')?.textContent.trim() + ' · 禧联云'
    }
    Suite.mark(route)
    const selected=$('nav a[aria-current="page"]')
    if(selected && matchMedia('(min-width:741px)').matches)
        selected.scrollIntoView({block:'nearest'})
}

async function showPage() {
    const version = ++routeVersion
    PageMenu.clear()
    if (discard.open) discard.close()
    if (dialog.open) dialog.close()
    cancelSearch()
    cancelShopSearch()
    clearTimeout(orderTimer)
    clearTimeout(peopleTimer)
    menu.open = false
    quick.open = false
    $$('main.shell > section').forEach(el => el.hidden = true)
    $('#loading').hidden = false
    $('#loading').textContent = '正在读取婚礼资料…'
    try {
        const profile = await get('/user/me')
        if (version !== routeVersion) return
        if (currentAccount && (currentAccount !== profile.account || user.role !== profile.role)) return endSession('changed')
        user = profile
        currentAccount = profile.account
        isAdmin = user.role === 'ADMIN'
        isSeller = user.role === 'MERCHANT'
        isCustomer = user.role === 'CUSTOMER'
        if(!Suite.enabled())await Suite.capabilities()
        await PageMenu.read(version)
        if (version!==routeVersion) return
        setNavigation()
        const routes = isAdmin ? ['overview','merchants','bookings','users'] :
            isSeller ? ['services','merchants'] : ['home','planner','invitations','merchants','bookings','budget']
        const hasAssistant=!$('#assistant-tab').hidden
        if(Suite.hasAssistant() && typeof WeddingAssistant!=='undefined') WeddingAssistant.navigate(version)
        if(hasAssistant)routes.push('assistant')
        if(isAdmin&&PageMenu.managed())routes.push('pages')
        routes.push(...Suite.routes(),...PageMenu.routes())
        const requested = location.hash.slice(1)
        const route = routes.includes(requested) && PageMenu.allowed(requested) ? requested : routes[0]
        const unavailable=requested!==route && !PageMenu.allowed(requested)
        if (requested !== route) history.replaceState(null,'','#' + route)
        currentPage = route
        document.body.dataset.page = route
        const active = PageTools.isCustom(route) ? $('#custom-page') : Suite.includes(route) ? $('#suite-page') :
            route === 'merchants' ? $('#vendors') : $('#' + route)
        markNavigation(route)
        Suite.current()
        if (route === 'pages') await PageAdmin.load(version)
        if (PageTools.isCustom(route)) await PageMenu.open(route,version)
        if (Suite.includes(route)) await Suite.load(route)
        if (route === 'home' || route === 'planner') await loadPlanner(route)
        if (route === 'invitations') await loadInvitations()
        if (route === 'merchants') await searchMerchants()
        if (route === 'services') await loadShop()
        if (route === 'budget') {
            const data = await get('/expense/getAll')
            if (version !== routeVersion) return
            expenses = data.items
            user.budget = data.budget
            renderBudget()
        }
        if (route === 'bookings') await loadOrders()
        if (route === 'users') await loadUsers()
        if (route === 'assistant') {
            await WeddingAssistant.open(version)
            if(version===routeVersion)Suite.assistantTools()
        }
        if (route === 'overview') {
            await loadOverview()
            if(hasAssistant)WeddingAssistant.morning(version)
        }
        if (version !== routeVersion) return
        active.hidden = false
        $('#loading').hidden = true
        if (route === 'assistant') WeddingAssistant.shown()
        if (unavailable && $('#page-menu-note').hidden) toast('页面已下架或当前账号不可见，已返回工作台')
        PageMenu.checkSoon()
        if (route === 'budget' && (relatedMerchant || scrollToBills)) {
            scrollToBills = false
            $('.records').scrollIntoView({block:'start'})
        }
        else window.scrollTo(0,0)
    } catch (e) {
        if (version !== routeVersion || axios.isCancel(e)) return
        if(e.pageUnavailable) {
            history.replaceState(null,'',isSeller?'#services':isAdmin?'#overview':'#home')
            toast(e.message)
            return showPage()
        }
        $('#loading').innerHTML = esc(e.message) + '<button class="btn" id="retry">重新加载</button>'
        $('#retry').onclick = showPage
    }
}
window.addEventListener('hashchange', event => {
    if (saving) return history.pushState(null,'',event.oldURL)
    if (unsaved()) {
        editingURL ||= event.oldURL
        if (!discard.open) requestClose()
        return
    }
    showPage()
})
function startWorkspace() {
    if (readTab()?.tabId !== tab?.tabId) return location.reload()
    withTabLock(() => {
        if (!tab?.tabId) return endSession()
        showPage()
        return new Promise(resolve => window.addEventListener('pagehide', resolve, {once:true}))
    })
}
window.addEventListener('pageshow', event => { if (event.persisted) startWorkspace() })
document.addEventListener('DOMContentLoaded', startWorkspace)
