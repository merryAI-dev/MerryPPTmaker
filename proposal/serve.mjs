#!/usr/bin/env node
/* 작업대: 브라우저에서 레퍼런스를 올리고, 톤을 고르고, 사진 자리를 채우고, 옆의 채팅으로 육성 사례를 넣고, 그 자리에서 덱을 만든다.
   기존 merry-slide 미리보기의 "사진 자리 눌러 고르기 → 바로 반영 → 만들기 단추"를 잇는다.

     node proposal/serve.mjs --job ~/work/kepco/job.json [--images ~/사진폴더] [--port 18920]

   채팅의 자유로운 요청은 서버가 처리하지 않는다: 덱 폴더의 chat.jsonl 에 쌓이고, 이 창을 띄운 Claude 세션이
   `node proposal/chat.mjs --job … --wait` 로 꺼내 처리한 뒤 `--reply` 로 답한다. 외부 서비스를 부르지 않는다.

   개인정보: 이 PC 에서만 열린다(127.0.0.1, 같은 출처의 요청만). 올린 파일은 덱 폴더의 assets/ 와 refs/ 에만 저장한다.
   사진 폴더의 파일은 복사하지 않고 경로만 적는다. 고른 것은 job.json 의 assets · design · theme 에 적힌다. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { preparePage, standalone, fontsFor, ROOT } from './lib/page.mjs';
import { themeCss, themeTokens, proposalTokens, resolveTone, gradientsFrom, GRADIENTS, PRESETS } from './lib/theme.mjs';
import { loadFacts, fillFacts } from './lib/facts.mjs';
import { findCasesPage, readCases, writeCases, nextSlot, cleanCase, MAX_CASES } from './lib/cases.mjs';
import { readReference } from './lib/reference.mjs';
import { applyTextEdit } from './lib/textedit.mjs';
import { createWorker } from './lib/claude-worker.mjs';
import { build, parseCanvas, resolveTheme } from './build.mjs';

const args = {}; const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) { const k = argv[i].replace(/^--/, ''); if (k === 'no-claude') { args[k] = true; continue; } args[k] = argv[i + 1]; i += 1; }
const stop = (m) => { console.error(`STOP: ${m}`); process.exit(3); };
if (!args.job) stop('--job <job.json> 이 필요합니다.');
const home = (p) => String(p).replace(/^~/, os.homedir());
const jobFile = path.resolve(home(args.job));
if (!fs.existsSync(jobFile)) stop(`job 파일이 없습니다: ${jobFile}`);
const jobDir = path.dirname(jobFile);
const imagesDir = args.images ? path.resolve(home(args.images)) : null;
if (imagesDir && !fs.existsSync(imagesDir)) stop(`사진 폴더가 없습니다: ${imagesDir}`);
const PORT = Number(args.port || 18920);
const uploadsDir = path.join(jobDir, 'assets'); const refsDir = path.join(jobDir, 'refs'); const chatFile = path.join(jobDir, 'chat.jsonl');
const MEDIA = /\.(png|jpe?g|gif|webp|avif|mp4|webm)$/i; const REFS = /\.(pdf|pptx|png|jpe?g|gif|webp|html?)$/i;
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.avif': 'image/avif', '.mp4': 'video/mp4', '.webm': 'video/webm' };

const readJob = () => JSON.parse(fs.readFileSync(jobFile, 'utf8'));
const writeJob = (j) => fs.writeFileSync(jobFile, JSON.stringify(j, null, 1) + '\n');
const list = (dir, rx) => (dir && fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => !f.startsWith('.') && rx.test(f)).sort() : []);
/* 폴더 밖을 가리키는 이름은 받지 않는다 */
function inside(dir, name, rx = MEDIA) { if (!dir || !name || name.includes('/') || name.includes('\\') || name.startsWith('.')) return null; const f = path.join(dir, name); return path.dirname(f) === dir && fs.existsSync(f) && rx.test(f) ? f : null; }
const safeName = (n) => path.basename(String(n || 'file')).replace(/[^\w.\-가-힣 ()]/g, '_').replace(/^\.+/, '').slice(-80) || 'file';

