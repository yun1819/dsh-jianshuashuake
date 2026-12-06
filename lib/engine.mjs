// 学习通：只点，不播；按时长切节。
// 进一节先读视频时长，等够「时长 + 8 秒」再用真实鼠标点下一节。
// 脚本不碰 video（不 play、不 seek），只在时间到的时候点目录项。
// 用法：node 脚本/学习通-按时长切.mjs [最多跑多少分钟，默认 300]
const 最多分 = Number(process.argv[2] || 300)
const 静音 = (process.env.CHAOXING_MUTE || 'browser') !== 'off'
// 补漏模式：只跳「剩余任务点 = 这个数」的节。0 = 不启用，照常连播
const 目标点 = Number(process.env.CHAOXING_TARGET_POINTS || 0) || 0
const BASE = 'http://127.0.0.1:' + (process.env.CHAOXING_PORT || 9222)

// 点过但还有剩余任务点的节（多半是测验之类的非视频任务点），不再重复点，免得原地打转
const 跳过 = []
// 已经提醒过「这里留着等你做题」的节，别每轮刷屏
const 已提醒 = new Set()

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
    // 视频在嵌套 iframe 里，它的 getBoundingClientRect 是「自己那张文档」里的坐标。
    // 从这里一层层往上加 frameElement 的偏移，才是页面上真正能点的位置。
    let ox=0, oy=0, w=v.ownerDocument.defaultView;
    while(w && w.frameElement){
      const fr=w.frameElement.getBoundingClientRect();
      ox+=fr.left; oy+=fr.top;
      w=w.parent;
    }
    const rv=v.getBoundingClientRect();
    坐标={x:Math.round(ox+rv.left+rv.width/2), y:Math.round(oy+rv.top+rv.height/2)};
  }catch(e){} }
  const 条=[...document.querySelectorAll('span.posCatalog_name')];
  const 活=document.querySelector('.posCatalog_active');
  const 活名=活&&活.querySelector('span.posCatalog_name')?(活.querySelector('span.posCatalog_name').title||活.querySelector('span.posCatalog_name').innerText):null;
  // 每节还剩几个任务点：input.jobUnfinishCount 的值
  const 项=条.map((e)=>{
    const box=e.closest('.posCatalog_select')||e.parentElement;
    const inp=box?box.querySelector('input.jobUnfinishCount'):null;
    const 剩=inp?(parseInt(inp.value||'0',10)||0):0;
    return {e, 剩, 名:(e.title||e.innerText||'').trim()};
  });
  let 下个=null;
  let 目标=null;
  const 跳过清单=${JSON.stringify(跳过)};
  const 目标点=${目标点};
  if(目标点>0){
    // 补漏模式：只跳「剩余任务点 = 目标点」的节
    for(const o of 项){
      if(o.剩===目标点 && o.名!==活名 && !跳过清单.includes(o.名)){ 目标=o; break; }
    }
  } else if(活名){
    // 连播模式（原来那样）：顺着目录点下一节
    const i=项.findIndex(o=>o.名===活名);
    if(i>=0 && i+1<项.length) 目标=项[i+1];
  }
  if(目标){
    const e=目标.e;
    { const r0=e.getBoundingClientRect(); if(r0.top<80||r0.bottom>innerHeight-40){ try{ e.scrollIntoView({block:'center'}); }catch(_){} } }
    const r=e.getBoundingClientRect();
    下个={名:目标.名, 剩:目标.剩, x:Math.round(r.x+r.width/2), y:Math.round(r.y+r.height/2)};
  }
  return JSON.stringify({
    节: 活名,
    t: v?Math.round(v.currentTime):-1,
    d: v?Math.round(v.duration):-1,
    完: v?(v.ended||(v.duration>0&&v.currentTime>=v.duration-2)):false,
    停: v?v.paused:null,
    有元素: !!v,
    坐标,
    下个,
    待办数: 项.filter(o=>o.剩>0).length,
    当前剩: (项.find(o=>o.名===活名)||{剩:0}).剩,
    目标数: 目标点>0 ? 项.filter(o=>o.剩===目标点).length : 0,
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

    // 补漏模式：当前这节不是要补的那种，直接跳过去，不用等它播完
    if (目标点 > 0 && 态.下个 && 态.下个.剩 === 目标点 && 态.当前剩 !== 目标点) {
      const { x, y, 名 } = 态.下个
      await c.发('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 })
      await c.发('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await new Promise((r2) => setTimeout(r2, 80))
      await c.发('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
      console.log(`[${戳}] 🎯 补漏：跳到「${名}」（任务点 ${态.下个.剩}）`)
      当前节 = null
      本节时长 = 0
      await new Promise((r2) => setTimeout(r2, 8000))
      continue
    }

    const 过了秒 = 本节时长 > 0 ? (Date.now() - 进节时刻) / 1000 : 0


    // 补漏模式：目标点数的节已经一个都不剩了，就收工
    if (目标点 > 0 && 态.目标数 === 0) {
      console.log(`✅ 任务点为 ${目标点} 的节已经没有了，补漏结束`)
      break
    }
    // 刚进节时可能还读到上一节的视频状态（完=true），所以「完」也要等真的播够时间才认
    const 该走了 = 本节时长 > 0 && (
      (态.完 && 过了秒 >= 本节时长 - 10) ||
      (过了秒 >= 本节时长 + 8)
    )

    // 视频停着：点一下画面（用累加 iframe 偏移后的真实坐标）。
    // 学习通的播放器要点一下才开始加载/播放，光按空格没用（没加载时键盘事件不触发 load）。
    if (态.停 === true && !态.完 && 态.坐标) {
      const { x, y } = 态.坐标
      await c.发('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 })
      await c.发('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await new Promise((r2) => setTimeout(r2, 80))
      await c.发('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
      // 点完还没动静就补一下空格（已经加载好的播放器认这个）
      await new Promise((r2) => setTimeout(r2, 2500))
      console.log(`[${戳}] 🖱 视频停着，点了画面（${态.t}/${态.d}）`)
    }

    if (该走了 && 态.下个) {
      const { x, y, 名 } = 态.下个
      await c.发('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 })
      await c.发('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
      await new Promise((r2) => setTimeout(r2, 60))
      await c.发('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
      const 剩提示 = 态.下个 && 态.下个.剩 ? ` → 那节还剩 ${态.下个.剩} 个任务点` : ''
      console.log(`[${戳}] 👉 跳到「${名}」（播了 ${Math.round(过了秒)}s / 时长 ${本节时长}s${剩提示}）`)
      if (当前节 && !跳过.includes(当前节)) 跳过.push(当前节)
      当前节 = null
      本节时长 = 0
      await new Promise((r2) => setTimeout(r2, 10000))
      continue
    }

    // 没视频（纯题目）：做不了，连续 8 轮（约 2 分半）就跳过去
    if (!本节时长 && 态.d < 0 && !态.有元素) {
      无视频轮++
      if (无视频轮 >= 8 && 态.下个) {
        const { x, y, 名 } = 态.下个
        await c.发('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, button: 'none', clickCount: 0 })
        await c.发('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 })
        await new Promise((r2) => setTimeout(r2, 60))
        await c.发('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 })
        console.log(`[${戳}] ⏭ 「${态.节}」没视频（剩 ${态.当前剩 || 0} 个任务点，应该是题目），跳过去`)
        if (当前节 && !跳过.includes(当前节)) 跳过.push(当前节)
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


