// 控制上传图片尺寸，保留宽高比；服务端仍会独立校验。
async function readImage(file) {
    const invalid = '请选择 10 MB 以内的 JPG、PNG 或 WebP 图片'
    if (file.size > 10*1024*1024) throw new Error(invalid)
    // 部分系统选择 WebP 时 file.type 为空。检查实际文件头，再由浏览器完整解码。
    const header = String.fromCharCode(...new Uint8Array(await file.slice(0,12).arrayBuffer()))
    const webp = header.startsWith('RIFF') && header.endsWith('WEBP') && header.length === 12
    if (!webp && !header.startsWith('\xff\xd8\xff') && !header.startsWith('\x89PNG\r\n\x1a\n'))
        throw new Error(invalid)
    const bitmap = await createImageBitmap(file)
    const canvas = document.createElement('canvas')
    const scale = Math.min(1,1200/Math.max(bitmap.width,bitmap.height))
    canvas.width = Math.max(1,Math.round(bitmap.width*scale))
    canvas.height = Math.max(1,Math.round(bitmap.height*scale))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#fff'
    ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.drawImage(bitmap,0,0,canvas.width,canvas.height)
    bitmap.close()
    for (const quality of [0.86,0.74,0.6,0.46]) {
        const value = canvas.toDataURL('image/jpeg',quality)
        if (value.length <= 700000) return value
    }
    throw new Error('图片过大，请换一张图片重试')
}
