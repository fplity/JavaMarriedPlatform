// 封面按业务分类选择。表单默认只展开本类的八张，亦可浏览其他分类。
const coverGroups = {
    '婚礼场地': {'garden':'花园仪式', 'hall':'湖畔婚宴', 'stage':'宴会厅', 'estate':'迎宾会客厅', 'tea-villa':'茶山小院', 'glass-house':'玻璃花房', 'loft':'画廊婚礼', 'water-court':'江南水院'},
    '摄影摄像': {'vow':'头纱合影', 'sea':'海边婚礼', 'camera':'胶片相机', 'documentary':'纪实跟拍', 'city-vow':'街头婚纱', 'cinema':'婚礼电影', 'ridge':'山野旅拍', 'family-frame':'家宴合影'},
    '花艺布置': {'bouquet':'婚礼花艺', 'flower-cloud':'悬浮花云', 'ruby-garden':'酒红花境', 'meadow':'原野花径', 'orchid':'白兰手捧', 'bamboo':'青竹东方花艺', 'citrus':'柑橘长桌', 'azure':'雾蓝海芋'},
    '婚纱礼服': {'gown':'婚纱礼服', 'silk-gown':'缎面主纱', 'qipao':'手工旗袍', 'tuxedo':'男士礼服', 'veil':'蕾丝头纱', 'xiuhe':'金绣嫁衣', 'bridesmaids':'伴娘礼服', 'evening':'晚宴礼服'},
    '化妆造型': {'style':'新娘造型', 'makeup':'彩妆', 'hairpin':'东方盘发', 'bare-glow':'清透裸妆', 'family-makeup':'亲友妆造', 'vintage-glam':'复古妆造', 'coast-hair':'鲜花编发', 'groom-care':'新郎造型'},
    '婚礼甜品': {'cake':'婚礼蛋糕', 'tart':'鲜果挞台', 'sugar-flower':'糖花蛋糕', 'wagashi':'中式喜点', 'croque':'焦糖泡芙塔', 'gelato':'冰淇淋小车', 'chocolate':'手工巧克力', 'tea-bar':'无酒精茶饮'},
    '婚礼策划': {'table':'席位布置', 'ceremony':'中式敬茶', 'studio-board':'策划样板', 'forest-altar':'林间仪式', 'garden-party':'花园游园会', 'night-banquet':'星光晚宴', 'waterfront':'湖畔小婚礼', 'red-installation':'朱砂礼序'},
    '主持演艺': {'music':'现场乐团', 'host':'婚礼主持', 'bilingual':'双语主持', 'strings':'弦乐四重奏', 'jazz':'爵士三重奏', 'harp':'竖琴演奏', 'folk':'国风雅乐', 'turntable':'婚礼派对音乐'},
    '婚车租赁': {'motor':'复古婚车', 'jade-car':'深绿礼宾车', 'onyx-fleet':'曜黑车队', 'roadster':'敞篷花车', 'shuttle':'宾客接驳', 'champagne-car':'香槟礼车', 'scarlet-car':'朱红迎亲', 'van':'家庭礼宾车'},
    '珠宝首饰': {'rings':'婚戒', 'band-ring':'锤纹对戒', 'pearl':'珍珠耳坠', 'jade':'翡翠手镯', 'solitaire':'钻石订婚戒', 'smith':'制戒工坊', 'gold-set':'中式金饰', 'sapphire':'蓝宝石吊坠'},
    '其他': {'invitation':'烫金请柬', 'favours':'婚礼伴手礼', 'live-paint':'现场婚礼绘画', 'booth':'即影即有', 'audio-book':'语音留言台', 'pet':'宠物花童', 'seating':'迎宾签到', 'scent':'婚礼香氛'}
}
const coverNames = Object.assign({},...Object.values(coverGroups))

