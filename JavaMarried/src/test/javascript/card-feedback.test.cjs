// 从 JavaMarried 目录运行 node --test src/test/javascript/*.test.cjs。测试只用内置模块和本地示例。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const crypto = require('node:crypto')
const front = path.resolve(__dirname, '../../../../JavaMarried_front')
const catalog = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../../main/resources/catalog.json'),'utf8'))
const all = [...catalog.original,...catalog.additions].map((m,i) => ({
    ...m,id:i+1,plans:m.plans.map((p,k) => ({...p,planNo:k+1,revision:i+'-'+k}))
}))
const car = all.find(m => m.image === 'jade-car')
const code = ['plan-images.js','catalog.js','card-feedback.js'].map(name => fs.readFileSync(path.join(front,name),'utf8')).join('\n')

function setup() {
    const handlers = {}
    const viewer = { addEventListener(){},querySelector:() => ({}) }
    const status = {}
    const ui = {
        results:{addEventListener:(k,fn) => {handlers[k]=fn},querySelector:()=>null},
        $:selector=>selector==='#card-readout'?status:viewer,
        document:{querySelector:()=>null},matchMedia:()=>({matches:false}),
        dialog:viewer,window:viewer,category:'婚车租赁',maxPrice:'',merchantPage:{items:[car]},currentPage:'merchants',
        money:Number,cents:n=>Math.round(Number(n)*100),cover:()=>'car.webp',favoriteButton:()=>'',compareToggle:()=>'',
        categories:['婚车租赁'],categoryIcons:['car-front'],icon:()=>'',esc:s=>String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;')
    }
    const api = vm.runInNewContext(code + '\n;({samplePlanImages,planCover,quoteCover,updatePlanPhoto,cardNotice,previewPlans,previewPlan,rememberPlan,selectedPlan,cardPrice,cardButtonLabel,cardCoverTools,stepLabel,stepButton,swipeStep,wasCardSwipe,cycleCard,detailPhoto})',ui)
    return {api,ui,status,handlers}
}

// 用可控的帧队列验证悬停手势。外框与内容分开，读到的尺寸不受本次旋转影响。
function setupTilt({hostname='127.0.0.1',fine=true,reduced=false,stored=null,blocked=false}={}) {
    const frames=new Map(), flags=new Set(), messages=[]
    const events=()=>({addEventListener(type,fn){this[type]=fn}})
    const page=events(), win=events(), mode=events()
    const mouse={...events(),matches:fine}, reduce={...events(),matches:reduced}
    const root={
        toggleAttribute(k,on){if(on) flags.add(k);else flags.delete(k)},
        hasAttribute:k=>flags.has(k)
    }
    let seq=0
    const store=new Map()
    if(stored!==null) store.set('JavaMarried-card-tilt',stored)
    const localStorage={
        getItem(k){if(blocked) throw Error();return store.get(k)??null},
        setItem(k,v){if(blocked) throw Error();store.set(k,v)}
    }
    vm.runInNewContext(fs.readFileSync(path.join(front,'card-tilt.js'),'utf8'),{
        window:win,location:{hostname},document:{documentElement:root,querySelector:s=>s==='#page-content'?page:mode},
        matchMedia:q=>q.includes('prefers-reduced-motion')?reduce:mouse,
        requestAnimationFrame(fn){frames.set(++seq,fn);return seq},cancelAnimationFrame:id=>frames.delete(id),
        localStorage,toast:text=>messages.push(text)
    })
    function card(height=320) {
        const style={removeProperty(name){delete this[name]}}
        const slot={isConnected:true,firstElementChild:{style},reads:0,
            getBoundingClientRect(){this.reads++;return {left:20,top:10,width:240,height}},
            contains:el=>el?.parent===slot,closest:()=>null}
        const target={parent:slot,closest:s=>s==='[data-tilt]'?slot:null}
        const move=(x,y,extra={})=>page.pointermove({target,clientX:x,clientY:y,pointerType:'mouse',buttons:0,...extra})
        return {slot,style,target,move}
    }
    function paint(){const batch=[...frames.values()];frames.clear();for(const cb of batch) cb()}
    function choose(value){mode.value=value;mode.change()}
    return {page,win,mode,reduce,mouse,root,store,messages,frames,card,paint,choose}
}

