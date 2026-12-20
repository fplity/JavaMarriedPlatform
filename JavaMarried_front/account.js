// 个人资料与管理端使用相同的表单。账号归属和角色由服务器决定。
function editProfile(person = user, managing = false) {
    menu.open = false
    const customer = person.role === 'CUSTOMER'
    const seller = person.role === 'MERCHANT'
    const demo = person.account === '体验账号'
    editForm(seller ? '店铺资料' : managing ? '修改用户资料' : '个人资料', `
        <div class="full identity-box row">
            <span class="round-mark">${icon(customer ? 'user-round' : seller ? 'store' : 'shield-check',21)}</span>
            <div><strong>${esc(person.account)}</strong><p class="small muted">${demo ? '共享体验账号，请勿填写真实私人信息' : customer ? '客户账号' : seller ? '商家账号' : '系统管理员'}</p></div>
        </div>
        <label class="field">${seller ? '店铺名称' : '昵称'}<input name="displayName" maxlength="40" value="${esc(person.displayName)}"
            ${seller ? 'required placeholder="填写公开店名"' : 'placeholder="怎么称呼你"'}></label>
        <label class="field">联系电话<input type="tel" name="phone" maxlength="25" value="${esc(person.phone)}" placeholder="${seller ? '常用业务电话' : '用于预约联系'}"></label>
        <label class="field ${customer ? '' : 'full'}">所在城市<input name="city" maxlength="40" value="${esc(person.city)}" placeholder="如杭州"></label>
        ${customer ? `<label class="field">婚礼日期<input type="date" min="1900-01-01" max="9999-12-31" name="weddingDate" value="${esc(person.weddingDate)}"></label>
            <p class="full small muted">预约时会带入昵称、电话与婚期，可在提交前单独修改。</p>` : ''}
        ${seller ? '<p class="full small muted">店名会显示在所有服务中。电话和城市仅在新建服务时自动填入，已发布的联系方式保持不变。</p>' : ''}`,
        '保存资料', async data => {
            if (managing) {
                await post('/admin/profile',{...data,id:person.id})
                await refreshUsers()
            } else {
                user = await post('/user/profile',data)
                displayIdentity()
                if (currentPage === 'home' || currentPage === 'planner') renderPlanner()
                if (currentPage === 'home') loadCuration(routeVersion)
                if (location.hash === '#users') await refreshUsers()
                if (currentPage === 'services') await refreshShop()
                if (isSeller && currentPage === 'merchants') await refreshMerchants()
            }
            return '资料已更新'
        })
}
$('#my-profile').onclick = () => editProfile()
$('#change-password').onclick = () => changePassword()
function changePassword() {
    menu.open = false
    editForm('修改密码', `
        <label class="field">当前密码<input type="password" name="oldPassword" required autocomplete="current-password" maxlength="64"></label>
        <label class="field">新密码<input type="password" name="newPassword" required autocomplete="new-password" minlength="8" maxlength="64" placeholder="请输入 8 至 64 位新密码"></label>
        <label class="field">确认新密码<input type="password" name="repeat" required autocomplete="new-password" minlength="8" maxlength="64"></label>
        <p class="muted small">修改成功后，请在所有设备上使用新密码重新登录。</p>`, '修改并重新登录', async data => {
        if (data.newPassword !== data.repeat) throw new Error('两次输入的新密码不一致')
        await post('/user/password',{oldPassword:data.oldPassword,newPassword:data.newPassword})
        endSession('updated')
        return '密码已更新'
    },'compact')
}

function resetUserPassword(person) {
    editForm('重置密码', `
        <p>确认将账号「<strong>${esc(person.account)}</strong>」的密码重置为 <strong>123</strong> 吗？</p>
        <p class="muted">原密码将失效，用户需要在所有设备上重新登录。${person.enabled ? '' : '账号将保持停用，重新启用后才能登录。'}</p>`,
        '确认重置', async () => {
            await post('/admin/resetPassword',{id:person.id})
            return `账号「${person.account}」的密码已重置为 123`
        }, 'compact')
}

