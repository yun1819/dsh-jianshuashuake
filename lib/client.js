const API = '/chaoxing';

window.__ModuleLoader__.load({
  id: 'dsh-jianshuashuake',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;

    const C = {
      text1: 'var(--dsw-alias-label-primary)',
      text2: 'var(--dsw-alias-label-secondary)',
      border1: 'var(--dsw-alias-border-l1)',
      border2: 'var(--dsw-alias-border-l2)',
      layer1: 'var(--dsw-alias-bg-layer-1)',
      layer2: 'var(--dsw-alias-bg-layer-2)',
      base: 'var(--dsw-alias-bg-base)',
      brand: 'var(--dsw-alias-brand-primary)',
      err: 'var(--dsw-alias-state-error-primary)',
      ok: 'var(--dsw-alias-state-idle-primary)',
    };

    function Panel() {
      const [st, setSt] = React.useState(null);
      const [busy, setBusy] = React.useState('');
      const [err, setErr] = React.useState('');
      const [minutes, setMinutes] = React.useState(300);
      const [targetPoints, setTargetPoints] = React.useState(0);
      const inited = React.useRef(false);
      const logRef = React.useRef(null);

      const load = React.useCallback(async () => {
        try {
          const r = await fetch(`${API}/status`);
          const d = await r.json();
          setSt(d);
          if (!inited.current && d && d.maxMinutes) {
            setMinutes(d.maxMinutes);
            inited.current = true;
          }
        } catch (e) {
          setErr(String(e.message || e));
        }
      }, []);

      React.useEffect(() => {
        load();
        const t = setInterval(load, 2000);
        return () => clearInterval(t);
      }, [load]);

      React.useEffect(() => {
        if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
      }, [st && st.logs && st.logs.length]);

      async function act(name, url, payload) {
        setBusy(name);
        setErr('');
        try {
          const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload || {}) });
          const d = await r.json();
          if (!d.ok) setErr(d.error || '操作失败');
        } catch (e) {
          setErr(String(e.message || e));
        }
        setBusy('');
        load();
      }

      const running = st && st.running;
      const logs = (st && st.logs) || [];

      return h('div', { style: { padding: '18px 20px', maxWidth: 820 } },
        h('h2', { style: { margin: '0 0 4px', fontSize: 16, color: C.text1 } }, '学习通刷课'),
        h('p', { style: { margin: '0 0 16px', fontSize: 12, lineHeight: 1.6, color: C.text2 } },
          '只点不播：脚本不碰 video，只读时长、到点切下一节。第一次要点「打开浏览器」扫码登录，之后直接开始。'),

        h('div', { style: { display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' } },
          h('button', {
            onClick: () => act('browser', `${API}/browser`),
            disabled: !!busy,
            style: btn(false),
          }, busy === 'browser' ? '启动中…' : '打开浏览器'),
          h('button', {
            onClick: () => act('start', `${API}/start`, { maxMinutes: Math.max(1, Number(minutes) || 300), targetPoints: Math.max(0, Number(targetPoints) || 0) }),
            disabled: !!busy || running,
            style: btn(true),
          }, running ? '正在跑' : '开始'),
          h('button', {
            onClick: () => act('stop', `${API}/stop`),
            disabled: !!busy || !running,
            style: btn(false),
          }, '停止'),
        ),

        h('div', {
          style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, fontSize: 12, color: C.text2, flexWrap: 'wrap' },
        },
          h('span', null, '静音：'),
          h('select', {
            value: (st && st.muteMode) || 'browser',
            onChange: async (e) => {
              const mode = e.target.value;
              try {
                await fetch(`${API}/setting`, {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ muteMode: mode }),
                });
              } catch (err) { setErr(String(err.message || err)); }
              load();
            },
            style: {
              padding: '5px 8px', fontSize: 12, borderRadius: 6,
              background: C.layer1, color: C.text1, border: `1px solid ${C.border2}`,
            },
          },
            h('option', { value: 'browser' }, '整页静音（推荐）'),
            h('option', { value: 'video' }, '只静音视频'),
            h('option', { value: 'off' }, '不静音'),
          ),
          h('span', { style: { marginLeft: 12 } }, '跑多久（分钟）：'),
          h('input', {
            type: 'number',
            min: 1,
            max: 1440,
            value: minutes,
            disabled: running,
            onChange: (e) => setMinutes(e.target.value),
            style: {
              width: 72, padding: '5px 8px', fontSize: 12, borderRadius: 6,
              background: C.layer1, color: C.text1, border: `1px solid ${C.border2}`,
            },
          }),
          h('span', { style: { marginLeft: 12 } }, '补漏：只跳任务点 ='),
          h('input', {
            type: 'number',
            min: 0,
            max: 9,
            value: targetPoints,
            disabled: running,
            title: '填 0 就是正常连播；填 1 或 2，就专门去跳还剩这么多任务点的节，把漏掉的补上',
            onChange: (e) => setTargetPoints(e.target.value),
            style: {
              width: 52, padding: '5px 8px', fontSize: 12, borderRadius: 6,
              background: C.layer1, color: C.text1, border: `1px solid ${C.border2}`,
            },
          }),
          h('span', { style: { marginLeft: 4, opacity: 0.6 } }, '（0 = 正常连播）'),
        ),

        h('div', {
          style: {
            display: 'flex', gap: 16, fontSize: 12, color: C.text2,
            marginBottom: 10, flexWrap: 'wrap',
          },
        },
          h('span', null, st ? (running ? '● 运行中' : '○ 空闲') : '读着呢…'),
          st && st.edge ? h('span', null, '浏览器：' + (st.edge.split('/').pop())) : h('span', { style: { color: C.err } }, '没找到 Edge/Chrome'),
          st ? h('span', null, '端口 ' + st.port) : null,
        ),

        err ? h('p', { style: { fontSize: 12, color: C.err, margin: '0 0 10px' } }, err) : null,

        h('div', {
          ref: logRef,
          style: {
            height: 320, overflowY: 'auto', padding: '10px 12px',
            background: C.layer1, border: `1px solid ${C.border1}`,
            borderRadius: 8, fontSize: 11.5, lineHeight: 1.7,
            fontFamily: 'ui-monospace, Consolas, monospace', color: C.text2,
            whiteSpace: 'pre-wrap',
          },
        },
          logs.length === 0
            ? h('div', { style: { opacity: 0.6 } }, '还没开始。')
            : logs.map((l, i) => h('div', {
                key: i,
                style: { color: l.includes('ERR') ? C.err : C.text2 },
              }, l)),
        ),

        st ? h('p', { style: { fontSize: 11, color: C.text2, marginTop: 10, opacity: 0.8 } },
          `脚本：${st.scriptPath}　最长 ${st.maxMinutes} 分钟`) : null,
      );
    }

    function btn(primary) {
      return {
        padding: '7px 14px',
        fontSize: 12.5,
        borderRadius: 7,
        cursor: 'pointer',
        border: `1px solid ${primary ? 'transparent' : C.border2}`,
        background: primary ? C.brand : 'transparent',
        color: primary ? '#fff' : C.text1,
        opacity: 1,
      };
    }

    return {
      name: 'dsh-jianshuashuake',
      inject: ['slots'],
      apply(ctx) {
        ctx.effect(() => {
          const off1 = ctx.slots.inject('sidebar.panellist', () =>
            ctx.slots.register(
              { name: 'sidebar.panellist', id: 'chaoxing', order: 215, label: '学习通刷课' },
              () => h('span', null, '刷'),
            ),
          );
          const off2 = ctx.slots.register({ name: 'main', key: 'chaoxing' }, Panel);
          return () => {
            off1 && off1();
            off2 && off2();
          };
        });
      },
    };
  },
});