test('悬停每帧只读一次位置，正中保留微倾，两侧反向旋转，换卡后原卡回正',()=>{
    const {card,frames,paint,page}=setupTilt()
    const a=card(),b=card(640)
    a.move(140,170);a.move(20,10);a.move(10,0)
    assert.equal(frames.size,1)
    paint()
    assert.equal(a.slot.reads,1)
    assert.match(a.style.transform,/rotateX\(-3\.20deg\) rotateY\(3\.50deg\) rotateZ\(1\.20deg\)/)
    a.move(140,170);paint()
    assert.match(a.style.transform,/rotateZ\(-0\.48deg\)/)
    a.move(260,330);paint()
    assert.match(a.style.transform,/rotateX\(1\.50deg\) rotateY\(-3\.50deg\) rotateZ\(-1\.20deg\)/)
    page.pointerout({relatedTarget:a.target})
    assert.ok(a.style.transform)
    b.move(260,10);paint()
    assert.equal(a.style.transform,undefined)
    assert.match(b.style.transform,/rotateZ\(-0\.66deg\)/)
    b.move(180,20);page.pointerout({relatedTarget:null});paint()
    assert.equal(b.style.transform,undefined)
    assert.equal(b.slot.reads,1)
})

test('本机首次访问即使系统减少动画也能悬停轻倾，无需先保存偏好',()=>{
    for(const hostname of ['127.0.0.1','localhost','[::1]']) {
        const {card,paint,mode,store,page}=setupTilt({hostname,reduced:true})
        const a=card()
        assert.equal(mode.value,'on',hostname)
        assert.equal(store.size,0)
        page.pointerover({target:a.target,clientX:40,clientY:45,pointerType:'mouse',buttons:0})
        paint()
        assert.match(a.style.transform,/rotateY\(2\.92deg\)/)
        a.move(240,45);paint()
        assert.match(a.style.transform,/rotateY\(-2\.92deg\)/)
        page.pointerout({relatedTarget:null})
        assert.equal(a.style.transform,undefined)
    }
    assert.equal(setupTilt({fine:false}).root.hasAttribute('data-card-tilt'),false)
})

test('本机明确选择跟随系统或关闭后，刷新和跨标签切换均保留选择，清除时恢复默认',()=>{
    const key='JavaMarried-card-tilt'
    const {choose,store,mode,win,root}=setupTilt({reduced:true})
    for(const value of ['system','off']) {
        choose(value)
        assert.equal(store.get(key),value)
        const reload=setupTilt({stored:store.get(key),reduced:true})
        assert.equal(reload.mode.value,value)
        assert.equal(reload.root.hasAttribute('data-card-tilt'),false)
        reload.reduce.matches=false;reload.reduce.change()
        assert.equal(reload.root.hasAttribute('data-card-tilt'),value==='system')
        win.storage({key,newValue:'on'})
        assert.equal(root.hasAttribute('data-card-tilt'),true)
        win.storage({key,newValue:value})
        assert.equal(mode.value,value)
        assert.equal(root.hasAttribute('data-card-tilt'),false)
        win.storage({key:'unrelated',newValue:'on'})
        assert.equal(mode.value,value)
        win.storage({key,newValue:null})
        assert.equal(mode.value,'on')
    }
    assert.equal(setupTilt({stored:'invalid'}).mode.value,'on')
})

test('其他站点默认跟随系统，可单独开启或关闭，切换系统和鼠标状态立即生效',()=>{
    const {card,paint,frames,choose,store,reduce,mouse,mode,win}=setupTilt({hostname:'wedding.example',reduced:true})
    const a=card()
    const active=()=>{a.move(180,40);paint();return !!a.style.transform}
    assert.equal(mode.value,'system')
    assert.equal(active(),false)
    choose('on')
    assert.equal(store.get('JavaMarried-card-tilt'),'on')
    assert.equal(active(),true)
    mouse.matches=false;mouse.change()
    assert.equal(active(),false)
    mouse.matches=true;mouse.change()
    assert.equal(active(),true)
    choose('system')
    assert.equal(store.get('JavaMarried-card-tilt'),'system')
    assert.equal(active(),false)
    reduce.matches=false;reduce.change()
    assert.equal(active(),true)
    a.move(22,21);choose('off')
    assert.equal(frames.size,0)
    assert.equal(active(),false)
    win.storage({key:'JavaMarried-card-tilt',newValue:'on'})
    assert.equal(active(),true)
    win.storage({key:null,newValue:null})
    assert.equal(mode.value,'system')
})

