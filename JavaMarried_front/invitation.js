// 客户喜帖库。换页、搜索和保存都从当前登录账号读取，预览时不向服务器提交表单。
const loadInvitations = (() => {
    const paper = InvitationPaper
    const library = $('#invitation-library')
    const items = $('#invitation-items')
    const search = $('#invitation-keyword')
    const clear = $('#invitation-clear')
    const gallery = $('#invitation-choices')
    let page = 1, records = [], requestNo = 0, timer
    let localMode = false
    const localNotice = '当前服务暂不支持保存喜帖。可先选用模板，在本机导出 HTML 文件。'

    function galleryCards() {
        const sample = {partnerOne:'林致远',partnerTwo:'陈安琪',weddingDate:user.weddingDate || '2027-05-20'}
        gallery.innerHTML = paper.templates.map(theme => `
            <div data-tilt><article class="inv-template panel">
                <div class="inv-art" aria-hidden="true">${paper.render({...sample,templateId:theme.id},true)}</div>
                <div class="between inv-template-caption">
                    <div><h3>${theme.name}</h3><p>${theme.style}</p></div>
                    <button type="button" class="inv-use" data-theme="${theme.id}" aria-label="使用${theme.name}模板">
                        选用 ${icon('arrow-right',16)}</button>
                </div>
            </article></div>`).join('')
    }
    function recordCard(item) {
        const title = esc(paper.title(item))
        return `<article class="inv-record panel" data-record="${item.id}">
            <button type="button" class="inv-thumb" data-inv="preview" aria-label="预览${title}的喜帖">
                <span class="inv-thumb-art" aria-hidden="true">${paper.render(item,true)}</span>
            </button>
            <div class="inv-record-info">
                <div class="between"><span class="inv-record-theme">${paper.design(item.templateId).name}</span>
                    <button class="icon-btn" data-inv="remove" title="删除喜帖" aria-label="删除${title}的喜帖">${icon('trash-2',16)}</button></div>
                <h3 title="${title}">${title}</h3>
                <div class="row inv-meta">${icon('calendar-days',15)}<span>${esc(item.weddingDate.replaceAll('-','.'))} ${esc(item.startTime)}</span></div>
                <div class="row inv-meta">${icon('map-pin',15)}<span title="${esc(item.venue)}">${esc(item.venue)}</span></div>
            </div>
            <div class="row inv-record-actions">
                <button class="btn" data-inv="preview">${icon('eye',16)}预览</button>
                <button class="btn" data-inv="edit">${icon('pencil',15)}编辑</button>
                <button class="btn primary" data-inv="export">${icon('download',16)}导出 HTML</button>
            </div>
        </article>`
    }
    async function refresh(number = 1) {
        clearTimeout(timer)
        const version = ++requestNo
        const keyword = search.value.trim()
        const current = routeVersion
        clear.hidden = !search.value
        let data
        try { data = await get('/invitation/list',{keyword,page:number}) }
        catch (error) {
            if (version !== requestNo || current !== routeVersion) return
            throw error
        }
        if (version !== requestNo || current !== routeVersion || currentPage !== 'invitations') return
        localMode = false
        $('#invitation-search').hidden = false
        page = data.page
        records = data.items
        library.hidden = !data.total && !keyword
        $('#invitation-count').textContent = data.total + ' 份'
        items.innerHTML = records.length ? records.map(recordCard).join('') :
            `<div class="inv-no-match">没有匹配的喜帖。<button class="link" data-inv="reset">清空搜索</button></div>`
        drawPager($('#invitation-pager'),page,data.total,data.pageSize,'份', selected => {
            reload(selected)
            library.scrollIntoView({block:'start'})
        })
    }
    async function reload(number = 1) {
        try { await refresh(number) }
        catch (error) {
            // 前端与后端可能分开更新。旧后端还没有喜帖接口时，保留本机制作和下载。
            if (error.status === 401 || error.status === 403) throw error
            if (error.status === 404) localMode = true
            records = []
            library.hidden = false
            $('#invitation-search').hidden = localMode
            $('#invitation-count').textContent = '未加载'
            $('#invitation-pager').hidden = true
            items.innerHTML = `<div class="inv-no-match">${esc(localMode ? localNotice : error.message)}　<button class="link" data-inv="retry">重试</button></div>`
        }
    }
    function download(item, html) {
        const href = URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}))
        const link = document.createElement('a')
        link.href = href
        link.download = paper.filename(item)
        document.body.append(link)
        link.click()
        link.remove()
        setTimeout(()=>URL.revokeObjectURL(href),30000)
    }
    async function exportFile(item, button, localOnly = false) {
        if (button.disabled) return
        button.disabled = true
        const original = button.innerHTML
        button.textContent = '正在导出…'
        try {
            const html = await paper.documentFor(item)
            download(item,html)
            toast(localOnly ? 'HTML 已导出，本次填写未保存到账号' : '已生成独立 HTML 文件，可直接发给亲友')
        } catch (error) { toast(error.message,true) }
        finally { button.disabled = false; button.innerHTML = original }
    }
    function preview(item) {
        openDialog('喜帖预览',`<div class="inv-proof">${paper.render(item)}</div>
            <div class="form-actions">
                <button type="button" class="btn" id="inv-proof-edit">${icon('pencil',16)}编辑喜帖</button>
                <button type="button" class="btn primary" id="inv-proof-export">${icon('download',16)}导出 HTML</button>
            </div>`,'inv-proof-dialog')
        $('#inv-proof-edit').onclick = () => edit(item)
        $('#inv-proof-export').onclick = event => exportFile(item,event.currentTarget)
    }
    function remove(item) {
        editForm('删除喜帖',`<p>确认删除「${esc(paper.title(item))}」的喜帖？</p>
            <p class="muted">删除后无法恢复，已导出的文件不受影响。</p>`,'确认删除',async () => {
            await post('/invitation/delete',{id:item.id,version:item.versionNo})
            await reload(page)
            return '喜帖已删除'
        },'compact destructive')
    }

    function editorFields(item) {
        const theme = paper.design(item.templateId)
        const choices = paper.templates.map(t => `<button type="button" data-style="${t.id}"
            aria-pressed="${theme.id === t.id}"><span style="background:${t.color}"></span>${t.name}</button>`).join('')
        return `<div class="inv-fields">
            <div class="full inv-pick">
                <div class="inv-variants" role="group" aria-label="选择喜帖模板">${choices}</div>
                <input type="hidden" name="templateId" value="${theme.id}">
            </div>
            <label class="field">新人一姓名<input name="partnerOne" required maxlength="40" autocomplete="off" value="${esc(item.partnerOne)}" placeholder="例如 林致远"></label>
            <label class="field">新人二姓名<input name="partnerTwo" required maxlength="40" autocomplete="off" value="${esc(item.partnerTwo)}" placeholder="例如 陈安琪"></label>
            <label class="field">婚礼日期<input type="date" name="weddingDate" required min="1000-01-01" max="9999-12-31" value="${esc(item.weddingDate)}"></label>
            <label class="field"><span>开始时间 <small>选填</small></span><input type="time" name="startTime" value="${esc(item.startTime)}"></label>
            <label class="field full">婚礼地点<input name="venue" required maxlength="100" value="${esc(item.venue)}" placeholder="例如 杭州西湖国宾馆 · 湖畔厅"></label>
            <div class="inv-photo full">
                <img alt="" src="${esc(paper.photoOf(item))}">
                <div>
                    <div class="row">
                        <button class="link" type="button" id="inv-choose">${icon('image-plus',16)}<span>${item.photo?'更换照片':'上传自己的照片'}</span></button>
                        <button class="link" type="button" id="inv-default" ${item.photo?'':'hidden'}>恢复模板配图</button>
                    </div>
                    <p class="muted">选填，支持 10 MB 以内的 JPG、PNG 或 WebP</p>
                    <p class="inv-crop-hint" ${item.photo?'':'hidden'}>点「预览喜帖」可调整照片取景。</p>
                    <p class="inv-photo-notice" ${item.photo?'':'hidden'}>取景只调整显示位置，文件中会保留压缩后的完整照片。</p>
                </div>
                <input type="hidden" name="photo" value="${esc(item.photo)}">
                <input id="inv-file" type="file" accept="image/jpeg,image/png,image/webp" hidden>
            </div>
            <details class="full inv-optional" ${item.message || item.address ? 'open' : ''}>
                <summary>详细地址与邀请语 <small>选填</small>${icon('chevron-down',16)}</summary>
                <label class="field">详细地址<input name="address" maxlength="160" value="${esc(item.address)}" placeholder="街道、门牌号或到场指引"></label>
                <label class="field">邀请语<textarea name="message" rows="3" maxlength="300" placeholder="${esc(theme.message)}">${esc(item.message)}</textarea></label>
                <p class="muted small">留空时使用模板中的邀请语。</p>
            </details>
            ${user.account === '体验账号' ? '<p class="inv-demo full">体验账号由多人共用，请勿保存私人信息。选择「仅导出文件」不会存入账号。</p>' :
                '<p class="inv-privacy full">选择「仅导出文件」时，填写的内容和照片只在本机处理。</p>'}
        </div>
        <div class="inv-preview">
            <div class="between inv-preview-label"><span>实时预览</span><small>向下滚动查看完整喜帖</small></div>
            <div class="inv-scroll" tabindex="0" role="region" aria-label="电子喜帖实时预览">
                <div id="inv-live">${paper.render(item)}</div>
            </div>
            <div class="inv-crop" ${item.photo?'':'hidden'}>
                <label for="inv-position">照片取景</label>
                <input type="range" name="photoPosition" id="inv-position" min="0" max="100" value="${esc(item.photoPosition ?? 50)}">
                <button type="button" class="link" id="inv-center">居中</button>
            </div>
        </div>`
    }
    function edit(item) {
        let reading = false
        editForm(item.id ? '编辑喜帖' : '新建喜帖',editorFields(item),'保存喜帖',async (values, submit) => {
            if (reading) throw new Error('照片正在处理中，请稍候')
            if (localMode) throw new Error(localNotice)
            const entry = Object.fromEntries(Object.entries(values).map(([k,v])=>[k,v.trim()]))
            const exporting = submit.id === 'inv-save-export'
            // 素材失败时留在原表单中。保存成功后再触发下载，避免重复创建。
            const html = exporting ? await paper.documentFor(entry) : null
            try {
                if (item.id) await post('/invitation/update',{...entry,id:item.id,versionNo:item.versionNo})
                else await post('/invitation/add',entry)
            } catch (error) {
                if (error.status !== 404) throw error
                localMode = true
                showLocalMode()
                throw new Error(localNotice)
            }
            if (html) download(entry,html)
            search.value = ''
            if (currentPage === 'invitations') await reload()
            else location.hash = 'invitations'
            return exporting ? '喜帖已保存，HTML 文件可直接分享' : '喜帖已保存'
        },'inv-editor')
        const editor = $('#editor')
        const input = editor.elements
        const live = $('#inv-live')
        const scroll = $('.inv-scroll')
        const file = $('#inv-file')
        const choose = $('#inv-choose')
        const restore = $('#inv-default')
        const crop = $('.inv-crop')
        const hint = $('.inv-crop-hint')
        const save = editor.querySelector('[type="submit"]')
        save.classList.remove('primary')
        save.insertAdjacentHTML('afterend',`<button type="submit" class="btn primary" id="inv-save-export">保存并导出 HTML</button>`)
        const exportButton = $('#inv-save-export')
        const local = editor.querySelector('.form-actions [data-action="close"]')
        local.removeAttribute('data-action')
        local.className = 'link inv-local'
        local.title = '只下载 HTML 文件，不保存本次填写的内容'
        local.textContent = '仅导出文件'
        local.onclick = () => {
            if (reading || saving || !editor.reportValidity()) return
            exportFile(Object.fromEntries(new FormData(editor)),local,true)
        }
        function showLocalMode() {
            save.hidden = exportButton.hidden = true
            local.className = 'btn primary inv-local'
            local.textContent = '仅导出 HTML 文件'
            const privacy = editor.querySelector('.inv-privacy, .inv-demo')
            privacy.textContent = localNotice
            editor.onsubmit = event => {event.preventDefault(); local.click()}
        }
        if (localMode) showLocalMode()
        const toggle = document.createElement('button')
        toggle.type = 'button'
        toggle.className = 'inv-toggle link'
        toggle.setAttribute('aria-controls','inv-live')
        $('#dialog-title').after(toggle)
        function fullPreview(full) {
            dialog.classList.toggle('inv-viewing',full)
            toggle.setAttribute('aria-pressed',String(full))
            toggle.innerHTML = full ? icon('pencil',15)+' 返回编辑' : icon('eye',16)+' 预览喜帖'
            dialog.scrollTop = scroll.scrollTop = 0
        }
        fullPreview(false)
        toggle.onclick = () => fullPreview(!dialog.classList.contains('inv-viewing'))
        editor.addEventListener('invalid',() => {
            if (dialog.classList.contains('inv-viewing')) fullPreview(false)
        },true)
        function update() {
            const values = Object.fromEntries(new FormData(editor))
            const top = scroll.scrollTop
            live.innerHTML = paper.render(values)
            scroll.scrollTop = top
        }
        function updatePhoto(photo, reset = false) {
            input.photo.value = photo
            if (reset) input.photoPosition.value = '50'
            restore.hidden = crop.hidden = hint.hidden = editor.querySelector('.inv-photo-notice').hidden = !photo
            choose.querySelector('span').textContent = photo ? '更换照片' : '上传自己的照片'
            $('.inv-photo img').src = paper.photoOf({templateId:input.templateId.value,photo})
            update()
            scroll.scrollTop = 0
        }
        function positionPhoto() {
            const value = input.photoPosition.value + '%'
            const img = live.querySelector('.iv-picture img')
            img.style.objectPosition = value+' '+value
            if (scroll.scrollTop > img.offsetHeight / 2) scroll.scrollTop = 0
        }
        $('#inv-center').onclick = () => {
            input.photoPosition.value = '50'
            positionPhoto()
        }
        editor.addEventListener('input', event => {
            const field = event.target
            if (field === file) return
            if (field === input.photoPosition) return positionPhoto()
            if (field.required) field.setCustomValidity(field.value && !field.value.trim() ? '请填写有效内容' : '')
            update()
        })
        for (const button of editor.querySelectorAll('[data-style]')) button.onclick = () => {
            const theme = paper.design(button.dataset.style)
            input.templateId.value = theme.id
            input.message.placeholder = theme.message
            for (const option of editor.querySelectorAll('[data-style]'))
                option.setAttribute('aria-pressed',String(option === button))
            updatePhoto(input.photo.value)
            scroll.scrollTop = 0
        }
        choose.onclick = () => file.click()
        restore.onclick = () => updatePhoto('',true)
        file.onchange = async () => {
            const selected = file.files[0]
            if (!selected || reading) return
            clearToast()
            file.value = ''
            reading = choose.disabled = restore.disabled = save.disabled = exportButton.disabled = local.disabled = true
            choose.querySelector('span').textContent = '正在处理照片…'
            try {
                const data = await readImage(selected)
                if (editor.isConnected && dialog.open) updatePhoto(data,true)
            } catch (error) {
                if (editor.isConnected && dialog.open) toast(error instanceof DOMException ?
                    '无法读取这张照片，请换一张有效的图片' : error.message,true)
            } finally {
                reading = choose.disabled = restore.disabled = save.disabled = exportButton.disabled = local.disabled = false
                choose.querySelector('span').textContent = input.photo.value ? '更换照片' : '上传自己的照片'
            }
        }
    }
    function create(templateId = paper.templates[0].id) {
        if (isCustomer && PageMenu.allowed('invitations')) edit({templateId,weddingDate:user.weddingDate || ''})
    }
    $('#invitation-new').onclick = () => create()
    $('#quick-invitation').onclick = () => { quick.open = false; create() }
    gallery.onclick = event => {
        const button = event.target.closest('[data-theme]')
        if (button) create(button.dataset.theme)
    }
    items.onclick = event => {
        const button = event.target.closest('[data-inv]')
        if (!button || button.disabled) return
        if (button.dataset.inv === 'reset') return clear.click()
        if (button.dataset.inv === 'retry') return reload()
        const item = records.find(i => i.id === Number(button.closest('[data-record]').dataset.record))
        if (!item) return
        switch (button.dataset.inv) {
            case 'preview': preview(item); break
            case 'edit': edit(item); break
            case 'export': exportFile(item,button); break
            case 'remove': remove(item); break
        }
    }
    search.oninput = () => {
        clear.hidden = !search.value
        ++requestNo
        clearTimeout(timer)
        timer = setTimeout(()=>reload(),260)
    }
    $('#invitation-search').onsubmit = event => {event.preventDefault(); reload()}
    clear.onclick = () => {search.value=''; search.focus(); reload()}
    return async function load() {
        search.value = ''
        $('#invitations .inv-demo').hidden = user.account !== '体验账号'
        galleryCards()
        await reload()
    }
})()