const serviceIdeas = {
    '': ['草坪','双机位','中式','接驳','对戒'],
    '婚礼场地':['草坪','室内','长桌','包场','雨备'],
    '摄影摄像':['跟拍','双机位','胶片','旅拍','家庭'],
    '花艺布置':['手捧','花径','桌花','吊花','中式'],
    '婚纱礼服':['主纱','定制','敬酒服','旗袍','伴娘'],
    '化妆造型':['试妆','新郎','上门','亲友','中式'],
    '婚礼甜品':['蛋糕','喜盒','鲜果','茶歇','茶饮'],
    '婚礼策划':['敬茶','仪式','家宴','游园','全案'],
    '主持演艺':['双语','弦乐','国乐','爵士','首舞'],
    '婚车租赁':['复古','车队','敞篷','接驳','商务车'],
    '珠宝首饰':['对戒','珍珠','吊坠','手镯','制戒'],
    '其他':['请柬','回礼','签到','绘画','宠物']
}
// 方案选择仅在当前工作台内共享。报价或版本有变时，重新从已加载的方案中选择。
const planChoices = new Map()
let onPlanChange
const plansFor = m => m?.plans || []
function selectedPlan(m) {
    const plans = plansFor(m)
    return plans.find(p=>p.revision===planChoices.get(m.id)) || plans[0]
}
// 只给仍与目录匹配的示例方案换图。商家自传封面、单一报价和未配图方案沿用商家封面。
function planCover(m, plan = selectedPlan(m)) {
    const shop = typeof samplePlanShops !== 'undefined' && samplePlanShops[m.image]
    if (plan?.sample && shop && shop[0] === m.name && shop[1] === m.category &&
        m.image !== 'custom' && typeof samplePlanImages !== 'undefined') {
        const key = m.image + '-' + plan.planNo
        const entry = samplePlanImages[key]
        if (entry && entry[0] === plan.title) return 'images/plans/' + key + '.webp?v=' + entry[1]
    }
    return cover(m.image, m.id)
}

// 试算、优惠和助手使用不同字段。活动标题不能当方案名，活动 ID 也不能用于读取商家自传照片。
function quoteCover(row) {
    const merchant = {
        id: row.merchantId ?? row.id, image: row.image,
        name: row.merchantName ?? row.name, category: row.category
    }
    return planCover(merchant, {
        sample: row.sample === undefined || row.sample === true,
        planNo: row.planNo, title: row.merchantId == null ? row.title : row.planTitle
    })
}

