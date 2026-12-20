// 从后端目录运行 node --test src/test/javascript/invitation.test.cjs。
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const front = path.resolve(__dirname,'../../../../JavaMarried_front')
const scripts = ['common.js','planning-tools.js','invitation-paper.js'].map(file =>
    fs.readFileSync(path.join(front,file),'utf8')).join('\n')
function renderer(fetch = async resource => {
    assert.match(resource,/^(?:images\/atelier\/[\w-]+\.webp|assets\/[\w-]+\.(?:woff2|txt)|invitation-paper\.css\?v=\w+)$/)
    const data = fs.readFileSync(path.join(front,resource.split('?')[0]))
    return {ok:true,text:async()=>data.toString('utf8'),arrayBuffer:async()=>data}
}) {
    const intercept = {use() {}}
    return vm.runInNewContext(scripts+'\n;InvitationPaper',{
        location:{protocol:'http:',hostname:'localhost'},document:{querySelectorAll:()=>[],addEventListener(){}},
        axios:{create:()=>({interceptors:{request:intercept,response:intercept}})},
        btoa:value=>Buffer.from(value,'latin1').toString('base64'),fetch,TextEncoder
    })
}
const paper = renderer()
const sample = {templateId:'lake',partnerOne:'周予安',partnerTwo:'宋知夏',weddingDate:'2028-02-29',venue:'湖畔宴会厅'}

test('四套成品各自嵌入实际配图、字体许可和日历，无外部网页、脚本、登录信息或私人字段',async()=>{
    assert.equal(paper.templates.length,4)
    const images = new Set()
    for (const theme of paper.templates) {
        const item = {...sample,templateId:theme.id,account:'私人账号标记',userId:'内部编号标记',
            phone:'隐私电话标记',budget:'预算标记',versionNo:17}
        const html = await paper.documentFor(item)
        const picture = html.match(/<img alt="" src="data:image\/webp;base64,([^"]+)"/)?.[1]
        assert.ok(picture)
        assert.deepEqual(Buffer.from(picture,'base64'),fs.readFileSync(path.join(front,paper.photoOf(item))))
        images.add(paper.photoOf(item))
        assert.equal((html.match(/data:font\/woff2;base64,/g)||[]).length,3)
        assert.ok(html.includes('SIL Open Font License') && html.includes('id="font-licenses"'))
        assert.ok(html.includes('data:text/calendar;charset=utf-8,') && html.includes('星期二'))
        assert.ok(html.includes(theme.message) && html.includes(sample.venue))
        assert.ok(html.includes('iv-paper iv-'+theme.id))
        assert.doesNotMatch(html,/<script|<iframe|<form\b|<(?:link|base)\b|(?:href|src)="(?!data:)|url\("(?!data:)/i)
        assert.doesNotMatch(html,/私人账号标记|内部编号标记|隐私电话标记|预算标记|versionNo|imageKey|expectedAccount|JavaMarried|127\.0\.0\.1/)
    }
    assert.equal(images.size,4)
})
test('预览不写入默认姓名和日期，缺失关键信息、伪造模板、外部封面与无效日期禁止导出',async()=>{
    const empty = {templateId:'garden'}
    assert.ok(paper.render(empty).includes('新人一'))
    assert.equal(Object.keys(empty).length,1)
    for (const change of [{partnerOne:' '},{partnerTwo:''},{weddingDate:'2027-02-29'},
        {venue:'　'},{templateId:'constructor'},{photo:'https://example.invalid/a.jpg'},{photo:'data:text/html,sample'}])
        await assert.rejects(paper.documentFor({...sample,...change}))
    assert.equal(paper.dateOf('2028-02-29').week,'星期二')
    assert.equal(paper.dateOf('2028-02-30'),null)
    assert.equal(paper.dateOf('2028-02-29Z'),null)
})
test('邀请语和姓名按文字处理，换行保留，文件名清除路径和系统保留符号',async()=>{
    const item = {...sample,partnerOne:'A & B <一>',partnerTwo:'王/徐<"二">',
        venue:'一楼 <南厅> & 西花园',message:'亲爱的朋友们\n</p><b>相聚</b>',address:'A > B "路"'}
    const html = await paper.documentFor(item)
    assert.match(html,/A &amp; B &lt;一&gt;/)
    assert.ok(html.includes('亲爱的朋友们\n&lt;/p&gt;&lt;b&gt;相聚&lt;/b&gt;'))
    assert.ok(html.includes('一楼 &lt;南厅&gt; &amp; 西花园'))
    assert.ok(html.includes('A &gt; B &quot;路&quot;'))
    assert.doesNotMatch(html,/<b>相聚<\/b>/)
    assert.doesNotMatch(paper.filename(item),/[<>:"/\\|?*]/)
    assert.ok(paper.filename(item).endsWith('-2028-02-29.html'))
})
test('日历有时间按当地时钟处理，空时间生成全天事件，特殊字符不破坏格式',()=>{
    const item = {...sample,partnerOne:'赵一, 钱二',venue:'绿茵;厅\\南区',
        address:'二层\n'+ '婚宴地址'.repeat(18),message:'只显示在喜帖正文'}
    const now = new Date('2027-10-01T00:00:00Z')
    const allDay = paper.calendar(item,now)
    const event = paper.calendar({...item,startTime:'00:00'},now)
    assert.match(allDay,/DTSTART;VALUE=DATE:20280229\r\n/)
    assert.match(event,/DTSTART:20280229T000000\r\n/)
    assert.match(event,/DTSTAMP:20271001T000000Z/)
    assert.ok(event.includes('赵一\\, 钱二') && event.includes('绿茵\\;厅\\\\南区 · 二层\\n'))
    assert.ok(!event.includes(item.message) && event.endsWith('END:VCALENDAR\r\n'))
    for (const line of event.split('\r\n')) assert.ok(Buffer.byteLength(line)<=75)
})
test('自选照片随模板切换保留，素材读取失败后重试不会一直使用失败的缓存',async()=>{
    let fail = true
    const paths = []
    const retry = renderer(async file=>{
        paths.push(file)
        if (fail && file.startsWith('invitation-paper')) return {ok:false}
        return {ok:true,text:async()=>'',arrayBuffer:async()=>new Uint8Array([123])}
    })
    const photo = 'data:image/jpeg;base64,/9j/2Q=='
    await assert.rejects(retry.documentFor({...sample,photo}),/素材/)
    fail = false
    for (const template of retry.templates) {
        const html = await retry.documentFor({...sample,templateId:template.id,photo})
        assert.ok(html.includes(photo))
    }
    assert.equal(paths.filter(p=>p.startsWith('invitation-paper')).length,2)
    assert.ok(paths.every(p=>!p.startsWith('images/')))
})
