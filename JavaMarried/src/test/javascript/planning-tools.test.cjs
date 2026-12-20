// 从后端目录运行 node --test src/test/javascript/planning-tools.test.cjs，无第三方依赖。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const file = path.join(__dirname,'../../../../JavaMarried_front/planning-tools.js')
const tools = vm.createContext({TextEncoder})
vm.runInContext(fs.readFileSync(file,'utf8'),tools)
const {suggestedTasks,calendarText,expenseCSV} = tools

test('未定婚期从今天起按六周建议，已过婚期提供后续事项', () => {
    const empty = suggestedTasks('2028-02-28',null)
    assert.equal(empty.length,8)
    assert.equal(empty[0].dueDate,'2028-02-28')
    assert.equal(empty.at(-1).dueDate,'2028-04-10')
    assert.equal(new Set(empty.map(e=>e.title)).size,empty.length)
    for (const day of ['2028-02-27','2028-02-28']) {
        const after = suggestedTasks('2028-02-28',day)
        assert.equal(after[0].dueDate,'2028-02-29')
        assert.equal(after.at(-1).dueDate,'2028-03-06')
        assert.equal(after.length,4)
    }
})

test('临近婚期、跨年及远期建议不早于今天，按时间排列，最后一项留在婚礼前一天', () => {
    const first = '2027-12-30'
    for (const n of [1,2,3,5,7,14,21,45,60,90,127,179,180,181,365,730,3650]) {
        const day = new Date(Date.parse(first)+n*86400000).toISOString().slice(0,10)
        const items = suggestedTasks(first,day)
        assert.equal(items.length,8)
        assert.equal(items[0].dueDate,first)
        assert.equal(Date.parse(items.at(-1).dueDate),Date.parse(day)-86400000)
        items.forEach((e,i) => {
            assert.ok(e.dueDate>=first && e.dueDate<day)
            if (i) assert.ok(e.dueDate>=items[i-1].dueDate)
        })
    }
})

test('导出全天日历按 UTF-8 折行、转义标点、忽略个人备注和金额', () => {
    const title = '🌿花艺'.repeat(21)+'； A,B;C\\D\r\nEND:VEVENT'
    const record = {type:'task',id:42,title,day:'2028-02-29',notes:'不能写入备注',amount:123456,phone:'不导出电话'}
    const items = [record,{type:'order',id:9,day:'2028-04-02',title:'场地',status:'待审核'}]
    const result = calendarText(items,{task:'个人待办'},new Date('2026-12-16T10:12:53Z'))
    assert.ok(result.endsWith('END:VCALENDAR\r\n'))
    assert.doesNotMatch(result,/(?<!\r)\n|\r(?!\n)|不能写入备注|不导出电话|123456|\uFFFD/)
    assert.ok(result.split('\r\n').every(line=>Buffer.byteLength(line,'utf8')<=75))
    const unfolded = result.replaceAll('\r\n ','')
    assert.equal((unfolded.match(/\r\nBEGIN:VEVENT\r\n/g)||[]).length,2)
    assert.equal((unfolded.match(/\r\nEND:VEVENT\r\n/g)||[]).length,2)
    assert.ok(unfolded.includes('DTSTAMP:20261216T101253Z'))
    assert.ok(unfolded.includes('DTSTART;VALUE=DATE:20280229'))
    assert.ok(unfolded.includes('【待审核】场地'))
    assert.ok(unfolded.includes('A\\,B\\;C\\\\D\\nEND:VEVENT'))
    assert.ok(unfolded.includes('🌿花艺'.repeat(21)))
    assert.ok(calendarText([{...record,day:'2028-03-01'}],{task:'个人待办'}).includes('UID:task-42@xilian.local'))
})

test('支出 CSV 保留中文、引号、换行和小数，防止电子表格把用户文字当成公式', () => {
    const entries=['=1+2','  +SUM(A1)','-1','\t@测试'].map((title,i)=>({
        id:i+1,title,category:'其他',merchantName:i?'花园, A':null,payDate:'2028-02-29',
        amount:35.68,status:'待结算',notes:'含"花环"\n与礼盒'
    }))
    const csv = expenseCSV(entries)
    assert.ok(csv.startsWith('\uFEFF"支出编号"'))
    assert.equal(csv.split('\r\n').length,5)
    assert.ok(csv.includes('"花园, A"'))
    assert.ok(csv.includes('"35.68"'))
    assert.ok(csv.includes('"含""花环""\n与礼盒"'))
    for (const entry of entries) assert.ok(csv.includes('"\''+entry.title+'"'))
    assert.ok(!csv.includes('null'))
})
