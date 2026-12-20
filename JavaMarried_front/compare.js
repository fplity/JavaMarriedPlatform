// 对比栏只在本标签页记住最多三个商家编号。价格、预约权限和详情始终从服务端重新读取。
let picks = [], comparisonOwner = '', compareVersion = 0
const comparisonKey = () => 'JavaMarried-compare-' + currentAccount

function initComparison() {
    if (comparisonOwner===currentAccount) return
    comparisonOwner = currentAccount
    let ids = []
    try {
        const saved = JSON.parse(sessionStorage.getItem(comparisonKey()) || '[]')
        if (Array.isArray(saved)) ids = [...new Set(saved.filter(n=>Number.isSafeInteger(n)&&n>0))].slice(0,3)
    } catch {}
    picks = ids.map(id=>({id}))
    renderComparisonTray()
    if (ids.length) syncComparison().catch(()=>{}) // 重新打开时仍可手动重试。
}
function saveComparison() {
    try { sessionStorage.setItem(comparisonKey(),JSON.stringify(picks.map(m=>m.id))) } catch {}
    renderComparisonTray()
}
async function syncComparison() {
    const request = ++compareVersion
    const refreshed = await Promise.all(picks.map(async m=>{
        try { return await get('/merchant/getById',{id:m.id}) }
        catch (error) {
            if (error.status===400) return null
            throw error
        }
    }))
    if (request!==compareVersion) return false
    picks = refreshed.filter(Boolean)
    saveComparison()
    return true
}

