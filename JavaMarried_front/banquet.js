;(()=>{
    const {page,h,button:B,link,actions,metrics,register,empty,field:F,select:S,area,notice,refresh,ask,guard}=Suite
    const currentKey=(row)=>({id:row.id,version:row.versionNo})
    const guestStatus=['待回复','参加','无法参加']
    let filter='',status='',selected=0
    const tableName=(data,guest)=>data.tables.find(t=>t.id===guest.tableId)?.title||'待安排'
    const guestList=(data,table)=>data.guests.filter(g=>g.tableId===table.id)
    const countGuests=rows=>rows.reduce((n,g)=>n+g.total,0)
    function warning(room,stats) {
        const linked=room.bookings.filter(b=>b.category==='婚礼场地' && ['已确认','已完成'].includes(b.status)
            && (!room.ceremonyDay || room.ceremonyDay===b.eventDate))
            .map(r=>[r.merchantName,SuiteTools.venueLimit(r.planSummary)]).filter(([,n])=>n>0)
        const limits=room.seatsLimit?[[room.venue||'预订席位',room.seatsLimit]]:linked
        const warnings=limits.filter(([,limit])=>stats.people>limit).map(([name,limit])=>
            name+' · 确认出席人数已超过 '+limit+' 席，超出 '+(stats.people-limit)+' 人。请核对加桌费用或更换套餐。')
        if (stats.capacity && stats.people>stats.capacity) warnings.push('当前餐桌还缺 '+(stats.people-stats.capacity)+' 个座位。')
        return warnings.map(notice).join('')
    }
    function guestEditor(room,r={}) {
        editForm(r.id?'修改宾客资料':'添加宾客',F('name','宾客或家庭称呼',r.guestName,'text','required maxlength="50" placeholder="如 林阿姨一家"',true)+
            F('circle','宾客分组',r.circleName||'亲友','text','required maxlength="30" list="guest-circles"')+
            '<datalist id="guest-circles">'+['双方父母','男方亲属','女方亲属','长辈','同学','同事','朋友'].map(x=>`<option>${x}</option>`).join('')+'</datalist>'+
            F('invited','预计人数（含儿童）',r.invited||1,'number','min="1" max="40" required')+
            notice('一户使用一份专属回执，可由一位代表填写。'+(r.id?'修改宾客称呼将撤销之前的链接。':'')),
        '保存宾客',async data=>{
            await send(room,'save',{...data,...(r.id?currentKey(r):{})});await refresh();return '已保存宾客'
        },'suite-dialog')
    }
    const send=(room,path,data)=>post('/wedding/banquet/'+path,{room:room.hostId,...data})
    function reply(room,g) {
        const joined=g.attendance==='参加'
        editForm('登记回执 · '+g.guestName,S('attendance','出席情况',['参加','无法参加','待回复'],g.attendance,true)+
            F('total','实际到场人数（含儿童）',joined?g.total:g.invited,'number','required min="1" max="40"')+
            F('children','其中儿童',g.children,'number','min="0" max="40"')+
            F('hotel','需住宿人数',g.hotel,'number','min="0" max="40"')+
            F('shuttle','需接送人数',g.shuttle,'number','min="0" max="40"')+
            F('diet','饮食忌口',g.diet,'text','maxlength="120"',true)+area('wishes','新婚祝福',g.wishes,200)+
            notice('改为不参加或人数超过原桌余位时会释放原座次。'),
        '保存回执',async d=>{
            await send(room,'reply',{...currentKey(g),...d});await refresh();return '已登记回执'
        },'suite-dialog')
        const fields=$('#editor').elements
        function toggle() {
            for(const key of ['total','children','hotel','shuttle','diet']){
                fields[key].disabled=fields.attendance.value!=='参加'
                fields[key].closest('.field').hidden=fields[key].disabled
            }
        }
        fields.attendance.onchange=toggle;toggle()
    }
    async function issue(room,g,revoke=false) {
        if (!room.letter&&!revoke)return Together.letterPicker(room)
        const run=async()=>{
            const result=await send(room,'issue',{...currentKey(g),revoke})
            if (!revoke) {
                const url=new URL('guest.html',location.href)
                url.hash=result.token
                const local=['localhost','127.0.0.1','[::1]'].includes(url.hostname)
                Suite.copyBox(g.guestName+' · 专属邀请',url.href,(local?'当前地址仅本机可用。让其他设备扫码前，需将前后端部署到其能访问的地址。':'')+
                    '持链接者可查看本户资料、修改回执和查询桌号。请单独发送，关闭后如需再次复制请重新生成。',true)
            }
            await refresh()
            return revoke?'已撤销专属邀请':'邀请链接已生成'
        }
        if(g.linked)ask(revoke?'撤销邀请链接':'重新生成邀请',g.guestName+' 之前收到的链接和二维码会立即失效。已填写的回执将保留。',
            revoke?'确认撤销':'重新生成',run)
        else await run()
    }
    function exportGuests(data,seating=false) {
        const rows=data.guests.filter(g=>!seating||g.attendance==='参加').sort((a,b)=>(a.tableId||1e8)-(b.tableId||1e8))
        const fields=seating?['桌名','宾客','人数','分组','儿童','忌口']:['称呼','分组','邀请人数','回执','到场人数','儿童','住宿','接送','忌口','桌名','签到']
        const list=rows.map(g=>seating?[tableName(data,g),g.guestName,g.total,g.circleName,g.children,g.diet]:
            [g.guestName,g.circleName,g.invited,g.attendance,g.total,g.children,g.hotel,g.shuttle,g.diet,g.tableId?tableName(data,g):'',g.arrived?'已签到':''])
        Suite.download((seating?'婚宴座位表':'宾客回执')+'.csv',SuiteTools.csv([fields,...list]))
    }
    register('guests',active=>Together.withRoom('guests',active,async room=>{
        const data=await get('/wedding/banquet')
        if(!active())return
        const stats=SuiteTools.rsvp(data.guests,data.tables)
        const byId=id=>data.guests.find(g=>g.id==id)
        const letter=room.letter
        const canInvite=PageMenu.allowed('invitations')
        const canSeat=PageMenu.allowed('seating')
        page.innerHTML=h('guests',B('export','导出','download')+B('new','添加宾客','plus','primary'))+
            `<div class="suite-strip"><div>${letter?`<b>${esc(letter.partnerOne)} &amp; ${esc(letter.partnerTwo)}</b>　${letter.weddingDate} · ${esc(letter.venue)}`:
            canInvite?'先为婚礼关联一份电子喜帖，再为每户宾客单独生成回执链接。':'当前可手动登记宾客和回执。'}</div>
            <div class="suite-actions">${canInvite?B('letter',letter?'更换喜帖':'关联喜帖','wedding-letter'):''}${letter?B('clearLetter','暂停展示','','quiet'):''}</div></div>`+
            metrics([['邀请人数',stats.invited+' 人',data.guests.length+' 户'],['确认出席',stats.people+' 人',stats.children+' 名儿童'],
                ['待回复',stats.waiting+' 户','预计 '+stats.waitingPeople+' 人'],['无法参加',stats.declined+' 户',stats.declinedPeople+' 人'],
                ['住宿 / 接送',stats.hotel+' / '+stats.shuttle+' 人','预计 '+Math.ceil(stats.people/10)+' 桌 · 10 人/桌'],
                ['已签到',stats.arrived+' 人',canSeat?'待排座 '+stats.unseated+' 人':'待签到 '+(stats.people-stats.arrived)+' 人']])+
            warning(room,stats)+`<div class="suite-filter">${F('search','搜索宾客或分组',filter,'search','placeholder="输入称呼或分组"')}
                ${S('status','回执状态',[['','全部'],...guestStatus,'已签到','待签到'],status)}
                <div class="suite-actions">${B('wall','签到与祝福','heart')}${link('seating','安排座位')}</div></div>
                <div id="guest-list" class="suite-list"></div>`
        function draw() {
            const matches=data.guests.filter(g=>(g.guestName+g.circleName).toLowerCase().includes(filter.trim().toLowerCase())
                &&(!status||g.attendance===status||(status==='已签到'&&g.arrived)||(status==='待签到'&&g.attendance==='参加'&&!g.arrived)))
            $('#guest-list').innerHTML=matches.map(g=>{
                const attends=g.attendance==='参加'
                const info=attends?[canSeat||g.tableId?tableName(data,g):'',g.total+' 人',g.children?'儿童 '+g.children+' 人':'',g.hotel?'住宿 '+g.hotel+' 人':'',
                    g.shuttle?'接送 '+g.shuttle+' 人':'',g.diet?'忌口 · '+g.diet:''].filter(Boolean):['预计 '+g.invited+' 人']
                return `<article class="panel suite-row"><div class="suite-grow"><small>${esc(g.circleName)} · ${g.linked?'已生成邀请':'未分享'}</small>
                    <h3>${esc(g.guestName)} <span class="badge ${attends?'green':g.attendance==='待回复'?'gold':'gray'}">${g.arrived?'已签到':esc(g.attendance)}</span></h3>
                    <p>${esc(info.join('　·　'))}</p>${g.wishes?`<blockquote>${esc(g.wishes)}</blockquote>`:''}</div>
                    <div class="suite-actions">${canInvite?B('issue',g.linked?'重发邀请':'生成邀请','wedding-letter','',g.id):''}
                    ${g.arrived?'':B('reply','登记回执','','',g.id)}
                    ${attends?B('check',g.arrived?'撤销签到':'签到','check',g.arrived?'quiet':'primary',g.id):''}
                    ${B('manage','管理','ellipsis','quiet',g.id)}</div></article>`
            }).join('')||empty('contact',data.guests.length?'没有匹配的宾客':'从第一户亲友开始',data.guests.length?'试试其他称呼或清空筛选条件。':canInvite?'保存称呼和预计人数，生成一户一份的邀请链接。':'保存称呼和预计人数，之后可登记每户的出席情况。',
                data.guests.length?B('reset','清空筛选'):B('new','添加宾客','plus','primary'))
        }
        draw()
        page.oninput=e=>{
            if(e.target.name==='search') filter=e.target.value
            if(e.target.name==='status') status=e.target.value
            draw()
        }
        actions({...Together.memberActions(room),new:()=>guestEditor(room),export:()=>exportGuests(data),
            reset:()=>{filter=status='';return refresh()},
            issue:id=>issue(room,byId(id)),reply:id=>reply(room,byId(id)),
            check:async id=>{
                const g=byId(id)
                await send(room,'checkIn',{...currentKey(g),arrived:!g.arrived});await refresh()
                toast(g.arrived?'已撤销签到':'欢迎 '+g.guestName+' · '+tableName(data,g))
            },
            manage:id=>{
                const g=byId(id)
                openDialog(g.guestName,`<div class="suite-dialog-body"><p>${esc(g.circleName)} · 预计 ${g.invited} 人</p>
                    <div class="suite-actions">${B('edit','编辑宾客','pencil')+ (g.linked?B('revoke','撤销链接','key-round'):'')+B('remove','删除','trash-2','danger')}</div></div>`,'compact')
                Suite.modalActions({edit:()=>guestEditor(room,g),revoke:()=>issue(room,g,true),
                    remove:()=>ask('删除宾客','将删除该户回执，撤销链接并释放座位。','确认删除',async()=>{
                        await send(room,'remove',currentKey(g));await refresh();return '已删除宾客'
                    },'compact destructive')})
            },
            wall:()=>wall(room,data)
        })
    }))
    function wall(room,data) {
        openDialog('签到与祝福',`<div class="suite-dialog-body suite-wall"><span class="suite-kicker">WITH LOVE</span>
            <h2>${esc(room.roomName)}</h2><div id="wall-count"></div><div id="wall-notes"></div>
            <p class="muted small">仅展示签到人数与已签到家庭的祝福。投屏前请征得宾客同意。</p></div>`,'suite-dialog')
        const box=$('#wall-notes'),count=$('#wall-count')
        function show(d) {
            count.textContent=SuiteTools.rsvp(d.guests).arrived+' 人已签到'
            box.innerHTML=d.guests.filter(g=>g.arrived&&g.wishes).map(g=>`<blockquote>“${esc(g.wishes)}”</blockquote>`).join('')||'<p>等待第一份现场祝福</p>'
        }
        show(data)
        const timer=setInterval(async()=>{
            if (!box.isConnected||!dialog.open) {clearInterval(timer);return}
            try {const d=await get('/wedding/banquet'); if(d.room===room.hostId)show(d);else clearInterval(timer)}
            catch {clearInterval(timer);count.textContent='更新中断，请重新打开'}
        },8000)
        dialog.addEventListener('close',()=>clearInterval(timer),{once:true})
    }
    function seating(room,data,active) {
        const tables=data.tables
        const guests=data.guests.filter(g=>g.attendance==='参加')
        const stats=SuiteTools.rsvp(data.guests,tables)
        const byId=id=>guests.find(g=>g.id==id)
        const tableById=id=>tables.find(t=>t.id==id)
        const free=t=>t.seats-countGuests(guestList(data,t))
        const unseated=guests.filter(g=>!g.tableId)
        const chip=g=>`<button class="seat-guest" type="button" draggable="true" data-do="select" data-person="${g.id}" data-key="${g.id}" aria-pressed="${selected===g.id}">
            <span>${esc(g.guestName)}</span><b>${g.total} 人</b><small>${esc(g.circleName)}</small></button>`
        const cells=new Map(tables.map(t=>[t.ypos*6+t.xpos,t]))
        const rows=Math.min(60,Math.max(3,...tables.map(t=>t.ypos+2)))
        const chart=Array.from({length:rows*6},(_,i)=>{
            const t=cells.get(i),x=i%6,y=Math.floor(i/6)
            const slot=`data-col="${x}" data-row="${y}"`
            if(!t)return `<button type="button" class="seat-empty" ${slot} data-do="empty" data-key="${i}" aria-label="在第 ${y+1} 排第 ${x+1} 列添加餐桌">＋</button>`
            return `<div class="seat-place" ${slot} data-table="${t.id}"><button type="button" draggable="true" data-furniture="${t.id}" class="seat-table ${free(t)===0?'filled':''}"
                data-do="table" data-key="${t.id}" aria-label="${esc(t.title)}，余 ${free(t)} 席">
                <span class="seat-ring" aria-hidden="true">${Array.from({length:Math.min(20,t.seats)},(_,n)=>
                `<i class="${n<(t.seats-free(t))*Math.min(20,t.seats)/t.seats?'taken':''}" style="transform:rotate(${n*360/Math.min(20,t.seats)}deg) translateY(-49px)"></i>`).join('')}</span>
                <strong>${esc(t.title)}</strong><small>${t.seats-free(t)} / ${t.seats}</small></button></div>`
        }).join('')
        page.innerHTML=h('seating',B('export','导出座位表','download')+B('print','打印','file-text')+B('add','添加餐桌','plus')+B('arrange','自动排座','sparkles','primary'))+
            metrics([['确认出席',stats.people+' 人'],['已安排',stats.seated+' 人'],['待安排',stats.unseated+' 人'],['餐桌 / 席位',tables.length+' / '+stats.capacity]])+
            warning(room,stats)+`<div class="seat-print-summary">
                <h1>${esc(room.roomName)} · 婚宴座位表</h1>
                <p>${esc(room.ceremonyDay||'婚期待定')}　·　确认出席 ${stats.people} 人　·　已安排 ${stats.seated} 人　·　共 ${stats.capacity} 席</p>
                ${unseated.length?`<p><b>待排座 ${stats.unseated} 人</b>　${unseated.map(g=>esc(g.guestName)+'（'+g.total+' 人）').join('、')}</p>`:''}</div>
            <div class="seat-layout">
            <aside class="panel seat-rail"><div class="suite-head"><h2>待入席 <small>${unseated.length} 户</small></h2></div>
            <p>拖到餐桌，或点选宾客后选择桌号。</p><div class="seat-queue">${unseated.map(chip).join('')||
            `<p>${guests.length?'所有宾客已安排。':'请先登记出席回执。'}</p>${link('guests','管理宾客')}`}</div></aside>
            <section class="panel seat-plan"><div class="suite-head"><h2>${esc(room.venue||'宴会厅')}</h2>
            ${B('batch','批量加桌','table-2','quiet')}</div><p id="seat-hint" role="status">餐桌可拖到空位，点击桌面可调整位置与座次。</p>
            <div class="seat-scroll"><div class="seat-floor"><div class="seat-stage">${icon('ring-pair',20)} 婚 礼 主 舞 台</div>
            <div class="seat-map">${chart}</div><div class="seat-entry">入　口</div></div></div></section></div>
            <div class="suite-head seat-index"><h2>分桌名单</h2><span>${tables.length} 桌</span></div>
            <div class="seat-roster">${tables.map(t=>`<section class="panel suite-box"><div class="suite-head"><h3>${esc(t.title)} · 余 ${free(t)} 席</h3>
                ${B('edit','编辑','pencil','quiet',t.id)}</div><div class="suite-chips">${guestList(data,t).map(chip).join('')||'<span class="muted">暂无宾客</span>'}</div></section>`).join('')}</div>`
        for (const btn of page.querySelectorAll('.suite-heading [data-do="export"],.suite-heading [data-do="print"],.suite-heading [data-do="refresh"]')) {
            btn.title=btn.textContent.trim()
            btn.setAttribute('aria-label',btn.title)
        }
        function tableForm(t={},slot) {
            let idx=slot??(t.id?t.ypos*6+t.xpos:0)
            if (!t.id)while(cells.has(idx))idx++
            editForm(t.id?'编辑餐桌':'添加餐桌',F('title','桌名',t.title||((tables.length+1)+' 号桌'),'text','required maxlength="32"')+
                F('seats','座位数',t.seats??10,'number','required min="1" max="40"')+
                F('row','排（从舞台开始）',Math.floor(idx/6)+1,'number','min="1" max="60" required')+
                F('col','列（从左开始）',idx%6+1,'number','min="1" max="6" required'),
            '保存餐桌',async d=>{
                await send(room,'table',{...d,x:Number(d.col)-1,y:Number(d.row)-1,...(t.id?currentKey(t):{})})
                await refresh();return '餐桌位置已保存'
            },'suite-dialog')
        }
        async function assign(g,id) {
            if (!active() || !g) return
            await send(room,'seat',{...currentKey(g),table:id||''})
            selected=0
            await refresh();toast(id?'已安排到 '+tableById(id).title:'已移回待入席')
        }
        function selectGuest(g) {
            selected=g.id
            const choices=tables.filter(t=>t.id!==g.tableId && free(t)>=g.total).map(t=>[t.id,t.title+' · 余 '+free(t)+' 席'])
            if(g.tableId)choices.push(['','移回待入席'])
            if(!choices.length) {
                selected=0
                ask('余位不足','没有能容纳这一户的空桌，可以添加餐桌或调整其他宾客。','添加餐桌',async()=>{
                    setTimeout(()=>tableForm({seats:Math.max(10,g.total)}),0);return '请确认桌名和座位数'
                })
                return
            }
            editForm(g.guestName+' · '+g.total+' 人',S('table','选择餐桌',choices,'',true)+notice('仅显示余位充足的餐桌，随行人员会一起安排。'),
                '确认安排',async d=>{await assign(g,d.table);return d.table?'座次已保存':'已移回待入席'},'compact')
            dialog.addEventListener('close',()=>{selected=0},{once:true})
        }
        function tableDetails(t) {
            openDialog(t.title+' · 余 '+free(t)+' 席',`<div class="suite-dialog-body"><div class="suite-chips">${guestList(data,t).map(chip).join('')||'<p>暂未安排宾客</p>'}</div>
                <p class="muted small">选择宾客可换桌，或将其移回待入席。</p>
                <div class="suite-actions">${B('edit','编辑餐桌','pencil')+B('remove','撤掉餐桌','trash-2','danger')}</div></div>`,'suite-dialog')
            Suite.modalActions({edit:()=>tableForm(t),select:k=>selectGuest(byId(k)),
                remove:()=>ask('撤掉餐桌','本桌宾客将回到待入席，回执仍会保留。','确认撤掉',async()=>{
                    await send(room,'dropTable',currentKey(t));await refresh();return '已撤掉餐桌'
                })})
        }
        actions({
            select:k=>selectGuest(byId(k)),table:k=>tableDetails(tableById(k)),edit:k=>tableForm(tableById(k)),
            add:()=>tableForm(),empty:k=>tableForm({},Number(k)),
            batch:()=>editForm('批量加桌',F('count','桌数',Math.min(100,Math.max(1,Math.ceil((stats.people-stats.capacity)/10))),'number','min="1" max="100" required')+
                F('seats','每桌席位',10,'number','min="1" max="40" required')+notice('从舞台方向依次补充空位，现有餐桌保持不变。'),
            '添加餐桌',async d=>{await send(room,'tables',d);await refresh();return '已批量加桌'},'suite-dialog'),
            arrange:()=>editForm('自动安排座次',area('preference','排座偏好','长辈靠近舞台，有儿童的家庭靠近入口，同组尽量坐在一起。',200)+
                notice('保留已排座次，整户安排。支持“父母、长辈靠前”“儿童、小孩靠入口”和“分散”关键词，特殊关系请手动微调。'),
            '安排待入席宾客',async d=>{
                const result=await send(room,'arrange',d);await refresh()
                return '新安排 '+result.assigned+' 户'+(result.remaining?'，仍有 '+result.remaining+' 户余位不足':'')
            },'suite-dialog'),
            export:()=>exportGuests(data,true),print:()=>window.print()
        })
        let drag=null
        const clear=()=>{
            page.querySelectorAll('.seat-over,.seat-dragging').forEach(el=>el.classList.remove('seat-over','seat-dragging'))
            drag=null
        }
        page.ondragstart=e=>{
            const node=e.target.closest('[data-person],[data-furniture]')
            if(!node)return
            drag={person:node.dataset.person,table:node.dataset.furniture}
            e.dataTransfer.effectAllowed='move'
            e.dataTransfer.setData('text/plain',drag.person?'宾客':'餐桌')
            node.classList.add('seat-dragging')
        }
        page.ondragover=e=>{
            if(!drag)return
            const target=e.target.closest(drag.person?'[data-table]':'.seat-empty')
            const old=page.querySelector('.seat-over')
            if (old!==target)old?.classList.remove('seat-over')
            if(!target)return
            e.preventDefault();target.classList.add('seat-over')
        }
        page.ondrop=e=>{
            if(!drag)return
            e.preventDefault()
            const {person,table}=drag
            const target=e.target.closest(person?'[data-table]':'.seat-empty')
            clear()
            if(!target)return
            guard(async()=>{
                if(person)await assign(byId(person),target.dataset.table)
                else {
                    const t=tableById(table)
                    await send(room,'table',{...currentKey(t),title:t.title,seats:t.seats,x:target.dataset.col,y:target.dataset.row})
                    await refresh();toast('餐桌已移动')
                }
            })
        }
        page.ondragend=clear
    }
    register('seating',active=>Together.withRoom('seating',active,async room=>{
        const data=await get('/wedding/banquet')
        if(active())seating(room,data,active)
    }))
})()
