import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'dsh-jianshuashuake';
export const inject = ['webServer'];

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BASE = '/chaoxing';

function sendJson(res, code, data) {
  const body = JSON.stringify(data);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function findEdge() {
  const list = [
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  ];
  return list.find((p) => fs.existsSync(p)) || '';
}

export function apply(ctx, config = {}) {
  const webServer = ctx.get('webServer');
  const port = Number(config.port ?? 9222);
  const profileDir = String(config.profileDir || path.join(os.homedir(), '.dsh', 'chaoxing-profile'));
  const scriptPath = String(config.scriptPath || path.join(HERE, 'engine.mjs'));
  const maxMinutes = Number(config.maxMinutes ?? 300);
  const workspace = String(config.workspace || process.cwd());

  const settingFile = path.join(os.homedir(), '.dsh', 'chaoxing-setting.json');
  let muteMode = 'browser'; // off | video | browser
  try {
    const saved = JSON.parse(fs.readFileSync(settingFile, 'utf8'));
    if (['off', 'video', 'browser'].includes(saved.muteMode)) muteMode = saved.muteMode;
  } catch {}
  function saveSetting() {
    try { fs.writeFileSync(settingFile, JSON.stringify({ muteMode }, null, 2)); } catch {}
  }

  let child = null;
  const logs = [];

  function pushLog(line) {
    const t = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    logs.push(`[${t}] ${line}`);
    if (logs.length > 300) logs.splice(0, logs.length - 300);
  }

  function status() {
    return {
      running: !!child,
      pid: child ? child.pid : null,
      logs,
      edge: findEdge(),
      port,
      profileDir,
      scriptPath,
      maxMinutes,
      muteMode,
    };
  }

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${BASE}/status`,
    handler: (req, res) => sendJson(res, 200, status()),
  }));

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${BASE}/setting`,
    handler: async (req, res) => {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false }); return; }
      let input = {};
      try { input = JSON.parse(await readBody(req)); } catch {}
      const mode = String(input.muteMode ?? '');
      if (!['off', 'video', 'browser'].includes(mode)) {
        sendJson(res, 400, { ok: false, error: 'muteMode 只能是 off / video / browser' });
        return;
      }
      muteMode = mode;
      saveSetting();
      pushLog(`静音方式改成：${mode === 'off' ? '不静音' : mode === 'video' ? '只静音视频' : '整页静音'}`);
      sendJson(res, 200, { ok: true, muteMode });
    },
  }));

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${BASE}/browser`,
    handler: async (req, res) => {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false }); return; }
      const edge = findEdge();
      if (!edge) { sendJson(res, 400, { ok: false, error: '没找到 Edge 或 Chrome' }); return; }
      if (!profileDir) { sendJson(res, 400, { ok: false, error: '没配置 profileDir' }); return; }
      const args = [
        `--remote-debugging-port=${port}`,
        `--user-data-dir=${profileDir}`,
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
        '--disable-features=CalculateNativeWinOcclusion',
      ];
      if (muteMode === 'browser') args.push('--mute-audio');
      args.push('https://v8.chaoxing.com/');
      const p = spawn(edge, args, { detached: true, stdio: 'ignore' });
      p.unref();
      pushLog(`已启动浏览器（端口 ${port}），去扫码登录吧`);
      sendJson(res, 200, { ok: true, edge });
    },
  }));

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${BASE}/start`,
    handler: async (req, res) => {
      if (req.method !== 'POST') { sendJson(res, 405, { ok: false }); return; }
      if (child) { sendJson(res, 409, { ok: false, error: '已经在跑了' }); return; }
      let input = {};
      try { input = JSON.parse(await readBody(req)); } catch {}
      const mins = Number(input.maxMinutes ?? maxMinutes);
      const targetPoints = Number(input.targetPoints ?? 0) || 0;
      const abs = path.isAbsolute(scriptPath) ? scriptPath : path.join(workspace, scriptPath);
      if (!fs.existsSync(abs)) { sendJson(res, 400, { ok: false, error: `脚本不在：${abs}` }); return; }

      child = spawn(process.execPath, [abs, String(mins)], {
        cwd: workspace,
        env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', CHAOXING_PORT: String(port), CHAOXING_MUTE: muteMode, CHAOXING_TARGET_POINTS: String(targetPoints) },
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      pushLog(targetPoints > 0
        ? `开始补漏（只跳任务点为 ${targetPoints} 的节，最多 ${mins} 分钟）`
        : `开始刷课（连播，最多 ${mins} 分钟）`);
      child.stdout.on('data', (b) => String(b).split(/\r?\n/).filter(Boolean).forEach(pushLog));
      child.stderr.on('data', (b) => String(b).split(/\r?\n/).filter(Boolean).forEach((l) => pushLog('ERR ' + l)));
      child.on('exit', (code) => {
        pushLog(`脚本结束（exit ${code}）`);
        child = null;
      });
      sendJson(res, 200, { ok: true, pid: child.pid });
    },
  }));

  ctx.effect(() => webServer.register({
    kind: 'exact',
    path: `${BASE}/stop`,
    handler: (req, res) => {
      if (!child) { sendJson(res, 200, { ok: true, already: true }); return; }
      try { child.kill(); } catch {}
      pushLog('手动停止');
      child = null;
      sendJson(res, 200, { ok: true });
    },
  }));
}
