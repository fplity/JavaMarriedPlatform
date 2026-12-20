// 只做日期和文本运算，供工作台、日程、账本共用。日期只含年月日，不随所在时区偏移。
function suggestedTasks(start, wedding) {
    const remaining = wedding ? (Date.parse(wedding) - Date.parse(start)) / 86400000 : null
    const after = remaining !== null && remaining <= 0
    const options = after ? [
        ['归还礼服和租借物品',1],
        ['核对各项尾款与押金',2],
        ['向参与婚礼的亲友致谢',3],
        ['确认照片与影片交付时间',7]
    ] : [
        // 依次为无婚期时距今天的天数、通常提前婚期的天数。
        ['商定预算与宾客规模',0,180],
        ['看场地并确认备用方案',3,150],
        ['敲定摄影、跟妆与主持',7,120],
        ['预约试纱与礼服修改',14,75],
        ['寄送请柬并收集回执',21,45],
        ['核对婚宴菜单与宾客座次',28,14],
        ['与各商家确认当天流程',35,7],
        ['备好婚戒、誓词和随身物品',42,1]
    ]
    const offset = days => new Date(Date.parse(start) + days*86400000).toISOString().slice(0,10)
    return options.map(([title,days,lead],i) => {
        if (!after && remaining !== null) {
            // 婚期临近时按剩余天数压缩间隔。首项从今天开始，最后一项最迟在婚礼前一天。
            const advance = Math.max(1,Math.round(lead*Math.min(1,remaining/180)))
            days = i===0 ? 0 : Math.max(0,remaining-advance)
            if (i===1) days=Math.min(7,days)
        }
        return {title, dueDate:offset(days)}
    })
}

// 筹备日程和嘉宾喜帖共用 iCalendar 转义与 UTF-8 字节折行。
function calendarValue(value) {
    return String(value).replace(/\\/g,'\\\\').replace(/\r\n?|\n/g,'\\n').replace(/[,;]/g,'\\$&')
}
function calendarFile(events) {
    const encoder = new TextEncoder()
    function fold(line) {
        let current = '', bytes = 0
        for (const letter of line) {
            const length = encoder.encode(letter).length
            if (bytes+length>75) { current+='\r\n '; bytes=1 }
            current+=letter
            bytes+=length
        }
        return current
    }
    const ics = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Xilian Cloud//Wedding Planner//ZH',
        'CALSCALE:GREGORIAN', ...events, 'END:VCALENDAR']
    return ics.map(fold).join('\r\n')+'\r\n'
}
function calendarStamp(now) {
    return now.toISOString().replace(/[-:]/g,'').replace(/\.\d+Z$/,'Z')
}
// 私人日程只导出全天事件，不包含账号、联系电话、金额和备注。
function calendarText(items,types,now = new Date()) {
    const stamp = calendarStamp(now)
    const ics = []
    for (const item of items) {
        const mark = item.done?'已完成':item.type==='order' ? item.status : types[item.type]
        const day = item.day.replaceAll('-','')
        const uid = item.type+'-'+(item.type==='wedding'?day:item.id)+'@xilian.local'
        ics.push('BEGIN:VEVENT','UID:'+uid,'DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+day,
            'SUMMARY:'+calendarValue('【'+mark+'】'+item.title),'TRANSP:TRANSPARENT','END:VEVENT')
    }
    return calendarFile(ics)
}

function expenseCSV(items) {
    function cell(value) {
        let text = String(value ?? '')
        if (/^\s*[=+@-]/.test(text)) text = "'" + text
        return '"' + text.replaceAll('"','""') + '"'
    }
    const rows = [['支出编号','项目','分类','关联商家','日期','金额（元）','状态','备注'],
        ...items.map(e => [e.id,e.title,e.category,e.merchantName,e.payDate,e.amount,e.status,e.notes])]
    return '\uFEFF'+rows.map(row => row.map(cell).join(',')).join('\r\n')
}
