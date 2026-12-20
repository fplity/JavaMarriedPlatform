// 离线图册与应用共用目录、方案序号和照片，无需启动服务。
module.exports = function gallery(shops, index) {
    const categories = ['婚礼场地', '摄影摄像', '花艺布置', '婚纱礼服', '化妆造型', '婚礼甜品', '婚礼策划', '主持演艺', '婚车租赁', '珠宝首饰', '其他']
    const escape = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
    const number = n => String(n).padStart(2,'0')
    const groups = categories.map(c => shops.filter(m => m.category === c)
        .sort((a,b) => Number(b.image === 'glass-house') - Number(a.image === 'glass-house')))
    if (groups.flat().length !== shops.length) throw new Error('请在方案图册中添加新分类')
    const count = shops.reduce((sum,shop) => sum + shop.plans.length, 0)
    function photo(m,p,i) {
        const key = m.image + '-' + (i+1)
        const file = index[key] ? 'plans/' + key : 'atelier/' + m.image
        const src = '../../JavaMarried_front/images/' + file + '.webp'
        return `<figure>
<a href="${src}" aria-label="放大查看${escape(m.name)}的${escape(p.title)}"><img src="${src}" width="1536" height="1024" loading="${m.image === 'glass-house' ? 'eager' : 'lazy'}" alt="${escape(m.name)} · ${escape(p.title)}"></a>
<figcaption><div><strong>${escape(p.title)}</strong><b>¥${p.price.toLocaleString('zh-CN')}</b></div><p>${escape(p.summary)}</p><span hidden>${escape(p.details)}</span></figcaption>
</figure>`
    }
    function row(m) {
        return `<article id="${m.image}"><header><h3>${escape(m.name)}</h3><span>${escape(m.address)}</span></header>
<div class="photos">${m.plans.map((p,i)=>photo(m,p,i)).join('\n')}</div></article>`
    }
    function section(group,i) {
        return `<section id="category-${i}"><h2><i>${number(i+1)}</i>${categories[i]}<a href="#top">回到顶部 ↑</a></h2>
${group.map(row).join('\n')}</section>`
    }
    return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>方案配图一览 · 禧联云</title>
<style>
*{box-sizing:border-box}
:root{color-scheme:light;--wine:#863e43;--ink:#332923;--muted:#75675d;--line:#ded6cb;--paper:#faf8f4}
body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.6 "Microsoft YaHei",system-ui,sans-serif}
body:has(dialog[open]){overflow:hidden}
main,footer,.mast{width:min(1300px,92%);margin:auto}
h1,h2,h3,p,figure{margin:0}
h1,h2,h3{font-family:"Songti SC","Noto Serif CJK SC",SimSun,serif}
h1{font-size:clamp(30px,4vw,48px);letter-spacing:.06em;line-height:1.25}
.mast{padding:38px 0 10px}
.brand{color:var(--wine);font-size:13px;letter-spacing:.22em;margin-bottom:10px;font-weight:600}
.title,header,h2,figcaption div,.controls,.caption{display:flex;justify-content:space-between;align-items:center;gap:12px}
.title{flex-wrap:wrap;align-items:flex-end}
.title p,.caption p,figcaption p,header span,footer,output{color:var(--muted);font-size:14px}
.title p{margin:8px 0 0}
input,button{font:inherit;color:inherit}
input{background:#fffefa;width:min(330px,100%);padding:11px 16px;border:1px solid #c9b9ab;border-radius:7px}
a{color:var(--wine);text-decoration:none}
a:hover{text-decoration:underline}
a:focus-visible,input:focus-visible,button:focus-visible{outline:3px solid #b45a49;outline-offset:4px}
nav{display:flex;gap:8px 24px;flex-wrap:wrap;border-top:1px solid var(--line);padding:16px 0 5px;margin-top:25px}
nav a{white-space:nowrap;font-size:15px}
output:not(:empty){display:block;padding:12px 0}
section{padding-top:20px;scroll-margin-top:5px}
h2{font-size:25px;border-bottom:1px solid var(--line);padding-bottom:8px;justify-content:flex-start}
h2 i{font:italic 21px Georgia,serif;color:var(--wine)}
h2 a{margin-left:auto;font:13px "Microsoft YaHei",sans-serif;color:var(--muted)}
article{margin:22px 0 35px;break-inside:avoid;scroll-margin-top:12px}
header{justify-content:flex-start;margin-bottom:12px;flex-wrap:wrap;gap:4px 17px}
h3{font-size:21px;line-height:1.5}
.photos{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:clamp(14px,1.65vw,26px)}
figure a{display:block;border-radius:7px;cursor:zoom-in}
figure img{display:block;width:100%;aspect-ratio:3/2;height:auto;object-fit:cover;border-radius:7px;background:#eee8df}
figcaption{padding:10px 1px 0}
figcaption div{flex-wrap:wrap;gap:0 10px}
figcaption strong{font-size:17px}
figcaption b{font-size:15px;font-weight:500;color:var(--wine);font-variant-numeric:tabular-nums}
figcaption p{margin-top:3px}
footer{border-top:1px solid var(--line);padding:24px 0 40px}
dialog{border:0;border-radius:10px;color:inherit;padding:0;background:var(--paper);width:min(1050px,95vw);max-height:95dvh}
dialog::backdrop{background:rgba(22,15,10,.83)}
dialog img{display:block;object-fit:contain;background:#191410;width:100%;max-height:69dvh}
.caption{padding:16px 22px;gap:14px}
.caption h3{font-size:19px}
.caption p{margin-top:4px;max-width:68ch}
button{background:transparent;border:1px solid #cabfb4;border-radius:6px;white-space:nowrap;cursor:pointer;padding:8px 13px}
button:hover{background:#f0e9df}
.controls{gap:7px}
@media(max-width:740px){
.mast{padding-top:22px}.title{gap:15px}input{width:100%}nav{margin-top:18px;gap:9px 18px}
section{padding-top:12px}.photos{grid-template-columns:1fr;gap:22px}article{margin:17px 0 30px}
.caption{align-items:stretch;flex-direction:column;padding:14px}.controls{justify-content:space-between}
dialog img{max-height:56dvh}h2{font-size:22px}figcaption{padding-top:7px}
}
@media print{nav,input,h2 a,.brand,output,dialog{display:none}.photos{grid-template-columns:repeat(3,1fr)}article{break-inside:avoid}body{background:white}}
</style>
</head>
<body id="top">
<div class="mast">
<div class="brand">禧联云　/　婚礼资源库</div>
<div class="title"><div><h1>方案配图一览</h1>
<p>${categories.length} 个分类 · ${shops.length} 家示例商家 · ${count} 套方案　点击照片可看大图和服务明细。</p></div>
<input type="search" aria-label="搜索商家、方案或规格" placeholder="搜索商家、方案或规格"></div>
<nav aria-label="按分类浏览">${categories.map((c,i)=>`<a href="#category-${i}">${c}</a>`).join('')}</nav>
<output aria-live="polite"></output>
</div>
<main>${groups.map(section).join('\n')}</main>
<footer>配图均为 AI 生成的婚礼示意图。示例名称和价格为虚构资料，实际服务请以商家确认的方案为准。</footer>
<dialog aria-labelledby="current"><img alt=""><div class="caption"><div aria-live="polite"><h3 id="current"></h3><p></p></div>
<div class="controls"><button id="prev">上一套</button><button id="next">下一套</button><button id="close" autofocus>关闭</button></div></div></dialog>
<script>
const search = document.querySelector('input')
const sections = [...document.querySelectorAll('section')]
const nav = [...document.querySelectorAll('nav a')]
const output = document.querySelector('output')
function filter() {
    const term = search.value.trim().toLowerCase()
    let count = 0
    sections.forEach((section,i) => {
        let matches = 0
        for (const row of section.querySelectorAll('article')) {
            row.hidden = !row.textContent.toLowerCase().includes(term) && !nav[i].textContent.includes(term)
            if (!row.hidden) matches++
        }
        count += matches
        section.hidden = nav[i].hidden = matches === 0
    })
    output.textContent = !term ? '' : count ? '找到 ' + count + ' 家商家，保留同一商家的全部方案供对照。' : '没有匹配的商家。试试“花房”“长桌”或“对戒”。'
}
search.addEventListener('input',filter)
filter()
const dialog = document.querySelector('dialog')
let current
function show(link) {
    current = link
    const photo = link.querySelector('img')
    const large = dialog.querySelector('img')
    large.alt = photo.alt
    large.src = photo.src
    const caption = link.nextElementSibling
    document.querySelector('#current').textContent = photo.alt + '　' + caption.querySelector('b').textContent
    dialog.querySelector('p').textContent = caption.querySelector('p').textContent + '。' + caption.querySelector('span').textContent
    if (!dialog.open) dialog.showModal()
}
function step(delta) {
    const links = [...current.closest('article').querySelectorAll('figure a')]
    show(links[(links.indexOf(current) + delta + links.length) % links.length])
}
document.querySelector('main').addEventListener('click', event => {
    const link = event.target.closest('figure a')
    if (!link || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !dialog.showModal) return
    event.preventDefault()
    show(link)
})
document.querySelector('#prev').onclick = () => step(-1)
document.querySelector('#next').onclick = () => step(1)
document.querySelector('#close').onclick = () => dialog.close()
dialog.addEventListener('keydown',event => {
    if (event.key === 'ArrowLeft') step(-1)
    if (event.key === 'ArrowRight') step(1)
})
</script>
</body>
</html>
`
}