test('触屏、触控笔、按键和按住鼠标拖动不触发轻倾，独立按钮不漂移',()=>{
    const {card,frames,paint,win,page,root}=setupTilt({stored:'on',reduced:true})
    const a=card()
    for(const extra of [{pointerType:'touch'},{pointerType:'pen'},{buttons:1}]) a.move(35,60,extra)
    assert.equal(frames.size,0)
    a.move(35,60);paint()
    const tilt=a.style.transform
    assert.ok(tilt)
    a.move(190,95)
    page.pointerdown({target:a.target,pointerType:'mouse'})
    a.move(234,92,{buttons:1});paint()
    assert.equal(a.style.transform,tilt)
    page.pointerdown({target:{closest:()=>a.target},pointerType:'mouse'})
    assert.equal(a.style.transform,undefined)
    for(const type of ['keydown','scroll','resize','hashchange','pointercancel','blur','pagehide']){
        a.move(65,60);paint()
        assert.ok(a.style.transform)
        a.move(85,60);win[type]();paint()
        assert.equal(a.style.transform,undefined,type)
    }
    root.toggleAttribute('data-keyboard',true)
    a.move(135,60)
    assert.equal(frames.size,0)
})

test('翻页或筛选撤下卡片时取消悬停，浏览器禁止保存偏好仍能使用本机默认值和临时开关',()=>{
    const {card,paint,mode,choose,messages}=setupTilt({blocked:true,reduced:true})
    assert.equal(mode.value,'on')
    const a=card()
    a.move(35,52);paint()
    assert.ok(a.style.transform)
    choose('off')
    a.move(35,52);paint()
    assert.equal(a.style.transform,undefined)
    choose('on')
    assert.match(messages[0],/当前页面/)
    a.move(35,52);paint()
    assert.ok(a.style.transform)
    a.move(44,55);a.slot.isConnected=false;paint()
    assert.equal(a.style.transform,undefined)
    const b=card()
    b.slot.closest=()=>({})
    b.move(55,42);paint()
    assert.equal(b.slot.reads,0)
})

// 使用可控时钟检查筛选、焦点和请求取消，不依赖浏览器或网络。
function setupMerchant() {
    const nodes=new Map(),clock=new Map(),events={}
    let sequence=0
    const $=selector=>{
        if(!nodes.has(selector)) nodes.set(selector,{
            dataset:{},textContent:'',addEventListener(){},
            setAttribute(name,value){this[name]=String(value)}
        })
        return nodes.get(selector)
    }
    const bar=$('#category-bar')
    let buttons
    Object.defineProperty(bar,'innerHTML',{set(html){
        buttons=[...html.matchAll(/data-category="([^"]*)"/g)].map(m=>({
            dataset:{category:m[1]},setAttribute(k,v){this[k]=String(v)}
        }))
    }})
    bar.querySelectorAll=()=>buttons
    bar.querySelector=$
    $('label').classList={toggle(key,on){this[key]=on}}
    class TestImage {getAttribute(){return this.src}}
    const ui={
        $,document:{addEventListener:(type,fn)=>{events[type]=fn}},HTMLImageElement:TestImage,
        categories:[...new Set(all.map(m=>m.category))],options:()=>'',icon:()=>'',coverNames:{'glass-house':'玻璃花房'},
        matchMedia:()=>({matches:false}),setTimeout(fn,ms){clock.set(++sequence,{fn,ms});return sequence},
        clearTimeout(key){clock.delete(key)}
    }
    const source=fs.readFileSync(path.join(front,'merchant.js'),'utf8')
    const api=vm.runInNewContext(source+'\n;({setBusy,cancelSearch,draw(value,small=false){category=value;tiny.matches=small;drawCategories()}})',ui)
    return {api,$,bar,clock,events,TestImage}
}

test('分类切换保留原按钮和焦点，屏幕变窄后选项归入更多',()=>{
    const {api,$,bar}=setupMerchant()
    api.draw('')
    const initial=bar.querySelectorAll('button')
    assert.equal(initial.length,6)
    const choice=initial[4]
    const category=choice.dataset.category
    api.draw(category)
    assert.ok(bar.querySelectorAll('button').includes(choice))
    assert.equal(choice['aria-pressed'],'true')
    assert.equal(initial[0]['aria-pressed'],'false')
    api.draw(category,true)
    assert.equal(bar.querySelectorAll('button').length,3)
    assert.equal($('select').value,category)
    assert.equal($('span').textContent,category)
    assert.equal($('label').classList.active,true)
    api.draw('',true)
    assert.equal($('select').value,'')
    assert.equal($('span').textContent,'更多')
    assert.equal($('label').classList.active,false)
})