function compareToggle(m) {
    if (!isCustomer) return ''
    const on = picks.some(p=>p.id===m.id)
    const text = on?'移出对比':'加入对比'
    return `<button type="button" class="icon-btn compare-toggle" aria-label="${text} · ${esc(m.name)}" data-shop="${m.id}"
        data-label="${esc(m.name)}" data-action="compare" aria-pressed="${on}" title="${text}">${icon('compare',17)}</button>`
}
function toggleComparison(m) {
    const included = picks.some(p=>p.id===m.id)
    if (!included && picks.length>=3) {
        toast('最多对比 3 家，请先移除一家',true)
        return false
    }
    compareVersion++
    picks = included ? picks.filter(p=>p.id!==m.id) : [...picks,m]
    saveComparison()
    if (dialog.classList.contains('detail') && dialog.open) toast(included?'已移出对比':'已加入对比')
    return true
}
function renderComparisonTray() {
    const tray = $('#comparison-tray')
    const focused = document.documentElement.hasAttribute('data-keyboard') && tray.contains(document.activeElement)
        ? document.activeElement : null
    const removeIndex = focused ? [...tray.querySelectorAll('[data-remove]')].indexOf(focused) : -1
    $$('.tiny-count').forEach(el=>{
        el.textContent=picks.length
        el.hidden=!picks.length || !isCustomer
    })
    $$('.compare-toggle').forEach(button=>{
        const on = picks.some(m=>m.id===Number(button.dataset.shop))
        button.title = on?'移出对比':'加入对比'
        button.setAttribute('aria-pressed',on)
        button.setAttribute('aria-label',button.title+' · '+button.dataset.label)
    })
    tray.hidden = !isCustomer || !picks.length
    if (tray.hidden) {
        tray.replaceChildren()
        if (removeIndex >= 0 && isCustomer && currentPage === 'merchants') $('#compare-open').focus()
        return
    }
    tray.innerHTML = `<span class="pick-total">已选 ${picks.length} / 3</span><div class="pick-thumbs">
        ${picks.map(m=>`<button data-remove="${m.id}" title="移除 ${esc(m.name||'#'+m.id)}" aria-label="移除 ${esc(m.name||'#'+m.id)}">
            ${m.image?`<img alt="" src="${planCover(m)}">`:icon('store',18)}<span>${icon('x',11)}</span></button>`).join('')}
        </div><button class="btn primary" data-show>${icon('compare',16)}查看对比</button>
        <button class="icon-btn" data-clear aria-label="清空对比" title="清空对比">${icon('x',16)}</button>`
    if (focused) {
        const target = removeIndex >= 0 ? tray.querySelectorAll('[data-remove]')[Math.min(removeIndex, picks.length-1)]
            : tray.querySelector(focused.hasAttribute('data-clear') ? '[data-clear]' : '[data-show]')
        target?.focus({preventScroll:true})
    }
}
function openCatalog({favorites=false,status='',categoryName='',date='',keyword=''} = {}) {
    if (dialog.open) dialog.close()
    menu.open=false
    onlyFavorites=favorites
    category=categoryName
    page=1
    availableOn=date
    maxPrice=activeIdea=''
    $('#status').value=date?'bookable':status
    searchBox.value=keyword
    $('#sort').value='newest'
    if (currentPage==='merchants') {
        refreshMerchants()
        window.scrollTo(0,0)
    } else location.hash='merchants'
}
function availableCatalog() {
    openCatalog({status:'bookable',date:weddingSlot()})
}
function renderComparison() {
    const table = (name,value) => `<tr><th scope="row">${name}</th>${picks.map(m=>`<td>${value(m)}</td>`).join('')}</tr>`
    const available = m => merchantStatus(m)
    const hasPlans = picks.some(m=>plansFor(m).length)
    const amountOf = m => selectedPlan(m)?.price ?? m.price
    const long = picks.length>1
    // 只在同一分类且都有明确报价时计算差额，不能把不同服务放在一起评判高低。
    const comparable = long && picks.every(m=>m.category===picks[0].category && Number(amountOf(m))>0)
    const lowest = comparable ? Math.min(...picks.map(m=>cents(amountOf(m)))) : 0
    const hasGap = comparable && picks.some(m=>cents(amountOf(m))>lowest)
    function quote(m) {
        const amount = `<strong>¥ ${money(amountOf(m))}</strong>`
        if (!hasGap) return amount
        const gap = cents(amountOf(m)) - lowest
        return amount + `<small class="quote-gap ${gap?'':'low'}">${gap?'高出 '+yuan(gap):'所选最低价'}</small>`
    }
    const note = !picks.length ? '在商家照片上点天平图标，最多可选 3 家。' :
        !long ? '再选一家，即可并排查看服务和报价。' : hasPlans ? '可分别切换服务方案，同类商家按所选方案的总价计算差额。' : '报价以商家当前信息为准，预约前请核实服务内容和档期。'
    const body = picks.length ? `<div class="compare-scroll" tabindex="0" aria-label="商家对比表">
        <table class="comparison" style="--cols:${picks.length}">
          <thead><tr><th scope="col">商家</th>${picks.map(m=>`<th scope="col">
             <div class="compare-head"><img alt="" src="${planCover(m)}">
                <button class="icon-btn" data-remove="${m.id}" aria-label="移除 ${esc(m.name)}">${icon('x',16)}</button></div>
             <button class="compare-name" data-visit="${m.id}">${esc(m.name)} ${icon('arrow-up-right',14)}</button></th>`).join('')}</tr></thead>
          <tbody>
            ${picks.some(m=>m.shopName) ? table('店铺',m=>esc(m.shopName || m.name)) : ''}
            ${table('分类',m=>esc(m.category))}
            ${hasPlans?table('方案',m=>plansFor(m).length?
                `<label class="compare-choice"><span>${esc(selectedPlan(m).title)}</span>${icon('chevron-down',14)}<select class="compare-plan" aria-label="${esc(m.name)}的服务方案" data-plan-shop="${m.id}">${planOptions(m,selectedPlan(m))}</select></label>`:'单一报价'):''}
            ${table('报价',quote)}
            ${hasPlans?table('规格',m=>esc(selectedPlan(m)?.summary||'—')):''}
            ${hasPlans?table('明细',m=>esc(selectedPlan(m)?.details||'—')):''}
            ${table('状态',available)}
            ${table('地址',m=>esc(m.address||'暂未填写'))}
            ${picks.some(m=>m.notes)?table('说明',m=>esc(m.planNotice || m.notes ||'—')):''}
            ${picks.some(m=>m.contact || m.phone)?table('联系人',m=>esc([m.contact,m.phone].filter(Boolean).join(' · ')||'—')):''}
            ${table('预约',m=>canBook(m)?`<button class="btn primary" data-book="${m.id}" aria-label="预约 ${esc(m.name)}">立即预约</button>`:'暂未开放')}
          </tbody>
        </table></div>` : ''
    const smallNote=hasGap ? '最低报价 '+yuan(lowest) : hasPlans ? '切换方案查看报价' : '左右切换查看商家'
    const pairNav=picks.length===3?`<div class="pair-nav">
        <button class="icon-btn" aria-label="对比前两家" data-side="left">${icon('chevron-left',16)}</button>
        <span aria-live="polite">1–2 / 3</span>
        <button class="icon-btn" aria-label="对比后两家" data-side="right">${icon('chevron-right',16)}</button>
    </div>`:''
    openDialog('商家对比',`<div class="compare-tip muted">${icon('compare',17)}<span class="compare-caption-full">${note}</span>${pairNav?`<span class="compare-caption-small">${smallNote}</span>`:''}${pairNav}</div>${body}
        <div class="form-actions">${picks.length?'<button class="link" id="clear-comparison">清空对比</button>':''}
        <button class="btn" data-action="close">关闭</button>
        ${picks.length<3?`<button class="btn primary" id="choose-shop">${icon('plus',16)}选择商家</button>`:''}</div>`,long?'compare-report':'compare-report short')
    if (pairNav) {
        const scroll=$('.compare-scroll')
        const left=$('[data-side="left"]')
        const right=$('[data-side="right"]')
        const sync=()=>{
            const last=scroll.scrollWidth-scroll.clientWidth
            left.disabled=scroll.scrollLeft<=1
            right.disabled=last>1 && scroll.scrollLeft>=last-1
            const pair=scroll.scrollLeft>last/2?'2–3 / 3':'1–2 / 3'
            if ($('.pair-nav span').textContent!==pair) $('.pair-nav span').textContent=pair
        }
        left.onclick=()=>{ scroll.scrollLeft=0 }
        right.onclick=()=>{ scroll.scrollLeft=scroll.scrollWidth }
        scroll.onscroll=()=>{ if (scroll.isConnected) sync() }
        sync()
    }
    for (const selection of $$('.compare-plan')) selection.onchange=()=>{
        const id=Number(selection.dataset.planShop)
        const shop=picks.find(m=>m.id===id)
        const x=$('.compare-scroll').scrollLeft
        const y=dialog.scrollTop
        rememberPlan(shop,selection.value)
        renderComparison()
        $('.compare-scroll').scrollLeft=x
        dialog.scrollTop=y
        $('.compare-plan[data-plan-shop="'+id+'"]').focus({preventScroll:true})
    }
    if ($('#choose-shop')) $('#choose-shop').onclick=()=>{
        if (currentPage==='merchants') dialog.close()
        else openCatalog()
    }
    if ($('#clear-comparison')) $('#clear-comparison').onclick=clearComparison
    for (const button of $$('.compare-report [data-remove]')) button.onclick=()=>{
        const index=picks.findIndex(p=>p.id===Number(button.dataset.remove))
        toggleComparison({id:Number(button.dataset.remove)})
        renderComparison()
        if (document.documentElement.hasAttribute('data-keyboard')) {
            const next=$$('.compare-report [data-remove]')[Math.min(index,picks.length-1)] || $('#choose-shop')
            next?.focus()
        }
    }
    for (const button of $$('.compare-report [data-visit]')) button.onclick=async()=>{
        dialog.close()
        try { await detail(Number(button.dataset.visit)) }
        catch (error) { toast(error.message,true) }
    }
    for (const button of $$('.compare-report [data-book]')) button.onclick=()=>{
        bookMerchant(picks.find(p=>p.id===Number(button.dataset.book)))
    }
}
function clearComparison() {
    const focusControl=()=>{
        if (currentPage==='merchants') {
            const trigger=$('#comparison-tray [data-show]')
            if (trigger) trigger.focus({preventScroll:true})
            else $('#compare-open').focus()
        } else {
            const nav=$('#compare-link')
            if (nav.getClientRects().length) nav.focus()
            else $('#account-menu summary')?.focus()
        }
    }
    compareVersion++
    const previous = picks
    picks=[]
    saveComparison()
    if (dialog.open) dialog.close()
    toast('已清空对比',false,()=>{
        // 撤销提示可见期间，用户可能已另选商家。保留这些新选择，不重复、不超过三家。
        const missing=previous.filter(old=>!picks.some(current=>current.id===old.id))
        const restored=missing.slice(0,3-picks.length)
        compareVersion++
        picks=[...picks,...restored]
        saveComparison()
        const message=restored.length ? '已恢复 '+restored.length+' 家' : missing.length ? '保留当前选择' : '商家已在对比中'
        toast(message+(restored.length<missing.length?'，最多可对比 3 家':''))
        if (document.documentElement.hasAttribute('data-keyboard')) focusControl()
    })
    const undo=$('#toast button')
    undo.onkeydown=event=>{
        if (event.key!=='Escape') return
        event.preventDefault()
        clearToast()
        focusControl()
    }
    if (document.documentElement.hasAttribute('data-keyboard')) undo.focus({preventScroll:true})
}
async function showComparison() {
    menu.open=false
    const route=routeVersion
    try {
        if (await syncComparison() && route===routeVersion && !dialog.open) renderComparison()
    } catch (error) { toast(error.message,true) }
}
$('#saved-link').onclick=$('#mobile-favorites').onclick=()=>openCatalog({favorites:true})
$('#compare-link').onclick=$('#compare-open').onclick=$('#mobile-compare').onclick=showComparison
$('#comparison-tray').onclick=event=>{
    const button = event.target.closest('button')
    if (!button) return
    if (button.hasAttribute('data-show')) showComparison()
    if (button.hasAttribute('data-clear')) clearComparison()
    if (button.dataset.remove) toggleComparison({id:Number(button.dataset.remove)})
}