// 文字与金额同步更新。主图只在新图解码完成后淡出旧图，连点时仅最后一次选择生效。
function updatePlanPhoto(image, m, plan) {
    if (!image) return
    const next = planCover(m, plan)
    if (image.getAttribute('src') === next) return
    const frame = image.parentElement
    const previous = frame.querySelector('.previous-plan-photo')
    const canBlend = frame.matches('.cover-photo, .view-photo') &&
        !document.documentElement.hasAttribute('data-keyboard') && !matchMedia('(prefers-reduced-motion: reduce)').matches
    let layer
    // 连点时，中间那一张可能还没有解码。保留最后可见的照片，旧请求只能移除自己的图层。
    const visible = image.complete && image.naturalWidth ? image : previous
    if (canBlend && visible) {
        layer = visible.cloneNode(false)
        layer.classList.remove('leaving')
        layer.removeAttribute('style')
        layer.removeAttribute('loading')
        layer.alt = ''
        layer.classList.add('previous-plan-photo')
        layer.setAttribute('aria-hidden', 'true')
        image.after(layer)
    }
    previous?.remove()
    image.src = next
    if (!layer) return
    const remove = () => layer.remove()
    image.decode().then(() => {
        if (!layer.isConnected) return
        layer.addEventListener('transitionend', remove, {once:true})
        layer.classList.add('leaving')
        setTimeout(remove, 250)
    }, remove)
}
function rememberPlan(m,number) {
    const plan = plansFor(m).find(p=>p.planNo===Number(number))
    if (plan) {
        planChoices.set(m.id,plan.revision)
        onPlanChange?.(m, plan)
    }
    return plan
}
function catalogMatch(m,keyword,ceiling) {
    const text=keyword.toLowerCase()
    if (!text || /^#?\d+$/.test(text)) return
    return plansFor(m).find(p=>(!ceiling || Number(p.price)<=ceiling)
        && [p.title,p.summary,p.details].some(value=>value.toLowerCase().includes(text)))
}
// 金额筛选作用于卡片可预览的档位，详情页仍可查阅完整方案及超出上限的差额。
function previewPlans(m, ceiling) {
    const offers = plansFor(m)
    return ceiling === '' || ceiling == null ? offers : offers.filter(p => cents(p.price) <= cents(ceiling))
}
function previewPlan(m, keyword, ceiling, manualRevision) {
    const offers = previewPlans(m, ceiling)
    const manual = manualRevision && offers.find(p => p.revision === manualRevision)
    const match = catalogMatch(m, keyword, ceiling)
    const chosen = selectedPlan(m)
    return manual || (offers.includes(match) && match) || (offers.includes(chosen) && chosen) || offers[0]
}
function planOptions(m,selected) {
    return plansFor(m).map(p=>`<option value="${p.planNo}" ${p.planNo===selected?.planNo?'selected':''}>${esc(p.title)} · ¥${money(p.price)}</option>`).join('')
}
function planFields(m,selected) {
    return `<fieldset class="plan-options">
        <legend>服务方案 <small>共 ${m.plans.length} 套</small></legend>
        ${m.plans.map(p=>`<label class="plan-option">
            <input type="radio" name="servicePlan" value="${p.planNo}" ${p.planNo===selected.planNo?'checked':''}>
            <span class="plan-indicator">${icon('check',12)}</span>
            <span class="plan-heading"><strong>${esc(p.title)}</strong><b>¥ ${money(p.price)}</b></span>
            <span class="plan-summary">${esc(p.summary)}</span>
            <span class="plan-details">${esc(p.details)}</span>
        </label>`).join('')}
    </fieldset>`
}
function planEditor() {
    return `<section class="full plan-editor">
        <div class="between"><h3>服务方案</h3><button class="link row" id="add-plan" type="button">${icon('plus',15)}添加方案</button></div>
        <p class="small muted">最多 3 套，按总价从低到高排列。第一套与商家报价同步，留空则只提供单一报价。</p>
        <div id="plan-rows"></div>
    </section>`
}
function bindPlanEditor(editor,m) {
    const area=editor.querySelector('#plan-rows')
    const add=editor.querySelector('#add-plan')
    const base=editor.elements.price
    const rows=()=>Array.from(area.children)
    const field=(row,key)=>row.querySelector(`[data-part="${key}"]`)
    function summarize(row) {
        const price=field(row,'price').value
        row.querySelector('summary strong').textContent=field(row,'title').value.trim() || '未命名'
        row.querySelector('summary b').textContent=price ? '¥ '+money(price) : '待报价'
    }
    function renumber() {
        const items=rows()
        add.hidden=items.length>=3
        items.forEach((row,index)=>{
            const n=index+1
            row.querySelector('summary span').textContent='方案 '+n
            row.querySelector('button').setAttribute('aria-label','移除方案 '+n)
            for (const input of row.querySelectorAll('[data-part]')) input.name='offer'+n+'_'+input.dataset.part
            const price=field(row,'price')
            price.readOnly=index===0
            row.querySelector('.plan-sync').hidden=index!==0
            if (index===0) price.value=base.value
            summarize(row)
        })
    }
    function append(plan={}) {
        if (rows().length>=3) return
        const row=document.createElement('details')
        row.className='plan-edit'
        row.open=!plan.title
        row.innerHTML=`<summary><span></span><strong></strong><b></b>${icon('chevron-down',16)}</summary>
            <div class="plan-edit-row">
            <label class="field">方案名称<input data-part="title" value="${esc(plan.title)}" maxlength="30" placeholder="如 双车迎亲" required></label>
            <label class="field">方案总价（元）<input data-part="price" value="${esc(plan.price)}" type="number" inputmode="decimal" min="0" step="0.01" max="9999999999.99" required></label>
            <label class="field full">服务规格<input data-part="summary" value="${esc(plan.summary)}" maxlength="70" placeholder="如 2 辆 · 5 小时 · 每车 60 公里" required></label>
            <label class="field full">包含内容<textarea data-part="details" maxlength="260" placeholder="服务范围、交付清单与额外费用" required>${esc(plan.details)}</textarea></label>
            <div class="full between"><span class="small muted plan-sync">首套总价随上方商家报价同步</span>
                <button type="button" class="link">移除方案</button></div></div>`
        row.oninput=()=>summarize(row)
        row.addEventListener('invalid',()=>{row.open=true},true)
        row.querySelector('button').onclick=()=>{
            const next=rows()[1]
            if (row===area.firstElementChild && next) base.value=field(next,'price').value
            row.remove()
            renumber()
            add.focus()
        }
        area.append(row)
        renumber()
        return row
    }
    for (const plan of plansFor(m)) append(plan)
    base.addEventListener('input',renumber)
    add.onclick=()=>{
        for (const row of rows()) {
            if ([...row.querySelectorAll('[data-part]')].every(el=>el.value.trim())) row.open=false
        }
        append()?.querySelector('input').focus()
    }
    initialForm=formSnapshot()
}
function collectPlans(data) {
    const plans=[]
    for(let n=1;n<=3;n++) {
        const prefix='offer'+n+'_'
        if (!(prefix+'title' in data)) continue
        const plan={}
        for (const key of ['title','price','summary','details']) {
            plan[key]=data[prefix+key]
            delete data[prefix+key]
        }
        if (plans.length && cents(plan.price)<cents(plans.at(-1).price)) throw new Error('请按方案总价从低到高排列')
        plans.push(plan)
    }
    data.planData=JSON.stringify(plans)
}


function drawServiceFilters() {
    const box=$('#service-ideas')
    // 只在分类变化时替换按钮，保留键盘焦点和窄屏下的滚动位置。
    if (box.dataset.group!==category) {
        box.dataset.group=category
        box.innerHTML='<span>常用筛选</span>'+(serviceIdeas[category] || []).map(word=>
            `<button type="button" data-idea="${word}">${word}</button>`).join('')
        box.scrollLeft=0
    }
    for (const button of box.querySelectorAll('button')) {
        button.setAttribute('aria-pressed',button.dataset.idea===activeIdea)
    }
    const price=$('#price-limit')
    price.querySelector('span').textContent=maxPrice ? '¥'+money(maxPrice)+' 以内' : '预算不限'
    price.classList.toggle('active',!!maxPrice)
    price.setAttribute('aria-label','设置报价上限，当前'+price.textContent.trim())
}
$('#service-ideas').onclick=event=>{
    const button=event.target.closest('[data-idea]')
    if (!button) return
    searchBox.value=activeIdea=activeIdea===button.dataset.idea?'':button.dataset.idea
    startSearch()
}
$('#price-limit').onclick=()=>{
    const steps=category==='婚礼场地'?[10000,20000,30000,50000]:[1000,3000,5000,10000]
    editForm('设置报价上限',`
        <label class="field">单套方案最高总价（元）
            <input name="ceiling" type="number" inputmode="decimal" min="0" max="9999999999.99" step="0.01" value="${esc(maxPrice)}" placeholder="不限金额">
        </label>
        <div class="quick-prices">${steps.map(n=>`<button type="button" data-ceiling="${n}">¥${money(n)}</button>`).join('')}</div>
        <p class="muted small">保留至少有一套方案符合预算的商家。可在详情中查看全部方案和额外费用。</p>
        <button type="button" class="link" id="remove-limit">不限金额</button>`,
        '应用筛选',async data=>{
            maxPrice=data.ceiling===''?'':String(Number(data.ceiling))
            await startSearch()
            return maxPrice?'已筛选 ¥'+money(maxPrice)+' 以内的商家':'已取消报价上限'
        },'compact price-dialog')
    const input=$('#editor').elements.ceiling
    const choices=$$('.quick-prices button')
    function markChoice() {
        choices.forEach(button=>button.setAttribute('aria-pressed',Number(input.value)===Number(button.dataset.ceiling)))
    }
    for (const button of choices) button.onclick=()=>{
        input.value=button.dataset.ceiling
        markChoice()
    }
    input.oninput=markChoice
    markChoice()
    $('#remove-limit').onclick=()=>{
        input.value=''
        $('#editor').requestSubmit()
    }
}

function showServiceDetail(m,bills,paid,recorded,preferred) {
    const fromSearch=preferred && plansFor(m).find(p=>p.revision===preferred.revision)
    const limit=currentPage==='merchants' && maxPrice!=='' ? Number(maxPrice) : null
    let chosen=fromSearch || selectedPlan(m)
    if (!fromSearch && limit!==null && chosen.price>limit && m.price<=limit) chosen=m.plans[0]
    const fields=[['地址',m.address],['联系人',m.contact],['电话',m.phone]].filter(([,v])=>v)
    const sample=m.plans[0].sample
    openDialog(m.shopName ? '服务详情' : '商家详情',`<div class="service-layout">
        <section class="service-overview">
            <div class="detail-picture">
                ${detailPhoto(m,chosen)}
                <div class="photo-tools">${compareToggle(m)}${favoriteButton(m)}</div>
            </div>
            <div class="service-intro">
                <div class="between service-category"><span>${esc(m.category)} <span>·</span> #${m.id}</span>${merchantStatus(m)}</div>
                <h2>${esc(m.name)}</h2>
                ${shopByline(m)}
                ${fields.map(([label,value])=>`<p class="service-contact">${label==='地址'?icon('map-pin',14):`<span>${label}</span>`}${esc(value)}</p>`).join('')}
                ${MarketUI.extras(m)}
                ${sample?'<p class="sample-disclaimer">示例商家 · 图片与报价仅供演示</p>':''}
            </div>
        </section>
        <section class="service-offers">
            ${planFields(m,chosen)}
            ${m.notes?`<div class="service-note"><h3>商家说明</h3><p>${esc(m.planNotice ?? m.notes)}</p></div>`:''}
            ${isCustomer && !canBook(m)?'<p class="availability muted small">暂未开放预约，可先收藏或记录支出。</p>':''}
            ${bills.length?`<button id="open-bills" class="link between"><span>已记 ${bills.length} 笔 · ${yuan(recorded)}　已付 ${yuan(paid)}</span>${icon('arrow-right',15)}</button>`:''}
        </section>
        </div><div class="form-actions service-footer">
            <div class="selected-quote" aria-live="polite"><span>所选报价</span><strong></strong><small></small></div>
            ${detailActions(m)}
        </div>`,'detail service-detail')
    function quote() {
        $('.selected-quote strong').textContent='¥ '+money(chosen.price)
        const diff=limit!==null?cents(chosen.price)-cents(limit):0
        $('.selected-quote small').textContent=diff>0?'超出筛选上限 '+yuan(diff):''
    }
    quote()
    const selected=$('.plan-option input:checked')
    if (dialog.querySelector('.plan-options').contains(document.activeElement)) selected.focus({preventScroll:true})
    $('.plan-options').onchange=event=>{
        chosen=rememberPlan(m,event.target.value)
        const image = dialog.querySelector('.view-photo img')
        updatePlanPhoto(image, m, chosen)
        image.alt = m.name + ' · ' + chosen.title
        quote()
        // 矮屏上展开下方方案时，让明细完整出现在固定的操作栏上方。
        const box=event.target.closest('.plan-option').getBoundingClientRect()
        const bottom=Math.min(dialog.getBoundingClientRect().bottom,$('.service-footer').getBoundingClientRect().top)-12
        const top=Math.max(dialog.getBoundingClientRect().top,$('.service-detail .dialog-head').getBoundingClientRect().bottom)+12
        if (box.bottom>bottom) dialog.scrollTop+=Math.min(box.bottom-bottom,box.top-top)
        else if (box.top<top) dialog.scrollTop+=box.top-top
    }
    MarketUI.bind(m)
    if (!isCustomer) bindManagementActions(m)
    else {
        $('.service-detail .compare-toggle').onclick=()=>{
            rememberPlan(m,chosen.planNo)
            toggleComparison(m)
        }
        $('.service-detail .favorite').onclick=event=>setFavorite(m,event.currentTarget)
        if (bills.length) $('#open-bills').onclick=()=>showMerchantBills(m)
        if (canBook(m)) $('#book-now').onclick=()=>bookMerchant(m,chosen)
        $('#bill').onclick=()=>{
            rememberPlan(m,chosen.planNo)
            editExpense(null,m,bills)
        }
    }
}
