// 在原卡片内同步封面、报价与规格，保留按钮、焦点和滚动位置。
const activeCardPlans = new WeakMap()
function displayPlan(m) {
    return previewPlan(m, merchantPage.keyword || '', maxPrice, activeCardPlans.get(m))
}
function cardPrice(m, plan, asList = false) {
    const price = money(plan?.price ?? m.price)
    const from = plan?.planNo === 1 && plansFor(m).length > 1
    if (asList) return '¥ ' + price + (from ? ' 起' : '')
    return '<small>¥</small> ' + price + (from ? '<small class="price-from">起</small>' : '')
}
function cardCoverTools(m, plan) {
    const offers = previewPlans(m, maxPrice)
    const canStep = offers.length > 1
    const showName = plan && (category || plan.planNo !== 1 || activeCardPlans.has(m))
    const label = showName ? plan.title : m.category
    const title = esc(m.name)
    const index = offers.indexOf(plan)
    const info = canStep && offers.length < m.plans.length ? '预算内方案' : '服务方案'
    return `<span class="category-label">${icon(categoryIcons[categories.indexOf(m.category)],14)}<span>${esc(label)}</span></span>
        ${canStep ? `<div class="card-steps" role="group" aria-label="${title}的${info}预览">
            ${stepButton(title, offers, index, -1)}
            <span class="step-count" aria-hidden="true"><b>${index+1}</b><span>/</span>${offers.length}</span>
            ${stepButton(title, offers, index, 1)}
        </div>` : ''}
        <div class="photo-tools">${compareToggle(m)}${favoriteButton(m)}</div>
        <span class="card-notice" aria-hidden="true"></span>`
}

function cardButtonLabel(m) {
    const count = plansFor(m).length
    const eligible = previewPlans(m,maxPrice).length
    return eligible < count ? '全部 ' + count + ' 套' : count + ' 套方案'
}
function stepLabel(offers, index, delta) {
    const next = offers[(index + delta + offers.length) % offers.length]
    return next.title + ' · ¥' + money(next.price)
}
function stepButton(title, offers, index, delta) {
    const previous = delta < 0
    const description = esc(stepLabel(offers, index, delta))
    return `<button type="button" data-step="${delta}" aria-label="${title}，${previous?'上一套':'下一套'}方案"
        aria-description="${description}">${icon(previous?'chevron-left':'chevron-right',16)}<span aria-hidden="true" class="step-hint">${description}</span></button>`
}

// 显式选择优先于当前搜索命中项。重新搜索时先展示与新关键词相符的方案。
onPlanChange = (m, plan) => {
    const thumb = document.querySelector(`#comparison-tray [data-remove="${m.id}"] img`)
    if (thumb) updatePlanPhoto(thumb, m, plan)
    if (currentPage !== 'merchants') return
    const item = merchantPage.items.find(row => row.id === m.id)
    const visible = results.querySelector(`[data-id="${m.id}"]`)
    if (!item || !visible) return
    const offer = previewPlans(item, maxPrice).find(p => p.revision === plan.revision)
    if (!offer) return
    activeCardPlans.set(item, offer.revision)
    const list = visible.matches('tr')
    updatePlanPhoto(visible.querySelector(list ? '.thumb' : '.cover-photo img'), item, offer)
    const amount = visible.querySelector(list ? '.list-price' : '.price')
    amount.innerHTML = cardPrice(item, offer, list)
    amount.classList.toggle('wide-price', Number(offer.price) >= 10000000)
    if (list) return
    visible.querySelector('.category-label span').textContent = offer.title
    const spec = visible.querySelector('.card-spec')
    spec.textContent = offer.summary
    spec.title = offer.title + ' · ' + offer.summary
    const counter = visible.querySelector('.step-count b')
    if (counter) {
        const offers = previewPlans(item, maxPrice)
        const i = offers.indexOf(offer)
        counter.textContent = i + 1
        for (const arrow of visible.querySelectorAll('[data-step]')) {
            const text = stepLabel(offers, i, Number(arrow.dataset.step))
            arrow.setAttribute('aria-description', text)
            arrow.querySelector('.step-hint').textContent = text
        }
    }
    visible.classList.toggle('has-choice', offer.planNo !== 1)
}

