// 在增加方案配图后运行 node scripts/index-plan-images.cjs。打包后的前端可独立部署。
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const front = path.resolve(__dirname, '../../JavaMarried_front')
const photos = path.join(front, 'images/plans')
const catalog = require('../src/main/resources/catalog.json')
const merchants = new Map([...catalog.original, ...catalog.additions].map(m => [m.image, m]))
const index = {}
for (const name of fs.readdirSync(photos).filter(n => n.endsWith('.webp')).sort()) {
    const match = /^([a-z][a-z0-9-]*)-([123])\.webp$/.exec(name)
    const shop = match && merchants.get(match[1])
    const offer = shop && shop.plans[Number(match[2]) - 1]
    if (!offer) throw new Error('没有对应的内置方案 ' + name)
    const data = fs.readFileSync(path.join(photos, name))
    if (data.toString('ascii', 0, 4) !== 'RIFF' || data.toString('ascii', 8, 12) !== 'WEBP'
        || data.readUInt32LE(4) + 8 !== data.length) throw new Error('文件未写完整 ' + name)
    const version = crypto.createHash('sha256').update(data).digest('hex').slice(0, 10)
    index[name.slice(0, -5)] = [offer.title, version]
}
// 部分报价接口不返回 sample，需要同时核对商家、分类、方案编号和标题。
const identities = Object.fromEntries([...merchants].map(([image, m]) => [image, [m.name, m.category]]))
const output = '// 由 JavaMarried/scripts/index-plan-images.cjs 按实际文件生成。\n'
    + 'const samplePlanShops = Object.freeze(' + JSON.stringify(identities, null, 2) + ')\n'
    + 'const samplePlanImages = Object.freeze(' + JSON.stringify(index, null, 2) + ')\n'
const target = path.join(front, 'plan-images.js')
if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== output) fs.writeFileSync(target, output)
const main = path.join(front, 'main.html')
const html = fs.readFileSync(main, 'utf8')
const version = crypto.createHash('sha256').update(output).digest('hex').slice(0, 10)
const linked = html.replace(/plan-images\.js\?v=[a-zA-Z0-9-]+/, 'plan-images.js?v=' + version)
if (html !== linked) fs.writeFileSync(main, linked)
const gallery = require('./plan-gallery.cjs')([...merchants.values()], index)
const book = path.resolve(__dirname, '../docs/方案配图一览.html')
if (!fs.existsSync(book) || fs.readFileSync(book, 'utf8') !== gallery) fs.writeFileSync(book, gallery)
console.log('已登记 ' + Object.keys(index).length + ' 张内置方案配图')
