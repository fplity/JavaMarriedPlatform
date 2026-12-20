// 管理员管理的是整个平台的角色导航。内置页不能更名、删除或变更所属角色。
const PageAdmin=(()=>{
    const root=$('#pages')
    const {roles,enabled}=PageTools
    const sides=['CUSTOMER','MERCHANT']
    const icons=[['file-text','文档'],['book-heart','手册'],['wedding-letter','请柬'],['flower-2','花朵'],
        ['heart','心愿'],['compass','指南'],['map-pin','位置'],['camera','摄影'],['calendar-days','日历'],
        ['tags','活动'],['wallet','钱包'],['store','店铺'],['bell','通知'],['circle-help','帮助']]
    let state,section='builtin',role='',status='',query='',working=false
    const custom=()=>section==='custom'
    const selected=(a,b)=>a===b?'selected':''
    const choice=(v,t,current)=>`<option value="${v}" ${selected(current,v)}>${t}</option>`
    const name=(page,side)=>side==='CUSTOMER'?page.customer:page.merchant
    const live=(page,side)=>!state.hidden[side].includes(page.code)
    const count=side=>state.builtins.filter(p=>name(p,side)&&live(p,side)).length+
        state.custom.filter(p=>enabled(p.published)&&(p.audience==='BOTH'||p.audience===side)).length
    const action=(key,text,symbol,id='',extra='')=>`<button type="button" class="btn page-act" data-page-action="${key}"
        data-id="${id}" ${extra}>${symbol?icon(symbol,15):''}${text}</button>`
    const tool=(key,text,symbol,id,disabled=false)=>`<button type="button" class="icon-btn" data-page-action="${key}"
        data-id="${id}" title="${text}" aria-label="${text}" ${disabled?'disabled':''}>${icon(symbol,16)}</button>`
    function pill(on,title,attrs) {
        const verb=on?'下架':'上架'
        return `<button type="button" role="switch" class="page-switch" aria-checked="${on}" title="${verb}${esc(title)}"
            aria-label="${esc(title)}" ${attrs}><span class="page-knob"></span><span>${on?'已上架':'已下架'}</span></button>`
    }
    async function load(version) {
        const next=await get('/pages/admin')
        if(version!==routeVersion||!isAdmin)return
        state=next
        draw()
    }
    function draw() {
        root.innerHTML=`<div class="page-heading pm-heading">
            <div><h1>页面管理</h1><p class="muted">按角色设置扩展页面，核心业务始终开放。</p></div>
            <div class="row">${tool('refresh','刷新页面列表','refresh-cw','')}
                <button type="button" class="btn primary" data-page-action="new">${icon('plus',18)}新增页面</button></div>
            </div>
            <div class="pm-tabs between">
                <div class="row" role="group" aria-label="页面类型">
                    <button data-page-action="builtin" aria-pressed="${!custom()}">内置页面 <span>${state.builtins.length}</span></button>
                    <button data-page-action="custom" aria-pressed="${custom()}">自定义页面 <span>${state.custom.length}</span></button>
                </div>
                <small>已上架扩展页　客户 <b>${count('CUSTOMER')}</b>　商户 <b>${count('MERCHANT')}</b></small>
            </div>
            <div class="pm-toolbar">
                <div class="input-wrap">${icon('search',16)}
                    <input id="pm-search" type="search" aria-label="搜索页面" placeholder="${custom()?'搜索名称或网址':'搜索页面名称'}" value="${esc(query)}" maxlength="80">
                </div>
                <select id="pm-role" aria-label="筛选可见角色">${choice('','全部角色',role)+sides.map(s=>choice(s,roles[s],role)).join('')}</select>
                <select id="pm-status" aria-label="筛选上架状态">${choice('','全部状态',status)+choice('live','已上架',status)+choice('off','已下架',status)}</select>
            </div>
            <div id="pm-list"></div>
            ${custom()?'':lockedPanel()}`
        $('#pm-search').oninput=e=>{query=e.target.value;rows()}
        $('#pm-role').onchange=e=>{role=e.target.value;rows()}
        $('#pm-status').onchange=e=>{status=e.target.value;rows()}
        rows()
    }
    function lockedPanel() {
        return `<details class="panel pm-locked"><summary>
            <span class="pm-lock-mark">${icon('shield-check',20)}</span>
            <span><b>核心业务始终开放</b><small>商家、预约、预算和账号等页面不支持下架</small></span>
            <span class="pm-expand">查看范围 ${icon('chevron-down',15)}</span></summary>
            <div class="pm-locked-list">${sides.map(side=>`<div><strong>${roles[side]}</strong><p>${state.core[side].map(esc).join('、')}</p></div>`).join('')}</div></details>`
    }
    function noMatch() {
        return `<div class="panel pm-empty">${icon('search',26)}<h2>没有符合条件的页面</h2>
            <p>换个名称，或清除角色和上架状态筛选。</p>${action('reset','清空筛选','rotate-ccw')}</div>`
    }
    function builtinRows() {
        const visible=sides.filter(s=>!role||s===role)
        const filtered=state.builtins.filter(p=>visible.some(s=>name(p,s)&&(!status||live(p,s)===(status==='live'))
                &&PageTools.matchesName(p.code,name(p,s),query)))
        if(!filtered.length)return noMatch()
        return `<div class="panel pm-grid" data-cols="${visible.length}">
            <div class="pm-grid-head"><span>功能页面</span>${visible.map(s=>`<span>${roles[s]}</span>`).join('')}</div>
            ${filtered.map(p=>{
                const title=[...new Set(visible.map(s=>name(p,s)).filter(Boolean))].join(' / ')
                return `<div class="pm-row">
                    <div class="pm-intro"><span class="pm-emblem">${icon(p.icon,20)}</span>
                        <div><h3>${esc(title)}</h3><p>${esc(p.note)}</p></div></div>
                    ${visible.map(s=>`<div class="pm-cell"><small>${roles[s]}</small>${name(p,s)?
                        pill(live(p,s),roles[s]+' · '+name(p,s),`data-page-action="toggle" data-code="${p.code}" data-role="${s}"`):
                        '<span class="pm-na" aria-label="不适用">—</span>'}</div>`).join('')}
                </div>`
            }).join('')}</div>`
    }
    function customRows() {
        if(!state.custom.length)return `<div class="panel pm-empty pm-first">
            <div class="pm-papers">${icon('file-text',31)}</div><h2>添加第一个自定义页面</h2>
            <p>可以嵌入已有网页，也可以直接编写图文。<br>上架后，所选角色能在侧栏或手机「更多」里找到它。</p>
            <div class="row">${action('web','嵌入网页','arrow-up-right')+action('article','编写图文','square-pen')}</div></div>`
        const items=state.custom.filter(item=>PageTools.matches(item,role,status,query))
        if(!items.length)return noMatch()
        const filtered=items.length!==state.custom.length
        return `<div class="pm-custom-note">${filtered?'清空筛选后可以调整菜单顺序。':'按下方顺序展示在侧栏和手机「更多」中。可用上下箭头调整顺序。'}</div>
            <div class="panel pm-custom">${items.map((item,i)=>{
                const on=enabled(item.published),id=item.id,web=item.pageType==='WEB'
                return `<article class="pm-custom-row">
                    <div class="pm-intro"><span class="pm-emblem">${PageMenu.picture(item,21)}</span>
                        <div><h3>${esc(item.title)}</h3><p><b>${roles[item.audience]}</b>　${web?'嵌入网页':'站内图文'}</p>
                        ${web?`<small class="pm-url" title="${esc(item.pageUrl)}">${esc(item.pageUrl)}</small>`:''}</div></div>
                    ${pill(on,item.title,`data-page-action="${on?'unpublish':'publish'}" data-id="${id}"`)}
                    <div class="row pm-item-actions">${action('preview','预览','eye',id)+action('edit','编辑','pencil',id)}
                        <div class="row pm-sort">${tool('up','上移「'+esc(item.title)+'」','chevron-up',id,filtered||i===0)}
                            ${tool('down','下移「'+esc(item.title)+'」','chevron-down',id,filtered||i===items.length-1)}</div>
                        ${tool('delete',on?'先下架后才能删除':'删除「'+esc(item.title)+'」','trash-2',id,on)}
                    </div>
                </article>`
            }).join('')}</div>`
    }
    function rows() {$('#pm-list').innerHTML=custom()?customRows():builtinRows()}
    function reset(next=section) {section=next;role=status=query='';draw()}
    // 列表重绘后把焦点交回刚操作的开关或列表项，筛选移除该行时回到筛选栏。
    function restoreFocus(selector) {
        const focus=()=>{
            if(currentPage!=='pages'||dialog.open)return
            const target=root.querySelector(selector)||$('#pm-search')
            target?.focus({preventScroll:true})
            target?.scrollIntoView({block:'nearest'})
        }
        if(dialog.open)dialog.addEventListener('close',focus,{once:true})
        else focus()
    }
    async function commit(endpoint,data,revision=state.revision,created=false) {
        let next
        try {next=await post('/pages/'+endpoint,{...data,revision})}
        catch(e) {
            if(e.status===409&&currentPage==='pages') {
                await load(routeVersion)
                if(endpoint!=='save') {
                    const message='页面配置已变化，列表已刷新。请核对后重试'
                    if(dialog.open) {dialog.close();toast(message,true)}
                    throw new Error(message)
                }
            }
            throw e
        }
        PageMenu.notify()
        if(currentPage!=='pages'||!isAdmin)return
        state=next
        if(created)reset('custom')
        else draw()
        if(endpoint==='builtin') restoreFocus('[data-role="'+data.role+'"][data-code="'+data.code+'"]')
        else if(endpoint==='save') restoreFocus('[data-page-action="edit"][data-id="'+next.savedId+'"]')
        else if(data.action==='publish'||data.action==='unpublish') restoreFocus('[role="switch"][data-id="'+data.id+'"]')
        else if(data.action==='delete') restoreFocus('[data-page-action="custom"]')
    }
    const confirm=(title,text,label,execute,danger=false)=>editForm(title,`<p>${esc(text)}</p>`,label,execute,'compact'+(danger?' destructive':''))
    function builtinChange(button) {
        const side=button.dataset.role
        const page=state.builtins.find(p=>p.code===button.dataset.code)
        const wasLive=live(page,side),title=name(page,side)
        const message=roles[side]+'「'+title+'」已'+(wasLive?'下架':'上架')
        const apply=async()=>{
            await commit('builtin',{role:side,code:page.code,published:!wasLive})
            return message
        }
        if(!wasLive)return apply().then(toastMessage=>toast(toastMessage))
        const effect={
            invitations:'不能再制作喜帖或生成新邀请。已发出的回执链接仍然有效，可以单独撤销。',
            deals:'现有优惠仍会按原有规则参与预约核价。',
            seating:'已安排的座位和宾客回执不受影响。',
            assistant:'仍可手动办理预约、管理服务和订单。'
        }
        confirm('下架「'+title+'」？',roles[side]+'将隐藏此页面，原有记录会保留。'+(effect[page.code]||'重新上架后即可继续使用。'),'确认下架',apply)
    }
    async function customAction(key,id) {
        const item=state.custom.find(p=>p.id==id)
        if(!item)return
        if(['edit','preview'].includes(key)) {
            const version=routeVersion
            const data=await get('/pages/edit',{id})
            if(version!==routeVersion||dialog.open)return
            if(data.revision!==state.revision) {
                await load(version)
                return toast('页面列表已有变化，已刷新，请重新选择')
            }
            if(key==='preview')return PageMenu.preview(data.item)
            return editor(data.item)
        }
        const change=()=>commit('change',{action:key,id})
        if(key==='up'||key==='down') {
            await change()
            const next=root.querySelector(`[data-page-action="${key}"][data-id="${id}"]`)
            const focus=next?.disabled?root.querySelector(`[data-page-action="edit"][data-id="${id}"]`):next
            focus?.focus({preventScroll:true});focus?.scrollIntoView({block:'nearest'})
            return toast('菜单顺序已更新')
        }
        if(key==='delete')return confirm('删除「'+item.title+'」？','页面内容和菜单设置将永久删除，无法恢复。','确认删除',async()=>{
            await change();return '页面已删除'
        },true)
        const on=key==='publish',verb=on?'上架':'下架'
        confirm(verb+'「'+item.title+'」？',(item.audience==='BOTH'?'客户端和商户端':roles[item.audience])+
            (on?'将显示此菜单，用户可以打开页面。':'将移除此菜单，已保存的页面内容会保留。'),'确认'+verb,async()=>{
            await change();return '「'+item.title+'」已'+verb
        })
    }
    root.addEventListener('click',async event=>{
        const button=event.target.closest('[data-page-action]')
        if(!button||button.disabled||working||!state||!isAdmin)return
        const key=button.dataset.pageAction
        working=true;button.disabled=true
        try {
            if(key==='refresh') {await load(routeVersion);restoreFocus('[data-page-action="refresh"]')}
            else if(key==='builtin'||key==='custom') {reset(key);restoreFocus('[data-page-action="'+key+'"]')}
            else if(key==='reset') {reset();restoreFocus('#pm-search')}
            else if(['new','web','article'].includes(key))editor({pageType:key==='article'?'ARTICLE':'WEB'})
            else if(key==='toggle')await builtinChange(button)
            else await customAction(key,button.dataset.id)
        } catch(e) {
            toast(e.message,true)
        } finally {working=false;button.disabled=false}
    })

    function editor(item) {
        let revision=state.revision,conflict=false
        const editing=!!item.id,liveNow=enabled(item.published)
        const web=item.pageType==='WEB'
        const submitText=liveNow?'保存修改':'保存并上架'
        editForm(editing?'编辑自定义页面':'新增自定义页面',`
            <div class="pm-kind full" role="group" aria-label="页面形式">
                <button type="button" data-kind="WEB" aria-pressed="${web}">${icon('arrow-up-right',18)}嵌入网页</button>
                <button type="button" data-kind="ARTICLE" aria-pressed="${!web}">${icon('file-text',18)}站内图文</button>
            </div>
            <input type="hidden" name="pageType" value="${item.pageType}">
            <label class="field">菜单名称<input name="title" required maxlength="20" autocomplete="off" placeholder="如 婚礼指南" value="${esc(item.title)}"></label>
            <label class="field">可见角色<select name="audience">${[...sides,'BOTH'].map(s=>choice(s,roles[s],item.audience||'CUSTOMER')).join('')}</select></label>
            <fieldset class="pm-content full" data-source="WEB" ${web?'':'hidden disabled'}>
                <label class="field">页面 URL<input type="url" name="pageUrl" required maxlength="2048" inputmode="url"
                    placeholder="https://example.com/guide" autocomplete="off" value="${esc(item.pageUrl)}"></label>
                <label class="suite-check"><input type="checkbox" name="hideOpen" ${enabled(item.hideOpen)?'checked':''}>隐藏「新窗口打开」按钮</label>
                <p>请填写可信的 HTTPS 网页。部分网站禁止嵌入，建议先预览并保留新窗口入口。</p>
            </fieldset>
            <fieldset class="pm-content full" data-source="ARTICLE" ${web?'hidden disabled':''}>
                <label class="field">正文<textarea name="articleBody" maxlength="10000" required rows="5" placeholder="在这里写下活动说明、到店路线或使用指南…">${esc(item.articleBody)}</textarea></label>
                <p>用「## 」开头添加小标题，用「- 」开头列出要点。每一行单独成段。</p>
                <div class="row pm-cover-field">
                    <input type="hidden" name="coverImage">
                    <img alt="封面预览" hidden>
                    <button type="button" class="btn" data-upload="cover">${icon('image-plus',16)}选择封面</button>
                    <input type="file" hidden id="pm-cover-file" accept="image/jpeg,image/png,image/webp">
                    <button type="button" class="link" data-clear="cover" hidden>移除封面</button>
                    <small class="muted">选填，支持 JPG、PNG、WebP</small>
                </div>
            </fieldset>
            <div class="pm-icon-field full">
                <input type="hidden" name="iconCode" value="${esc(item.iconCode||'file-text')}">
                <input type="hidden" name="iconSvg">
                <div class="between"><strong>菜单图标</strong>
                    <div class="row"><button type="button" class="link" data-upload="svg">${icon('upload',14)} 上传 SVG</button>
                        <input type="file" id="pm-svg-file" hidden accept=".svg,image/svg+xml">
                        <button type="button" class="link" data-clear="svg" hidden>清除</button></div>
                </div>
                <div class="pm-icons" role="group" aria-label="选择菜单图标">
                    ${icons.map(([key,text])=>`<button type="button" data-symbol="${key}" title="${text}" aria-label="${text}">${icon(key,19)}</button>`).join('')}
                    <span id="pm-icon-custom" hidden></span>
                </div>
            </div>
            ${liveNow?'<p class="pm-live-note full">此页面已上架，保存后所选角色将看到新内容。</p>':''}`,
        submitText,async (fields,button)=>{
            const published=!conflict&&button.dataset.draft!=='true'
            const data={...fields,id:item.id||'',published}
            if(conflict) {
                data.id=''
                data.title=PageTools.copyTitle(fields.title,state.custom)
            }
            try {await commit('save',data,revision,true)}
            catch(e) {
                if(e.status!==409)throw e
                // 其他页面或排序变化时，只需复核重试。原页已被改动时，绝不以旧内容覆盖。
                if(!editing||conflict) {
                    revision=state.revision
                    throw new Error('列表有更新，已保留填写内容。请核对后再次保存')
                }
                if(state.custom.some(p=>p.id===item.id)) {
                    const latest=await get('/pages/edit',{id:item.id})
                    if(PageTools.samePage(item,latest.item)) {
                        revision=latest.revision
                        throw new Error('其他页面有更新，当前表单已保留。请核对后再次保存')
                    }
                }
                conflict=true
                revision=state.revision
                for(const submit of actions.querySelectorAll('[type="submit"]'))submit.remove()
                actions.insertAdjacentHTML('beforeend','<button type="submit" class="btn primary" data-draft="true">另存为草稿</button>')
                form.querySelector('.pm-live-note')?.remove()
                throw new Error('原页面已被修改或删除。本次内容已保留，可另存为带有「副本」标记的未上架页面。')
            }
            if(conflict)return '已另存为「'+data.title+'」，页面暂未上架'
            return published?(liveNow?'页面修改已生效':'页面已上架'):'已保存，页面暂未上架'
        },'pm-editor')
        const form=$('#editor'),f=form.elements,actions=form.querySelector('.form-actions')
        const error=form.querySelector('.error-text')
        const draft=liveNow?'':'<button type="submit" class="btn" data-draft="true">'+(editing?'仅保存':'保存草稿')+'</button>'
        actions.querySelector('[type=submit]').insertAdjacentHTML('beforebegin',draft)
        actions.insertAdjacentHTML('afterbegin',`<button type="button" id="pm-preview" class="btn">${icon('eye',16)}预览</button>`)
        f.iconSvg.value=item.iconSvg||''
        f.coverImage.value=item.coverImage||''
        const iconsBox=$('.pm-icons')
        const syncIcon=()=>{
            for(const button of iconsBox.querySelectorAll('button'))button.setAttribute('aria-pressed',String(!f.iconSvg.value&&button.dataset.symbol===f.iconCode.value))
            $('#pm-icon-custom').hidden=$('[data-clear="svg"]').hidden=!f.iconSvg.value
            $('#pm-icon-custom').innerHTML=f.iconSvg.value?PageMenu.picture({iconSvg:f.iconSvg.value},20):''
        }
        const syncCover=()=>{
            const img=$('.pm-cover-field img')
            img.hidden=$('[data-clear="cover"]').hidden=!f.coverImage.value
            if(f.coverImage.value)img.src=f.coverImage.value
            else img.removeAttribute('src')
        }
        syncIcon();syncCover()
        iconsBox.onclick=e=>{
            const button=e.target.closest('[data-symbol]')
            if(!button)return
            f.iconCode.value=button.dataset.symbol
            f.iconSvg.value=''
            syncIcon()
        }
        $('.pm-kind').onclick=e=>{
            const chosen=e.target.closest('[data-kind]')
            if(!chosen)return
            f.pageType.value=chosen.dataset.kind
            for(const b of form.querySelectorAll('[data-kind]'))b.setAttribute('aria-pressed',String(b===chosen))
            for(const box of form.querySelectorAll('[data-source]'))box.hidden=box.disabled=box.dataset.source!==f.pageType.value
            error.hidden=true
        }
        async function run(fn) {
            if(saving)return
            saving=true;error.hidden=true
            const buttons=Array.from(form.querySelectorAll('button'))
            buttons.forEach(b=>b.disabled=true)
            try {await fn()} catch(e) {
                error.hidden=false;error.textContent=e.message
                error.scrollIntoView({block:'nearest'})
            } finally {buttons.forEach(b=>b.disabled=false);saving=false}
        }
        for(const key of ['svg','cover']) {
            const file=$('#pm-'+key+'-file')
            const isIcon=key==='svg'
            const field=isIcon?f.iconSvg:f.coverImage
            const update=isIcon?syncIcon:syncCover
            $('[data-clear="'+key+'"]').onclick=()=>{field.value='';update()}
            $('[data-upload="'+key+'"]').onclick=()=>file.click()
            file.onchange=()=>{
                const selected=file.files[0];file.value=''
                if(!selected)return
                run(async()=>{
                    if(isIcon) {
                        if(!selected.size||selected.size>16384)throw new Error('请选择 16 KB 以内的 SVG 图标')
                        const result=await post('/pages/icon',{iconSvg:await selected.text()})
                        field.value=result.iconSvg
                    } else field.value=await readImage(selected)
                    update()
                })
            }
        }
        $('#pm-preview').onclick=()=>{
            if(!form.reportValidity())return
            const fields=Object.fromEntries(new FormData(form))
            run(async()=>{
                const item=await post('/pages/preview',fields)
                if(form.isConnected)PageMenu.preview(item)
            })
        }
        initialForm=formSnapshot()
    }
    return {load}
})()