let peopleTimer, peoplePage = 1, peopleRequest = 0, people = []
function personRow(p) {
    const admin = p.role === 'ADMIN'
    const seller = p.role === 'MERCHANT'
    const name = p.displayName || p.account
    return `<div class="person-line" data-id="${p.id}">
        <div class="person-cell row">
            <span class="round-mark ${admin ? 'staff' : ''}">${admin ? icon('shield-check',18) : esc(Array.from(name)[0].toUpperCase())}</span>
            <div><strong title="${esc(name)}">${esc(name)}</strong><small>${esc(p.account)} · #${p.id}</small></div>
        </div>
        <span class="user-type">${admin ? '管理员' : seller ? '商家' : p.account === '体验账号' ? '体验客户' : '客户'}</span>
        <div class="person-contact"><span>${esc(p.phone || '未留电话')}</span><small>${esc(p.city || '未填写城市')}</small></div>
        <div class="user-wedding">${admin || seller ? '—' : esc(p.weddingDate || '未定婚期')}</div>
        <span class="user-orders">${admin || seller ? '—' : p.bookingCount ?
            `<button class="link" data-action="orders" aria-label="查看 ${esc(p.account)} 的 ${p.bookingCount} 笔预约">${p.bookingCount} 笔 ${icon('arrow-up-right',13)}</button>` : '0 笔'}</span>
        <div class="user-status">${label(p.enabled ? '正常使用' : '已停用')}</div>
        <div class="person-actions row">
            <button class="link" data-action="profile">编辑</button>
            ${(p.role === 'CUSTOMER' || seller) && p.account !== '体验账号' ?
                `<button class="link" data-action="reset-password" aria-label="重置密码（${esc(p.account)}）">重置密码</button>` : ''}
            ${admin ? '<span class="muted small">本人</span>' :
                `<button class="link ${p.enabled ? 'stop' : 'start'}" data-action="toggle">${p.enabled ? '停用' : '启用'}</button>`}
        </div>
    </div>`
}
async function loadUsers() {
    const index = ++peopleRequest
    const route = routeVersion
    const data = await get('/admin/users',{page:peoplePage,keyword:$('#user-query').value.trim(),state:$('#user-state').value})
    if (route !== routeVersion || index !== peopleRequest) return
    people = data.items
    peoplePage = data.page
    $('#user-count').textContent = data.total + ' 人'
    $('#user-rows').innerHTML = people.length ?
        `<div class="person-line people-head"><span>用户 / 账号</span><span>角色</span><span>联系方式</span><span>婚礼日期</span><span>预约数</span><span>账号状态</span><span>操作</span></div>`
        + people.map(personRow).join('') :
        emptyState('user-round','没有匹配的用户','试试其他账号、昵称、电话或城市。','reset','清空筛选')
    drawPager($('#user-pager'),data.page,data.total,data.pageSize,'人',n => {
        peoplePage = n
        refreshUsers()
        window.scrollTo(0,0)
    })
}
async function refreshUsers() {
    clearTimeout(peopleTimer)
    try { await loadUsers() }
    catch (error) {
        $('#user-pager').hidden = true
        $('#user-rows').innerHTML = emptyState('circle-alert','读取用户失败',esc(error.message),'retry','重新加载')
    }
}
function searchUsers() {
    peoplePage = 1
    refreshUsers()
}
$('#user-query').oninput = () => {
    clearTimeout(peopleTimer)
    peopleTimer = setTimeout(searchUsers,220)
}
$('#user-state').onchange = searchUsers
$('#refresh-users').onclick = refreshUsers
$('#user-rows').onclick = event => {
    const btn = event.target.closest('[data-action]')
    if (!btn) return
    const action = btn.dataset.action
    if (action === 'retry') return refreshUsers()
    if (action === 'reset') {
        $('#user-query').value = $('#user-state').value = ''
        return searchUsers()
    }
    const person = people.find(p => p.id === Number(btn.closest('[data-id]').dataset.id))
    if (action === 'orders') return openOrders('',null,person)
    if (action === 'profile') return person.role === 'ADMIN' ? editProfile() : editProfile(person,true)
    if (action === 'reset-password') return resetUserPassword(person)
    if (action !== 'toggle') return
    const verb = person.enabled ? '停用' : '启用'
    const warning = person.role === 'MERCHANT' ?
        (person.enabled ? '商家将退出登录，店内所有服务会从资源库隐藏。已有预约和服务资料会保留。' : '商家可重新登录，原先上架的服务会重新显示在资源库中。') :
        (person.enabled ? '原登录会话将失效。预约、收藏和预算会继续保留，之后可以重新启用。' : '用户可使用原账号和密码重新登录。')
    editForm(verb + '账号',`<p>确认${verb}「${esc(person.account)}」的账号吗？</p>
        <p class="muted">${warning}</p>`,
        '确认' + verb,async () => {
            await post('/admin/enabled',{id:person.id,enabled:!person.enabled})
            await refreshUsers()
            return '账号已' + verb
        },'compact')
}