test('快速查询不闪烁，取消慢查询恢复原数量，新结果优先于旧提示',()=>{
    const {api,$,clock}=setupMerchant()
    const count=$('#total-count')
    count.textContent='88 项'
    api.setBusy(true)
    assert.equal(count.textContent,'88 项')
    assert.ok($('#results').inert && $('#pager').inert)
    api.cancelSearch()
    assert.equal(clock.size,0)
    assert.ok(!$('#results').inert && !$('#pager').inert)
    api.setBusy(true)
    const pending=[...clock.values()][0]
    assert.equal(pending.ms,220)
    pending.fn()
    assert.equal(count.textContent,'查询中…')
    api.cancelSearch()
    assert.equal(count.textContent,'88 项')
    api.setBusy(true)
    ;[...clock.values()][0].fn()
    count.textContent='8 项'
    api.setBusy(false)
    assert.equal(count.textContent,'8 项')
    assert.equal(clock.size,0)
})

test('方案配图加载失败时只回退一次，不替换自传图片',()=>{
    const {events,TestImage}=setupMerchant()
    const image=new TestImage()
    image.src='images/plans/glass-house-2.webp?v=test'
    events.error({target:image})
    assert.equal(image.src,'images/atelier/glass-house.webp')
    events.error({target:image})
    assert.equal(image.src,'images/atelier/glass-house.webp')
    image.src='/JavaMarried/merchant/image?id=1'
    events.error({target:image})
    assert.equal(image.src,'/JavaMarried/merchant/image?id=1')
})

function setupCompare(keyboard=false) {
    let undo,notice,focus
    const elements=new Map()
    const $=selector=>{
        if(!elements.has(selector)) elements.set(selector,{
            contains(){return false},replaceChildren(){},focus(){focus=selector}
        })
        return elements.get(selector)
    }
    const api=vm.runInNewContext(fs.readFileSync(path.join(front,'compare.js'),'utf8')+
        '\n;({choose:id=>toggleComparison({id}),clearComparison,ids:()=>picks.map(m=>m.id)})',{
        $,$$:()=>[],document:{documentElement:{hasAttribute:()=>keyboard}},
        currentPage:'merchants',dialog:{classList:{contains:()=>false}},icon:()=>'',esc:String,
        isCustomer:true,toast(text,error,callback){notice=text;undo=callback}
    })
    return {...api,undo:()=>undo(),notice:()=>notice,focus:()=>focus,selected:()=>Array.from(api.ids())}
}
test('撤销清空保留之后新选的商家，不重复，也不会超过三家',()=>{
    for(const [added,expected] of [
        [[],[1,2]],[[3],[3,1,2]],[[2],[2,1]],[[3,4],[3,4,1]],[[3,4,5],[3,4,5]]
    ]){
        const c=setupCompare()
        c.choose(1);c.choose(2);c.clearComparison()
        assert.deepEqual(c.selected(),[])
        for (const id of added) c.choose(id)
        c.undo()
        assert.deepEqual(c.selected(),expected)
        if (added.length>=2) assert.match(c.notice(),/最多可对比 3 家/)
        assert.equal(c.focus(),undefined)
    }
})
test('键盘清空后可以直接撤销，恢复后焦点回到查看对比',()=>{
    const c=setupCompare(true)
    c.choose(4);c.clearComparison()
    assert.equal(c.focus(),'#toast button')
    c.undo()
    assert.deepEqual(c.selected(),[4])
    assert.equal(c.focus(),'#comparison-tray [data-show]')
})

