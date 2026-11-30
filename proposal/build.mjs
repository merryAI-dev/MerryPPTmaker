#!/usr/bin/env node
/* 덱 빌드: 페이지(HTML)들을 한 파일짜리 웹 발표로 묶고, 장마다 실제로 그려서 확인한다.
   ppt-html 의 html2ppt.ps1 / check-html.ps1 흐름을 옮긴 것이다(PowerPoint 호스트 대신 브라우저 덱 틀).

     node proposal/build.mjs --job deck/job.json            전체 빌드
     node proposal/build.mjs --check deck/pages/03-kpi.html  한 장만 몇 초 만에 확인

   끝나는 값: 0 다 됨 · 2 장을 고쳐야 함 · 3 입력이나 이 PC 로는 할 수 없음 · 4 만들었지만 살아 있는지 확인 못 함 · 1 예상 못 한 오류 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Browser, findChrome, toUrl } from './lib/chrome.mjs';
import { preparePage, standalone, fontsFor, ROOT, KIT } from './lib/page.mjs';
import { probeScript, judgePage } from './lib/checks.mjs';
import { themeCss, resolveTone, proposalTokens, isColor } from './lib/theme.mjs';
import { loadFacts, fillFacts, applyBlind, findLeaks, findMismatches, findHeadingDrift } from './lib/facts.mjs';

class Stop extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function parseArgs(argv) {
  const a = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const k = argv[i];
    if (!k.startsWith('--')) { a._.push(k); continue; }
    const name = k.slice(2);
    if (['blind', 'force', 'no-web-check', 'keep'].includes(name)) a[name] = true;
    else { a[name] = argv[i + 1]; i += 1; }
  }
  return a;
}

export function parseCanvas(v) {
  if (!v || v === '16:9') return { w: 1280, h: 720 };
  if (/^a4$/i.test(v)) return { w: 1123, h: 794 };           /* A4 가로, 96dpi */
  if (v === '4:3') return { w: 960, h: 720 };
  const m = /^(\d{3,4})\s*[x×]\s*(\d{3,4})$/i.exec(String(v));
  if (!m) throw new Stop(3, `BAD-CANVAS: canvas 는 16:9, 4:3, A4 또는 "1280x720" 꼴이어야 합니다: ${v}`);
  return { w: Number(m[1]), h: Number(m[2]) };
}

/** 테마: CSS 파일 경로 · 키트 테마 이름(cobalt 등) · 실측 프리셋(mysc-navy 등) · 톤 #RRGGBB */
export function resolveTheme(theme, options, baseDir) {
  const notes = [];
  if (theme && /\.css$/i.test(theme)) {
    const f = path.resolve(baseDir, theme);
    if (!fs.existsSync(f)) throw new Stop(3, `NO-THEME: 테마 파일이 없습니다: ${f}`);
    return { name: path.basename(f, '.css'), css: withProposalTokens(fs.readFileSync(f, 'utf8'), options), notes };
  }
  const kitFile = theme && path.join(KIT, `theme-${theme}.css`);
  if (kitFile && fs.existsSync(kitFile)) return { name: theme, css: withProposalTokens(fs.readFileSync(kitFile, 'utf8'), options), notes };
  let r;
  try { r = resolveTone(theme, options || {}); } catch (e) { throw new Stop(3, e.message); }
  const t = themeCss(r.spec, r.name);
  return { name: r.name, css: t.css, notes: t.notes };
}
/* 손으로 쓴 테마에는 제안서용 값(--pp-*)이 없다: 그 테마의 강조색에서 만들어 덧붙인다 */
function withProposalTokens(css, options = {}) {
  if (/--pp-band\s*:/.test(css)) return css;
  const get = (k) => (new RegExp(`--ph-${k}\\s*:\\s*([^;]+);`).exec(css)?.[1] || '').trim();
  const accent = get('accent');
  if (!isColor(accent)) return css;
  const pp = proposalTokens(options || {}, { accent });
  return `${css}\n:root {\n${Object.entries(pp).map(([k, v]) => `  --pp-${k}: ${v};`).join('\n')}\n}\n`;
}

