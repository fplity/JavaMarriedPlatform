// 前后端分别打开时，请在 VS Code 的 Live Server 中使用 5500 或 5501 端口。
if (location.protocol === 'file:') location.replace('http://127.0.0.1:8080/login.html')
const apiPort = ['5500', '5501'].includes(location.port) ? '8080' : location.port
const baseURL = location.protocol + '//' + location.hostname + (apiPort ? ':' + apiPort : '') + '/JavaMarried'
const http = axios.create({baseURL, withCredentials: true, timeout: 15000})
const $ = selector => document.querySelector(selector)
const $$ = selector => Array.from(document.querySelectorAll(selector))
// 键盘连续切换立即到位，下一次实际指针输入再启用过渡。
document.addEventListener('keydown', event => {
    if (!event.isComposing && !event.repeat) document.documentElement.toggleAttribute('data-keyboard', true)
}, true)
document.addEventListener('pointerdown', () => document.documentElement.removeAttribute('data-keyboard'), true)
document.addEventListener('pointermove', () => {
    if (document.documentElement.hasAttribute('data-keyboard')) document.documentElement.removeAttribute('data-keyboard')
}, {capture:true, passive:true})
let currentAccount = ''
let sessionEnded = false

// Cookie 仍由浏览器管理。这里只保存本标签页的登录编号和只用于封面的图片编号。
const tabKey = 'JavaMarried-tab'
function readTab() {
    try { return JSON.parse(sessionStorage.getItem(tabKey)) } catch { return null }
}
let tab = readTab()
http.interceptors.request.use(config => {
    config.headers['X-Wedding-Tab'] = tab?.tabId || 'new'
    return config
})

function endSession(reason = '') {
    if (sessionEnded) return
    sessionEnded = true
    try {
        if (readTab()?.tabId === tab?.tabId) sessionStorage.removeItem(tabKey)
    } catch {}
    location.replace('login.html' + (reason ? '?' + reason + '=1' : ''))
}

// 浏览器“复制标签页”会连同 sessionStorage 一起复制。原页面仍打开时，新页面单独登录。
function withTabLock(action) {
    if (!tab?.tabId || !navigator.locks) return action()
    return navigator.locks.request('JavaMarried-tab-' + tab.tabId, {ifAvailable:true}, lock => {
        if (!lock) {
            sessionStorage.removeItem(tabKey)
            tab = null
        }
        return action()
    })
}

// 与课堂相同，GET 用 params 传参，写入操作使用 POST 表单。
async function get(path, params = {}, signal) {
    if (currentAccount) params = {...params,expectedAccount:currentAccount}
    const result = await http.get(path, {params, signal})
    return result.data
}

async function post(path, data = {}) {
    const form = new URLSearchParams(data)
    if (currentAccount) form.set('expectedAccount', currentAccount)
    const result = await http.post(path, form, {
        headers: {'X-Requested-With': 'XMLHttpRequest'}
    })
    return result.data
}

http.interceptors.response.use(response => response, err => {
    if (axios.isCancel(err)) return Promise.reject(err)
    if (err.response?.status === 401 && location.pathname.endsWith('main.html')) {
        const flags = err.response.data
        endSession(flags?.disabled ? 'disabled' : flags?.changed ? 'changed' : 'expired')
    }
    const message = err.response?.data?.message || (err.code === 'ECONNABORTED'
        ? '请求超时，请刷新确认记录是否保存' : err.response ? '请求失败，请稍后重试' : '无法连接服务器，请确认后端已启动')
    const error = new Error(message)
    error.status = err.response?.status
    if (err.response?.data?.pageUnavailable) {
        error.pageUnavailable = true
        window.dispatchEvent(new Event('page-unavailable'))
    }
    return Promise.reject(error)
})

function icon(name, size = 18) {
    return `<svg width="${size}" height="${size}" class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"></use></svg>`
}

function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, c => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[c])
}

let toastTimer
function clearToast() {
    clearTimeout(toastTimer)
    $('#toast').hidden = true
}
function toast(message, error = false, undo = null) {
    const box = $('#toast')
    clearTimeout(toastTimer)
    const host = document.querySelector('dialog[open]') || document.body
    if (box.parentElement !== host) host.append(box)
    box.className = error ? 'toast error' : 'toast'
    box.innerHTML = icon(error ? 'circle-alert' : 'circle-check') + escapeHTML(message)
    const pause = () => clearTimeout(toastTimer)
    const held = () => box.contains(document.activeElement) ||
        (matchMedia('(hover:hover) and (pointer:fine)').matches && box.matches(':hover'))
    const hideLater = () => {
        pause()
        if (box.hidden || held()) return
        toastTimer = setTimeout(() => {
            if (!held()) clearToast()
        }, undo ? 6000 : error ? 5000 : 3100)
    }
    if (undo) {
        const button = document.createElement('button')
        button.textContent = '撤销'
        button.onclick = () => { clearToast(); undo() }
        button.onfocus = pause
        button.onblur = hideLater
        box.append(button)
    }
    box.hidden = false
    box.onmouseenter = () => { if (held()) pause() }
    box.onmouseleave = hideLater
    hideLater()
}

$$('[data-icon]').forEach(el => el.outerHTML = icon(el.dataset.icon, el.dataset.size || 18))
