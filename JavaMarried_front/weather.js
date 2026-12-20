// 天气只在用户主动选择城市后查询。三方请求不经工作台的 Axios 实例，不携带会话或页面地址。
const WeddingWeather=(()=>{
    const dateTools=typeof module!=='undefined' && module.exports?require('./suite-tools.js'):SuiteTools
    const attribution='<a class="link" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">天气数据来自 Open-Meteo</a>'
    function label(code) {
        if(code===0)return '晴'
        if([1,2,3].includes(code))return ['','大部晴朗','多云','阴'][code]
        if([45,48].includes(code))return '有雾'
        if([51,53,55,56,57].includes(code))return '有毛毛雨'
        if([61,63,65,66,67,80,81,82].includes(code))return '有雨'
        if([71,73,75,77,85,86].includes(code))return '有雪'
        if([95,96,99].includes(code))return '有雷暴'
        return ''
    }
    function summary(daily,day) {
        const i=daily?.time?.indexOf(day)??-1
        if(i<0)throw new Error('该日期暂时没有预报数据，请稍后再试。')
        const read=key=>Number.isFinite(daily[key]?.[i])?daily[key][i]:null
        const lo=read('temperature_2m_min'),hi=read('temperature_2m_max')
        const rain=read('precipitation_probability_max'),wind=read('wind_gusts_10m_max')
        const code=read('weather_code')
        const items=[label(code),lo!=null && hi!=null?lo+' 至 '+hi+' °C':'',
            rain!=null?'最高降水概率 '+rain+'%':'',wind!=null?'最大阵风 '+wind+' km/h':''].filter(Boolean)
        if(!items.length)throw new Error('预报资料不完整，请稍后重试。')
        const hints=[]
        if(rain>=40||code>=51)hints.push('和场地方确认室内备选、雨棚及接驳点')
        if(wind>=35)hints.push('请布置团队复核户外花门和背景架')
        if(hi>=30)hints.push('安排遮阳、饮水和甜品冷藏')
        if(lo!=null && lo<=8)hints.push('准备披肩与室内等候区')
        return {text:items.join('　·　'),tip:hints.length?hints.join('，')+'。':'请在临近开场时复核当地预报与现场安排。'}
    }
    function canSearch(day,now) {
        if(!day)return '在共同备婚的婚礼资料中设置婚期后，可以查询当天的城市预报。'
        if(day<now)return '婚礼日期已过，保留现场流程和执行记录。'
        if(day>dateTools.localDate(now,15))return '婚期尚未进入预报范围，'+dateTools.localDate(day,-15)+' 起可查询。可以先安排室内备选。'
        return ''
    }
    function panel(room) {
        const day=room.ceremonyDay,reason=canSearch(day,today())
        return `<section class="panel suite-box wedding-weather" data-weather>
            <div class="suite-head"><h2>婚期天气${day?' <small>'+esc(day)+'</small>':''}</h2>
            ${!day?Suite.link('together','设置婚期'):''}</div>
            ${reason?'':`<form class="suite-filter" id="weather-search">
            <label class="field">城市名<input name="city" placeholder="如 杭州" required autocomplete="off" maxlength="24"></label>
            <button class="btn" type="submit">查找城市</button></form>`}
            <div class="weather-result" role="status">${esc(reason)}</div>
            <p class="muted small">${reason?'':'查询将向 Open-Meteo 发送所填城市名、所选城市的中心坐标与婚期。请勿输入详细地址。'}${attribution}</p>
            </section>`
    }
    async function query(url,params,controller) {
        const timeout=setTimeout(()=>controller.abort(),9500)
        try {
            const res=await fetch(url+'?'+new URLSearchParams(params),{
                signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'
            })
            if(!res.ok)throw new Error()
            return await res.json()
        } catch {throw new Error('暂时无法连接天气服务，请稍后重试。婚礼流程可照常编辑。')}
        finally {clearTimeout(timeout)}
    }
    function bind(room,active) {
        const form=$('#weather-search')
        if(!form)return
        const day=room.ceremonyDay,field=form.elements.city,box=form.nextElementSibling
        let request=null
        const cancel=()=>{request?.abort();request=null;box.replaceChildren()}
        const run=async (message,fn)=>{
            cancel()
            request=new AbortController()
            const mine=request
            const valid=()=>active()&&form.isConnected&&mine===request
            box.textContent=message
            try {await fn(mine,valid)}
            catch(e){if(valid())box.textContent=e.message}
        }
        field.oninput=cancel
        const forecast=(city,name)=>run('正在核对婚期天气…',async (controller,valid)=>{
            const result=await query('https://api.open-meteo.com/v1/forecast',{
                latitude:city.latitude,longitude:city.longitude,timezone:'auto',start_date:day,end_date:day,
                daily:'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_gusts_10m_max'
            },controller)
            if(!valid())return
            const {text,tip}=summary(result.daily,day)
            box.innerHTML=`<strong>${esc(name)}</strong><p>${esc(text)}</p><p>${esc(tip)}</p>`
        })
        form.onsubmit=e=>{
            e.preventDefault()
            const name=field.value.trim().replace(/市$/,'')
            if(!/^[\p{L}][\p{L} ·'-]{1,23}$/u.test(name)||/[路街巷号栋室楼]/.test(name)){
                cancel();box.textContent='请只填写城市名，例如杭州。';return
            }
            run('正在查找城市…',async(controller,valid)=>{
                const data=await query('https://geocoding-api.open-meteo.com/v1/search',{name,count:6,language:'zh',format:'json'},controller)
                if(!valid())return
                const cities=(data.results||[]).filter(c=>c.name&&Number.isFinite(c.latitude)&&Number.isFinite(c.longitude))
                if(!cities.length){box.textContent='没有找到该城市，请尝试地级市名称或拼音。';return}
                box.innerHTML='<p>请选择举办城市</p><div class="suite-chips"></div>'
                for(const c of cities){
                    const button=document.createElement('button')
                    button.type='button';button.className='btn'
                    button.textContent=[...new Set([c.name,c.admin1,c.country].filter(Boolean))].join(' · ')
                    button.onclick=()=>forecast(c,button.textContent)
                    box.lastElementChild.append(button)
                }
            })
        }
    }
    return {summary,canSearch,panel,bind}
})()
if(typeof module!=='undefined' && module.exports)module.exports=WeddingWeather