/* ── 채팅 기록 ───────────────────────────────────── */
const chatAll = () => (fs.existsSync(chatFile) ? fs.readFileSync(chatFile, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);
let seq = 0;
function chatAdd(m) { const x = { id: `${Date.now().toString(36)}${(seq += 1)}`, ts: Date.now() + (seq % 10) / 100, ...m }; fs.appendFileSync(chatFile, JSON.stringify(x) + '\n'); return x; }
function rev() {
  const job = readJob(); let t = fs.statSync(jobFile).mtimeMs;
  const dir = path.resolve(jobDir, job.htmlDir || '.');
  for (const p of job.pages) { try { t = Math.max(t, fs.statSync(path.join(dir, p.html)).mtimeMs); } catch { /* 없는 장 */ } }
  return Math.round(t);
}

/* ── 디자인: 톤 하나 + 두 번째 색 + 모서리 + 글꼴 ───── */
const FONTS = { pretendard: { display: '"Pretendard", sans-serif', body: '"Pretendard", sans-serif' }, noto: { display: '"Noto Sans KR", sans-serif', body: '"Noto Sans KR", sans-serif' }, serif: { display: '"Noto Serif KR", serif', body: '"Pretendard", sans-serif' } };
const CURATED = [['#0B6E4F', '숲'], ['#0E7490', '청록'], ['#0369A1', '하늘'], ['#6D28D9', '보라'], ['#BE185D', '자주'], ['#C81E1E', '빨강'], ['#B45309', '황토'], ['#334155', '먹']];
function designSpec(d) {
  const extra = { ...(FONTS[d.font] || FONTS.pretendard) };
  if (d.signal) extra.signal = String(d.signal);
  if (d.gradient && GRADIENTS[d.gradient]) extra.gradient = String(d.gradient);
  if (d.radius !== undefined && d.radius !== '') extra.radius = Number(d.radius);
  return resolveTone(String(d.tone || 'mysc-navy'), extra);
}
function applyDesign(d) {
  const r = designSpec(d); const t = themeCss(r.spec, 'deck');
  fs.mkdirSync(path.join(jobDir, 'kit'), { recursive: true });
  fs.writeFileSync(path.join(jobDir, 'kit', 'theme-deck.css'), t.css);
  const job = readJob(); job.theme = 'kit/theme-deck.css'; job.design = { tone: String(d.tone), signal: d.signal || '', radius: Number(d.radius ?? 10), font: FONTS[d.font] ? d.font : 'pretendard', gradient: GRADIENTS[d.gradient] ? d.gradient : '' }; writeJob(job);
  return { notes: t.notes, accent: t.tokens.accent };
}

/* ── 장 미리보기 ──────────────────────────────────── */
/* 미리보기에만 넣는 코드(사진 자리 고르기, 글자 고치기)는 따로 둔다: 정규식의 역슬래시가 그대로 가야 한다 */
const PICKER = fs.readFileSync(path.join(ROOT, 'proposal', 'shell', 'picker.html'), 'utf8');
function assetsOf(job) { const a = {}; for (const [slot, f] of Object.entries(job.assets || {})) if (f) a[slot] = path.resolve(jobDir, home(f)); return a; }
function pageHtml(n) {
  const job = readJob(); const p = job.pages[n - 1];
  if (!p) return null;
  const theme = resolveTheme(job.theme, job.themeOptions, jobDir);
  const store = loadFacts(job.facts ? path.resolve(jobDir, job.facts) : undefined);
  const prep = preparePage(path.resolve(jobDir, job.htmlDir || '.', p.html), {
    themeCss: theme.css, assets: assetsOf(job),
    /* 미리보기에서는 사진을 문서에 합치지 않고 주소로 준다(폴더가 커도 가볍다) */
    assetUrl: (slot) => `/asset/${encodeURIComponent(slot)}?t=${Date.now()}`,
    transform: (html) => fillFacts(html, store).html,
  });
  const manifest = { id: 'preview', n, total: job.pages.length, slides: job.pages.map((x, i) => ({ n: i + 1, title: x.title || x.html, thumb: '' })) };
  const html = standalone(prep.html, fontsFor([theme.css, ...prep.cssTexts]).css, manifest);
  const at = html.toLowerCase().lastIndexOf('</body>');
  return html.slice(0, at) + PICKER + html.slice(at);
}
/* 발표 미리보기: 빌드하지 않고 지금 원본으로 덱 틀을 바로 만든다(사진은 주소로). still 이면 PPT·PDF 처럼 정지 화면 */
function presentHtml(still) {
  const job = readJob(); const c = parseCanvas(job.canvas);
  const theme = resolveTheme(job.theme, job.themeOptions, jobDir);
  const store = loadFacts(job.facts ? path.resolve(jobDir, job.facts) : undefined);
  const assets = assetsOf(job); const css = [theme.css]; const slides = []; const pages = [];
  job.pages.forEach((p, i) => {
    const prep = preparePage(path.resolve(jobDir, job.htmlDir || '.', p.html), { themeCss: theme.css, assets, assetUrl: (slot) => `/asset/${encodeURIComponent(slot)}`, transform: (html) => fillFacts(html, store).html });
    css.push(...prep.cssTexts);
    slides.push({ n: i + 1, id: p.id || `p${i + 1}`, title: p.title || prep.title, image: '', text: '', notes: p.notes || '', state: '' });
    pages.push({ bg: '#FFFFFF', html: prep.html });
  });
  const deck = { title: job.title || '발표', id: 'present', w: c.w, h: c.h, minutes: Number(job.minutes || 0), still: !!still, fontsCss: fontsFor(css).css, slides, pages };
  const tpl = fs.readFileSync(path.join(ROOT, 'proposal', 'shell', 'viewer.html'), 'utf8');
  return tpl.replace('__TITLE__', () => String(deck.title).replace(/</g, '&lt;')).replace('__PAGE_SIZE__', () => `${c.w}px ${c.h}px`)
    .replace('/*__DECK__*/null', () => JSON.stringify(deck).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'));
}

function slotsOf(job) {
  const dir = path.resolve(jobDir, job.htmlDir || '.'); const out = []; const seen = new Set();
  job.pages.forEach((p, i) => {
    let src = ''; try { src = fs.readFileSync(path.join(dir, p.html), 'utf8'); } catch { return; }
    for (const m of src.matchAll(/data-slot=["']([\w.:-]+)["']/g)) if (!seen.has(m[1])) { seen.add(m[1]); out.push({ id: m[1], label: `${i + 1}쪽 · ${m[1]}` }); }
    const cs = src.includes('var CASES = ') ? readCases(path.join(dir, p.html)) : null;
    for (const c of cs || []) if (!seen.has(c.slot)) { seen.add(c.slot); out.push({ id: c.slot, label: `${i + 1}쪽 · ${c.name}` }); }
  });
  return out;
}

function bench() {
  const job = readJob(); const c = parseCanvas(job.canvas);
  const theme = resolveTheme(job.theme, job.themeOptions, jobDir);
  const boot = {
    title: job.title || '덱', canvas: c, rev: rev(), design: job.design || null, refTones: job.refTones || [],
    now: (/--ph-accent\s*:\s*([^;]+);/.exec(theme.css) || [])[1] || '#0A3FCF',
    pages: job.pages.map((p, i) => ({ n: i + 1, name: p.title || p.html })),
    tones: [...Object.keys(PRESETS).map((k) => ({ id: k, color: PRESETS[k].band, label: k === 'mysc-navy' ? '남색 (실측)' : k === 'mysc-orange' ? '주황 (실측)' : k })), ...CURATED.map(([h, l]) => ({ id: h, color: h, label: l }))],
  };
  return fs.readFileSync(path.join(ROOT, 'proposal', 'shell', 'bench.html'), 'utf8').replace('/*__BOOT__*/null', () => JSON.stringify(boot).replace(/</g, '\\u003c'));
}

const send = (res, code, type, body) => { res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); res.end(body); };
const json = (res, o, code = 200) => send(res, code, 'application/json; charset=utf-8', JSON.stringify(o));
const bodyJson = (req) => new Promise((resolve) => { const b = []; let n = 0; req.on('data', (d) => { n += d.length; if (n < 1e6) b.push(d); }); req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(b).toString('utf8') || '{}')); } catch { resolve({}); } }); });
/* 올린 파일: 크기를 넘으면 끊고 반쯤 쓴 파일을 지운다 */
function saveUpload(req, dir, name, rx, maxBytes) {
  return new Promise((resolve) => {
    const clean = safeName(name);
    if (!rx.test(clean)) { req.resume(); return resolve({ ok: false, error: '받지 않는 파일 형식입니다.' }); }
    fs.mkdirSync(dir, { recursive: true });
    const final = `${Date.now().toString(36)}-${clean}`; const file = path.join(dir, final); const out = fs.createWriteStream(file); let n = 0; let over = false;
    req.on('data', (d) => { n += d.length; if (n > maxBytes && !over) { over = true; out.destroy(); req.destroy(); fs.rmSync(file, { force: true }); resolve({ ok: false, error: `파일이 너무 큽니다 (${Math.round(maxBytes / 1048576)}MB 까지).` }); } });
    req.pipe(out);
    out.on('finish', () => { if (!over) resolve({ ok: true, name: final, file }); });
    out.on('error', () => { if (!over) resolve({ ok: false, error: '파일을 저장하지 못했습니다.' }); });
  });
}
function serveFile(res, f) { res.writeHead(200, { 'Content-Type': TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }); fs.createReadStream(f).pipe(res); }

