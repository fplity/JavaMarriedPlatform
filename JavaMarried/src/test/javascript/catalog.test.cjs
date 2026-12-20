// 从后台目录执行 node --test src/test/javascript/catalog.test.cjs。仅使用 Node 自带模块。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const front = path.resolve(__dirname,'../../../../JavaMarried_front')
const json = JSON.parse(fs.readFileSync(path.resolve(__dirname,'../../main/resources/catalog.json'),'utf8'))
const shops = [...json.original,...json.additions]
const api = vm.runInNewContext(fs.readFileSync(path.join(front,'catalog.js'),'utf8')+
    '\n;({coverGroups,coverNames,serviceIdeas,selectedPlan,rememberPlan,catalogMatch,collectPlans,planOptions})',{
    $:()=>({}), cents:n=>Math.round(Number(n)*100), money:String, esc:value=>String(value).replaceAll('<','&lt;')
})

test('11 类 88 家各自有对应的本地 WebP，方案与商家起价一致',()=>{
    assert.equal(Object.keys(api.coverGroups).length,11)
    assert.equal(new Set(shops.map(m=>m.image)).size,88)
    assert.equal(Object.keys(api.coverNames).length,88)
    for (const shop of shops) {
        assert.ok(api.coverGroups[shop.category][shop.image],shop.name)
        const bytes=fs.readFileSync(path.join(front,'images/atelier',shop.image+'.webp'))
        assert.equal(bytes.toString('ascii',8,12),'WEBP')
        assert.equal(shop.plans[0].price,shop.price)
        assert.equal(shop.plans.length,3)
        assert.ok(shop.plans.every((p,i)=>!i || p.price>shop.plans[i-1].price))
    }
})

test('热门服务词在各自分类都能找到可预约商家，纯编号不搜规格',()=>{
    assert.equal(Object.keys(api.serviceIdeas).length,12)
    for (const [category,words] of Object.entries(api.serviceIdeas)) {
        assert.equal(words.length,5)
        for (const word of words) {
            assert.ok(shops.some(shop=>shop.status==='已合作' && (!category || shop.category===category)
                && ([shop.name,shop.category,shop.address].some(s=>s.includes(word)) || api.catalogMatch(shop,word,''))),category+word)
        }
    }
    const car=shops.find(m=>m.image==='jade-car')
    assert.equal(api.catalogMatch(car,'林荫双车','3480').price,3480)
    assert.equal(api.catalogMatch(car,'林荫双车','3479.99'),undefined)
    assert.equal(api.catalogMatch(car,'林荫双车','0'),undefined)
    assert.equal(api.catalogMatch(car,'60',''),undefined)
    assert.equal(api.catalogMatch(car,'#60',''),undefined)
})

test('不同商家的所选方案相互独立，修订后回到当前有效报价',()=>{
    const offers=[{title:'一',planNo:1,revision:'one',price:100},{title:'二',planNo:2,revision:'two',price:200}]
    const one={id:91,plans:offers}
    assert.equal(api.rememberPlan(one,'2'),offers[1])
    assert.equal(api.selectedPlan(one),offers[1])
    assert.equal(api.selectedPlan({...one,id:92}),offers[0])
    const next={...one,plans:[offers[0],{...offers[1],revision:'updated'}]}
    assert.equal(api.selectedPlan(next),offers[0])
    assert.equal(api.selectedPlan({id:93,plans:[]}),undefined)
    assert.equal(api.selectedPlan({id:94}),undefined)
    assert.match(api.planOptions(one,offers[1]),/value="2" selected/)
})

test('编辑表单只发送方案业务字段，校验价格顺序并允许退回单一报价',()=>{
    const input={name:'门店',offer1_title:'甲',offer1_price:'91.50',offer1_summary:'2 辆',offer1_details:'接亲',
        offer2_title:'乙',offer2_price:'91.40',offer2_summary:'3 辆',offer2_details:'迎亲'}
    assert.throws(()=>api.collectPlans({...input}),/总价/)
    const good={...input,offer2_price:'101.30'}
    api.collectPlans(good)
    assert.deepEqual(Object.keys(good),['name','planData'])
    assert.deepEqual(JSON.parse(good.planData).map(p=>p.price),['91.50','101.30'])
    const none={}
    api.collectPlans(none)
    assert.equal(none.planData,'[]')
})
