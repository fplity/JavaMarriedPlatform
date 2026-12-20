;(()=>{
    const {page,h,button:B,link,actions,metrics,register,empty,field:F,select:S,area,check,notice,guard,ask}=Suite
    const {clock,parseRequest}=SuiteTools
    const fmt=v=>'¥ '+money(v)
    let previous=null
    function online() {
        return user.account==='体验账号'?notice('体验账号可使用本地试算。请用个人账号访问在线建议。'):
            `<details class="assistant-consent full"><summary>在线模型（可选）</summary><p>${isCustomer?'会发送本次输入、预算、人数、婚期及选中服务的摘要与价格。':
                isSeller?'会发送本次文案及选择的图片。请勿上传敏感信息或未经许可的作品。':'只发送本次提问、平台汇总和当前进程的错误计数。'}模型服务由本机桌面配置指定，可能产生费用。请勿输入私人联系方式。</p>
                ${check('online','本次使用在线建议')}</details>`
    }
    function customerForm(p) {
        return `<div class="suite-assistant-hero"><span class="suite-kicker">WEDDING CONCIERGE</span><h2>想办一场怎样的婚礼？</h2>
            <p>说说日期、人数和预算。可以随时替换条件，重新搭配。</p></div>
            <form class="panel suite-box assistant-form" id="suite-question">
            <label class="field full">你的想法<textarea rows="2" maxlength="1200" name="prompt" placeholder="写下婚期、人数和预算，再点「从文字提取条件」">${esc(p.prompt)}</textarea></label>
            <div class="suite-chips full">${B('interpret','从文字提取条件','sparkles','quiet')+B('example','试试 32 人茶园午宴','','quiet')+B('savecost','精简到核心项目','','quiet')}</div>
            ${F('day','婚礼日期',p.day||weddingSlot(),'date',`required min="${today()}" max="9998-12-31"`)}
            ${F('people','预计人数',p.people||'','number','required min="1" max="5000" placeholder="含儿童"')}
            ${F('budget','总预算（元）',p.budget||user.budget||'','number','required step="0.01" min="0.01" max="9999999999.99"')}
            ${S('style','仪式类型',['午宴','晚宴','户外'],p.style||'午宴')}
            ${F('city','地区（选填）',p.city??user.city,'text','maxlength="40" placeholder="如 杭州，按服务地址筛选"')}
            <fieldset class="full assistant-tags"><legend>需要哪些服务</legend>${categories.map(c=>check('category',c,
                p.categories?p.categories.split(',').includes(c):!['其他','珠宝首饰','婚礼策划'].includes(c))).join('')}</fieldset>
            ${online()}<div class="full suite-actions"><button class="btn primary" type="submit">${icon('sparkles',17)}生成婚礼计划</button>${link('deals','查看近期优惠')}</div></form>`
    }
    const sellerForm=()=>`<form class="panel suite-box assistant-form" id="suite-question"><h2 class="full">从作品或一句介绍开始</h2>
        ${area('prompt','服务特点、适用场景或活动设想','',1200)}
        ${F('name','已有服务名称（选填）','','text','maxlength="60"')}${S('category','服务分类',[['','根据输入建议'],...categories])}
        ${Suite.fileField('作品或海报（选填，在线模型可识图）')}
        ${notice('默认按文字关键词起草；分类不明确时会留空待选。照片保留在本页，可直接带入发布表单。')}
        ${online()}<div class="full suite-actions"><button type="submit" class="btn primary">${icon('sparkles',16)}生成上新草稿</button>${link('shopdesk','查看接单')}</div></form>`
    const adminForm=()=>`<form class="panel suite-box assistant-form" id="suite-question">
        ${area('prompt','想重点了解什么？','请梳理今天的待审核订单、近期履约和异常情况。',1200)}
        ${online()}<div class="full suite-actions"><button class="btn primary" type="submit">${icon('refresh-cw',16)}更新运营简报</button>${link('overview','经营概览')}</div></form>`
    function quoteRow(r,i,group) {
        const q=r.quote
        return `<article class="panel suite-row assistant-quote">
            <img class="assistant-cover" loading="lazy" src="${esc(quoteCover(r))}" alt="">
            <div class="suite-grow"><small>${esc(r.category)}${r.sample?' · 示例':''}${r.favorite?' · 已收藏':''}</small>
            <h3>${esc(r.name)} · ${esc(r.planTitle)}</h3><p>${esc(r.summary)}</p>
            <details><summary>服务范围与地址</summary><p>${esc(r.includes)}</p><p>${esc(r.address||'服务地址待确认')}</p></details></div>
            <div class="assistant-price"><strong>${fmt(q.payable)}</strong>${q.discount?`<s>${fmt(q.original)}</s><small>${esc(q.title)} · 省 ${fmt(q.discount)}</small>`:''}</div>
            <div class="suite-actions">${group==='plan'?B('swap','换方案','arrow-down-up','quiet',i):''}
            ${B('book','核对预约','calendar-days','',group+'-'+i)}</div></article>`
    }
    function planView(r) {
        return metrics([['方案合计',fmt(r.total)],['活动减免',fmt(r.saving)],[r.balance<0?'超出预算':'剩余预算',fmt(Math.abs(r.balance))],['候选项目',r.plan.length+' 项']])+
            r.warnings.map(notice).join('')+
            `<div class="suite-head"><h2>${esc(r.day)} · ${r.people} 人${esc(r.style)}</h2>${B('export','导出试算','download')}</div>
            <div class="suite-list">${r.plan.map((row,i)=>quoteRow(row,i,'plan')).join('')}</div>
            <p class="suite-footnote">只合计上列服务。报价不含未列出的附加费，场地、跨城、餐饮和服务时长请另行确认。试算不会占用档期或扣款。</p>
            <details class="panel suite-box assistant-sub"><summary>同日可用活动方案 · ${r.offers.length} 项</summary>
            <div class="suite-list">${r.offers.map((row,i)=>quoteRow(row,i,'offers')).join('')||'所选项目暂无符合日期和门槛的优惠。'}</div></details>
            <div class="assistant-columns"><section class="panel suite-box"><h2>筹备清单</h2>
            <ol>${r.tasks.map(t=>`<li><time>${t.dueDate}</time>${esc(t.title)}</li>`).join('')}</ol>
            ${B('apply','添加到个人日程','calendar-plus','primary')}</section>
            <section class="panel suite-box"><h2>当天流程草案</h2><ol>${r.timeline.map(t=>`<li><time>${clock(t.startMin)}</time>${esc(t.title)} · ${esc(t.leadName)}</li>`).join('')}</ol>
            <div class="suite-actions">${B('addtime','添加到婚礼当天','calendar-plus')}${link('timeline','查看执行单')}</div></section></div>`
    }
    function response(r) {
        const lead=`<section class="panel suite-answer"><div class="suite-head"><h2>${isCustomer?'婚礼建议':isSeller?'上新草稿':'今日运营简报'}</h2>
            <span class="badge green">${r.mode==='online'?'在线建议 + 本地核对':'本地规则与数据'}</span></div>
            <p>${esc(r.answer)}</p>${r.advice?`<p class="assistant-advice">${esc(r.advice)}</p>`:''}${r.warning?notice(r.warning):''}</section>`
        if(isCustomer)return lead+planView(r)
        if(isAdmin) {
            const m=r.metrics,errors=Object.entries(r.health.counts)
            return lead+metrics([['平台待审',m.pending+' 笔'],['等待商家',m.seller+' 笔'],['等待客户',m.customer+' 笔'],['今日实收',fmt(m.receipts)],['待收款',fmt(m.outstanding)]])+
                `<div class="assistant-columns"><section class="panel suite-box"><h2>今日待办</h2>
                <ol><li>核对 ${m.pending} 笔待审核预约</li><li>联系未来七天的 ${m.upcoming} 笔已确认服务</li>
                <li>检查 ${m.late} 笔已过服务日期的未结订单</li></ol>${link('bookings','进入预约管理')}</section>
                <section class="panel suite-box"><h2>运行异常摘要</h2>
                <p>${errors.map(([label,n])=>esc(label)+' '+n+' 次').join(' · ')||'当前采集范围内尚未记录异常。'}</p>
                ${notice('当前进程启动于 '+timeText(r.health.started)+'。仅统计今天记录的请求异常和模型调用失败，不读取历史日志正文。')}</section></div>`
        }
        const d=r.draft
        return lead+metrics([['本店订单',r.metrics.orders+' 笔'],['待接单',r.metrics.pending+' 笔'],['本月实收',fmt(r.metrics.receipts)]])+
            `<section class="panel suite-box assistant-draft"><small>${esc(d.category||'分类待确认')}</small><h2>${esc(d.name||'请补充服务名称')}</h2>
            <p>${esc(d.notes)}</p><blockquote>${esc(d.slogan)}</blockquote><p>活动建议 · ${esc(d.campaign)}</p>
            <div class="suite-actions">${B('publish','带入发布表单','square-pen','primary')}${B('campaign','创建活动草稿','tags')}</div></section>`
    }
    register('estimate',async active=>{
        let latest=null,photo=''
        if(isCustomer&&previous){
            if(previous.followBudget)previous.budget=user.budget
            if(previous.followDay)previous.day=weddingSlot()
            if(previous.followCity)previous.city=user.city
        }
        page.innerHTML=h('estimate',typeof WeddingAssistant==='undefined'?'':link('assistant','打开 AI 助手'),isCustomer?'试算由平台核价，只有你确认后才会写入日程。':isAdmin?'按平台订单和实收数据汇总。':'复用店铺公开资料，生成可编辑的服务介绍。')+
            (isCustomer?customerForm(previous||{}):isSeller?sellerForm():adminForm())+
            '<div id="assistant-result" aria-live="polite"></div>'
        const form=$('#suite-question'),result=$('#assistant-result'),fields=form.elements
        function set(values) {
            for(const [key,value] of Object.entries(values))if(fields[key])fields[key].value=value
        }
        function interpret() {
            const values=parseRequest(fields.prompt.value,today())
            set(values)
            toast(Object.keys(values).length?'已提取条件，请核对后生成':'请补充具体日期、人数、预算或场景')
        }
        let request=0
        async function submit(initial=false) {
            const n=++request
            const fd=new FormData(form)
            const data=Object.fromEntries(fd)
            if(isCustomer) {
                data.categories=fd.getAll('category').join(',')
                delete data.category
                if(!data.categories)throw new Error('至少选择一类服务')
                previous={...data,followBudget:Number(data.budget)===Number(user.budget),
                    followDay:data.day===weddingSlot(),followCity:data.city===(user.city||'')}
                delete previous.online
            }
            const btn=form.querySelector('[type=submit]')
            const original=btn.innerHTML
            btn.disabled=true
            btn.textContent=data.online?'正在获取在线建议…':'正在核对…'
            if(fields.online)fields.online.checked=false
            try {
                if(isSeller) {
                    photo=await Suite.file()
                    if(data.online&&photo)data.photo=photo
                }
                const body=new URLSearchParams({...data,expectedAccount:currentAccount})
                const {data:r}=await http.post('/estimate/ask',body,{timeout:data.online?140000:50000,headers:{'X-Requested-With':'XMLHttpRequest'}})
                if(!active()||n!==request)return
                latest=r
                result.innerHTML=response(r)
                if(!initial)result.scrollIntoView({block:'start'})
            } finally {
                btn.innerHTML=original;btn.disabled=false
            }
        }
        form.onsubmit=e=>{e.preventDefault();guard(()=>submit())}
        actions({
            interpret,example:()=>{
                set({prompt:'茶园里的户外午宴，希望有雨天备选。',day:today(120),people:32,budget:35000,style:'户外',city:'杭州'})
                for(const input of form.querySelectorAll('[name=category]'))input.checked=['婚礼场地','摄影摄像','花艺布置','化妆造型','主持演艺','婚礼甜品'].includes(input.value)
            },
            savecost:()=>{
                for(const input of form.querySelectorAll('[name=category]'))input.checked=['婚礼场地','摄影摄像','化妆造型','主持演艺'].includes(input.value)
                toast('已保留四个核心项目，可继续调整')
            },
            addtime:()=>Suite.applySchedule(latest.day,latest.style),
            apply:()=>ask('加入个人筹备日程','以 '+latest.day+' 为婚期，添加 '+latest.tasks.length+' 项待办。已有同名事项将跳过，不会提交预约或变动预算。','确认添加',async()=>{
                const r=await post('/estimate/checklist',{day:latest.day,confirm:true})
                return '新添加 '+r.added+' 项待办'
            }),
            swap:i=>{
                const current=latest.plan[i],choices=latest.alternatives[current.category]
                const option=choices.findIndex(o=>o.merchantId===current.merchantId && o.planNo===current.planNo)
                editForm('替换'+current.category,S('choice','可申请的同类方案',choices.map((o,index)=>[index,o.name+' · '+o.planTitle+' · '+fmt(o.quote.payable)]),option,true)+
                    '<div class="full" id="alternative-info"></div>'+notice('只替换本项，其他服务保持不变。原试算的风险提示请结合新方案重新核对。'),
                    '替换并重算',async d=>{
                        const replacement=choices[Number(d.choice)]
                        latest.plan[i]=replacement
                        latest.total=latest.plan.reduce((n,o)=>n+cents(o.quote.payable),0)/100
                        latest.saving=latest.plan.reduce((n,o)=>n+cents(o.quote.discount),0)/100
                        latest.balance=(cents(latest.budget)-cents(latest.total))/100
                        latest.advice=''
                        latest.mode='local'
                        latest.warnings=['已手动调整搭配。请再次核对餐饮、服务时段、跨城和雨备费用。',...(latest.missing.length?['未计入 '+latest.missing.join('、')]:[]),...(latest.balance<0?['超出预算 '+fmt(-latest.balance)]:[])]
                        result.innerHTML=response(latest);return '方案已替换，其他服务保持不变'
                    },'suite-dialog')
                const field=$('#editor').elements.choice
                const preview=()=>{
                    const pick=choices[Number(field.value)],gap=cents(pick.quote.payable)-cents(current.quote.payable)
                    $('#alternative-info').innerHTML=`<h3>${esc(pick.summary||pick.planTitle)}</h3><p>${esc(pick.includes)}</p>
                    <p>${esc(pick.address)}</p><p>替换后总计 ${yuan(cents(latest.total)+gap)} · ${gap>=0?'增加':'减少'} ${yuan(Math.abs(gap))}</p>`
                }
                field.onchange=preview;preview()
            },
            book:async key=>{
                const [group,n]=key.split('-'),item=latest[group][n]
                const m=await get('/merchant/getById',{id:item.merchantId})
                const p=plansFor(m).find(p=>p.planNo===item.planNo)
                if(!active())return
                if(!canBook(m)||item.planNo&&!p)throw new Error('该方案已调整，请重新试算')
                bookMerchant(m,p,latest.day)
            },
            export:()=>Suite.download('婚礼试算-'+latest.day+'.csv',SuiteTools.csv([['类别','商家','方案','原价','优惠','试算价','优惠名称','规格','范围'],
                ...latest.plan.map(r=>[r.category,r.name,r.planTitle,r.quote.original,r.quote.discount,r.quote.payable,r.quote.title,r.summary,r.includes]),
                ['合计','','','',latest.saving,latest.total],...latest.warnings.map(w=>['提示',w]),['当天时间','环节','负责人','说明'],
                ...latest.timeline.map(r=>[clock(r.startMin),r.title,r.leadName,r.backup])])),
            publish:()=>{
                const d=latest.draft
                editService({...d,contact:user.displayName,phone:user.phone,image:photo||defaultCover[d.category]||'studio-board'})
                if(photo)$('#preview').src=photo
            },
            campaign:async()=>{
                const services=await get('/market/services')
                if(active())await MarketUI.campaign(services,{title:latest.draft.campaign})
            }
        })
        if(isAdmin)await submit(true)
    })
})()
