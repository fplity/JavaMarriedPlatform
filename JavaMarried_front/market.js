const MarketUI=(()=>{
    const {page,h,button:B,link,actions,metrics,register,empty,field:F,select:S,area,check,notice,guard,refresh}=Suite
    const yes=value=>value===true||Number(value)===1
    const fmt=value=>'¥ '+money(value)
    const tag=(text,tone='gray')=>`<span class="badge ${tone}">${esc(text)}</span>`
    const muted=text=>`<p class="muted small">${esc(text)}</p>`
    const serviceChoices=services=>services.map(m=>[m.id,m.name+' · #'+m.id])
    function extras(m) {
        if (!Suite.enabled() || !m.platform || !isCustomer) return ''
        return `<div class="suite-merchant-links">
            <button class="link" id="open-chat">${icon('wedding-letter',15)}${m.shopName?'咨询商家':'咨询平台'}</button>
            <button class="link" id="open-reviews">${icon('badge-check',15)}真实评价</button>
            <button class="link" id="room-pick">${icon('ring-pair',15)}共同心选</button>
        </div>`
    }
    function bind(m) {
        if (!$('#open-chat')) return
        $('#open-chat').onclick=()=>guard(()=>Communication.chat({merchantId:m.id,name:m.name,
            ownerRole:m.shopName?'MERCHANT':'ADMIN',shopName:m.shopName}))
        $('#open-reviews').onclick=()=>guard(async()=>{
            const rows=await get('/community/reviews',{merchantId:m.id})
            openDialog('已完成订单的评价',`<div class="suite-dialog-body">${reviewList(rows,true)}</div>`,'suite-dialog')
            Suite.modalActions({photo:showPhoto})
        })
        $('#room-pick').onclick=()=>guard(()=>Suite.roomAction('pick',{id:m.id},'分享给伴侣'))
    }
    async function campaign(services,initial={}) {
        if (!services.length) {toast('请先发布一项服务',true);return}
        editForm('创建优惠活动',`
            ${S('merchantId','参与服务',serviceChoices(services),initial.merchantId,true)}
            ${S('planNo','适用方案',[[0,'全部方案']],0,true)}
            ${F('title','活动名称',initial.title,'text','required maxlength="60" placeholder="如 春日花礼预订季"',true)}
            ${S('mode','优惠方式',[['REDUCE','立减金额（元）'],['PERCENT','减免比例（%）']])}
            ${F('benefit','减免数值','','number','min="0.01" step="0.01" required')}
            ${F('threshold','满额门槛（元）',0,'number','min="0" step="0.01"')}
            ${F('lead','最少提前天数',0,'number','min="0" max="730"')}
            ${F('start','预订开始',today(),'date','required')}${F('end','预订截止',today(30),'date','required')}
            ${F('from','适用服务日期起',today(),'date','required')}${F('to','适用服务日期止',today(90),'date','required')}
            <div class="full">${check('firstOnly','仅限首次预约本服务的客户')}</div>
            ${notice('同一订单不叠加，系统会自动选择减免最多的有效活动。不同日期可设置淡季优惠。多项组合请先建立对应套餐。')}`,
        '发布活动',async data=>{
            data.revision=$('#editor').elements.planNo.selectedOptions[0]?.dataset.rev||''
            await post('/market/campaign',data)
            if(currentPage==='deals') await refresh()
            else location.hash='deals'
            return '活动已发布'
        },'suite-dialog')
        const editor=$('#editor'), fields=editor.elements
        let seq=0
        async function update() {
            const n=++seq
            const submit=editor.querySelector('[type="submit"]')
            submit.disabled=true
            fields.planNo.innerHTML='<option>正在核对方案…</option>'
            try {
                const m=await get('/merchant/getById',{id:fields.merchantId.value})
                if (seq!==n||!editor.isConnected) return
                fields.planNo.innerHTML='<option value="0">全部方案</option>'+plansFor(m).map(p=>
                    `<option value="${p.planNo}" data-rev="${esc(p.revision)}">${esc(p.title)} · ${fmt(p.price)}</option>`).join('')
                submit.disabled=false
            } catch(e) {if(seq===n)toast(e.message,true)}
        }
        fields.merchantId.onchange=update
        fields.mode.onchange=()=>{
            if(fields.mode.value==='PERCENT') fields.benefit.max='99.99'
            else fields.benefit.removeAttribute('max')
        }
        await update()
    }
    register('deals',async active=>{
        const [rows,services]=await Promise.all([get('/market/offers'),isCustomer?[]:get('/market/services')])
        if(!active()) return
        const create=B('new','创建活动','plus','primary')
        const day=weddingSlot()||today()
        page.innerHTML=h('deals',isCustomer?'':create,isCustomer?'按服务日期核对，预约时自动选取最大优惠。':'活动仅对指定的预订期、服务日和方案生效。')+
            (isCustomer?`<div class="suite-filter">${F('day','服务日期',day,'date',`required min="${today()}"`)}
                ${check('eligible','只看日期匹配的活动')}${link('estimate','按预算搭配')}</div>`:'')+
            '<div class="suite-deals" id="suite-offers"></div>'
        const box=$('#suite-offers')
        function show() {
            const selected=page.querySelector('[name=day]')?.value||day
            const eligible=r=>selected>=r.serviceFrom && selected<=r.serviceTo && selected>=today(r.minDays) && !r.excluded?.split(',').includes(selected)
            const match=rows.filter(r=>!isCustomer || !page.querySelector('[name=eligible]').checked || eligible(r))
            box.innerHTML=match.length?match.map(r=>{
                const can=eligible(r)
                const cut=r.modeCode==='PERCENT'?money(r.benefit)+'%':fmt(r.benefit)
                return `<article class="panel suite-offer">
                    <img alt="" src="${esc(quoteCover(r))}" loading="lazy">
                    <div><div class="between">${tag(r.category,'rose')}${isCustomer?tag(can?'日期匹配':'此日期不适用',can?'green':'gray'):
                        tag(!yes(r.enabled)?'已停用':!r.planTitle?'方案已变更':r.endsOn<today()?'已结束':r.startsOn>today()?'待开始':'已启用',yes(r.enabled)?'green':'gray')}</div>
                    <h2>${esc(r.title)}</h2><p>${esc(r.merchantName)} · ${esc(r.planTitle||'原方案已调整')}</p>
                    <strong class="suite-cut">${r.thresholdFee>0?'满 '+fmt(r.thresholdFee)+' ':''}减 ${cut}</strong>
                    ${muted('预订 '+r.startsOn+' 至 '+r.endsOn)}${muted('服务 '+r.serviceFrom+' 至 '+r.serviceTo)}
                    ${muted([r.minDays?'至少提前 '+r.minDays+' 天':'',yes(r.firstOnly)?'仅限首次预约':'',r.excluded?'不适用 '+r.excluded.replaceAll(',','、'):''].filter(Boolean).join(' · '))}
                    <div class="suite-actions">${isCustomer?B('book',can?'查看适用报价':'选择其他日期','calendar-days',can?'primary':'',r.id):
                        B('toggle',yes(r.enabled)?'停用活动':'启用活动','','',r.id)}</div></div></article>`
            }).join(''):empty('tags',rows.length?'此日期没有匹配活动':'暂时没有优惠活动',isCustomer?'可以调整日期，或前往资源库查看原价套餐。':'创建活动后，可在这里核对适用条件和启停状态。',isCustomer?link('merchants','浏览商家'):'')
        }
        show()
        page.onchange=show
        actions({
            new:()=>campaign(services),
            toggle:key=>{
                const r=rows.find(r=>r.id==key)
                Suite.ask(yes(r.enabled)?'停用活动':'启用活动',r.title+'。已提交预约的金额不受影响。','确定',async()=>{
                    await post('/market/toggle',{id:r.id,enabled:!yes(r.enabled)})
                    await refresh();return '活动状态已更新'
                })
            },
            book:async key=>{
                const r=rows.find(r=>r.id==key)
                const m=await get('/merchant/getById',{id:r.merchantId})
                if (!active()) return
                const p=plansFor(m).find(p=>p.planNo===r.planNo)||plansFor(m).find(p=>p.price>=r.thresholdFee)||selectedPlan(m)
                bookMerchant(m,p,page.querySelector('[name=day]').value)
            }
        })
    })

    function shopReply(r,accept) {
        editForm(accept?'确认接单':'拒绝预约',`<div class="full"><h3>${esc(r.merchantName)}</h3>
            ${muted(orderNo(r.id)+' · '+r.eventDate+' · 下单价 '+fmt(r.price))}</div>
            ${accept?F('price','给客户的最终报价（元）',r.price,'number','min="0.01" step="0.01" required',true):''}
            ${area('note',accept?'接单说明（改价时必填）':'拒绝原因','',300,!accept)}
            ${notice(accept?'平台审核后由客户确认报价，确认前不会登记收款。':'客户会收到通知，拒绝后无法撤回。')}`,
        accept?'送交平台审核':'确认拒绝',async data=>{
            await post('/market/reply',{...data,id:r.id,version:r.versionNo,accept})
            await refresh();return accept?'已接单，等待审核':'已拒绝预约'
        },'compact suite-dialog')
    }
    let chosenMonth='',chosenService='',orderScope='全部订单'
    register('shopdesk',async active=>{
        const data=await get('/market/shop')
        if(!active())return
        const rows=data.orders
        const monthNow=today().slice(0,7)
        if (!chosenMonth||chosenMonth<monthNow) chosenMonth=monthNow
        if (!data.services.some(s=>s.id==chosenService)) chosenService=data.services[0]?.id||''
        const next=rows.filter(r=>r.status==='已确认'&&r.eventDate>=today()&&r.eventDate<=today(6))
        const pending=rows.filter(r=>r.stepCode==='SELLER')
        page.innerHTML=h('shopdesk',data.services.length?B('calendar','设置档期','calendar-days','primary'):link('services','先发布服务'))+
            metrics([['等待接单',pending.length+' 笔'],['未来七天',next.length+' 场'],['本月订单',rows.filter(r=>String(r.createdAt||'').slice(0,7)===today().slice(0,7)).length+' 笔'],['本月实收',fmt(data.receipts)]])+
            `<section class="panel suite-box"><div class="suite-head"><h2>服务档期</h2><span class="muted small">未单独设置的日期，每项服务可接 1 单</span></div>
            ${chosenService?`<div class="suite-filter shop-month-head">
                ${S('displayService','按服务查看',serviceChoices(data.services),chosenService)}
                <div class="shop-month-controls"><button type="button" class="btn" data-do="previous" aria-label="上个月">‹</button>
                <input type="month" aria-label="选择月份" name="displayMonth" min="${monthNow}" max="9999-12" value="${chosenMonth}">
                <button type="button" class="btn" data-do="next" aria-label="下个月">›</button>${B('now','本月')}</div>
            </div><div class="shop-month" id="shop-month" aria-label="服务日期和剩余名额"></div>
            <p class="small muted shop-month-help">选择日期可调整当日容量。已确认订单和等待客户确认的报价均占用名额。</p>`:''}
            <div class="suite-chips">${data.calendar.map((c,i)=>B('editday',c.name+' · '+c.servedOn+' · '+(c.capacity?c.capacity+' 单':'休息'),'calendar-days','',i)).join('')||muted('暂无特殊安排，可按服务关闭档期或调整接单数量。')}</div></section>
            <div class="suite-filter">${S('scope','查看订单',['全部订单','等待接单','未来七天','已确认','已完成','已拒绝','已取消'],orderScope)}</div>
            <div id="shop-orders" class="suite-list"></div>`
        const draw=()=>{
            const scope=orderScope=page.querySelector('[name=scope]').value
            const list=scope==='全部订单'?rows:scope==='等待接单'?pending:scope==='未来七天'?next:rows.filter(r=>r.status===scope)
            $('#shop-orders').innerHTML=list.map(r=>{
                const state=r.status==='待审核'?({SELLER:'等待接单',ADMIN:'平台审核中',CUSTOMER:'等待客户确认'}[r.stepCode]||r.status):r.status
                return `<article class="panel suite-row"><div class="suite-grow"><small>${esc(r.eventDate)} · ${orderNo(r.id)}</small>
                    <h3>${esc(r.merchantName)} ${esc(r.planTitle)}</h3>
                    <p>${esc(r.notes||'暂无额外需求')}</p>
                    ${r.contactName?muted('履约联系人 · '+r.contactName+'  '+r.phone):''}
                    ${r.sellerNote?muted('接单说明 · '+r.sellerNote):''}${r.reply?muted('处理说明 · '+r.reply):''}
                    ${r.discount?muted(r.offerTitle+' · 已减 '+fmt(r.discount)):''}</div>
                    <div><strong>${fmt(r.proposedPrice??r.price)}</strong>${muted('实收 '+fmt(r.received))}</div>
                    ${tag(state,state==='等待接单'?'gold':'green')}
                    <div class="suite-actions">
                    ${r.merchantId&&r.customerId&&!['已取消','已拒绝'].includes(r.status)?B('contact','联系客户','wedding-letter','',r.id):''}
                    ${r.stepCode==='SELLER'?B('decline','拒绝','','',r.id)+B('accept','接单','check','primary',r.id):''}</div></article>`
            }).join('')||empty('calendar-check','暂无匹配订单','客户提交本店服务预约后会显示在这里。')
        }
        function drawCalendar() {
            if(!chosenService)return
            const model=SuiteTools.serviceMonth(chosenMonth,chosenService,data.calendar,data.reservations||[],today())
            page.querySelector('[name=displayMonth]').value=chosenMonth
            for(const [action,blocked] of [['previous',chosenMonth<=monthNow],['next',chosenMonth==='9999-12']]) {
                const control=page.querySelector('[data-do='+action+']')
                control.dataset.keepDisabled=String(blocked)
                control.disabled=blocked
            }
            $('#shop-month').innerHTML=Array.from('一二三四五六日',day=>`<span>周${day}</span>`).join('')+
                model.days.map(({day,capacity,taken,remaining,past},i)=>{
                    const label=past?'已过':!capacity?'休息':!remaining?'已满':'余 '+remaining
                    const note=past?day+' 已过':day+' '+label+'，容量 '+capacity+' 单，已预留 '+taken+' 单'
                    return `<button type="button" class="shop-day ${capacity===0?'closed':!remaining?'full':taken?'reserved':''}"
                        ${i===0?'style="grid-column:'+(model.offset+1)+'"':''} ${day===today()?'aria-current="date"':''}
                        ${past?'disabled':''} data-do="slot" data-key="${day}" aria-label="${esc(note)}" title="${esc(note)}">
                        <strong>${i+1}</strong><small>${label}</small></button>`
                }).join('')
        }
        function changeMonth(delta) {
            const first=chosenMonth+'-01'
            const month=delta===0?monthNow:SuiteTools.localDate(first,delta>0?32:-1).slice(0,7)
            if (month>=monthNow && month<='9999-12') chosenMonth=month
            drawCalendar()
        }
        draw();drawCalendar()
        page.onchange=e=>{
            if(e.target.name==='displayService') chosenService=e.target.value
            else if(e.target.name==='displayMonth') {
                if(e.target.value && e.target.validity.valid) chosenMonth=e.target.value
                else toast('请选择本月或以后的月份',true)
            } else {draw();return}
            drawCalendar()
        }
        const calendar=(r={})=>editForm('设置服务档期',`${S('merchantId','本店服务',serviceChoices(data.services),r.merchantId,true)}
            ${F('day','服务日期',r.servedOn||today(),'date',`required min="${today()}"`)}
            ${F('capacity','可接单数',r.capacity??1,'number','required min="0" max="100"')}
            ${notice('0 表示当天休息，1 恢复默认。不能少于已确认或等待客户确认的订单数。')}`,'保存档期',async form=>{
                await post('/market/calendar',form)
                chosenMonth=form.day.slice(0,7);chosenService=form.merchantId
                await refresh();return '档期已更新'
            },'suite-dialog')
        function slot(day) {
            calendar(data.calendar.find(c=>c.merchantId==chosenService && c.servedOn===day)||
                {merchantId:chosenService,servedOn:day})
        }
        actions({previous:()=>changeMonth(-1),next:()=>changeMonth(1),now:()=>changeMonth(0),slot,
            contact:k=>Communication.order(rows.find(r=>r.id==k)),
            calendar:()=>slot(chosenMonth===monthNow?today():chosenMonth+'-01'),editday:i=>calendar(data.calendar[i]),accept:k=>shopReply(rows.find(r=>r.id==k),true),
            decline:k=>shopReply(rows.find(r=>r.id==k),false)})
    })
    function review(o) {
        editForm('评价服务',`<h3 class="full">${esc(o.merchantName)} · ${orderNo(o.id)}</h3>
            ${S('stars','服务评分',[[5,'5 星 · 非常满意'],[4,'4 星 · 满意'],[3,'3 星 · 一般'],[2,'2 星 · 有待改善'],[1,'1 星 · 不满意']],5,true)}
            ${area('comment','分享实际体验','',400,true)}${Suite.fileField('公开案例照片（选填）')}
            ${notice('每笔已完成订单只可评价一次。内容与照片会公开展示，请避免包含联系方式或未经许可的肖像。')}`,
            '提交评价',async data=>{
                await post('/community/review',{...data,id:o.id,photo:await Suite.file()});await refreshOrders();return '评价已提交'
            },'suite-dialog')
    }
    function reviewList(rows,publicView=false) {
        if (!rows.length) return empty('badge-check','暂无评价','完成订单后，客户可从预约详情分享真实体验。')
        return `<div class="suite-list">${rows.map(r=>`<article class="panel suite-row"><div class="suite-grow">
            <small>${timeText(r.createdAt)} · 已完成订单</small><h3>${esc(r.merchantName)} ${esc(r.planTitle)}</h3>
            <span class="suite-stars" aria-label="${r.stars} 星">${'★'.repeat(r.stars)}${'☆'.repeat(5-r.stars)}</span>
            <p>${esc(r.commentText)}</p>${r.reply?`<blockquote>商家回复 · ${esc(r.reply)}</blockquote>`:''}</div>
            <div class="suite-actions">${r.hasPhoto&&(yes(r.visible)||!isSeller)?B('photo','案例照片','image','',r.bookingId):''}
            ${!publicView&&!yes(r.visible)?tag('已隐藏'):''}
            ${!publicView&&!isCustomer&&r.merchantId?B('reply','回复','square-pen','',r.bookingId):''}
            ${!publicView&&isAdmin?B('moderate',yes(r.visible)?'隐藏评价':'重新展示','','',r.bookingId):''}</div></article>`).join('')}</div>`
    }
    async function showPhoto(id) {
        const data=await get('/community/photo',{id})
        openDialog('案例照片',`<div class="suite-dialog-body"><img class="suite-photo" src="${esc(data.photo)}" alt="完成服务后的案例"></div>`,'suite-dialog')
    }
    register('reviews',async active=>{
        const rows=await get('/community/reviews')
        if(!active())return
        page.innerHTML=h('reviews',isCustomer?link('bookings','前往我的预约'):'')+reviewList(rows)
        actions({photo:showPhoto,reply:key=>{
            const r=rows.find(r=>r.bookingId==key)
            editForm('回复评价',muted(r.commentText)+area('reply','公开回复',r.reply,400,true),'保存回复',async data=>{
                await post('/community/reply',{id:key,...data});await refresh();return '回复已发布'
            },'compact')
        },moderate:key=>{
            const r=rows.find(r=>r.bookingId==key)
            Suite.ask(yes(r.visible)?'隐藏此评价':'恢复此评价','调整评价和案例照片在服务详情中的可见性。','确认',async()=>{
                await post('/community/moderate',{id:key,visible:!yes(r.visible)});await refresh();return '展示状态已更新'
            })
        }})
    })
    return {extras,bind,review,campaign}
})()