/* 채팅 요청을 Claude Code CLI 에 맡긴다(--no-claude 로 끈다). 없으면 요청은 chat.jsonl 에 쌓여 세션이 chat.mjs 로 꺼내 간다 */
const queue = [];
const worker = args['no-claude'] !== undefined ? { available: false, busy: () => false } : createWorker({
  jobFile, readJob, post: (m) => chatAdd(m),
  onDone: () => { const next = queue.shift(); if (next) worker.run(next); },
});
function dispatch(req) {
  if (!worker.available) return false;
  chatAdd({ from: 'seen', re: req.id });                     /* chat.mjs 가 같은 요청을 다시 꺼내지 않게 */
  if (worker.busy()) { queue.push(req); chatAdd({ from: 'bot', text: `앞의 작업이 끝나면 이어서 합니다 (대기 ${queue.length}건).` }); return true; }
  worker.run(req); return true;
}

let lastOut = null; let building = false;
const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    /* 이 PC 의 이 주소로 온 요청만 받는다: 다른 사이트의 페이지나 바꿔치기한 도메인이 부르지 못하게 */
    const okHosts = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
    if (!okHosts.includes(req.headers.host || '')) return json(res, { ok: false, error: '허용되지 않은 주소입니다' }, 403);
    const origin = req.headers.origin;
    if (origin && !okHosts.includes(origin.replace(/^http:\/\//, ''))) return json(res, { ok: false, error: '허용되지 않은 출처입니다' }, 403);
    const G = req.method === 'GET'; const P = req.method === 'POST'; let m;

    if (G && u.pathname === '/ping') return send(res, 200, 'text/plain', 'ok');
    if (G && u.pathname === '/') return send(res, 200, 'text/html; charset=utf-8', bench());
    if (G && (m = /^\/page\/(\d+)$/.exec(u.pathname))) { const h = pageHtml(Number(m[1])); return h ? send(res, 200, 'text/html; charset=utf-8', h) : send(res, 404, 'text/plain', 'no page'); }
    if (G && u.pathname === '/present') return send(res, 200, 'text/html; charset=utf-8', presentHtml(u.searchParams.get('mode') === 'still'));
    if (G && u.pathname === '/api/images') return json(res, [...list(uploadsDir, MEDIA).reverse().map((n) => ({ name: n, kind: 'upload', url: `/upload/${encodeURIComponent(n)}` })), ...list(imagesDir, MEDIA).map((n) => ({ name: n, kind: 'file', url: `/img/${encodeURIComponent(n)}` }))]);
    if (G && (m = /^\/img\/([^/]+)$/.exec(u.pathname))) { const f = inside(imagesDir, decodeURIComponent(m[1])); return f ? serveFile(res, f) : send(res, 404, 'text/plain', 'not found'); }
    if (G && (m = /^\/upload\/([^/]+)$/.exec(u.pathname))) { const f = inside(uploadsDir, decodeURIComponent(m[1])); return f ? serveFile(res, f) : send(res, 404, 'text/plain', 'not found'); }
    if (G && (m = /^\/asset\/([^/]+)$/.exec(u.pathname))) {
      /* job 에 적힌 자리의 파일만 내준다 */
      const abs = assetsOf(readJob())[decodeURIComponent(m[1])];
      return abs && fs.existsSync(abs) && MEDIA.test(abs) ? serveFile(res, abs) : send(res, 404, 'text/plain', 'not found');
    }
    if (G && u.pathname === '/out/deck') return lastOut && fs.existsSync(lastOut) ? send(res, 200, 'text/html; charset=utf-8', fs.readFileSync(lastOut)) : send(res, 404, 'text/plain', '아직 만들지 않았습니다');
    if (G && u.pathname === '/api/chat') { const since = Number(u.searchParams.get('since') || 0); return json(res, { rev: rev(), working: worker.busy(), queued: queue.length, claude: worker.available, messages: chatAll().filter((x) => x.ts > since && (x.from === 'bot' || x.from === 'claude')) }); }
    if (G && u.pathname === '/api/cases') {
      const job = readJob(); const pg = findCasesPage(job, jobDir);
      if (!pg) return json(res, { ok: true, page: null, cases: [], max: MAX_CASES });
      const cs = readCases(pg.file); if (!cs) return json(res, { ok: false, error: '사례 장의 자료 블록을 읽지 못했습니다. 그 장의 "바꿀 곳"을 직접 고쳐 주세요.' });
      const example = !job.casesTouched;
      return json(res, { ok: true, page: pg.n, max: MAX_CASES, example, cases: example ? [] : cs.map((c) => ({ ...c, photo: !!(job.assets || {})[c.slot] })) });
    }

    if (P && u.pathname === '/api/slots') return json(res, { ok: true, slots: slotsOf(readJob()) });
    if (P && u.pathname === '/api/tokens') {
      const d = await bodyJson(req); let r;
      try { r = designSpec(d); } catch (e) { return json(res, { ok: false, error: e.message }); }
      const t = themeTokens(r.spec); const pp = proposalTokens(r.spec, t.tokens);
      return json(res, { ok: true, notes: t.notes, font: t.tokens.display, cover: pp['cover-bg'], gradients: Object.entries(gradientsFrom(t.tokens.accent)).map(([id, css]) => ({ id, css, label: GRADIENTS[id] })), t: { accent: t.tokens.accent, deep: t.tokens['accent-deep'], soft: t.tokens['accent-soft'], band: pp.band, bandInk: pp['band-ink'], signal: pp.signal, signalInk: pp['signal-ink'], mark: pp.mark, r: t.tokens.radius } });
    }
    if (P && u.pathname === '/api/design') { const d = await bodyJson(req); try { return json(res, { ok: true, ...applyDesign(d) }); } catch (e) { return json(res, { ok: false, error: e.message }, 400); } }
    if (P && u.pathname === '/api/tone') {
      const d = await bodyJson(req); let r;
      try { r = resolveTone(String(d.tone || '')); } catch (e) { return json(res, { ok: false, error: e.message }, 400); }
      const t = themeCss(r.spec, r.name);
      fs.mkdirSync(path.join(jobDir, 'kit'), { recursive: true }); fs.writeFileSync(path.join(jobDir, 'kit', `theme-${r.name}.css`), t.css);
      const job = readJob(); job.theme = `kit/theme-${r.name}.css`; writeJob(job);
      return json(res, { ok: true, name: r.name, notes: t.notes });
    }
    if (P && u.pathname === '/api/upload') return json(res, await saveUpload(req, uploadsDir, u.searchParams.get('name'), MEDIA, 80 * 1048576).then((r) => (r.ok ? { ok: true, name: r.name } : r)));
    if (P && u.pathname === '/api/reference') {
      const r = await saveUpload(req, refsDir, u.searchParams.get('name'), REFS, 200 * 1048576);
      if (!r.ok) return json(res, r);
      const work = path.join(jobDir, '.merry-work', 'refs'); fs.mkdirSync(work, { recursive: true });
      const ref = await readReference(r.file, work);
      const job = readJob(); job.refs = [...new Set([...(job.refs || []), `refs/${r.name}`])]; job.refTones = [...new Set([...(job.refTones || []), ...ref.tones])].slice(0, 8); writeJob(job);
      /* 내용은 서버가 읽지 않는다: Claude 세션이 자료를 직접 읽어 창고에 "확인 전"으로 넣도록 요청을 쌓는다 */
      const readable = /\.(pdf|pptx|html?)$/i.test(r.name); let refReq = null;                  /* 그림에서는 내용을 읽을 것이 없다 */
      if (readable) refReq = chatAdd({ from: 'user', queued: true, file: r.file, text: `레퍼런스 자료 "${r.name}" 을 올렸습니다. 이 자료를 읽고 (1) 다시 쓸 값(실적·수치·기관 정보)을 덱의 사실 값 창고(facts/)에 verifiedBy 를 비운 채로 넣고, (2) 장 구성과 문장 투에서 참고할 점을 정리해, 무엇을 넣었는지 알려 주세요. 자료의 내용은 이 덱 밖으로 옮기지 않습니다.` });
      chatAdd({ from: 'bot', text: `레퍼런스 "${r.name}" 을 받았습니다.`, sub: `색은 바로 읽었습니다${ref.tones.length ? ` (${ref.tones.join(', ')})` : ' (읽은 색 없음)'}. ${readable ? '내용(실적·수치)은 Claude 세션이 읽어 "확인 전" 값으로 넣습니다.' : ''}` });
      if (refReq) dispatch(refReq);
      return json(res, { ok: true, name: r.name, kind: ref.kind, tones: ref.tones, notes: ref.notes });
    }
    if (P && u.pathname === '/api/slot') {
      const d = await bodyJson(req); const job = readJob(); job.assets = job.assets || {};
      if (typeof d.slot !== 'string' || !/^[\w.:-]{1,80}$/.test(d.slot)) return json(res, { ok: false, error: '자리 이름이 올바르지 않습니다' }, 400);
      if (!d.file && !d.upload) { delete job.assets[d.slot]; writeJob(job); return json(res, { ok: true }); }
      const f = d.upload ? inside(uploadsDir, String(d.upload)) : inside(imagesDir, String(d.file));
      if (!f) return json(res, { ok: false, error: d.upload ? '올린 파일을 찾지 못했습니다' : '사진 폴더에 없는 파일입니다' }, 400);
      job.assets[d.slot] = d.upload ? path.relative(jobDir, f) : f; writeJob(job); return json(res, { ok: true });
    }
    if (P && u.pathname === '/api/text') {
      const d = await bodyJson(req); const job = readJob(); const p = job.pages[Number(d.page) - 1];
      if (!p) return json(res, { ok: false, error: '그 장을 찾지 못했습니다.' });
      const r = applyTextEdit(path.resolve(jobDir, job.htmlDir || '.', p.html), { old: String(d.old || ''), text: String(d.text || ''), k: Number(d.k), n: Number(d.n) });
      return json(res, r.ok ? { ok: true, message: r.where === 'same' ? '바뀐 것이 없습니다.' : `${d.page}쪽의 ${r.where}을 고쳤습니다.` } : r);
    }
    if (P && u.pathname === '/api/case') {
      const d = await bodyJson(req); const c = cleanCase(d); const job = readJob();
      if (!c.name) return json(res, { ok: false, error: '기업 이름을 적어 주세요.' });
      let pg = findCasesPage(job, jobDir); let added = false;
      if (!pg) {
        /* 사례 장이 없으면 예시 장을 맨 끝 장 앞에 넣는다 */
        const dir = path.resolve(jobDir, job.htmlDir || '.'); const name = `${String(job.pages.length + 1).padStart(2, '0')}-cases.html`;
        fs.copyFileSync(path.join(ROOT, 'proposal', 'templates', 'cases.html'), path.join(dir, name));
        job.pages.splice(Math.max(1, job.pages.length - 1), 0, { html: name }); pg = { file: path.join(dir, name), n: job.pages.findIndex((x) => x.html === name) + 1 }; added = true;
      }
      let cs = readCases(pg.file);
      if (!cs) return json(res, { ok: false, error: '사례 장의 자료 블록을 읽지 못했습니다. 그 장의 "바꿀 곳"을 직접 고쳐 주세요.' });
      let cleared = 0;
      if (!job.casesTouched) { cleared = cs.length; cs = []; job.casesTouched = true; }          /* 처음 넣을 때 지어낸 예시는 지운다 */
      if (cs.length >= MAX_CASES) return json(res, { ok: false, error: `한 장에 사례는 ${MAX_CASES}개까지입니다. 하나를 빼거나, 사례 장을 하나 더 만들어 달라고 요청해 주세요.` });
      const slot = nextSlot(cs); cs.push({ slot, ...c });
      if (!writeCases(pg.file, cs)) return json(res, { ok: false, error: '사례를 적지 못했습니다.' });
      job.assets = job.assets || {};
      const f = d.upload ? inside(uploadsDir, String(d.upload)) : null;
      if (f) job.assets[slot] = path.relative(jobDir, f); else delete job.assets[slot];
      writeJob(job);
      return json(res, { ok: true, added, slot, message: `${pg.n}쪽에 "${c.name}" 을 넣었습니다 (${cs.length}/${MAX_CASES}).${cleared ? ` 예시 사례 ${cleared}개는 지웠습니다.` : ''}${f ? '' : ' 사진은 그 칸을 눌러 넣을 수 있습니다.'}${added ? ' 사례 장을 새로 만들었습니다.' : ''}` });
    }
    if (P && u.pathname === '/api/case/delete') {
      const d = await bodyJson(req); const job = readJob(); const pg = findCasesPage(job, jobDir); const cs = pg && readCases(pg.file);
      if (!cs) return json(res, { ok: false, error: '사례 장을 읽지 못했습니다.' });
      const left = cs.filter((c) => c.slot !== d.slot);
      if (left.length === cs.length) return json(res, { ok: false, error: '그 사례를 찾지 못했습니다.' });
      writeCases(pg.file, left); if (job.assets) delete job.assets[d.slot]; job.casesTouched = true; writeJob(job);
      return json(res, { ok: true });
    }
    if (P && u.pathname === '/api/chat') {
      const d = await bodyJson(req); const text = String(d.text || '').replace(/[\u0000-\u0008\u000b-\u001f]/g, ' ').trim().slice(0, 2000);
      if (!text) return json(res, { ok: false, error: '요청할 내용을 적어 주세요.' });
      const f = d.file ? inside(uploadsDir, String(d.file)) : null;
      const req2 = chatAdd({ from: 'user', queued: true, shown: true, text, file: f || '' });
      if (!dispatch(req2)) chatAdd({ from: 'bot', text: 'Claude 세션에 전달했습니다.', sub: '이 PC 에서 Claude CLI 를 찾지 못해 바로 처리하지 못합니다. 세션이 요청을 읽고 있으면 처리됩니다.' });
      return json(res, { ok: true });
    }
    if (P && u.pathname === '/api/chat/cancel') {
      queue.length = 0;
      return json(res, { ok: !!(worker.cancel && worker.cancel()) });
    }
    if (P && u.pathname === '/api/build') {
      if (building) return json(res, { ok: false, summary: '이미 만드는 중입니다.' });
      building = true; const lines = []; const log = console.log; console.log = (s) => { lines.push(String(s)); };
      let code = 1;
      try { code = await build({ job: jobFile }); } finally { console.log = log; building = false; }
      const all = lines.join('\n'); const out = (/^DONE[^:]*: (.+)$/m.exec(all) || [])[1] || null; if (out) lastOut = out.trim();
      const errs = lines.filter((l) => /^\s+ERROR/.test(l)).length; const warns = lines.filter((l) => /^\s+warn /.test(l)).length;
      const head = code === 0 ? '덱을 만들었습니다. 모든 장이 열리는 것을 확인했습니다.' : code === 2 ? `고쳐야 할 곳이 ${errs}군데 있어 만들지 않았습니다.` : code === 4 ? '덱을 만들었지만 일부 장은 열리는지 확인하지 못했습니다.' : '만들지 못했습니다.';
      const detail = lines.filter((l) => /^page \d+|^\s+ERROR|^\s+warn /.test(l)).filter((l, i, a) => !/^page/.test(l) || /ERROR|warn /.test(a[i + 1] || '')).map((l) => l.replace(/^page (\d+):.*$/, '$1쪽').trim()).slice(0, 14).join('\n');
      return json(res, { ok: code === 0, code, out: lastOut, summary: `${head}${warns ? `\n살펴볼 곳 ${warns}군데.` : ''}${detail ? `\n\n${detail}` : ''}` });
    }
    return send(res, 404, 'text/plain', 'not found');
  } catch (e) { return json(res, { ok: false, error: e.message, summary: e.message }, 500); }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log(`작업대: http://127.0.0.1:${PORT}/   (이 PC 에서만 열립니다. 끝내려면 Ctrl+C)`);
  console.log(`  job: ${jobFile}`); console.log(`  사진 폴더: ${imagesDir || '(없음: 작업대에서 파일을 올리거나 --images 로 지정)'}`);
  console.log(worker.available ? `  채팅 요청: Claude CLI 가 바로 처리합니다 (${worker.bin})` : `  채팅 요청 받기: node proposal/chat.mjs --job ${jobFile} --wait`);
});
