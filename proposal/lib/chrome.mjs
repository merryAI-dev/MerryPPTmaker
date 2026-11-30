/* 헤드리스 Chromium 계열 브라우저를 DevTools 프로토콜로 직접 부린다 (라이브러리 없이, Node 내장 WebSocket).
   ppt-html 의 EdgeKit.cs 를 옮긴 것이다: 일회용 프로필, 임의 포트, 프록시 없음, 명령마다 시한,
   브라우저가 죽으면 다시 띄우고 그 사실을 보고서에 적는다. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const CANDIDATES = [
  process.env.MERRY_CHROME,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
].filter(Boolean);

/** 브라우저 실행 파일. MERRY_NO_BROWSER=1 은 "브라우저가 없는 PC"를 흉내 낸다(낮춘 경로를 시험할 때). */
export function findChrome() {
  if (process.env.MERRY_NO_BROWSER === '1') return null;
  return CANDIDATES.find((p) => fs.existsSync(p)) || null;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const toUrl = (p) => (/^[a-z]+:\/\//i.test(p) ? p : pathToFileURL(path.resolve(p)).href);

export class Browser {
  constructor() { this.child = null; this.ws = null; this.seq = 0; this.waiting = new Map(); this.errors = []; this.events = []; this.restarts = 0; this.profile = ''; }

  static async start({ w = 1280, h = 720 } = {}) {
    const b = new Browser(); b.size = { w, h };
    await b.launch();
    return b;
  }

  async launch() {
    const bin = findChrome();
    if (!bin) throw new Error('NO-BROWSER: Chrome·Edge·Chromium 을 찾지 못했습니다. MERRY_CHROME 에 실행 파일 경로를 넣어 주세요.');
    this.profile = fs.mkdtempSync(path.join(os.tmpdir(), 'merry-chrome-'));
    const args = ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${this.profile}`, '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-sync', '--disable-background-networking', '--disable-component-update', '--disable-default-apps',
      '--disable-features=Translate,OptimizationHints,MediaRouter', '--hide-scrollbars', '--mute-audio', '--force-device-scale-factor=1',
      '--allow-file-access-from-files', '--autoplay-policy=no-user-gesture-required', `--window-size=${this.size.w},${this.size.h}`,
      /* 샌드박스를 못 쓰는 곳(일부 CI 러너)에서만: MERRY_CHROME_ARGS="--no-sandbox" */
      ...(process.env.MERRY_CHROME_ARGS || '').split(/\s+/).filter(Boolean), 'about:blank'];
    this.child = spawn(bin, args, { stdio: 'ignore' });
    let exited = null; this.child.on('exit', (c) => { exited = c ?? -1; });
    const portFile = path.join(this.profile, 'DevToolsActivePort');
    let port = 0;
    for (let i = 0; i < 250 && !port; i += 1) {                       /* 25 초 */
      if (exited !== null) throw new Error(`BROWSER-ENDED: 브라우저가 바로 끝났습니다 (종료 코드 ${exited}).`);
      if (fs.existsSync(portFile)) port = parseInt(fs.readFileSync(portFile, 'utf8').split('\n')[0], 10) || 0;
      if (!port) await sleep(100);
    }
    if (!port) throw new Error('BROWSER-TIMEOUT: 브라우저가 25초 안에 준비되지 않았습니다.');
    let target = null;
    for (let i = 0; i < 60 && !target; i += 1) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(3000) })).json();
        target = list.find((t) => t.type === 'page');
      } catch { /* 아직 준비 중 */ }
      if (!target) await sleep(150);
    }
    if (!target) throw new Error('BROWSER-TIMEOUT: 브라우저의 페이지를 찾지 못했습니다.');
    this.ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => { this.ws.onopen = res; this.ws.onerror = () => rej(new Error('BROWSER-SOCKET: 브라우저에 연결하지 못했습니다.')); });
    this.ws.onmessage = (m) => this.onMessage(JSON.parse(m.data));
    this.ws.onclose = () => { for (const w of this.waiting.values()) w.reject(new Error('BROWSER-GONE: 브라우저와의 연결이 끊겼습니다.')); this.waiting.clear(); };
    for (const d of ['Page.enable', 'Runtime.enable', 'Log.enable']) await this.send(d, {}, 10000);
  }

  onMessage(msg) {
    if (msg.id && this.waiting.has(msg.id)) {
      const w = this.waiting.get(msg.id); this.waiting.delete(msg.id); clearTimeout(w.timer);
      if (msg.error) w.reject(new Error(`CDP ${w.method}: ${msg.error.message}`)); else w.resolve(msg.result);
      return;
    }
    /* 브라우저가 스스로 알리는 오류: 예외, console.error, 로그의 error */
    if (msg.method === 'Runtime.exceptionThrown') {
      const d = msg.params.exceptionDetails; this.errors.push(((d.exception && d.exception.description) || d.text || 'exception').split('\n')[0]);
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      this.errors.push(msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 300));
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      this.errors.push(`${msg.params.entry.text} ${msg.params.entry.url || ''}`.trim().slice(0, 300));
    } else if (msg.method) { this.events.push(msg.method); }
  }

  send(method, params = {}, timeoutMs = 30000) {
    if (!this.ws || this.ws.readyState !== 1) return Promise.reject(new Error('BROWSER-GONE: 브라우저와의 연결이 끊겼습니다.'));
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.waiting.delete(id); reject(new Error(`BROWSER-TIMEOUT: ${method} 가 ${timeoutMs}ms 안에 끝나지 않았습니다.`)); }, timeoutMs);
      this.waiting.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async alive() { try { return (await this.evaluate('"ok"', 5000)) === 'ok'; } catch { return false; } }

  /** 죽었으면 다시 띄운다(한 번의 실행에서 두 번까지). 다시 띄웠는지를 돌려준다. */
  async ensure() {
    if (await this.alive()) return false;
    if (this.restarts >= 2) throw new Error('BROWSER-GONE: 브라우저가 거듭 멈춰 더 이어갈 수 없습니다.');
    this.restarts += 1; await this.close(); await sleep(800); await this.launch();
    return true;
  }

  async setViewport(w, h, scale = 1) { await this.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: false }); }

  /** 문서를 열고, 다 불러온 뒤 글꼴이 준비될 때까지 기다린 다음 settleMs 만큼 더 둔다. */
  async open(page, { settleMs = 400, loadMs = 20000 } = {}) {
    this.errors = [];
    await this.send('Page.navigate', { url: toUrl(page) }, loadMs);
    const t0 = Date.now(); let state = '';
    while (Date.now() - t0 < loadMs) { state = await this.evaluate('document.readyState', 5000).catch(() => ''); if (state === 'complete') break; await sleep(60); }
    if (state !== 'complete') throw new Error(`LOAD-TIMEOUT: 페이지가 ${Math.round(loadMs / 1000)}초 안에 다 불러와지지 않았습니다.`);
    await this.evaluate('document.fonts && document.fonts.ready ? document.fonts.ready.then(function(){return 1}) : 1', 15000).catch(() => {});
    await sleep(settleMs);
  }

  async evaluate(expression, timeoutMs = 15000) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, timeoutMs);
    if (r.exceptionDetails) throw new Error(`EVAL: ${(r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text}`);
    return r.result.value;
  }

  /** 보이는 화면만 찍는다(스크롤 아래는 찍지 않는다). */
  async screenshot(outPng) {
    const r = await this.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, 30000);
    fs.writeFileSync(outPng, Buffer.from(r.data, 'base64'));
    return outPng;
  }

  async pdf(outPdf, { wIn, hIn } = {}) {
    const r = await this.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, paperWidth: wIn, paperHeight: hIn, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 }, 180000);
    fs.writeFileSync(outPdf, Buffer.from(r.data, 'base64'));
    return outPdf;
  }

  /* 사람이 누르듯 입력을 넣는다 (페이지의 CSS px 좌표) */
  async click(x, y, holdMs = 60) {
    await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await sleep(40);
    await this.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await sleep(Math.max(40, holdMs));
    await this.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  }
  async key(code) {
    await this.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', windowsVirtualKeyCode: code, nativeVirtualKeyCode: code }); await sleep(30);
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', windowsVirtualKeyCode: code, nativeVirtualKeyCode: code });
  }

  async close() {
    try { if (this.ws && this.ws.readyState === 1) { await this.send('Browser.close', {}, 4000).catch(() => {}); } } catch { /* 이미 끝남 */ }
    try { this.ws && this.ws.close(); } catch { /* */ }
    if (this.child && this.child.exitCode === null) { await sleep(300); if (this.child.exitCode === null) this.child.kill('SIGKILL'); }   /* 우리가 띄운 것만 끝낸다 */
    for (let i = 0; i < 6; i += 1) { try { fs.rmSync(this.profile, { recursive: true, force: true }); break; } catch { await sleep(400); } }
    this.ws = null; this.child = null;
  }
}
