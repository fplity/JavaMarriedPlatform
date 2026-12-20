const test=require('node:test')
const assert=require('node:assert/strict')
const {rsvp,clock,csv,localDate,anniversary,venueLimit,parseRequest,serviceMonth}=require('../../../../JavaMarried_front/suite-tools.js')

const weather=require('../../../../JavaMarried_front/weather.js')
const {mergeMessages,feedbackState}=require('../../../../JavaMarried_front/suite-tools.js')
test('聊天发送回执与乱序补到的历史去重，同一秒内按消息编号排序',()=>{
    const current=[{id:13,body:'确认'},{id:11,body:'档期'}]
    const updates=[{id:13,body:'确认'},{id:12,body:'下午两点'},{id:10,body:'你好'}]
    assert.deepEqual(mergeMessages(current,updates).map(r=>r.id),[13,12,11,10])
    assert.deepEqual(mergeMessages(updates,current),mergeMessages(current,updates))
    assert.equal(current.length,2)
    assert.deepEqual(mergeMessages([],[]),[])
})
test('管理员只提醒待回复的建议，提交人只提醒尚未查看的回复',()=>{
    const open={replySeen:false},done={repliedAt:'2026-12-17 10:00:00',replySeen:0}
    assert.equal(feedbackState(open,true).action,'回复建议')
    assert.equal(feedbackState(open,true).attention,true)
    assert.equal(feedbackState(open,false).attention,false)
    assert.equal(feedbackState(done,true).attention,false)
    assert.equal(feedbackState(done,false).unread,true)
    for(const replySeen of [true,1])assert.equal(feedbackState({...done,replySeen},false).attention,false)
})
test('婚期预报只在可查询日期开启，缺测值不会伪装成零降水',()=>{
    assert.equal(weather.canSearch('2027-01-01','2026-12-17'),'')
    assert.match(weather.canSearch('2027-01-02','2026-12-17'),/12-18/)
    assert.match(weather.canSearch('2026-12-16','2026-12-17'),/已过/)
    const data={time:['2026-12-17'],weather_code:[61],precipitation_probability_max:[null],
        temperature_2m_min:[0],temperature_2m_max:[8.4],wind_gusts_10m_max:[40]}
    const result=weather.summary(data,'2026-12-17')
    assert.match(result.text,/有雨.*0 至 8.4/)
    assert.doesNotMatch(result.text,/降水概率/)
    assert.match(result.tip,/室内备选.*背景架/)
    assert.throws(()=>weather.summary(data,'2026-12-18'),/暂时没有预报/)
    assert.throws(()=>weather.summary({time:['2026-12-17']},'2026-12-17'),/不完整/)
})
test('按整户回执统计，儿童、签到、已入座均为出席人数的子集',()=>{
    const rows=[
        {invited:3,total:4,attendance:'参加',children:1,hotel:2,shuttle:3,tableId:8,arrived:true},
        {invited:2,total:1,attendance:'参加',children:0,hotel:0,shuttle:1,arrived:false},
        {invited:5,attendance:'待回复'},
        {invited:3,attendance:'无法参加',total:1,arrived:true}
    ]
    assert.deepEqual(rsvp(rows,[{seats:6},{seats:8}]),{invited:13,attending:2,declined:1,waiting:1,people:5,
        waitingPeople:5,declinedPeople:3,children:1,hotel:2,shuttle:4,arrived:4,seated:4,capacity:14,unseated:1})
    assert.equal(rsvp([]).unseated,0)
})
test('导出带 BOM 和换行，对引号、公式和全角前缀作保护',()=>{
    assert.equal(csv([['李"姨','  =1+2','＠名单','A\nB',0,null]]),'\uFEFF"李""姨","\'  =1+2","\'＠名单","A\nB","0",""\r\n')
})
test('跨年和闰日按公历处理，周年纪念当日仍显示今天',()=>{
    assert.equal(localDate('2026-12-31',1),'2027-01-01')
    assert.equal(clock(368),'06:08')
    assert.equal(anniversary('2024-02-29','2026-02-28'),'2026-02-28')
    assert.equal(anniversary('2024-02-29','2027-03-01'),'2028-02-29')
    assert.equal(anniversary('2028-09-01','2026-12-16'),'2028-09-01')
})
test('只有给出每桌人数时才从桌数推算人数',()=>{
    assert.equal(venueLimit('16 桌，每桌 10 人'),160)
    assert.equal(venueLimit('10 桌，可加桌'),0)
    assert.equal(venueLimit('每桌 10 位'),0)
    assert.equal(venueLimit('按每桌 8 人，总共 48 位'),48)
    assert.equal(venueLimit('可服务 120 位宾客'),120)
    assert.equal(venueLimit(''),0)
})
test('提取数字预算、中文量级、跨年日期，排除不存在的日子',()=>{
    for(const text of ['帮我写出一整套20万的方案','20W 的方案','给我一套二十万元的婚礼方案','一套200,000元的方案']){
        assert.equal(parseRequest(text,'2026-12-17').budget,200000,text)
    }
    for(const text of ['婚车5000元的方案','摄影预算一万','预留两万的方案']){
        assert.equal(parseRequest(text,'2026-12-17').budget,undefined,text)
    }
    assert.deepEqual(parseRequest('明年5月8日，32人，预算3.5万，茶园午宴','2026-12-16'),
        {day:'2027-05-08',people:32,budget:35000,style:'户外'})
    assert.deepEqual(parseRequest('2026年2月29日，60位，预算三万，晚宴','2026-01-01'),
        {people:60,budget:30000,style:'晚宴'})
})
test('按服务分隔容量和已预留名额，周一开头，未设置按 1 单',()=>{
    const c=[{merchantId:1,servedOn:'2028-02-02',capacity:0},{merchantId:1,servedOn:'2028-02-03',capacity:3},
        {merchantId:2,servedOn:'2028-02-02',capacity:9}]
    const b=[{merchantId:1,eventDate:'2028-02-03',taken:2},{merchantId:1,eventDate:'2028-02-04',taken:1},
        {merchantId:2,eventDate:'2028-02-03',taken:8}]
    const month=serviceMonth('2028-02','1',c,b,'2028-02-02')
    assert.equal(month.offset,1)
    assert.equal(month.days.length,29)
    assert.equal(month.days[0].past,true)
    assert.deepEqual(month.days[1],{day:'2028-02-02',capacity:0,taken:0,remaining:0,past:false})
    assert.equal(month.days[2].remaining,1)
    assert.equal(month.days[3].remaining,0)
    assert.equal(month.days.at(-1).capacity,1)
    assert.throws(()=>serviceMonth('2028-13',1,[],[],'2028-02-02'),RangeError)
})
