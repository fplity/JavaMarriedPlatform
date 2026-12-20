const Together=(()=>{
    const {page,h,button:B,link,actions,metrics,register,empty,field:F,select:S,area,notice,refresh,guard,ask}=Suite
    const names={task:'共同待办',expense:'共同预算',gift:'礼金簿',idea:'灵感收藏',album:'婚礼相册',contract:'合同资料',anniversary:'纪念日'}
    const captions={task:'负责人',expense:'费用类别',gift:'关系与回礼',idea:'婚礼风格',album:'照片说明',contract:'合作商家',anniversary:'纪念对象'}
    const doneText={task:'已完成',expense:'已支付',gift:'已回礼',idea:'已选用',album:'已精选',contract:'已交付',anniversary:'已庆祝'}
    const actionsText={task:'完成',expense:'标为已付',gift:'记录回礼',idea:'选用',album:'设为精选',contract:'确认交付',anniversary:'已庆祝'}
    const remember=['gift','idea','album','contract','anniversary']
    let activeKind='gift',roomTab='task'
    function postRoom(room,path,data={}) {return post('/wedding/room/'+path,{room:room.hostId,...data})}
    function roomSettings(room={}) {
        const editing=!!room.joined
        editForm(editing?'修改婚礼资料':'创建婚礼空间',`
            ${F('name','婚礼名称',room.roomName||'我们的婚礼','text','required maxlength="60"',true)}
            ${F('day','婚礼日期',room.ceremonyDay||(editing?'':user.weddingDate),'date','min="1000-01-01" max="9999-12-31"')}
            ${F('budget','共同预算（元）',room.budget??0,'number','min="0" step="0.01" max="9999999999.99"')}
            ${F('venue','婚礼地点',room.venue,'text','maxlength="100" placeholder="酒店或会场名称"')}
            ${F('capacity','已订席位数',room.seatsLimit||'','number','min="0" max="10000" placeholder="可稍后补充"')}
            ${notice('本空间可单人使用。加入伴侣后，双方可管理在这里添加的内容。个人账本、预约和喜帖不会自动共享。')}`,
            editing?'保存修改':'创建空间',async data=>{
                if(editing)await postRoom(room,'settings',{...data,version:room.versionNo})
                else await post('/wedding/room/create',data)
                await refresh();return editing?'婚礼信息已更新':'婚礼空间已创建'
            },'suite-dialog')
    }
    function join() {
        editForm('加入伴侣的空间',F('code','单次邀请码','','text','required maxlength="40" autocomplete="off"',true)+
            notice('加入后，双方可以看到共同空间中的宾客、共同账目和其他共享资料。你原本的单人空间会保留，解除配对后恢复。'),
        '确认加入',async data=>{
            await post('/wedding/room/join',data);await refresh();return '已加入婚礼空间'
        },'compact')
    }
    function welcome(route,room) {
        page.innerHTML=h(route)+`<section class="panel suite-welcome">
            <div><span class="suite-kicker">OUR WEDDING</span><h2>从一份共同的计划开始</h2>
            <p>在这里整理宾客回执、共同待办和婚礼预算。${user.account==='体验账号'?'创建空间后即可开始体验。':'你可以先独自筹备，随时邀请伴侣一起参与。'}</p>
            <div class="suite-actions">${room.sampleAvailable?B('sample','载入示例婚礼','sparkles','primary'):''}${B('create','创建婚礼空间','plus',room.sampleAvailable?'':'primary')}${user.account==='体验账号'?'':B('join','输入邀请码','key-round')}</div>
            ${user.account==='体验账号'?notice('此体验账号由多人共享，只适合演示，请使用虚构信息。'):''}</div>
            <img src="images/atelier/garden-party.webp" alt="户外婚宴长桌"></section>`
        actions({create:()=>roomSettings(),join,sample:()=>ask('载入示例婚礼',
            '创建一场虚构的湖畔婚礼，含 1 份喜帖、17 户宾客、8 张餐桌、当天流程和共同账目。留有两户等你排座。仅写入独立体验库，已有个人记录保留，不会发送邀请。',
            '载入并查看排座',async()=>{
                await post('/wedding/room/sample',{confirm:true})
                if(currentPage==='seating')await refresh()
                else location.hash='seating'
                return '已载入示例婚礼'
            })})
    }
    let roomTimer
    function followRoom(room,active) {
        clearInterval(roomTimer)
        let reading=false
        const busy=()=>document.hidden||dialog.open||saving||page.querySelector('.seat-dragging')||
            page.contains(document.activeElement)&&document.activeElement.matches('textarea,input,select')
        async function sync() {
            if(!active()){clearInterval(timer);return}
            if(busy()||reading)return
            reading=true
            try {
                const {stamp}=await get('/wedding/pulse')
                if(!active()||busy()||stamp===(room.stamp||''))return
                const btn=page.querySelector('[data-do=refresh]')
                // 天气查询和筛选中的输入只提示有新内容，不重建表单。
                if(stamp.startsWith(room.hostId+'-')&&page.querySelector('#weather-search [name=city]')?.value) {
                    if(btn)btn.textContent='有更新 · 刷新'
                    return
                }
                await refresh()
            } catch { /* 网络短暂中断时保留页面，下一次继续检查 */ }
            finally {reading=false}
        }
        const timer=roomTimer=setInterval(sync,12000)
    }
    async function withRoom(route,active,fn) {
        const room=await get('/wedding/room')
        if(!active())return
        if(!room.joined)welcome(route,room)
        else await fn(room)
        if(active())followRoom(room,active)
    }
    function letterPicker(room) {
        if(!PageMenu.allowed('invitations'))return toast('电子喜帖暂未开放')
        if(!room.letters.length) {
            ask('请先制作电子喜帖','从喜帖库选一份模板并保存，回到宾客管理即可关联这份喜帖。','前往喜帖库',
                async()=>{location.hash='invitations';return '请先保存一份喜帖'})
            return
        }
        editForm('选择宾客收到的喜帖',S('id','我的喜帖',room.letters.map(i=>[i.id,i.partnerOne+' & '+i.partnerTwo+' · '+i.weddingDate+' · '+i.venue]),'',true)+
            notice('将复制所选喜帖的内容与照片到共同空间。更新后，所有有效回执链接都会看到这份喜帖。个人喜帖后续编辑不会自动发布。'),
        '确认使用',async data=>{await postRoom(room,'letter',data);await refresh();return '已更新共享喜帖'},'suite-dialog')
    }
    function memberActions(room) {
        return {
            settings:()=>roomSettings(room),join,letter:()=>letterPicker(room),
            clearLetter:()=>ask('暂停展示喜帖','暂停后当前宾客链接暂时不可用，重新关联后可恢复。','确认暂停',async()=>{
                await postRoom(room,'letter',{clear:true});await refresh();return '已暂停展示'
            }),
            invite:async()=>{
                const result=await postRoom(room,'invite')
                Suite.copyBox('邀请伴侣',result.code,'请私下发送给伴侣。邀请码 24 小时内有效，只可使用一次。新码会替换旧码。')
                await refresh()
            },
            revoke:async()=>{await postRoom(room,'invite',{revoke:true});await refresh();toast('邀请码已撤销')},
            leave:()=>ask('解除共同备婚','伴侣将失去此空间的访问权，个人分享的预约与心选会撤下。共同记录留在创建者空间，已发出的宾客链接将全部失效。','确认解除',async()=>{
                await postRoom(room,'leave');await refresh();return '已解除配对'
            },'compact destructive')
        }
    }
    function cardEditor(room,kind,item={}) {
        const priced=['expense','gift','contract'].includes(kind)
        const dateLabel={task:'截止日期',contract:'约定交付日',expense:'付款日',anniversary:'纪念日期'}[kind]||'日期（选填）'
        const caption=kind==='task'?S('caption','负责人',['双方',...room.members.map(m=>m.nickname)],item.caption||'双方'):
            F('caption',captions[kind],item.caption,'text','maxlength="50"')
        const titles={gift:'送礼人或家庭',expense:'支出名称',task:'要做的事',album:'照片标题',contract:'合同名称'}
        editForm((item.id?'编辑':'添加')+names[kind],`
            ${F('title',titles[kind]||'名称',item.title,'text','required maxlength="100"',true)}
            ${caption}
            ${F('day',dateLabel,item.dueOn||'','date',['task','anniversary'].includes(kind)?'required':'')}
            ${priced?F('amount',kind==='gift'?'收到礼金（元）':'金额（元）',item.amount??'','number',`step="0.01" min="${kind==='contract'?0:0.01}" max="9999999999.99" required`):''}
            ${area('description',kind==='contract'?'服务约定、交付与尾款节点':'备注',item.description,500)}
            ${['album','idea','contract'].includes(kind)?Suite.fileField(kind==='contract'?'合同照片（请先遮盖私人信息）':item.hasPhoto?'替换照片（选填）':'照片',kind==='album'&&!item.id):''}
            <div class="full">${Suite.check('done',doneText[kind],!!item.done)}</div>${notice('共同空间成员均可查看与编辑。')}`,
            '保存',async data=>{
                if(item.id)Object.assign(data,{id:item.id,version:item.versionNo})
                await postRoom(room,'card',{...data,kind,photo:await Suite.file()})
                await refresh();return '已保存'
            },'suite-dialog')
    }
    function tabs(keys,chosen) {
        return `<div class="suite-chips suite-switch" role="group" aria-label="记录类型">${keys.map(k=>
            `<button type="button" data-do="tab" data-key="${k}" aria-pressed="${k===chosen}">${esc(names[k]||k)}</button>`).join('')}</div>`
    }
    function records(room,kind) {
        const rows=room.cards.filter(c=>c.kind===kind)
        const cost=rows.reduce((n,i)=>n+cents(i.amount),0)
        const done=rows.filter(c=>c.done)
        const paid=done.reduce((n,i)=>n+cents(i.amount),0)
        const stats=kind==='expense'?metrics([['共同预算',yuan(cents(room.budget))],['已安排',yuan(cost)],['已支付',yuan(paid)],['预算余额',yuan(cents(room.budget)-cost)]]):
            kind==='gift'?metrics([['收到礼金',yuan(cost)],['礼金记录',rows.length+' 笔'],['已回礼',done.length+' 笔'],['待回礼',rows.length-done.length+' 笔']]):''
        const extra=kind==='anniversary'&&room.ceremonyDay?notice('下一次结婚纪念日 · '+SuiteTools.anniversary(room.ceremonyDay,today())):''
        return stats+extra+`<div class="suite-head"><h2>${names[kind]} <small>${rows.length}</small></h2><div class="suite-actions">
            ${rows.length?B('export','导出','download'):''}${B('new','添加记录','plus','primary')}</div></div>`+
            (rows.length?`<div class="${['idea','album'].includes(kind)?'suite-gallery':'suite-list'}">${rows.map(r=>{
                const date=kind==='anniversary'?SuiteTools.anniversary(r.dueOn,today()):r.dueOn
                return `<article class="panel suite-row">
                    ${r.hasPhoto?`<button class="suite-thumb" data-do="photo" data-key="${r.id}" aria-label="查看照片"><img data-photo="${r.id}" alt="${esc(r.title)}" loading="lazy"></button>`:''}
                    <div class="suite-grow"><small>${esc([r.caption,date].filter(Boolean).join(' · ')||names[kind])}</small>
                    <h3>${esc(r.title)}</h3>${r.description?`<p>${esc(r.description)}</p>`:''}
                    ${r.amount?`<strong>${yuan(cents(r.amount))}</strong>`:''}</div>
                    <div class="suite-actions">${B('toggle',r.done?doneText[kind]:actionsText[kind],r.done?'circle-check':'check',r.done?'quiet':'',r.id)}
                        ${B('edit','编辑','','quiet',r.id)}${B('delete','删除','','danger',r.id)}</div></article>`
            }).join('')}</div>`:empty('notebook-pen','还没有记录','在这里添加的内容仅与当前婚礼空间成员共享。'))
    }
    function binds(room,kind,active) {
        const byId=k=>room.cards.find(c=>c.id==k)
        const toggle=async (id,remove=false)=>{
            await postRoom(room,'cardAction',{id,version:byId(id).versionNo,remove});await refresh();return remove?'已删除':'进度已更新'
        }
        const observer=new IntersectionObserver(entries=>{
            for (const e of entries) if(e.isIntersecting) {
                const img=e.target;observer.unobserve(img)
                get('/wedding/photo',{id:img.dataset.photo}).then(d=>{if(img.isConnected&&active())img.src=d.attachment}).catch(()=>{img.alt='图片暂不可用'})
            }
        },{rootMargin:'200px'})
        page.querySelectorAll('[data-photo]').forEach(img=>observer.observe(img))
        return {
            new:()=>cardEditor(room,kind),edit:k=>cardEditor(room,kind,byId(k)),
            toggle:async k=>toast(await toggle(k)),
            delete:k=>ask('删除这条记录','删除「'+byId(k).title+'」后成员都将无法再看到该记录。','确认删除',()=>toggle(k,true),'compact destructive'),
            photo:async k=>{
                const data=await get('/wedding/photo',{id:k})
                openDialog(byId(k).title,`<div class="suite-dialog-body"><img class="suite-photo" src="${esc(data.attachment)}" alt="${esc(byId(k).title)}"></div>`,'suite-dialog')
            },
            export:()=>Suite.download(names[kind]+'.csv',SuiteTools.csv([['名称',captions[kind],'日期','金额','状态','备注'],
                ...room.cards.filter(r=>r.kind===kind).map(r=>[r.title,r.caption,r.dueOn,r.amount,r.done?doneText[kind]:'待办',r.description])]))
        }
    }
    register('together',active=>withRoom('together',active,async room=>{
        const pair=room.members.length===2
        const pending=room.cards.filter(c=>c.kind==='task'&&!c.done).length
        const shares=roomTab==='共同心选'?`<div class="suite-head"><h2>两人都喜欢的优先显示</h2>${link('merchants','去选商家')}</div>
            <div class="suite-list">${room.picks.map(r=>`<article class="panel suite-row"><div class="suite-grow">
                <small>${r.category} · ¥ ${money(r.price)} 起</small><h3>${esc(r.name)}</h3>
                <p>${r.votes===2?'双方都喜欢':r.mine?'我已心选':'伴侣已心选'}</p></div><div class="suite-actions">
                ${B('detail','详情','','',r.id)}${B('pick',r.mine?'取消心选':'我也喜欢','heart',r.mine?'':'primary',r.id)}</div></article>`).join('')||
                empty('heart','还没有共同心选','在商家详情中点击“共同心选”，把喜欢的服务分享给伴侣。')}</div>`:
            roomTab==='共享预约'?`<div class="suite-head"><h2>共享预约</h2>${link('bookings','查看个人预约')}</div>
            <div class="suite-list">${room.bookings.map(r=>`<article class="panel suite-row"><div class="suite-grow"><small>${r.eventDate} · ${r.mine?'我分享的':'伴侣分享的'}</small>
            <h3>${esc(r.merchantName)} ${esc(r.planTitle)}</h3><p>${esc(r.planSummary)}</p></div><strong>¥ ${money(r.price)}</strong>
            ${label(r.status)}${r.mine?B('unshare','取消共享','','',r.id):''}</article>`).join('')||empty('book-heart','暂无共享预约','在“我的预约”中打开详情，选择“共享到我们的婚礼”。')}</div>`:
            records(room,roomTab)
        page.innerHTML=h('together',B('settings','婚礼资料','pencil'))+
            `<section class="panel suite-banner"><div><span class="suite-kicker">OUR WEDDING</span><h2>${esc(room.roomName)}</h2>
                <p>${esc([room.ceremonyDay||'婚期待定',room.venue||'地点待定',pending+' 项共同待办'].join('　·　'))}</p>
                <div class="suite-actions">${room.members.map(m=>`<span class="suite-member">${icon('user-round',15)}${esc(m.nickname)}${m.selfMember?'（我）':''}</span>`).join('')}</div></div>
                <div class="suite-actions">${pair?B('leave','解除配对','','quiet'):user.account==='体验账号'?notice('共享体验仅用于演示'):B('invite','邀请伴侣','ring-pair','primary')+B('join','加入空间','key-round')+
                    (room.validUntil?B('revoke','撤销邀请码','','quiet'):'')}</div></section>`+
            (room.ceremonyDay?`<p class="suite-anniversary">${icon('heart',15)} ${room.ceremonyDay>today()?'距离婚礼还有 '+Math.round((Date.parse(room.ceremonyDay)-Date.parse(today()))/86400000)+' 天':'下一次纪念日 · '+SuiteTools.anniversary(room.ceremonyDay,today())}</p>`:'')+
            tabs(['task','expense','共同心选','共享预约'],roomTab)+shares
        actions({...memberActions(room),...binds(room,roomTab,active),tab:k=>{roomTab=k;return refresh()},
            detail:k=>detail(Number(k)),pick:async k=>{const r=room.picks.find(r=>r.id==k);await postRoom(room,'pick',{id:k,share:!r.mine});await refresh()},
            unshare:async k=>{await postRoom(room,'booking',{id:k,share:false});await refresh()}
        })
    }))
    register('keepsakes',active=>withRoom('keepsakes',active,async room=>{
        page.innerHTML=h('keepsakes')+tabs(remember,activeKind)+records(room,activeKind)
        actions({...binds(room,activeKind,active),tab:k=>{activeKind=k;return refresh()}})
    }))
    register('timeline',active=>withRoom('timeline',active,async room=>{
        const rows=await get('/wedding/timeline')
        if(!active()) return
        const at=SuiteTools.clock
        const byId=k=>rows.find(r=>r.id==k)
        const when=r=>at(r.startMin)+' – '+at(r.startMin+r.durationMin)
        const postTime=(path,data)=>post('/wedding/timeline/'+path,{...data,room:room.hostId})
        function edit(r={}) {
            editForm(r.id?'编辑环节':'添加环节',F('title','环节名称',r.title,'text','required maxlength="60"',true)+
                F('start','开始时间',at(r.startMin??540),'time','required')+F('duration','时长（分钟）',r.durationMin??30,'number','required min="1" max="720"')+
                F('lead','负责人',r.leadName,'text','required maxlength="40"',true)+area('backup','执行说明与雨天备选',r.backup,200),
            '保存环节',async data=>{
                if(r.id)Object.assign(data,{id:r.id,version:r.versionNo})
                await postTime('save',data);await refresh();return '流程已保存'
            },'suite-dialog')
        }
        const next={'待开始':'进行中','进行中':'已完成','已完成':'待开始'}
        const mutation=async (r,data)=>{
            await postTime('action',{id:r.id,version:r.versionNo,...data});await refresh();return '流程已更新'
        }
        page.innerHTML=h('timeline',(rows.length?B('print','打印流程','file-text')+B('export','导出','download'):'')+B('new','添加环节','plus','primary'))+
            WeddingWeather.panel(room)+
            (rows.length?`<div class="panel suite-run"><div class="suite-head"><h2>${esc(room.roomName)}</h2><span>${esc(room.ceremonyDay||'婚期待定')} · ${rows.filter(r=>r.progress==='已完成').length} / ${rows.length} 完成</span></div>
            <ol>${rows.map(r=>`<li class="${r.progress==='已完成'?'done':r.progress==='进行中'?'now':''}"><time>${when(r)}</time>
                <div><small>${esc(r.leadName)} · ${r.progress}</small><h3>${esc(r.title)}</h3><p>${esc(r.backup)}</p></div>
                <div class="suite-actions">${B('progress',r.progress==='待开始'?'开始':r.progress==='进行中'?'完成':'重置','',r.progress==='进行中'?'primary':'',r.id)}
                ${B('shift','顺移','clock','quiet',r.id)}${B('edit','编辑','','quiet',r.id)}${B('remove','删除','','danger',r.id)}</div></li>`).join('')}</ol></div>`:
                empty('clock','婚礼当天，按分钟安排','选择一种流程作为起点，之后可以改时间、分配负责人，并为户外环节添加雨天备选。',
                    B('generate','生成当天流程','sparkles','primary')))
        WeddingWeather.bind(room,active)
        actions({new:()=>edit(),edit:k=>edit(byId(k)),print:()=>window.print(),
            export:()=>Suite.download('婚礼执行单.csv',SuiteTools.csv([['开始','结束','环节','负责人','执行说明','进度'],
                ...rows.map(r=>[at(r.startMin),at(r.startMin+r.durationMin),r.title,r.leadName,r.backup,r.progress])])),
            generate:()=>editForm('生成婚礼日流程',S('style','婚礼类型',['午宴','晚宴','户外'])+notice('生成九个可编辑的环节，包含迎宾、仪式、开席和送客。'),
                '生成流程',async d=>{await postTime('generate',d);await refresh();return '已生成当天流程'},'compact'),
            remove:k=>ask('删除环节','确认删除「'+byId(k).title+'」？','删除',()=>mutation(byId(k),{action:'remove'})),
            progress:async k=>{const r=byId(k);await mutation(r,{action:'progress',progress:next[r.progress]})},
            shift:k=>editForm('调整后续时间',F('offset','调整分钟数',15,'number','required min="-720" max="720"')+
                notice('从「'+byId(k).title+'」开始整体调整，负数表示提前。跨天或时间冲突时不保存。'),'确认调整',
                d=>mutation(byId(k),{action:'shift',...d}),'compact')
        })
    }))
    return {withRoom,letterPicker,memberActions}
})()
