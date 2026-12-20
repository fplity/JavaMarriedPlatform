// 外框负责命中与测量，内层卡片负责倾斜，避免卡片移动后反过来改变指针的位置。
(() => {
    const page = document.querySelector('#page-content')
    const mode = document.querySelector('#card-tilt-mode')
    const root = document.documentElement
    const mouse = matchMedia('(hover: hover) and (pointer: fine)')
    const reduce = matchMedia('(prefers-reduced-motion: reduce)')
    const key = 'JavaMarried-card-tilt'
    // 本机演示首次打开就能体验轻倾。部署到其他站点时默认跟随系统。
    const defaultMode = ['127.0.0.1', 'localhost', '[::1]'].includes(location.hostname) ? 'on' : 'system'
    let slot, frame, clientX, clientY

    function reset() {
        if (frame) cancelAnimationFrame(frame)
        frame = 0
        slot?.firstElementChild?.style.removeProperty('transform')
        slot = null
    }

    function applyMode() {
        reset()
        const enabled = mode.value === 'on' || (mode.value === 'system' && !reduce.matches)
        root.toggleAttribute('data-card-tilt', mouse.matches && enabled)
    }
    function readMode(value) {
        mode.value = ['on', 'off', 'system'].includes(value) ? value : defaultMode
        applyMode()
    }
    let stored
    try { stored = localStorage.getItem(key) } catch {}
    readMode(stored)
    mode.addEventListener('change', () => {
        applyMode()
        try {
            // 「跟随系统」也是明确的选择，刷新后不能回到本机默认值。
            localStorage.setItem(key, mode.value)
        } catch {
            toast('卡片轻倾设置仅在当前页面生效')
        }
    })
    window.addEventListener('storage', event => {
        if (event.key === key || event.key === null) readMode(event.newValue)
    })
    mouse.addEventListener('change', applyMode)
    reduce.addEventListener('change', applyMode)

    function draw() {
        frame = 0
        if (!slot?.isConnected || slot.closest('[hidden], [inert]')) return reset()
        const {left, top, width, height} = slot.getBoundingClientRect()
        if (!width || !height) return reset()
        const unit = n => Math.max(-1, Math.min(1, 2 * n - 1))
        const x = unit((clientX - left) / width)
        const y = unit((clientY - top) / height)
        // 鼠标靠近的边缘略微抬起。较高的喜帖缩小平面转角，保持四角在卡片间距内。
        const depth = Math.max(920, Math.round(height * 3), Math.round(width * 2.5))
        const pitch = (2.35 * y - .85).toFixed(2)
        const yaw = (-3.5 * x).toFixed(2)
        // 停在正中也保留一点可见的转角，越靠近两侧越由鼠标位置决定。
        const lean = x + .4 * (1 - Math.abs(x)) ** 2
        const roll = (-lean * Math.min(1.2, 420 / height)).toFixed(2)
        slot.firstElementChild.style.transform = `perspective(${depth}px) translateY(-3px) rotateX(${pitch}deg) rotateY(${yaw}deg) rotateZ(${roll}deg)`
    }

    function track(event) {
        if (event.pointerType !== 'mouse' || event.buttons || !root.hasAttribute('data-card-tilt')) return
        const next = event.target.closest('[data-tilt]')
        if (next !== slot) reset()
        if (!next || root.hasAttribute('data-keyboard')) return
        slot = next
        clientX = event.clientX
        clientY = event.clientY
        if (!frame) frame = requestAnimationFrame(draw)
    }

    page.addEventListener('pointerover', track, {passive:true})
    page.addEventListener('pointermove', track, {passive:true})
    page.addEventListener('pointerout', event => {
        if (slot && !slot.contains(event.relatedTarget)) reset()
    })
    page.addEventListener('pointerdown', event => {
        // 独立小按钮按下时固定卡片角度，封面拖动则让位给换档手势。
        if (event.pointerType !== 'mouse' || event.target.closest('.name, .inv-use, .folio')) return reset()
        if (frame) cancelAnimationFrame(frame)
        frame = 0
    }, true)
    window.addEventListener('keydown', reset, true)
    for (const type of ['pointercancel','hashchange','resize','blur','pagehide']) {
        window.addEventListener(type, reset)
    }
    window.addEventListener('scroll', reset, {capture:true, passive:true})
})()