test('撤销获得焦点时暂停计时，离开后恢复，触屏悬停不会使提示一直显示',()=>{
    const timers=new Map()
    let seq=0,hover=false,fine=true
    const box={hidden:true,append(button){this.action=button},
        contains(el){return !!el && el===this.action},matches:()=>hover}
    const document={body:{},querySelectorAll:()=>[],querySelector:s=>s==='#toast'?box:null,
        addEventListener(){},createElement:()=>({})}
    box.parentElement=document.body
    const intercept={use(){}}
    const notify=vm.runInNewContext(fs.readFileSync(path.join(front,'common.js'),'utf8')+'\n;toast',{
        document,location:{protocol:'http:',hostname:'localhost'},
        axios:{create:()=>({interceptors:{request:intercept,response:intercept}})},
        matchMedia:()=>({matches:fine}),setTimeout(fn,ms){timers.set(++seq,{fn,ms});return seq},
        clearTimeout(id){timers.delete(id)}
    })
    notify('已清空对比',false,()=>{})
    const initial=timers.get(seq)
    assert.equal(initial.ms,6000)
    document.activeElement=box.action
    box.action.onfocus()
    box.onmouseleave()
    assert.equal(timers.size,0)
    initial.fn()
    assert.equal(box.hidden,false)
    document.activeElement=null
    box.action.onblur()
    assert.equal(timers.get(seq).ms,6000)
    hover=true
    box.onmouseenter()
    assert.equal(timers.size,0)
    hover=false
    box.onmouseleave()
    timers.get(seq).fn()
    assert.equal(box.hidden,true)
    fine=false
    hover=true
    notify('已恢复 1 家')
    box.onmouseenter()
    assert.equal(timers.get(seq).ms,3100)
    timers.get(seq).fn()
    assert.equal(box.hidden,true)
})

test('逐家核对 264 套方案的上下档、回绕、预览价和手动选择',()=>{
    const {api}=setup()
    for (const m of all) {
        const offers=api.previewPlans(m,'')
        for (let i=0;i<3;i++) {
            const plan=offers[i]
            const next=offers[(i+1)%3]
            const prev=offers[(i+2)%3]
            assert.equal(api.stepLabel(offers,i,1),next.title+' · ¥'+next.price)
            assert.equal(api.stepLabel(offers,i,-1),prev.title+' · ¥'+prev.price)
            assert.equal(api.rememberPlan(m,i+1),plan)
            assert.equal(api.previewPlan(m,'',''),plan)
            assert.equal(api.cardPrice(m,plan,true),'¥ '+plan.price+(i===0?' 起':''))
            assert.equal(api.cardPrice(m,plan).includes('price-from'),i===0)
        }
    }
})

test('88 家共 264 套配图各不相同，全部登记且版本匹配，商家自传封面保持原样',()=>{
    const {api,ui}=setup()
    const indexed=Object.keys(api.samplePlanImages).sort()
    const photos=fs.readdirSync(path.join(front,'images/plans')).filter(n=>n.endsWith('.webp')).sort()
    assert.deepEqual(indexed.map(k=>k+'.webp').sort(),photos)
    const hits=new Set(), files=new Set(), hashes=new Set()
    assert.equal(all.length,88)
    ui.cover=image=>'images/atelier/'+image+'.webp'
    for(const m of all) {
        const images=new Set()
        for(const plan of m.plans) {
            const p={...plan,sample:true}
            const key=m.image+'-'+p.planNo
            const url=api.planCover(m,p)
            images.add(url)
            if (Object.hasOwn(api.samplePlanImages,key)) {
                hits.add(key)
                const data=fs.readFileSync(path.join(front,'images/plans',key+'.webp'))
                const hash=crypto.createHash('sha256').update(data).digest('hex').slice(0,10)
                assert.equal(url,'images/plans/'+key+'.webp?v='+hash)
                assert.ok(api.detailPhoto(m,p).includes(url))
            } else assert.equal(url,ui.cover(m.image))
            const file=url.split('?')[0]
            files.add(file)
            hashes.add(crypto.createHash('sha256').update(fs.readFileSync(path.join(front,file))).digest('hex'))
            assert.equal(api.planCover(m,{...p,sample:false}),ui.cover(m.image))
            assert.equal(api.planCover(m,{...p,title:'新方案'}),ui.cover(m.image))
            assert.equal(api.planCover({...m,image:'custom'},p),ui.cover('custom'))
            assert.equal(api.planCover({...m,name:'同类新店'},p),ui.cover(m.image))
            assert.equal(api.planCover({...m,category:'不同分类'},p),ui.cover(m.image))
        }
        assert.equal(images.size,3,m.name)
    }
    assert.equal(files.size,264)
    assert.equal(hashes.size,264)
    assert.deepEqual([...hits].sort(),indexed)
})