function workDir(base, kind) {
  const root = path.join(base, '.merry-work');
  fs.mkdirSync(root, { recursive: true });
  /* 사흘 넘은 작업 폴더는 치운다. 이번 것은 들여다볼 수 있게 남긴다 */
  for (const d of fs.readdirSync(root)) {
    const p = path.join(root, d);
    try { if (Date.now() - fs.statSync(p).mtimeMs > 3 * 86400e3) fs.rmSync(p, { recursive: true, force: true }); } catch { /* 쓰는 중일 수 있다 */ }
  }
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const dir = path.join(root, `${kind}-${stamp}-${crypto.randomBytes(2).toString('hex')}`);
  fs.mkdirSync(path.join(dir, 'pages'), { recursive: true });
  return dir;
}

/* 원본을 덮어쓰지 않는다. 잠겨 있으면 (2)..(4) 를 붙여 본다 */
function deliver(tmp, out, sources) {
  let target = out;
  if (sources.includes(path.resolve(out))) target = out.replace(/(\.[^.]+)$/, '_web$1');
  for (let i = 1; i <= 4; i += 1) {
    const t = i === 1 ? target : target.replace(/(\.[^.]+)$/, ` (${i})$1`);
    try { fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(tmp, t); return t; } catch { /* 다음 이름 */ }
  }
  return null;
}