function cycleCard(card, direction) {
    const m = merchantPage.items.find(row => row.id === Number(card.dataset.id))
    if (!m || results.inert || card.getAttribute('aria-busy') === 'true') return
    const offers = previewPlans(m, maxPrice)
    if (offers.length < 2) return
    const index = offers.indexOf(displayPlan(m))
    const next = direction === 'Home' ? 0 : direction === 'End' ? offers.length - 1 :
        (index + direction + offers.length) % offers.length
    if (index === next) return
    const plan = rememberPlan(m, offers[next].planNo)
    const status = $('#card-readout')
    const announcement = `${m.name}，第 ${next+1} 套，共 ${offers.length} 套，${plan.title}，${plan.summary}，报价 ${money(plan.price)} 元`
    const arrow = card.querySelector('[data-step]')
    if (!arrow || card.querySelector('.card-notice.pending') ||
        !cardNotice(arrow, '第 ' + (next+1) + ' 套 · ¥' + money(plan.price), false, announcement)) {
        status.textContent = announcement
    }
}

results.addEventListener('keydown', event => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    const action = event.target.closest('.name, .view-plans, [data-step]')
    const card = action?.closest('.merchant-card')
    if (!card?.querySelector('.card-steps')) return
    const delta = {ArrowLeft:-1, ArrowRight:1, Home:'Home', End:'End'}[event.key]
    if (!delta || (!action.hasAttribute('data-step') && typeof delta !== 'number')) return
    event.preventDefault()
    cycleCard(card, delta)
})

// 指针再次移到同一箭头时，可以重新看到下一套报价。
results.addEventListener('transitionend', event => {
    if (event.propertyName !== 'opacity' || !event.target.matches('.step-hint')) return
    const arrow = event.target.closest('[data-step]')
    if (arrow?.matches(':hover:not([data-used])')) arrow.closest('.card-steps').dataset.preview = ''
})
results.addEventListener('pointerout', event => {
    const arrow = event.target.closest('[data-step]')
    if (arrow && !arrow.contains(event.relatedTarget)) arrow.removeAttribute('data-used')
    const steps = event.target.closest('.card-steps')
    if (steps && !steps.contains(event.relatedTarget)) delete steps.dataset.preview
})

// 只在封面响应明确的水平拖动。保留原生纵向滚动与双指缩放，不接管图片上的按钮。
function swipeStep(dx, dy, elapsed = 0) {
    const distance = Math.abs(dx)
    const flick = distance >= 24 && elapsed > 0 && distance / elapsed > .11
    if ((!flick && distance < 42) || distance < Math.abs(dy) * 1.6) return 0
    return dx < 0 ? 1 : -1
}
let cardSwipe, swipedButton
function cancelCardSwipe() {
    if (cardSwipe) {
        delete cardSwipe.card.dataset.swipe
        delete cardSwipe.card.dataset.dragging
        if (cardSwipe.image) cardSwipe.image.style.removeProperty('transform')
    }
    cardSwipe = null
}
results.addEventListener('pointerdown', event => {
    cancelCardSwipe()
    swipedButton = null
    if (!event.isPrimary || event.button !== 0) return
    const button = event.target.closest('.name')
    const card = button?.closest('.merchant-card')
    if (!card?.querySelector('.card-steps')) return
    const frame = card.querySelector('.cover-photo')
    const photo = frame.getBoundingClientRect()
    if (event.clientY < photo.top || event.clientY > photo.bottom) return
    cardSwipe = {id:event.pointerId, x:event.clientX, y:event.clientY, start:event.timeStamp,
        button, card, step:0, width:photo.width, image:frame.querySelector('img'),
        motion:!matchMedia('(prefers-reduced-motion: reduce)').matches}
})
results.addEventListener('pointermove', event => {
    const drag = cardSwipe
    if (!drag || event.pointerId !== drag.id) return
    if (!event.buttons) return cancelCardSwipe()
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y
    if (!drag.captured) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) {
            swipedButton = drag.button
            return cancelCardSwipe()
        }
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.6) return
        drag.button.setPointerCapture(event.pointerId)
        drag.captured = true
        drag.card.dataset.dragging = ''
        swipedButton = drag.button
    }
    if (drag.motion && drag.image && drag.width) {
        const offset = 4 * Math.tanh(3 * dx / drag.width)
        drag.image.style.transform = 'translateX(' + offset + '%) scale(1.08)'
    }
    const step = swipeStep(dx, dy, event.timeStamp - drag.start)
    if (step === drag.step) return
    drag.step = step
    if (step) {
        drag.card.dataset.swipe = step
    } else delete drag.card.dataset.swipe
})
results.addEventListener('pointercancel', cancelCardSwipe)
results.addEventListener('lostpointercapture', cancelCardSwipe)
results.addEventListener('pointerup', event => {
    const start = cardSwipe
    cancelCardSwipe()
    if (!start || event.pointerId !== start.id || !start.card.isConnected) return
    const dx = event.clientX - start.x
    const dy = event.clientY - start.y
    const delta = swipeStep(dx, dy, event.timeStamp - start.start)
    if (Math.max(Math.abs(dx),Math.abs(dy)) > 12) swipedButton = start.button
    if (delta) cycleCard(start.card, delta)
})
function wasCardSwipe(event) {
    if (event.detail === 0 || !swipedButton || !swipedButton.contains(event.target)) return false
    swipedButton = null
    return true
}