test('264 套助手推荐、活动和预算试算与商家详情同图，活动标题不会误作方案名',()=>{
    const {api,ui}=setup()
    ui.cover=(image,id)=>image+'/'+id
    for(const {id,name,category,image,plans} of all) {
        for(const {title,planNo} of plans) {
            const shop={id,name,category,image}
            const expected=api.planCover(shop,{sample:true,planNo,title})
            const assistant={...shop,planNo,title}
            const estimator={merchantId:id,name,category,image,planNo,planTitle:title,sample:true}
            const market={merchantId:id,merchantName:name,category,image,planNo,planTitle:title,id:12345,title:'店庆折扣'}
            for(const row of [assistant,estimator,market]) {
                assert.equal(api.quoteCover(row),expected)
                assert.equal(api.quoteCover({...row,planNo:0}),ui.cover(image,id))
                assert.equal(api.quoteCover({...row,sample:false}),ui.cover(image,id))
                assert.equal(api.quoteCover({...row,image:'custom'}),ui.cover('custom',id))
            }
            assert.equal(api.quoteCover({...market,planTitle:null,title}),ui.cover(image,id))
            assert.equal(api.quoteCover({...market,merchantName:'另一家'}),ui.cover(image,id))
            assert.equal(api.quoteCover({...assistant,category:'新分类'}),ui.cover(image,id))
        }
    }
})

test('优惠中心把指定档位的照片放进活动卡片，通用活动和自传图使用原封面',async()=>{
    const {api,ui}=setup()
    ui.cover=(image,id)=>'cover/'+image+'/'+id
    const base={merchantId:88,merchantName:'雾森玻璃花房',category:'婚礼场地',image:'glass-house',
        planNo:2,planTitle:'蓝调花房',title:'春日预订季',benefit:200,serviceFrom:'2027-03-01',serviceTo:'2027-05-31'}
    const rows=[{...base,id:1},{...base,id:2,planNo:0,planTitle:'全部方案'},
        {...base,id:3,planTitle:null},{...base,id:4,image:'custom',merchantId:509}]
    const box={}, routes={}, empty=()=>''
    const page={querySelector:()=>({checked:false,value:'2027-04-01'})}
    const Suite={page,h:empty,button:empty,link:empty,field:empty,check:empty,actions:empty,
        register:(name,handler)=>{routes[name]=handler}}
    vm.runInNewContext(fs.readFileSync(path.join(front,'market.js'),'utf8'),{
        Suite,quoteCover:api.quoteCover,isCustomer:true,esc:String,money:Number,
        weddingSlot:()=>'2027-04-01',today:()=>'2027-01-01',$:()=>box,
        get:async path=>{assert.equal(path,'/market/offers');return rows}
    })
    await routes.deals(()=>true)
    const photos=[...box.innerHTML.matchAll(/<img alt="" src="([^"]+)"/g)].map(m=>m[1])
    assert.deepEqual(photos,[api.quoteCover(base),'cover/glass-house/88','cover/glass-house/88','cover/custom/509'])
    assert.match(photos[0],/^images\/plans\/glass-house-2\.webp\?v=/)
    assert.match(box.innerHTML,/春日预订季/)
})

test('离线图册与目录和图片索引同步，每家三档可打开原图',()=>{
    const {api}=setup()
    const build=require('../../../scripts/plan-gallery.cjs')
    const html=fs.readFileSync(path.resolve(__dirname,'../../../docs/方案配图一览.html'),'utf8')
    assert.equal(build(all,api.samplePlanImages),html)
    assert.equal((html.match(/<article id=/g)||[]).length,88)
    assert.equal((html.match(/<section id=/g)||[]).length,11)
    const urls=[...html.matchAll(/<figure>\s*<a href="([^"]+)"[^>]*><img src="([^"]+)"/g)]
    assert.equal(urls.length,264)
    assert.equal(new Set(urls.map(m=>m[1])).size,264)
    for(const [,link,source] of urls) {
        assert.equal(link,source)
        assert.ok(fs.existsSync(path.resolve(__dirname,'../../../docs',link)))
    }
    assert.doesNotThrow(()=>new vm.Script(html.match(/<script>([\s\S]*?)<\/script>/)[1]))
})

test('快速短划和慢速拖动分开判断，轻点与纵向滚动不换档',()=>{
    const {api}=setup()
    assert.equal(api.swipeStep(-28,5,130),1)
    assert.equal(api.swipeStep(30,2,170),-1)
    assert.equal(api.swipeStep(-28,5,800),0)
    assert.equal(api.swipeStep(17,0,30),0)
    assert.equal(api.swipeStep(-50,65,120),0)
    assert.equal(api.swipeStep(-60,5,800),1)
})

