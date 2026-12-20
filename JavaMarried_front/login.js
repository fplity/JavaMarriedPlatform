const form = $('#auth')
let mode = 'login'

// start-preview.cmd 固定使用独立库。普通部署和 Live Server 保留原登录页。
const localPreview = ['127.0.0.1', 'localhost'].includes(location.hostname) && location.port === '18086'
const loginIntro = $('#intro').textContent
function showIntro(text) {
    const intro = $('#intro')
    if (!localPreview) {
        intro.textContent = text
        return
    }
    const back = document.createElement('a')
    back.className = 'link'
    back.href = 'http://127.0.0.1:8080/login.html'
    back.referrerPolicy = 'no-referrer'
    back.textContent = '用原账号登录日常版 →'
    intro.textContent = mode === 'login' ? '独立体验区与日常版不共用账号和资料。'
        : '本次操作仅在体验区生效。' + text
    intro.append(document.createElement('br'), back)
}
if (localPreview) showIntro(loginIntro)

function showError(message) {
    $('#form-error').textContent = message
    $('#form-error').hidden = !message
}
form.addEventListener('input', () => showError(''))

function fieldError(field, message) {
    showError(message)
    field.focus()
}

function showMode(next) {
    mode = next
    const login = mode === 'login'
    const reset = mode === 'reset'
    const title = login ? '欢迎回来' : reset ? '重置密码' : '创建账号'
    document.title = title + ' · 禧联云'
    $('#title').textContent = title
    showIntro(login ? loginIntro
        : reset ? '使用账号和恢复码设置新密码' : '账号可用 2 至 30 位汉字、字母、数字或下划线')
    $('#password-label').textContent = reset ? '新密码' : '密码'
    $('#password').placeholder = login ? '请输入密码' : '请设置 8 至 64 位密码'
    $('#password').minLength = login ? 1 : 8
    $('#password').autocomplete = login ? 'current-password' : 'new-password'
    $('#password').value = form.elements.repeat.value = form.elements.code.value = ''
    if ($('#password').type === 'text') $('#reveal').click()
    $('#repeat').hidden = login
    form.elements.repeat.required = !login
    $('#demo').hidden = $('#forgot').hidden = !login
    $('#recovery').hidden = !reset
    form.elements.code.required = reset
    $('#prompt').textContent = login ? '还没有账号？' : reset ? '' : '已有账号？'
    $('#switch').textContent = login ? '立即注册' : '返回登录'
    $('#submit').innerHTML = (login ? '登录' : reset ? '确认重置' : '注册') + icon('arrow-right')
    $('#receipt').hidden = true
    $('#code').textContent = ''
    form.hidden = false
    document.body.dataset.mode = mode
    showError('')
}

$('#reveal').onclick = function () {
    const visible = $('#password').type === 'text'
    $('#password').type = visible ? 'password' : 'text'
    this.innerHTML = icon(visible ? 'eye-off' : 'eye')
    this.setAttribute('aria-label', visible ? '显示密码' : '隐藏密码')
}
$('#switch').onclick = () => showMode(mode === 'login' ? 'register' : 'login')
$('#forgot').onclick = () => showMode('reset')
$('#done').onclick = () => {
    showMode('login')
    $('#password').focus()
}
$('#copy').onclick = async () => {
    try {
        await navigator.clipboard.writeText($('#code').textContent)
        toast('恢复码已复制')
    } catch {
        toast('请选中恢复码手动复制', true)
    }
}

async function loginTab(action, data) {
    // 多个新标签同时首次登录时，等前一页的 HttpOnly Cookie 落地后再发下一次请求。
    const login = () => withTabLock(async () => {
        const result = await post('/user/' + action, data)
        const {tabId, imageKey} = result
        if (!tabId || !imageKey) throw new Error('请重启更新后的后端，再重新登录')
        try { sessionStorage.setItem(tabKey, JSON.stringify({tabId, imageKey})) }
        catch { throw new Error('请允许浏览器使用站点存储后重新登录') }
        return result
    })
    return navigator.locks ? navigator.locks.request('JavaMarried-login', login) : login()
}

async function authenticate(action) {
    if ($('#submit').disabled) return
    const data = {account: form.elements.account.value.trim(), password: $('#password').value}
    if (action !== 'demo' && !/^[a-zA-Z0-9_\p{Script=Han}]{2,30}$/u.test(data.account)) {
        return fieldError(form.elements.account,'账号限 2 至 30 位汉字、字母、数字或下划线')
    }
    if (action === 'reset') {
        data.code = form.elements.code.value.trim()
        if (!/^[0-9a-f]{24}$/i.test(data.code)) return fieldError(form.elements.code,'请填写完整的 24 位恢复码')
    }
    if (['register', 'reset'].includes(action)) {
        if (data.password.length < 8 || !data.password.trim()) return fieldError($('#password'),'请设置 8 至 64 位密码，不能全为空格')
        if (data.password !== form.elements.repeat.value) return fieldError(form.elements.repeat,'两次输入的密码不一致')
    }
    showError('')
    const button = action === 'demo' ? $('#demo') : $('#submit')
    const label = button.innerHTML
    $$('form button').forEach(b => b.disabled = true)
    button.textContent = '请稍候…'
    try {
        const result = ['login','demo'].includes(action)
            ? await loginTab(action, action === 'demo' ? {} : data)
            : await post('/user/' + action, data)
        if (result.code) {
            $('#password').value = form.elements.repeat.value = form.elements.code.value = ''
            form.hidden = true
            showError('')
            $('#title').textContent = action === 'register' ? '注册成功' : '密码已重置'
            showIntro('请妥善保存本次恢复码。忘记密码时需要使用，离开此页后无法再次查看。')
            $('#code').textContent = result.code
            $('#receipt').hidden = false
        } else {
            location.replace(result.role === 'ADMIN' ? 'main.html#overview' :
                result.role === 'MERCHANT' ? 'main.html#services' : 'main.html#home')
        }
    } catch (error) {
        showError(error.message)
    } finally {
        $$('form button').forEach(b => b.disabled = false)
        button.innerHTML = label
    }
}

form.onsubmit = event => {
    event.preventDefault()
    authenticate(mode)
}
$('#demo').onclick = () => authenticate('demo')
if (new URLSearchParams(location.search).has('expired')) showError('登录已过期，请重新登录')
if (new URLSearchParams(location.search).has('disabled')) showError('当前账号已停用，请联系管理员。原有资料已保留。')
if (new URLSearchParams(location.search).has('changed')) showError('当前账号已变更，请重新登录')
if (new URLSearchParams(location.search).has('updated')) toast('密码已更新，请重新登录')
