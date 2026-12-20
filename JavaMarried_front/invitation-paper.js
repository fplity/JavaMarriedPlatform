// 模板画面只接收公开字段。编辑预览和单文件导出使用同一个渲染器。
const InvitationPaper = (() => {
    const templates = [
        {id:'lake', name:'湖畔誓言', style:'暖调光影', image:'vows', color:'#655038',
            message:'人生中最美好的一天，\n想和最亲爱的你一起度过。\n诚邀你来，见证我们的婚礼。'},
        {id:'joy', name:'朱砂双喜', style:'中式红金', image:'water-court', color:'#98242b',
            message:'两姓结好，喜宴已备。\n谨邀亲友，共贺新禧。\n敬备喜酒，恭候光临。'},
        {id:'garden', name:'花园来信', style:'清新法式', image:'meadow', color:'#48634c',
            message:'花开的时候，我们要结婚了。\n想把这一天的欢喜，\n也留一份给你。'},
        {id:'ridge', name:'山海之约', style:'蓝调画报', image:'ridge', color:'#244856',
            message:'从相遇到相守，一路有你。\n这一次，想邀请你到场，\n陪我们一起开启新的旅程。'}
    ]
    function design(id) {
        const theme = templates.find(t => t.id === id)
        if (!theme) throw new Error('请选择可用的喜帖模板')
        return theme
    }
    const text = value => String(value ?? '').trim()
    const esc = escapeHTML
    function photoOf(item) {
        const theme = design(item.templateId)
        if (!item.photo) return 'images/atelier/' + theme.image + '.webp'
        if (!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(item.photo))
            throw new Error('封面照片无法读取，请重新选择')
        return item.photo
    }
    function dateOf(value) {
        if (!/^[1-9]\d{3}-\d\d-\d\d$/.test(value)) return null
        const date = new Date(value + 'T00:00:00Z')
        if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== value) return null
        const [year,month,day] = value.split('-')
        return {year,month,day,week:'星期'+'日一二三四五六'[date.getUTCDay()]}
    }
    function title(item) {
        return text(item.partnerOne) + ' & ' + text(item.partnerTwo)
    }
    function filename(item) {
        const names = title(item).replace(/[<>:"/\\|?*\u0000-\u001f\u202a-\u202e\u2066-\u2069]/g,'').replace(/\s+/g,' ')
        return '婚礼喜帖-' + Array.from(names).slice(0,54).join('') + '-' + item.weddingDate + '.html'
    }
    // 嘉宾收到的日历只包含请柬上已有的姓名、日期、时间和地点，用当地钟表时间。
    function calendar(item, now = new Date()) {
        const day = item.weddingDate.replaceAll('-','')
        const start = item.startTime ? 'DTSTART:' + day + 'T' + item.startTime.replace(':','') + '00'
            : 'DTSTART;VALUE=DATE:' + day
        let key = 0
        for (const letter of title(item)) key = (Math.imul(31,key) + letter.codePointAt(0)) >>> 0
        return calendarFile(['BEGIN:VEVENT', 'UID:invitation-' + day + '-' + key + '@xilian.local',
            'DTSTAMP:' + calendarStamp(now), start, 'SUMMARY:' + calendarValue(title(item) + ' 的婚礼'),
            'LOCATION:' + calendarValue([text(item.venue),text(item.address)].filter(Boolean).join(' · ')),
            'END:VEVENT'])
    }
    const flourish = `<svg class="iv-flourish" viewBox="0 0 132 26" aria-hidden="true" fill="none" stroke="currentColor">
        <path d="M0 13h35m62 0h35M66 13C49-3 39 1 41 8c2 7 17 6 18 5-2-3-15-1-13 5 2 6 13 4 20-5 17-16 27-12 25-5-2 7-17 6-18 5 2-3 15-1 13 5-2 6-13 4-20-5Z"/>
        <path fill="currentColor" stroke="none" d="M66 1q0 10 6 12-6 2-6 12 0-10-6-12 6-2 6-12Z"/></svg>`
    const doubleJoy = `<svg class="iv-joy-mark" viewBox="0 0 90 74" aria-label="囍" role="img" fill="none" stroke="currentColor" stroke-width="4.6">
        <path d="M1 8h88M23 0v15M67 0v15M6 16h33m12 0h33M9 24h28v10H9zM53 24h28v10H53zM13 35l4 10m16-10-4 10m28-10 4 10m16-10-4 10M0 45h90M7 54h32v15H7zM51 54h32v15H51z"/>
    </svg>`
    const sprig = `<svg class="iv-sprig" viewBox="0 0 91 158" aria-hidden="true" stroke="currentColor" stroke-width="1.1" fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M83 154Q27 131 28 54q0-16 8-36M38 105Q32 74 62 46M45 120Q26 113 14 87M29 76Q12 62 12 41M57 133q-9-17 6-39"/>
        <path d="M34 24Q28 11 47 2q-1 14-13 22ZM29 48Q5 29 16 13q14 14 13 35Zm0 9q2-26 22-30-1 14-22 30ZM14 50Q1 48 3 28q12 8 11 22Zm38 8q4-24 20-25 0 14-20 25ZM40 78Q35 60 46 47q5 13-6 31Zm1 0q10-18 31-17-6 14-31 17Zm-5 24q17-21 33-16-13 14-33 16Zm-9 5Q4 104 6 79q16 5 21 28Zm26 27q-24-2-36-17 23 0 36 17Zm1-17q8-21 29-20-10 17-29 20Zm2 12q12-14 28-10-10 11-28 10Z" fill="currentColor" fill-opacity=".17"/>
        <circle cx="77" cy="72" r="3"/><circle cx="70" cy="79" r="2.5"/><circle cx="81" cy="81" r="3.5"/>
    </svg>`
    function cover(item, photo) {
        const a = text(item.partnerOne) || '新人一', b = text(item.partnerTwo) || '新人二'
        const length = Math.max(...[a,b].map(name => Array.from(name).reduce((n,c)=>n + (c.charCodeAt(0)<128 ? .6 : 1),0)))
        const size = length > 9 ? ' iv-stacked' : length > 4 ? ' iv-smaller' : ''
        const names = `<div class="iv-names${size}"><bdi>${esc(a)}</bdi><i>&amp;</i><bdi>${esc(b)}</bdi></div>`
        const date = dateOf(item.weddingDate)
        const line = `<div class="iv-date">${date ? [date.year,date.month,date.day].join(' . ') : '婚礼日期'}</div>`
        // object-fit:cover 仅在一个方向裁切，单个百分比即可调整横图或竖图。
        const position = Math.min(100,Math.max(0,Number(item.photoPosition ?? 50))) || 0
        const crop = item.photo ? ` style="object-position:${position}% ${position}%"` : ''
        const picture = `<div class="iv-picture"><img alt="" src="${esc(photo)}"${crop}></div>`
        const label = '<div class="iv-label">婚礼邀请函</div>'
        let face
        switch (item.templateId) {
            case 'lake':
                face = `${picture}<div class="iv-script" lang="en">Our Wedding</div>
                    <div class="iv-lake-title">${label}${names}${line}</div>`
                break
            case 'joy':
                face = `<div class="iv-corners"></div>${doubleJoy}
                    <div class="iv-moon"><span>良辰</span>${picture}<span>吉日</span></div>
                    ${names}${line}<div class="iv-label">敬邀莅临</div>`
                break
            case 'garden':
                face = `<div class="iv-script" lang="en">Save the Date</div>
                    <div class="iv-arch">${sprig}${picture}${sprig}</div>${names}${line}${flourish}`
                break
            case 'ridge':
                face = `<div class="iv-mast" lang="en">THE WEDDING<span>${date?.year || 'LOVE'}</span></div>
                    <div class="iv-ridge-day">${date ? date.month + '<i>/</i>' + date.day : 'I Do'}</div>
                    ${picture}<div class="iv-ridge-caption">${label}${names}</div>`
                break
        }
        return `<div class="iv-cover">${face}</div>`
    }
    function details(item, theme) {
        const date = dateOf(item.weddingDate)
        const time = item.startTime && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(item.startTime) ? item.startTime : ''
        const day = date ? `${date.year} 年 ${Number(date.month)} 月 ${Number(date.day)} 日` : '婚礼日期'
        const complete = date && text(item.partnerOne) && text(item.partnerTwo) && text(item.venue)
        const event = complete ? 'data:text/calendar;charset=utf-8,'+encodeURIComponent(calendar({...item,startTime:time})) : ''
        return `<div class="iv-details">
            ${theme.id === 'joy' ? doubleJoy : theme.id === 'garden' ? '' : flourish}
            <p class="iv-note">${esc(text(item.message) || theme.message)}</p>
            <div class="iv-rule"></div>
            <div class="iv-kicker">婚礼时间</div>
            <div class="iv-when">${day}</div>
            ${date ? `<div class="iv-week">${date.week}${time ? '　'+time : ''}</div>` : ''}
            <div class="iv-kicker">婚礼地点</div>
            <div class="iv-where">${esc(text(item.venue) || '婚礼地点')}</div>
            ${text(item.address) ? `<p class="iv-address">${esc(text(item.address))}</p>` : ''}
            ${event ? `<a class="iv-calendar" href="${esc(event)}" download="婚礼-${item.weddingDate}.ics">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 10h18m-9 3v5m-2.5-2.5h5"/></svg>保存到日历</a>` : ''}
            <div class="iv-sign" lang="en">With love</div>
        </div>`
    }
    function render(item, coverOnly = false, photo = photoOf(item)) {
        const theme = design(item.templateId)
        const face = cover(item,photo)
        const body = coverOnly ? face : `<div class="iv-sheet">
            <div class="iv-page">${face}</div><div class="iv-page">${details(item,theme)}</div>
        </div>`
        return `<div class="iv-paper iv-${theme.id}">${body}</div>`
    }

    // 只读取项目内置的样式、图片与字体。下载包中不放会话、编辑器、接口路径或远程脚本。
    const resources = new Map()
    async function resource(path, mime) {
        if (!resources.has(path)) {
            const load = fetch(path).then(async response => {
                if (!response.ok) throw new Error('素材读取失败')
                if (!mime) return response.text()
                const bytes = new Uint8Array(await response.arrayBuffer())
                let binary = ''
                for (let i=0; i<bytes.length; i+=8192)
                    binary += String.fromCharCode(...bytes.subarray(i,i+8192))
                return 'data:' + mime + ';base64,' + btoa(binary)
            }).catch(() => {
                resources.delete(path)
                throw new Error('喜帖素材未能加载，请检查连接后重试')
            })
            resources.set(path, load)
        }
        return resources.get(path)
    }
    async function font(family, file, license, weight) {
        const [uri, notice] = await Promise.all([
            resource('assets/'+file+'.woff2','font/woff2'), resource('assets/'+license+'-LICENSE.txt')
        ])
        return {css:`@font-face{font-family:${family};src:url("${uri}") format("woff2");font-weight:${weight};font-display:swap}`,notice}
    }
    async function documentFor(item) {
        if (!dateOf(item.weddingDate) || !text(item.partnerOne) || !text(item.partnerTwo) || !text(item.venue))
            throw new Error('请先填好两位新人的姓名、日期和地点')
        const src = photoOf(item)
        const [photo, css, ...fonts] = await Promise.all([
            item.photo ? src : resource(src,'image/webp'), resource('invitation-paper.css?v=letter1'),
            font('WeddingSong','wedding-song','noto-serif-sc','200 900'),
            font('Bodoni','bodoni-moda','bodoni-moda','400 900'),
            font('Pinyon','pinyon','pinyon','400')
        ])
        return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<title>${esc(title(item))} 的婚礼邀请函</title>
<style>${fonts.map(f=>f.css).join('\n')}
body{margin:0;background:#edeae4}
main{max-width:560px;margin:auto;box-shadow:0 0 56px #38271620}
@media screen and (min-width:900px){
body{min-height:100vh;box-sizing:border-box;display:grid;align-items:center;padding:4vh 0;background:radial-gradient(ellipse at 50% 20%,#fbfaf5,#e5ded5)}
main{width:min(92vw,clamp(740px,103vh,1080px));max-width:none;box-shadow:0 28px 68px #372c201e,0 4px 12px #3827160d}}
${css}</style></head>
<body><main aria-label="婚礼邀请函">${render(item,false,photo)}</main>
<template id="font-licenses">${fonts.map(f=>esc(f.notice)).join('\n')}</template></body></html>`
    }
    return {templates, design, photoOf, dateOf, title, filename, calendar, render, documentFor}
})()