test('键盘与减少动态效果均直接换图，不创建过渡层或替换按钮',()=>{
    const {api,ui}=setup()
    const m=all.find(m=>m.image==='glass-house')
    const image={src:'old',complete:true,naturalWidth:1536,getAttribute(){return this.src},
        parentElement:{querySelector:()=>null,matches:()=>true},cloneNode(){assert.fail('不应创建过渡层')}}
    for(const keyboard of [true,false]){
        ui.document.documentElement={hasAttribute:()=>keyboard}
        ui.matchMedia=()=>({matches:!keyboard})
        const plan={...m.plans[keyboard?1:2],sample:true}
        api.updatePlanPhoto(image,m,plan)
        assert.equal(image.src,api.planCover(m,plan))
    }
})

test('连点换图时保留最后可见封面，中间图解码失败不会移走新图层',async()=>{
    const {api,ui}=setup()
    ui.document.documentElement={hasAttribute:()=>false}
    const requests=[],expiry=[]
    ui.setTimeout=fn=>expiry.push(fn)
    const m=all.find(m=>m.image==='glass-house')
    const photo=src=>({
        src,isConnected:true,complete:true,naturalWidth:1536,
        classList:{add(name){this[name]=true},remove(name){delete this[name]}},
        removeAttribute(){},setAttribute(){},addEventListener(){},
        getAttribute(){return this.src},cloneNode(){return photo(this.src)},
        remove(){this.isConnected=false}
    })
    let top
    const image=photo('first.webp')
    image.parentElement={matches:()=>true,querySelector:()=>top}
    image.after=el=>{top=el}
    image.decode=()=>new Promise((resolve,reject)=>requests.push({resolve,reject}))
    api.updatePlanPhoto(image,m,{...m.plans[1],sample:true})
    const old=top
    image.complete=false
    api.updatePlanPhoto(image,m,{...m.plans[2],sample:true})
    assert.equal(old.isConnected,false)
    assert.equal(top.src,'first.webp')
    assert.match(image.src,/glass-house-3\.webp/)
    requests[0].reject(new Error('superseded'))
    await Promise.resolve()
    assert.ok(top.isConnected && !top.classList.leaving)
    requests[1].resolve()
    await Promise.resolve()
    assert.ok(top.classList.leaving)
    expiry[0]()
    assert.equal(top.isConnected,false)
})

test('两张卡片的提示独立消失，后一次操作替换本卡提示，不吞掉读屏说明',()=>{
    const {api,ui,status}=setup()
    const timers=new Map()
    let sequence=0
    ui.setTimeout=fn=>{timers.set(++sequence,fn);return sequence}
    ui.clearTimeout=id=>timers.delete(id)
    function trigger(name) {
        const classes=new Set()
        const notice={isConnected:true,classList:{add:s=>classes.add(s),remove:s=>classes.delete(s),
            toggle:(s,on)=>on?classes.add(s):classes.delete(s)}}
        return {classes,notice,closest:()=>({querySelector:()=>notice,getAttribute:()=>name})}
    }
    const a=trigger('甲'),b=trigger('乙')
    assert.ok(api.cardNotice(a,'正在保存',true))
    assert.ok(a.classes.has('pending'))
    api.cardNotice(a,'已收藏')
    api.cardNotice(b,'已加入对比')
    api.cardNotice(a,'已换档',false,'甲，第三套，含报价')
    assert.equal(timers.size,2)
    assert.equal(status.textContent,'甲，第三套，含报价')
    assert.ok(!a.classes.has('pending') && a.classes.has('shown') && b.classes.has('shown'))
    const [expireB,expireA]=timers.values()
    expireB()
    assert.ok(a.classes.has('shown')&&!b.classes.has('shown'))
    expireA()
    assert.ok(!a.classes.has('shown'))
})

test('只预览预算内的部分，保留全部入口，0 元也是有效上限',()=>{
    const {api,ui}=setup()
    api.rememberPlan(car,3)
    assert.equal(api.previewPlan(car,'','3500'),car.plans[0])
    assert.equal(api.previewPlan(car,'林荫双车','3480'),car.plans[1])
    assert.equal(api.previewPlan(car,'林荫双车','3479.99'),car.plans[0])
    assert.equal(api.previewPlans(car,'0').length,0)
    assert.equal(api.previewPlans(car,0).length,0)
    ui.maxPrice='3500'
    assert.match(api.cardCoverTools(car,car.plans[0]),/预算内方案预览/)
    assert.equal(api.cardButtonLabel(car),'全部 3 套')
    assert.doesNotMatch(api.cardCoverTools(car,car.plans[0]),/复古长街车队/)
    ui.maxPrice='2300'
    assert.doesNotMatch(api.cardCoverTools(car,car.plans[0]),/data-step=/)
    assert.equal(api.selectedPlan(car),car.plans[2])
})

