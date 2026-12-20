// 邀请码只保留在 URL 片段中。它不进入静态服务器访问路径，不依赖登录或主应用的标签页会话。
;(()=>{
    const esc=escapeHTML
    const token=location.hash.slice(1)
    const box=$('#reply')
    const api=(method,data={})=>post('/guest/'+method,{...data,token})
    let busy=false
    const number=(key,label,value,min=0)=>`<label class="field">${label}<input name="${key}" type="number" value="${value}" required min="${min}" max="40" inputmode="numeric"></label>`
    async function save(button,fn,success,reload=true) {
        if(busy)return
        busy=button.disabled=true
        try {
            await fn()
            if(reload)await load()
            toast(success)
        } catch(e){toast(e.message,true)}
        finally{busy=button.disabled=false}
    }
    async function load() {
        try {
            if(!/^[\w-]{43}$/.test(token)) throw new Error('邀请链接不完整，请联系新人重新获取。')
            const {letter,guest:g}=await api('view')
            $('#letter').innerHTML=InvitationPaper.render(letter)
            const attending=g.attendance==='参加'
            const localDay=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date())
            box.innerHTML=`<p class="guest-script" lang="en">R.S.V.P.</p>
                <h1>亲爱的${esc(g.guestName)}</h1>
                <p class="guest-note">${g.attendance==='待回复'?'期待你的到来，请代同行亲友一起填写。':'已收到回复 · '+esc(g.attendance)+(attending?' '+g.total+' 人':'')}</p>
                ${attending?`<div class="guest-place"><span>${g.arrived?'已签到，欢迎入席':'您的座位'}</span>
                    <strong>${esc(g.tableName||'新人正在安排座次')}</strong>
                    ${!g.arrived&&letter.weddingDate===localDay?'<button class="btn primary" id="arrive">到场签到</button>':''}
                    <button class="link" id="query-table">刷新桌号</button></div>`:''}
                ${g.arrived?'<p>如需调整，请联系新人或现场接待。</p>':`<form id="reply-form">
                    <label class="field wide">能来参加婚礼吗？
                    <select name="attendance"><option ${g.attendance==='无法参加'?'':'selected'}>参加</option><option ${g.attendance==='无法参加'?'selected':''}>无法参加</option></select></label>
                    <fieldset id="guest-counts" class="wide">
                        ${number('total','到场人数（含儿童）',g.total||g.invited,1)}${number('children','其中儿童',g.children)}
                        ${number('hotel','需要住宿',g.hotel)}${number('shuttle','需要接送',g.shuttle)}
                        <label class="field wide">饮食忌口（选填）<input name="diet" maxlength="120" value="${esc(g.diet)}" placeholder="如 素食、花生过敏"></label>
                    </fieldset>
                    <label class="field wide">给新人的祝福（选填）<textarea name="wishes" maxlength="200" rows="3">${esc(g.wishes)}</textarea></label>
                    <button class="btn primary wide" type="submit">${g.attendance==='待回复'?'提交回执':'更新回执'}</button></form>`}
                ${attending?`<details><summary>分享婚礼照片</summary><p>仅新人空间成员可见，每户最多 8 张。请只上传有权分享的照片。</p>
                    <input id="picture" type="file" aria-label="选择照片" accept="image/jpeg,image/png,image/webp"><button id="send-photo" class="btn">上传一张照片</button></details>`:''}
                <p class="guest-privacy">这是您家庭的专属邀请，持有链接即可查看和更新回执，请勿公开转发。祝福可能展示在婚礼签到墙。</p>`
            const form=$('#reply-form')
            const values=()=>form?JSON.stringify(Object.fromEntries(new FormData(form))):''
            let initial=''
            const dirty=()=>form&&initial!==values()
            if(form) {
                const sync=()=>{
                    const section=$('#guest-counts')
                    section.hidden=section.disabled=form.elements.attendance.value!=='参加'
                    for(const key of ['children','shuttle','hotel'])form.elements[key].max=form.elements.total.value||40
                }
                form.oninput=sync;sync()
                initial=values()
                form.onsubmit=e=>{
                    e.preventDefault()
                    const data=Object.fromEntries(new FormData(form))
                    save(form.querySelector('button'),()=>api('reply',{...data,version:g.versionNo}),'谢谢，回执已送达')
                }
            }
            if($('#query-table'))$('#query-table').onclick=e=>save(e.currentTarget,async()=>{
                const fresh=(await api('view')).guest
                if(!dirty()){await load();return}
                // 排座只递增版本号。若新人同时代填了回执，不允许旧草稿默默覆盖它。
                const changed=['guestName','attendance','total','children','hotel','shuttle','diet','wishes','arrived']
                    .some(k=>fresh[k]!==g[k])
                if(changed){
                    let reload=$('#guest-reload')
                    if(!reload) {
                        reload=document.createElement('button')
                        reload.type='button';reload.id='guest-reload';reload.className='btn'
                        reload.textContent='放弃本地修改并载入最新回执'
                        reload.onclick=load
                        form.before(reload)
                    }
                    throw new Error('回执已被更新。本地填写的内容已保留，请先核对。')
                }
                g.versionNo=fresh.versionNo
                $('.guest-place strong').textContent=fresh.tableName||'新人正在安排座次'
            },'桌号已刷新',false)
            if($('#arrive'))$('#arrive').onclick=e=>{
                if(dirty()){toast('请先更新回执，核对出席人数后再签到。',true);return}
                save(e.currentTarget,()=>api('checkIn',{version:g.versionNo}),'已签到，欢迎到场')
            }
            if($('#send-photo'))$('#send-photo').onclick=e=>save(e.currentTarget,async()=>{
                const file=$('#picture').files[0]
                if(!file)throw new Error('请先选择照片')
                await api('photo',{photo:await readImage(file)})
                $('#picture').value=''
            },'照片已分享给新人',false)
        } catch(e) {
            $('#letter').replaceChildren()
            box.innerHTML=`<h1>无法打开喜帖</h1><p>${esc(e.message)}</p><button id="reload" class="btn">重新加载</button>`
            $('#reload').onclick=load
        }
    }
    window.addEventListener('hashchange',()=>location.reload())
    load()
})()
