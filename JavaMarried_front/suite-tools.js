// 页面和离线单测共用的纯计算。金额汇总在原项目中按分计算，人数按户去重。
const SuiteTools = (() => {
    function rsvp(guests, tables = []) {
        const result = {invited:0,attending:0,declined:0,waiting:0,people:0,waitingPeople:0,declinedPeople:0,
            children:0,hotel:0,shuttle:0,arrived:0,seated:0,capacity:0,unseated:0}
        for (const g of guests) {
            result.invited += g.invited
            if (g.attendance === '无法参加') {result.declined++;result.declinedPeople+=g.invited;continue}
            if (g.attendance !== '参加') {result.waiting++;result.waitingPeople+=g.invited;continue}
            result.attending++
            result.people += g.total
            for (const key of ['children','hotel','shuttle']) result[key]+=g[key]
            if (g.arrived) result.arrived+=g.total
            if (g.tableId) result.seated+=g.total
        }
        result.capacity=tables.reduce((sum,t)=>sum+t.seats,0)
        result.unseated=result.people-result.seated
        return result
    }
    function clock(minutes) {
        return [Math.floor(minutes/60),minutes%60].map(n=>String(n).padStart(2,'0')).join(':')
    }
    function csv(rows) {
        const cell=value=>{
            let text=String(value??'')
            if (/^[\s\u0000-\u001f]*[=+\-@＝＋－＠]/u.test(text)) text="'"+text
            return '"'+text.replaceAll('"','""')+'"'
        }
        return '\uFEFF'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n'
    }
    function localDate(day,offset) {
        const date=new Date(day+'T00:00:00Z')
        date.setUTCDate(date.getUTCDate()+offset)
        return date.toISOString().slice(0,10)
    }
    function anniversary(day,now) {
        if (!day) return ''
        let year=Math.max(Number(day.slice(0,4)),Number(now.slice(0,4)))
        const at=y=>{
            const candidate=String(y)+day.slice(4)
            return localDate(candidate,0)===candidate?candidate:String(y)+'-02-28'
        }
        return at(year)<now?at(year+1):at(year)
    }
    // 以周一为每周第一天，所有日期运算使用 UTC，避免时区或夏令时导致月初错列。
    function serviceMonth(month,service,calendar,reservations,now) {
        if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) throw new RangeError('月份无效')
        const start=month+'-01'
        const first=new Date(start+'T00:00:00Z')
        const count=new Date(Date.UTC(first.getUTCFullYear(),first.getUTCMonth()+1,0)).getUTCDate()
        const slots=new Map(calendar.filter(x=>String(x.merchantId)===String(service)).map(x=>[x.servedOn,x.capacity]))
        const demand=new Map(reservations.filter(x=>String(x.merchantId)===String(service)).map(x=>[x.eventDate,x.taken]))
        return {offset:(first.getUTCDay()+6)%7,days:Array.from({length:count},(_,i)=>{
            const day=localDate(start,i)
            const capacity=slots.get(day)??1,taken=demand.get(day)??0
            return {day,capacity,taken,remaining:Math.max(0,capacity-taken),past:day<now}
        })}
    }
    function venueLimit(summary='') {
        const tables=summary.match(/(\d{1,3})\s*桌/)
        const seats=summary.match(/每桌\s*(\d{1,2})\s*(?:席|人|位)/)
        if (tables && seats) return Number(tables[1])*Number(seats[1])
        const other=summary.replace(/每桌\s*\d{1,2}\s*(?:席|人|位)/g,' ')
        return Number(other.match(/(\d{1,4})\s*(?:人|位|席)/)?.[1]||0)
    }
    function parseRequest(prompt,now) {
        const out={}
        const people=prompt.match(/(\d{1,4})\s*(?:位|人|名)/)
        if (people) out.people=Number(people[1])
        const text=prompt.normalize('NFKC').replace(/\s+/g,'').replace(/(?<=\d),(?=\d{3}(?!\d))/g,'')
        const digits='零一二三四五六七八九'
        const numeric=text.replace(/([一二三四五六七八九两]?)十([一二三四五六七八九]?)(?=[万千])/g,
            (_,a,b)=>String((a?digits.indexOf(a.replace('两','二')):1)*10+(b?digits.indexOf(b):0)))
        const single=/(?:摄影|摄像|礼服|婚车|花艺|场地|单项|每桌|预留|定金|押金|再省)(?:的|一套)?$/
        const budget=[...numeric.matchAll(/(?:预算|总价|控制在|不超过|最多|[¥￥])(?:为|约|是|在|改为|改成)?(\d+(?:\.\d{1,2})?|[一二三四五六七八九十两])(万|千|w)?/gi),
            ...numeric.matchAll(/(?<![\d.])(\d+(?:\.\d{1,2})?|[一二三四五六七八九十两])(万|千|w)?(?:元|块钱|块)?(?:左右|以内)?的?(?:婚礼|婚庆)?(?:策划)?(?:方案|预算)/gi)]
            .find(m=>!single.test(numeric.slice(0,m.index)))
        if (budget) {
            const n=Number(budget[1])||(digits+'十').indexOf(budget[1].replace('两','二'))
            if (n>0) out.budget=Math.round(n*(/万|w/i.test(budget[2])?10000:budget[2]==='千'?1000:1)*100)/100
        }
        const date=prompt.match(/(?:(20\d{2})[年/-]|(明年|今年))?(\d{1,2})[月/-](\d{1,2})(?:日|号)?/)
        if (date) {
            const year=Number(date[1])||Number(now.slice(0,4))+(date[2]==='明年'?1:0)
            const iso=year+'-'+date[3].padStart(2,'0')+'-'+date[4].padStart(2,'0')
            if (Number.isFinite(Date.parse(iso)) && localDate(iso,0)===iso) out.day=iso
        }
        if (/户外|草坪|茶园|花园/.test(prompt)) out.style='户外'
        else if (/晚宴|晚餐/.test(prompt)) out.style='晚宴'
        else if (/午宴|午餐/.test(prompt)) out.style='午宴'
        return out
    }
    // 增量、历史页、刚发送的回执可能交叠。消息编号由数据库分配，时间戳可能相同。
    function mergeMessages(rows,updates) {
        const byId=new Map(rows.map(row=>[row.id,row]))
        for(const row of updates)byId.set(row.id,row)
        return [...byId.values()].sort((a,b)=>b.id-a.id)
    }
    function feedbackState(row,admin) {
        const answered=!!row.repliedAt
        const unread=answered&&!admin&&!(row.replySeen===true||row.replySeen===1)
        const respond=admin&&!answered
        return {unread,attention:unread||respond,
            text:unread?'新回复':answered?'已回复':'待回复',
            action:respond?'回复建议':answered?'查看回复':'查看详情'}
    }
    return {rsvp,clock,csv,localDate,anniversary,venueLimit,parseRequest,serviceMonth,mergeMessages,feedbackState}
})()
if (typeof module!=='undefined' && module.exports) module.exports=SuiteTools