function toJpeg(png, jpg, width) {
  /* macOS 의 sips 가 있으면 뷰어용 그림을 줄여 JPEG 로 넣는다. 없으면 PNG 그대로 */
  try { execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82', '--resampleWidth', String(width), png, '--out', jpg], { stdio: 'ignore' }); return fs.existsSync(jpg) ? jpg : null; } catch { return null; }
}
const b64 = (f) => fs.readFileSync(f).toString('base64');
const jsString = (s) => JSON.stringify(s).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

async function contactSheet(browser, shots, out) {
  const cols = shots.length <= 4 ? 2 : shots.length <= 9 ? 3 : 4; const cell = shots.length <= 9 ? 640 : 480;
  const html = `<!DOCTYPE html><meta charset="utf-8"><style>body{margin:0;background:#222;font:12px sans-serif;color:#ddd;width:${cols * (cell + 12) + 12}px}
  .c{display:inline-block;margin:12px 0 0 12px;width:${cell}px;vertical-align:top}.c img{width:100%;display:block;background:#fff}.c span{display:block;padding:3px 0 0}</style>
  ${shots.map((s) => `<div class="c"><img src="${toUrl(s.png)}"><span>${s.label}</span></div>`).join('')}<div style="height:12px"></div>`;
  const f = path.join(path.dirname(out), 'sheet.html'); fs.writeFileSync(f, html);
  const rows = Math.ceil(shots.length / cols); const ratio = shots[0].h / shots[0].w;
  await browser.setViewport(cols * (cell + 12) + 12, Math.ceil(rows * (cell * ratio + 12 + 20) + 12), 1);
  await browser.open(f, { settleMs: 300 });
  await browser.screenshot(out);
}

export async function build(opts) {
  const report = []; const say = (s = '') => { report.push(s); console.log(s); };
  const result = { ok: false, out: null, pdf: null, workDir: null, theme: null, canvas: null, pages: [], notes: [], warnings: [], webCheck: null, error: null };
  let browser = null; let code = 1; let work = null;
  try {
    /* ── 입력 ─────────────────────────────────────────── */
    let job; let jobDir;
    if (opts.check) {
      const f = path.resolve(opts.check);
      if (!fs.existsSync(f)) throw new Stop(3, `NO-PAGE: 페이지가 없습니다: ${f}`);
      jobDir = path.dirname(f);
      job = { title: path.basename(f), pages: [{ html: path.basename(f) }], canvas: opts.canvas, theme: opts.theme, checkOnly: true };
    } else {
      if (!opts.job) throw new Stop(3, 'NO-JOB: --job <job.json> 또는 --check <page.html> 이 필요합니다.');
      const jf = path.resolve(opts.job);
      if (!fs.existsSync(jf)) throw new Stop(3, `NO-JOB: job 파일이 없습니다: ${jf}`);
      try { job = JSON.parse(fs.readFileSync(jf, 'utf8')); } catch (e) { throw new Stop(3, `BAD-JOB: job 파일을 읽지 못했습니다 (${e.message}).`); }
      jobDir = path.dirname(jf);
    }
    if (!Array.isArray(job.pages) || !job.pages.length) throw new Stop(3, 'BAD-JOB: pages 가 비어 있습니다.');
    const htmlDir = path.resolve(jobDir, job.htmlDir || '.');
    const canvas = parseCanvas(opts.canvas || job.canvas);
    const scale = Math.max(1, Math.min(4, Number(job.pictureScale || 2)));
    const settleMs = Number(opts.settle ?? job.settleMs ?? 400);
    const blindOn = !!(opts.blind || job.blindOn);
    const blindMap = job.blind && typeof job.blind === 'object' ? job.blind : {};
    const pages = job.pages.map((p, i) => {
      if (!p || !p.html) throw new Stop(3, `BAD-JOB: ${i + 1}번째 pages 항목에 "html" 이 없습니다.`);
      const file = path.resolve(htmlDir, p.html);
      if (!fs.existsSync(file)) throw new Stop(3, `NO-PAGE: 페이지가 없습니다: ${file}`);
      return { n: i + 1, id: p.id || `p${i + 1}`, file, notes: p.notes || '', titleOverride: p.title || '', clicks: (job.testClicks || []).filter((c) => Number(c.slide) === i + 1) };
    });
    if (pages.length > 60) say(`WARNING: ${pages.length}장입니다. 40장이 넘으면 슬라이드 고르기에 작은 그림이 빠집니다.`);
    work = workDir(jobDir, opts.check ? 'check' : 'build'); result.workDir = work; result.canvas = canvas;

    const theme = resolveTheme(opts.theme || job.theme, job.themeOptions, jobDir);
    result.theme = theme.name;
    for (const n of theme.notes) { say(`note: 테마 — ${n}`); result.notes.push(n); }

    /* 사진 자리에 넣을 파일: job 의 assets { "자리 이름": "파일 경로" } */
    const assets = {};
    for (const [slot, f] of Object.entries(job.assets || {})) if (f) assets[slot] = path.resolve(jobDir, String(f).replace(/^~/, os.homedir()));
    const store = loadFacts(job.facts ? path.resolve(jobDir, job.facts) : undefined);
    const state = (() => {
      if (!job.state) return {};
      try { return JSON.parse(fs.readFileSync(path.resolve(jobDir, job.state), 'utf8')).states || {}; } catch { say(`note: 보관한 값 파일을 읽지 못해 넣지 않았습니다 (${job.state})`); return {}; }
    })();

    if (!findChrome()) throw new Stop(3, 'NO-BROWSER: Chrome·Edge·Chromium 을 찾지 못했습니다. 장을 그려서 확인할 수 없어 멈춥니다. MERRY_CHROME 에 실행 파일 경로를 넣어 주세요.');
    browser = await Browser.start(canvas);

    /* ── 장마다: 준비 → 그리기 → 재기 ────────────────── */
    let problem = false; let projectsUnverified = false; const usedFacts = new Set(); const unknownFacts = new Set(); const allCss = [theme.css];
    const prepared = [];
    for (const p of pages) {
      const prep = preparePage(p.file, {
        themeCss: theme.css,
        state: /^[A-Za-z0-9%\-_.!~*'()]+$/.test(state[p.n] || '') ? state[p.n] : '',
        assets,
        transform: (html) => {
          const r = fillFacts(html, store, { blind: blindOn });
          r.used.forEach((k) => usedFacts.add(k)); r.unknown.forEach((k) => unknownFacts.add(k));
          if (r.projectsUnverified) projectsUnverified = true;
          return blindOn ? applyBlind(r.html, blindMap) : r.html;
        },
      });
      allCss.push(...prep.cssTexts);
      prepared.push({ p, prep });
    }
    const fonts = fontsFor(allCss);
    if (fonts.left.length) { const m = `넣어 둔 파일이 없는 글꼴은 보는 PC 의 것을 씁니다: ${fonts.left.join(', ')}`; say(`note: ${m}`); result.notes.push(m); }

    const deckId = crypto.createHash('sha1').update(pages.map((p) => p.file).join('|') + (job.title || '')).digest('hex').slice(0, 12);
    const shots = [];
    for (const { p, prep } of prepared) {
      const free = /\bph-free\b/.test(/<html\b[^>]*>/i.exec(prep.html)?.[0] || '');
      const title = p.titleOverride || prep.title;
      const manifest = { id: deckId, n: p.n, total: pages.length, slides: prepared.map((x) => ({ n: x.p.n, title: x.p.titleOverride || x.prep.title, thumb: '' })) };
      const file = path.join(work, 'pages', `page_${String(p.n).padStart(2, '0')}.html`);
      fs.writeFileSync(file, standalone(prep.html, fonts.css, manifest));
      const png = path.join(work, `page_${String(p.n).padStart(2, '0')}.png`);
      say(`page ${p.n}: ${p.file}  ->  ${canvas.w} x ${canvas.h} px${free ? '  [자유 페이지]' : ''}`);
      let info = null; let consoleErrors = []; let failed = '';
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        try {
          await browser.setViewport(canvas.w, canvas.h, scale);
          await browser.open(file, { settleMs });
          info = JSON.parse(await browser.evaluate(probeScript()));
          consoleErrors = [...browser.errors];
          await browser.screenshot(png);
          /* 눌러 보는 시험: 페이지가 화면에 나온 것처럼 만든 뒤 사람이 누르듯 입력을 넣는다 */
          if (p.clicks.length) {
            await browser.evaluate('window.pptHtmlOnShow && window.pptHtmlOnShow(), 1'); await sleep(700);
            for (const c of p.clicks) {
              if (c.eval) say(`    eval: ${c.eval} => ${await browser.evaluate(`(function(){try{var v=(${c.eval});return typeof v==="string"?v:JSON.stringify(v);}catch(e){return "EVAL ERROR: "+e.message;}})()`)}`);
              else if (c.key) await browser.key(Number(c.key));
              else await browser.click(Number(c.x), Number(c.y), Number(c.hold || 60));
              await sleep(Number(c.wait ?? 900));
            }
            const after = await browser.evaluate('(window.__ihErr||[]).join(" | ")');
            const cp = path.join(work, `click_${String(p.n).padStart(2, '0')}.png`);
            await browser.screenshot(cp);
            say(`    look  눌러 본 뒤의 그림: ${cp}`);
            if (after && after !== info.errors) info.errors = after;
          }
          failed = ''; break;
        } catch (e) {
          failed = e.message;
          const restarted = await browser.ensure().catch(() => false);
          if (restarted) say('    note: 확인용 브라우저가 도중에 멈춰 다시 띄웠습니다');
          else break;
        }
      }
      const row = { n: p.n, id: p.id, html: p.file, title, canvas, picture: null, free, scrolls: false, errors: 0, warnings: 0, live: null, bg: '#FFFFFF', text: '', chapter: '', notes: p.notes };
      if (failed || !info) {
        say(`    ERROR 이 장을 그리지 못했습니다: ${failed}`); problem = true; row.errors = 1;
      } else {
        const bytes = Buffer.byteLength(prep.html);
        const j = judgePage(info, { consoleErrors, remote: prep.remote, missing: prep.missing, free, canvas, bytes });
        for (const l of j.lines) say(`    ${l.level === 'note' ? 'note:' : l.level.padEnd(5)} ${l.text}`);
        say(`    picture (${scale}x): ${png}   background ${info.bg || '#FFFFFF'}`);
        row.picture = png; row.scrolls = j.scrolls; row.bg = info.bg || '#FFFFFF'; row.text = info.text; row.chapter = info.meta.chapter; row.toc = info.meta.toc;
        row.errors = j.lines.filter((l) => l.level === 'ERROR').length; row.warnings = j.lines.filter((l) => l.level === 'warn').length;
        if (j.problem) problem = true;
        shots.push({ png, label: `${p.n}. ${title}`, w: canvas.w, h: canvas.h });
      }
      row.prep = prep; result.pages.push(row);
    }

    /* ── 덱 전체: 사실 값, 블라인드, 장 이름 ───────────── */
    const deckLines = [];
    for (const c of store.conflicts) deckLines.push(['ERROR', `사실 값이 파일마다 다릅니다 — ${c}`]);
    for (const k of unknownFacts) deckLines.push(['ERROR', `창고에 없는 값을 가리킵니다: {{fact:${k}}} (창고: ${store.dir})`]);
    const labelled = result.pages.map((r) => ({ label: `${r.n}쪽`, text: r.text || '', chapter: r.chapter || '' }));
    for (const m of findMismatches(labelled, store, { blind: blindOn })) deckLines.push(['warn', `숫자가 어긋납니다 — ${m}`]);
    for (const m of findHeadingDrift(labelled)) deckLines.push(['warn', m]);
    if (blindOn) {
      for (const r of result.pages) { const leaks = findLeaks(r.text || '', blindMap); if (leaks.length) deckLines.push(['ERROR', `블라인드판 ${r.n}쪽에 실명이 남았습니다: ${leaks.join(', ')}`]); }
      if (!Object.keys(blindMap).length) deckLines.push(['warn', '블라인드판인데 바꿀 이름 목록(job 의 blind)이 비어 있습니다']);
    }
    const unverified = [...usedFacts].map((k) => store.facts.get(k)).filter((f) => f && !f.verifiedBy);
    if (unverified.length) deckLines.push(['note', `사람이 아직 확인하지 않은 값을 썼습니다: ${unverified.map((f) => `${f.label || f.key}(${f.key})`).join(', ')}`]);
    if (projectsUnverified) deckLines.push(['note', '실적 표에 사람이 아직 확인하지 않은 줄이 있습니다: 제출 전 계약서와 대조하세요']);
    if (deckLines.length) say('deck:');
    for (const [level, text] of deckLines) {
      say(`    ${level === 'note' ? 'note:' : level.padEnd(5)} ${text}`);
      if (level === 'ERROR') problem = true; else if (level === 'warn') result.warnings.push(text); else result.notes.push(text);
    }

    if (shots.length > 1) {
      const sheet = path.join(work, 'all_pages.png');
      try { await contactSheet(browser, shots, sheet); say(`all pages on one sheet (먼저 이 그림을 보세요): ${sheet}`); result.sheet = sheet; } catch (e) { say(`note: 한 장에 모은 그림을 만들지 못했습니다 (${e.message})`); }
    }

    if (job.checkOnly) {
      if (problem) { say('RESULT: 고쳐야 할 곳이 있습니다 (위의 ERROR 줄).'); code = 2; }
      else { say('RESULT: 막는 문제는 없습니다. 배치는 그림을 보고 판단하세요. warn 줄은 볼 가치가 있습니다.'); result.ok = true; code = 0; }
      return code;
    }
    if (problem && !opts.force) {
      say('장을 고친 뒤에 덱으로 묶을 수 있습니다 (위의 ERROR 줄): 파일이 없거나, 스크립트가 실패하거나, 내용이 캔버스를 넘칩니다. 그래도 묶으려면 --force.');
      code = 2; return code;
    }
    if (problem) { say('문제가 있지만 --force 가 있어 그대로 묶습니다.'); result.warnings.push('문제가 남은 채로 묶었습니다 (--force)'); }

    /* ── 한 파일로 묶기 ───────────────────────────────── */
    const deck = {
      title: job.title || '발표', id: deckId, w: canvas.w, h: canvas.h, minutes: Number(job.minutes || 0), shareUrl: job.shareUrl || '', fontsCss: fonts.css,
      slides: [], pages: [],
    };
    for (const r of result.pages) {
      let image = '';
      if (r.picture) {
        const jpg = toJpeg(r.picture, r.picture.replace(/\.png$/, '.jpg'), canvas.w);
        image = jpg ? `data:image/jpeg;base64,${b64(jpg)}` : `data:image/png;base64,${b64(r.picture)}`;
      }
      deck.slides.push({ n: r.n, id: r.id, title: r.title, image, text: (r.text || '').slice(0, 400), notes: r.notes, state: /^[A-Za-z0-9%\-_.!~*'()]+$/.test(state[r.n] || '') ? state[r.n] : '' });
      deck.pages.push({ bg: r.bg, html: r.prep.html });
    }
    const tpl = fs.readFileSync(path.join(ROOT, 'proposal', 'shell', 'viewer.html'), 'utf8');
    const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const mark = '/*__DECK__*/null';
    if (!tpl.includes(mark)) throw new Error('뷰어 틀에 자료 표식이 없습니다');
    const html = tpl.replace('__TITLE__', () => esc(deck.title)).replace('__PAGE_SIZE__', () => `${canvas.w}px ${canvas.h}px`).replace(mark, () => jsString(deck));
    const tmp = path.join(work, 'deck.html'); fs.writeFileSync(tmp, html);
    const bytes = fs.statSync(tmp).size;
    if (bytes > 40 * 1048576) { const m = `웹 버전이 ${Math.round(bytes / 1048576)}MB 입니다. 큰 그림과 영상을 줄이세요.`; say(`WARNING: ${m}`); result.warnings.push(m); }
    const out = path.resolve(jobDir, job.out || 'deck.html');
    const written = deliver(tmp, out, pages.map((p) => p.file));
    if (!written) { say(`WARNING: ${out} 에 쓰지 못했습니다. 웹 버전은 여기 있습니다: ${tmp}`); result.out = tmp; } else result.out = written;

    /* ── 묶은 파일이 실제로 도는지: 장마다 열어 살아 있는지 본다 ── */
    let liveOk = 0; const liveBad = [];
    if (opts['no-web-check']) { say('web version not checked in a browser: --no-web-check'); result.webCheck = { checked: false }; }
    else {
      try {
        await browser.setViewport(canvas.w, canvas.h + 44, 1);
        await browser.open(result.out, { settleMs: 600, loadMs: 60000 });
        for (const r of result.pages) {
          await browser.evaluate(`location.hash=${JSON.stringify('#' + r.id)},1`);
          let st = '';
          for (let i = 0; i < 25; i += 1) {                    /* 10 초 */
            await sleep(400);
            st = await browser.evaluate(`(function(){var fs=document.querySelectorAll("#stage iframe"),i,f,d;for(i=0;i<fs.length;i++){f=fs[i];if(f.style.display!=="none"){try{d=f.contentDocument;if(!d||!d.body){return "noframe";}return (d.body.getAttribute("data-ih-ready")==="1"&&f.style.visibility==="visible"?"ready":"notready")+"|"+(d.documentElement.getAttribute("data-ih-err")||"");}catch(e){return "blocked|"+e.message;}}}return "noframe";})()`);
            if (st.startsWith('ready')) break;
          }
          const [how, err] = st.split('|');
          r.live = how === 'ready' && !err;
          if (r.live) liveOk += 1; else liveBad.push(`${r.n}쪽 (${how}${err ? `: ${err}` : ''})`);
        }
        result.webCheck = { checked: true, slides: result.pages.length, liveOk, notLive: liveBad };
        say(liveBad.length ? `web version: ${liveOk}/${result.pages.length} LIVE. NOT LIVE: ${liveBad.join(', ')}` : `web version: ${liveOk}/${result.pages.length} LIVE (불러옴, 스크립트 실행, 스크립트 오류 없음)`);
      } catch (e) { say(`web version not checked in a browser: ${e.message}`); result.webCheck = { checked: false, why: e.message }; }
    }

    /* ── PDF: 장마다 글자가 살아 있는 채로 한 쪽씩 ───── */
    const pdfOut = opts.pdf || job.pdf;
    if (pdfOut) {
      try {
        const frames = result.pages.map((r) => `<iframe src="${toUrl(path.join(work, 'pages', `page_${String(r.n).padStart(2, '0')}.html`))}"></iframe>`).join('');
        const pf = path.join(work, 'print.html');
        fs.writeFileSync(pf, `<!DOCTYPE html><meta charset="utf-8"><style>@page{size:${canvas.w}px ${canvas.h}px;margin:0}html,body{margin:0}iframe{display:block;width:${canvas.w}px;height:${canvas.h}px;border:0;page-break-after:always;break-after:page}</style>${frames}`);
        await browser.setViewport(canvas.w, canvas.h, 1);
        await browser.open(pf, { settleMs: Math.max(1500, settleMs * 2), loadMs: 120000 });
        const ptmp = path.join(work, 'deck.pdf');
        await browser.pdf(ptmp, { wIn: canvas.w / 96, hIn: canvas.h / 96 });
        const count = (fs.readFileSync(ptmp, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
        const pw = deliver(ptmp, path.resolve(jobDir, pdfOut === true ? 'deck.pdf' : pdfOut), []);
        result.pdf = pw || ptmp;
        say(`pdf: ${result.pdf}  (${count}쪽${count !== result.pages.length ? ` — 장 수 ${result.pages.length} 와 다릅니다` : ''})`);
        if (count !== result.pages.length) result.warnings.push(`PDF 쪽수(${count})가 장 수(${result.pages.length})와 다릅니다`);
      } catch (e) { say(`pdf not made: ${e.message}`); result.warnings.push(`PDF 를 만들지 못했습니다: ${e.message}`); }
    }

    result.ok = true;
    if (result.webCheck && result.webCheck.checked && !liveBad.length) { say(`DONE: ${result.out}`); say('이 PC 의 헤드리스 브라우저에서 모든 장이 살아 있는 것을 확인했습니다. 배치는 그림을 보고 판단하세요. 사람이 실제 화면에서 눌러 본 것은 아닙니다.'); code = 0; }
    else if (result.webCheck && result.webCheck.checked) { say(`DONE, 하지만 살아 있는지 확인하지 못한 장이 있습니다: ${result.out}`); code = 4; }
    else { say(`DONE (브라우저에서 확인하지 않음): ${result.out}`); code = 4; }
    return code;
  } catch (e) {
    if (e instanceof Stop) { say(`STOP: ${e.message}`); result.error = e.message; code = e.code; }
    else { say(`UNEXPECTED: ${e.stack || e.message}`); result.error = e.message; code = 1; }
    return code;
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (work) {
      for (const r of result.pages) delete r.prep;
      result.exit = code;
      fs.writeFileSync(path.join(work, 'page-report.txt'), report.join('\n') + '\n');
      fs.writeFileSync(path.join(work, 'result.json'), JSON.stringify(result, (k, v) => (k === 'text' ? undefined : v), 1));
      console.log(`Details: ${path.join(work, 'result.json')}`);
    }
  }
}

if (import.meta.url === toUrl(process.argv[1] || '')) {
  const code = await build(parseArgs(process.argv.slice(2)));
  process.exit(code);
}