test('新查询优先命中关键词，操作后按当前选择展示，报价修订不会继承旧版本',()=>{
    const {api}=setup()
    api.rememberPlan(car,3)
    assert.equal(api.previewPlan(car,'林荫双车',''),car.plans[1])
    assert.equal(api.previewPlan(car,'林荫双车','',car.plans[0].revision),car.plans[0])
    assert.equal(api.previewPlan(car,'林荫双车','3500',car.plans[2].revision),car.plans[1])
    const changed={...car,plans:car.plans.map(p=>({...p,revision:p.revision+'new'}))}
    assert.equal(api.previewPlan(changed,'','',car.plans[2].revision),changed.plans[0])
})

test('单一报价、一套方案和特殊字符均有正确展示，无空翻页控件',()=>{
    const {api}=setup()
    const single={...car,name:'A "quoted" <B>',plans:[]}
    assert.equal(api.previewPlan(single,'',''),undefined)
    assert.doesNotMatch(api.cardCoverTools(single),/data-step=/)
    assert.equal(api.cardPrice(single,undefined,true),'¥ '+single.price)
    assert.doesNotMatch(api.detailPhoto(single),/<B>|"quoted"/)
    single.plans=car.plans.slice(0,1)
    assert.doesNotMatch(api.cardCoverTools(single,single.plans[0]),/data-step=/)
    assert.equal(api.cardButtonLabel(single),'1 套方案')
    assert.doesNotMatch(api.cardPrice(single,single.plans[0]),/price-from/)
    const two=[single.plans[0],{title:'<img src=x> "abc"',price:9999}]
    const html=api.stepButton('商家',two,0,1)
    assert.doesNotMatch(html,/<img| "abc"/)
    assert.match(html,/&lt;img/)
})

test('支持单指或鼠标主键横向拖动，屏蔽伴随点击，保留下一次轻点和键盘操作',()=>{
    const {api,ui,handlers,status}=setup()
    const image={style:{removeProperty(name){delete this[name]}}}
    const photo={getBoundingClientRect:()=>({top:100,bottom:300,width:320}),querySelector:()=>image}
    const card={isConnected:true,dataset:{id:String(car.id)},getAttribute:()=>null,querySelector:sel=>sel==='.cover-photo'?photo:{}}
    const button={closest:sel=>sel==='.name'?button:card,contains:target=>target===button,setPointerCapture(){}}
    const point=(x,y,extra={})=>({target:button,pointerType:'touch',button:0,buttons:1,pointerId:1,isPrimary:true,clientX:x,clientY:y,...extra})
    function stroke(from,to){handlers.pointerdown(from);handlers.pointerup(to)}
    const start=point(160,140)
    for(const end of [point(155,144),point(170,240),point(98,204),point(110,150,{pointerId:2})]){
        stroke(start,end)
        assert.equal(api.selectedPlan(car),car.plans[0])
    }
    stroke(point(170,360),point(80,362))
    stroke(point(170,150,{pointerType:'mouse',button:2}),point(80,152))
    handlers.pointerdown(start);handlers.pointermove(point(70,142))
    assert.equal(card.dataset.swipe,1)
    assert.match(image.style.transform,/translateX\(-/)
    handlers.pointermove(point(152,145));handlers.pointerup(point(152,145))
    assert.equal(card.dataset.swipe,undefined)
    assert.equal(image.style.transform,undefined)
    assert.equal(api.wasCardSwipe({target:button,detail:1}),true)
    handlers.pointerdown(start);handlers.pointercancel();handlers.pointerup(point(45,145))
    handlers.pointerdown(start);handlers.pointerdown(point(161,143,{pointerId:2,isPrimary:false}));handlers.pointerup(point(40,146))
    assert.equal(api.selectedPlan(car),car.plans[0])
    stroke(start,point(45,145))
    assert.equal(api.selectedPlan(car),car.plans[1])
    assert.match(status.textContent,/林荫双车/)
    assert.equal(api.wasCardSwipe({target:button,detail:0}),false)
    assert.equal(api.wasCardSwipe({target:button,detail:1}),true)
    stroke(start,start)
    assert.equal(api.wasCardSwipe({target:button,detail:1}),false)
    stroke(start,point(260,145))
    assert.equal(api.selectedPlan(car),car.plans[0])
    ui.results.inert=true
    stroke(start,point(250,142))
    assert.equal(api.selectedPlan(car),car.plans[0])
})