// 成功提示只出现在刚刚操作的照片上。错误仍由全局提示显示，避免被翻页或筛选吞掉。
const noticeTimers = new WeakMap()
function cardNotice(button, message, pending = false, announcement = '') {
    const card = button.closest('.merchant-card')
    const notice = card?.querySelector('.card-notice')
    if (!notice?.isConnected || dialog.open || currentPage !== 'merchants') return false
    clearTimeout(noticeTimers.get(notice))
    notice.innerHTML = icon(pending ? 'clock' : 'check', 14) + esc(message)
    $('#card-readout').textContent = announcement || card.getAttribute('aria-label') + '，' + message
    notice.classList.toggle('pending', pending)
    notice.classList.add('shown')
    if (!pending) noticeTimers.set(notice, setTimeout(() => {
        notice.classList.remove('shown')
        noticeTimers.delete(notice)
    }, 1600))
    return true
}

async function openCardDetail(button, m) {
    const row = button.closest('[data-id]')
    if (row.getAttribute('aria-busy') === 'true') return
    row.setAttribute('aria-busy','true')
    const delayed = setTimeout(() => cardNotice(button, '正在载入…', true), 220)
    try {
        await detail(m.id, displayPlan(m), row)
    } finally {
        clearTimeout(delayed)
        row.removeAttribute('aria-busy')
        row.querySelector('.card-notice.pending')?.classList.remove('pending','shown')
    }
}

// 详情照片使用独立的原生对话框。保留底层的方案、报价、滚动位置和焦点。
function detailPhoto(m, plan) {
    return `<button type="button" class="view-photo" aria-label="放大查看${esc(m.name)}的封面" aria-haspopup="dialog">
        <img class="detail-img" src="${planCover(m,plan)}" alt="${esc(plan ? m.name + ' · ' + plan.title : m.name)}">
        <span>${icon('expand',16)}</span>
    </button>`
}
const photoViewer = $('#photo-viewer')
dialog.addEventListener('click', event => {
    const trigger = event.target.closest('.view-photo')
    if (!trigger || photoViewer.open) return
    const source = trigger.querySelector('img')
    const image = photoViewer.querySelector('img')
    image.src = source.getAttribute('src')
    image.alt = source.alt
    $('#photo-title').textContent = source.alt
    photoViewer.showModal()
})
photoViewer.querySelector('button').onclick = () => photoViewer.close()
photoViewer.addEventListener('click', event => {
    if (event.target === photoViewer || event.target.matches('img')) photoViewer.close()
})
photoViewer.addEventListener('close', () => {
    if (!photoViewer.open) photoViewer.querySelector('img').removeAttribute('src')
})
dialog.addEventListener('close', () => {
    if (photoViewer.open) photoViewer.close()
})
window.addEventListener('hashchange', () => {
    if (photoViewer.open) photoViewer.close()
})
