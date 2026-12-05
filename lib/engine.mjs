// 学习通：只点，不播；按时长切节。
// 进一节先读视频时长，等够「时长 + 8 秒」再用真实鼠标点下一节。
// 脚本不碰 video（不 play、不 seek），只在时间到的时候点目录项。
// 用法：node 脚本/学习通-按时长切.mjs [最多跑多少分钟，默认 300]
const 最多分 = Number(process.argv[2] || 300)
const 静音 = (process.env.CHAOXING_MUTE || 'browser') !== 'off'
const BASE = 'http://127.0.0.1:' + (process.env.CHAOXING_PORT || 9222)

async function 连() {
  const 列 = await (await fetch(BASE + '/json/list')).json()
  const 页们 = 列.filter((t) => t.type === 'page' && /studentstudy/.test(t.url || ''))
  if (!页们.length) throw new Error('没有学习通页面')
  const 页 = 页们[0]
  const ws = new WebSocket(页.webSocketDebuggerUrl)
  let id = 0
  const 待 = new Map()
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id && 待.has(m.id)) { 待.get(m.id)(m); 待.delete(m.id) } }
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej })
  const 发 = (m, p = {}) => new Promise((res) => { const i = ++id; 待.set(i, res); ws.send(JSON.stringify({ id: i, method: m, params: p })) })
  await 发('Runtime.enable')
  return { ws, 发 }
}

const 查表达式 = `(function(){
  function 找视频(){
    function walk(win){
      try { const v = win.document.querySelector('video'); if (v) return v; } catch(e){}
      try {
        for (const f of win.document.querySelectorAll('iframe')) {
          try { if (f.contentWindow) { const r = walk(f.contentWindow); if (r) return r; } } catch(e){}
        }
      } catch(e){}
      return null;
    }
    return walk(window);
  }
  const v=找视频();
  if (v && ${静音}) { try { v.muted = true; v.volume = 0; } catch(e){} }
  let 坐标=null;
  if(v){ try{
    const f1=[...document.querySelectorAll('iframe')].find(x=>(x.src||'').includes('knowledge/cards'));
    const r1=f1.getBoundingClientRect();
    const f2=[...f1.contentDocument.querySelectorAll('iframe')][0];
    const r2=f2.getBoundingClientRect();
    const rv=v.getBoundingClientRect();
    坐标={x:Math.round(r1.x+r2.x+rv.x+rv.width/2), y:Math.round(r1.y+r2.y+rv.y+rv.height/2)};
  }catch(e){} }
  const 条=[...document.querySelectorAll('span.posCatalog_name')];
  const 活=document.querySelector('.posCatalog_active');
  const 活名=活&&活.querySelector('span.posCatalog_name')?(活.querySelector('span.posCatalog_name').title||活.querySelector('span.posCatalog_name').innerText):null;
  let 下个=null;
  if(活名){ const i=条.findIndex(e=>(e.title||e.innerText||'')===活名); if(i>=0&&i+1<条.length){ const e=条[i+1]; { const r0=e.getBoundingClientRect(); if(r0.top<80||r0.bottom>innerHeight-40){ try{ e.scrollIntoView({block:'center'}); }catch(_){} } } const r=e.getBoundingClientRect(); 下个={名:e.title||e.innerText, x:Math.round(r.x+r.width/2), y:Math.round(r.y+r.height/2)}; } }
  return JSON.stringify({
    节: 活名,
    t: v?Math.round(v.currentTime):-1,
    d: v?Math.round(v.duration):-1,
    完: v?(v.ended||(v.duration>0&&v.currentTime>=v.duration-2)):false,
    停: v?v.paused:null,
    有元素: !!v,
    坐标,
    下个,
  });
})()`

const 开始 = Date.now()
let 当前节 = null
let 本节时长 = 0
let 进节时刻 = 0
let 无视频轮 = 0

console.log(`[按时长切] 起来了，最多跑 ${最多分} 分钟`)

while ((Date.now() - 开始) / 60000 < 最多分) {
  let c = null
  try {
    c = await 连()
    const r = await c.发('Runtime.evaluate', { expression: 查表达式, returnByValue: true })
    const 态 = JSON.parse((r && r.result && r.result.result && r.result.result.value) || '{}')
    const 戳 = new Date().toLocaleTimeString('zh-CN', { hour12: false })

    // 换节了
    if (态.节 !== 当前节) {
      当前节 = 态.节

      本节时长 = 态.d > 0 ? 态.d : 0
      进节时刻 = Date.now()
      无视频轮 = 0
      console.log(`[${戳}] ▶ 「${态.节}」 时长 ${本节时长 ? 本节时长 + 's' : '还没读到'}`)
    } else if (!本节时长 && 态.d > 0) {
      // 视频后来才建出来，补读时长
      本节时长 = 态.d
      进节时刻 = Date.now() - (态.t > 0 ? 态.t * 1000 : 0)
      console.log(`[${戳}] 📏 补读时长 ${态.d}s（已播 ${态.t}s），从这个点重新计时`)
    }

    const 过了秒 = 本节时长 > 0 ? (Date.now() - 进节时刻) / 1000 : 0
    const 该走了 = 本节时长 > 0 && (态.完 || 过了秒 >= 本节时长 + 8)

    // 视频停着就点一下画面（真实鼠标点，不是调 video.play()）
    if (态.停 === true && !态.完 && 态.坐标) {
      const { x, y } = 态.坐标
      await c.发('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 })
      await c.发('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await new Promise((r2) => setTimeout(r2, 60))
      await c.发('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
      console.log(`[${戳}] 🖱 画面停着，点了下画面让它播（${态.t}/${态.d}）`)
    }

    if (该走了 && 态.下个) {
      const { x, y, 名 } = 态.下个
      await c.发('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 })
      await c.发('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await new Promise((r2) => setTimeout(r2, 60))
      await c.发('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
      console.log(`[${戳}] 👉 点下一节「${名}」（播了 ${Math.round(过了秒)}s / 时长 ${本节时长}s）`)
      当前节 = null
      本节时长 = 0
      await new Promise((r2) => setTimeout(r2, 10000))
      continue
    }

    // 没视频（测验/题目）：连续 8 轮（约 2 分半）就点过去
    if (!本节时长 && 态.d < 0 && !态.有元素) {
      无视频轮++
      if (无视频轮 >= 8 && 态.下个) {
        const { x, y, 名 } = 态.下个
        await c.发('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 })
        await c.发('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
        await new Promise((r2) => setTimeout(r2, 60))
        await c.发('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
        console.log(`[${戳}] ⏭ 这节没视频，点下一节「${名}」`)
        当前节 = null
        无视频轮 = 0
        await new Promise((r2) => setTimeout(r2, 10000))
        continue
      }
    }
  } catch (e) {
    console.log('出错:', e.message)
  } finally {
    try { c?.ws.close() } catch (e) {}
  }
  await new Promise((r) => setTimeout(r, 15000))
}
console.log('跑完了')


