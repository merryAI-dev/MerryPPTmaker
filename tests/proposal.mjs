#!/usr/bin/env node
/* 제안서 키트 시험. 코드 검사가 아니라 실행 검증이다: 실제로 빌드하고, 묶은 파일을 브라우저로 열어 눌러 본다.
   검사마다 "막아야 할 것을 일부러 넣으면 막히는가"를 함께 본다(막는 장치가 없어도 통과하는 시험은 시험이 아니다).

     node tests/proposal.mjs

   브라우저가 없는 곳에서는 그리는 시험을 건너뛰고 "재지 못함"으로 적는다(통과로 치지 않는다). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { themeTokens, themeCss, resolveTone, contrast, PRESETS } from '../proposal/lib/theme.mjs';
import { loadFacts, fillFacts, applyBlind, findLeaks, findMismatches, findHeadingDrift, importProjects, projectRows } from '../proposal/lib/facts.mjs';
import { inlinePage } from '../proposal/lib/inline.mjs';
import { Browser, findChrome } from '../proposal/lib/chrome.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'merry-proposal-'));
const NODE = process.execPath;
let failed = 0; let unmeasured = 0;
const check = (name, ok, detail = '') => { console.log(`  ${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`); if (!ok) failed += 1; };
const skip = (name, why) => { console.log(`  · 재지 못함: ${name} — ${why}`); unmeasured += 1; };
const run = (args, env = {}) => spawnSync(NODE, args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, MERRY_FACTS_DIR: path.join(TMP, 'facts'), ...env }, timeout: 300000 });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('\n제안서 키트 시험\n');

/* ── 1. 테마: 톤 하나에서 변수 전부 ─────────────────── */
console.log('테마');
{
  const upstream = [...fs.readFileSync(path.join(ROOT, 'third_party/pphtml/assets/kit/theme-cobalt.css'), 'utf8').matchAll(/--ph-([\w-]+)\s*:/g)].map((m) => m[1]);
  const t = themeTokens({ accent: '#0B6E4F' });
  check('만든 테마의 변수 이름과 순서가 키트 테마와 같다', JSON.stringify(Object.keys(t.tokens)) === JSON.stringify(upstream), `${Object.keys(t.tokens).length}개`);
  let bad = [];
  for (const tone of ['#0B6E4F', '#F04E00', '#FFE04A', '#101418', '#7A1FA2', '#00B8D9']) {
    const x = themeTokens({ accent: tone }).tokens;
    if (contrast(x.ink, x.bg) < 4.5 || contrast(x['accent-deep'], x.bg) < 4.5) bad.push(tone);
  }
  check('어떤 톤이든 본문 글자와 강조 글자의 대비가 4.5:1 이상', !bad.length, bad.join(','));
  const weak = themeTokens({ accent: '#FFE04A', ink: '#DDDDDD' });
  check('대비가 낮은 글자색은 받지 않고 그 사실을 알린다', weak.tokens.ink === '#111827' && weak.notes.length >= 2);
  check('프리셋과 색 하나 모두 받는다', resolveTone('mysc-orange').name === 'mysc-orange' && resolveTone('#0b6e4f').name === 'tone-0b6e4f');
  let threw = false; try { resolveTone('파랑'); } catch { threw = true; }
  check('톤이 아닌 값은 거절한다', threw);
  const css = themeCss(PRESETS['mysc-navy'], 'mysc-navy').css;
  check('제안서 머리띠용 값이 함께 나온다', /--pp-band: #0C2044/.test(css) && /--pp-signal: #E8211C/.test(css));
}

/* ── 2. 사실 값 창고 ─────────────────────────────── */
console.log('사실 값 창고');
{
  const dir = path.join(TMP, 'facts'); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'aum.md'), '---\nkey: aum\nlabel: 운용자산\nvalue: "1,107"\nunit: 억 원\nasOf: 2026-11-30\nsource: 가상의 예시\nverifiedBy: 시험\naliases: AUM\nblind: 약 1,100\n---\n메모\n');
  fs.writeFileSync(path.join(dir, 'deals.md'), '---\nkey: deals\nlabel: 누적 투자\nvalue: "330"\nunit: 건\n---\n');
  let s = loadFacts(dir);
  const f = fillFacts('<p>{{fact:aum}} / {{fact:aum.value}} / {{fact:aum.asOf}} / {{fact:none}}</p>', s);
  check('{{fact:키}} 를 값과 단위로 채운다', f.html.includes('1,107억 원 / 1,107 / 2026-11-30'), f.html);
  check('창고에 없는 키는 채우지 않고 알린다', f.unknown.join() === 'none');
  check('블라인드판에서는 대체 값을 쓴다', fillFacts('{{fact:aum}}', s, { blind: true }).html === '약 1,100억 원');
  const pages = [{ label: '4쪽', text: '총 운용자산(AUM) 약 1,100억, 누적 투자 총 330건 달성', chapter: 'I. 일반현황' }, { label: '8쪽', text: '운용자산 1,107억 원', chapter: 'I. 제안사 현황' }];
  const mm = findMismatches(pages, s);
  check('장에 적힌 숫자가 창고 값과 다르면 찾아낸다', mm.length === 1 && mm[0].startsWith('4쪽'), mm.join(' | '));
  check('같은 숫자는 문제 삼지 않는다', findMismatches([pages[1]], s).length === 0);
  check('장 이름이 쪽마다 다르면 찾아낸다', findHeadingDrift(pages).length === 1);
  check('장 이름이 같으면 조용하다', findHeadingDrift([pages[0], { ...pages[1], chapter: 'I. 일반현황' }]).length === 0);
  fs.writeFileSync(path.join(dir, 'aum2.md'), '---\nkey: aum\nlabel: 운용자산\nvalue: "1,100"\nunit: 억 원\n---\n');
  s = loadFacts(dir);
  check('같은 키의 값이 파일마다 다르면 덮어쓰지 않고 충돌로 올린다', s.conflicts.length === 1 && s.facts.get('aum').value === '1,107');
  fs.rmSync(path.join(dir, 'aum2.md'));
  const map = { '한빛임팩트랩': '제안사', '한빛임팩트랩 가람지점': '제안사 지점' };
  check('블라인드는 긴 이름부터 바꾼다', applyBlind('한빛임팩트랩 가람지점과 한빛임팩트랩', map) === '제안사 지점과 제안사');
  check('남은 실명을 찾아낸다', findLeaks('본문에 한빛임팩트랩 가 남음', map).length >= 1 && findLeaks('제안사만 있음', map).length === 0);
  const imp = importProjects({ items: [{ projectId: 'p1', name: '가상의 사업', clientOrg: '가람재단', contractStart: '2026-02-01', contractEnd: '2026-11-30', contractAmount: 572000000, managerName: '홍길동(가명)' }] }, dir);
  const md = fs.readFileSync(path.join(imp.dir, 'p1.md'), 'utf8');
  check('사업 목록을 실적 MD 로 옮긴다', imp.written === 1 && md.includes('client: 가람재단') && md.includes('"572,000,000"'));
  check('담당자 이름은 옮기지 않는다', !md.includes('홍길동'));
  const rows = projectRows(loadFacts(dir), { client: '가람' });
  check('실적을 발주기관으로 거른다', rows.length === 1 && rows[0].amount === 572000000 && rows[0].verified === false);
}

/* ── 3. 한 파일로 합치기 ─────────────────────────── */
console.log('한 파일로 합치기');
{
  const d = path.join(TMP, 'inl'); fs.mkdirSync(d);
  fs.writeFileSync(path.join(d, 'a.css'), 'body{background:url(x.png)}');
  fs.writeFileSync(path.join(d, 'a.js'), 'var s="</script>";');
  fs.copyFileSync(path.join(ROOT, 'references/examples/mysc-2026/assets/mysc-logo.png'), path.join(d, 'x.png'));
  const r = inlinePage('<html><head><link rel="stylesheet" href="a.css"><script src="a.js"></script></head><body><img src="x.png"><img src="none.png"><img src="https://example.com/y.png"></body></html>', d);
  check('CSS·스크립트·그림을 문서 안으로 합친다', r.html.includes('data:image/png;base64,') && !r.html.includes('href="a.css"') && !/src="a\.js"/.test(r.html));
  check('합친 스크립트의 닫는 태그를 이스케이프한다', r.html.includes('<\\/script>'));
  check('없는 파일과 인터넷 주소를 나눠 알린다', r.missing.join() === 'none.png' && r.remote.join() === 'https://example.com/y.png');
}

/* ── 4. 빌드: 실제로 그려서 확인 ──────────────────── */
console.log('빌드');
if (!findChrome()) {
  skip('빌드와 묶은 파일 확인 전부', '이 PC 에 Chrome·Edge·Chromium 이 없습니다');
  const r = run(['proposal/build.mjs', '--check', 'proposal/templates/kpi.html']);
  check('브라우저가 없으면 멈추고 이유를 말한다(끝나는 값 3)', r.status === 3 && /NO-BROWSER/.test(r.stdout), `exit ${r.status}`);
} else {
  const deck = path.join(TMP, 'deck');
  let r = run(['proposal/new-deck.mjs', '--to', deck, '--recipe', 'proposal', '--name', '시험 제안서']);
  check('제안서 묶음으로 덱을 시작한다', r.status === 0 && fs.existsSync(path.join(deck, 'pages', '16-end.html')) && fs.existsSync(path.join(deck, 'kit', 'theme-mysc-navy.css')), r.stderr.slice(0, 200));
  const before = fs.readFileSync(path.join(deck, 'pages', '05-kpi.html'), 'utf8');
  fs.writeFileSync(path.join(deck, 'pages', '05-kpi.html'), before.replace('핵심 성과 요약', '고친 글'));
  run(['proposal/new-deck.mjs', '--to', deck, '--recipe', 'proposal']);
  check('다시 시작해도 고쳐 둔 장을 덮어쓰지 않는다', fs.readFileSync(path.join(deck, 'pages', '05-kpi.html'), 'utf8').includes('고친 글'));

  /* 사진 자리와 블라인드, 창고 값을 하나씩 넣는다 */
  const job = JSON.parse(fs.readFileSync(path.join(deck, 'job.json'), 'utf8'));
  job.assets = { logo: path.join(ROOT, 'references/examples/mysc-2026/assets/mysc-logo.png'), 'cover-art': path.join(ROOT, 'references/examples/mysc-2026/assets/cover-gradient-blue.jpg') };
  job.blind = { '한빛임팩트랩': '제안사' };
  job.testClicks = [{ slide: 9, key: 39, wait: 500 }, { slide: 9, eval: 'document.querySelectorAll(".pp-steps > .is-on").length' }];
  fs.writeFileSync(path.join(deck, 'job.json'), JSON.stringify(job, null, 1));
  r = run(['proposal/build.mjs', '--job', path.join(deck, 'job.json')]);
  const out = r.stdout;
  check('제안서 16장이 문제 없이 빌드된다(끝나는 값 0)', r.status === 0, `exit ${r.status}\n${out.split('\n').filter((l) => /ERROR|STOP|UNEXPECTED/.test(l)).slice(0, 5).join('\n')}`);
  check('묶은 파일을 열어 16장이 모두 살아 있는 것을 확인한다', /web version: 16\/16 LIVE/.test(out));
  check('PDF 가 장 수만큼의 쪽으로 나온다', /pdf: .*\(16쪽\)/.test(out));
  check('눌러 보는 시험: 오른쪽 키가 다음 장이 아니라 첫 칸을 켠다', /eval: .* => 1/.test(out), (out.match(/eval:.*/) || [''])[0]);
  check('표지의 사진 자리가 채워졌다', !/page 1:[\s\S]*?사진 자리가 비어 있습니다: cover-art/.test(out.split('page 2:')[0]));
  const result = JSON.parse(fs.readFileSync((/Details: (.+)/.exec(out) || [])[1].trim(), 'utf8'));
  check('결과 파일이 남는다', result.ok === true && result.pages.length === 16 && result.webCheck.liveOk === 16);
  const pdfText = spawnSync('strings', [path.join(deck, 'deck.pdf')], { encoding: 'latin1', maxBuffer: 1e9 }).stdout || '';
  check('PDF 에 글꼴이 들어가 글자가 그림이 아니다', /FontFile|\/Font\b/.test(pdfText));

  /* 막아야 할 것을 일부러 넣는다 */
  const pg = path.join(deck, 'pages', '15-risk.html'); const good = fs.readFileSync(pg, 'utf8');
  fs.writeFileSync(pg, good.replace('"착수 때 대표자와 실무 책임자 지정"', Array(9).fill('"넘치게 만드는 긴 줄 넘치게 만드는 긴 줄 넘치게 만드는 긴 줄 넘치게 만드는 긴 줄"').join(',')));
  r = run(['proposal/build.mjs', '--check', pg, '--canvas', 'A4']);
  check('내용이 캔버스를 넘치면 막는다(끝나는 값 2)', r.status === 2 && /ERROR.*넘칩니다|ERROR 캔버스 밖/.test(r.stdout), `exit ${r.status}`);
  fs.writeFileSync(pg, good);
  r = run(['proposal/build.mjs', '--check', pg, '--canvas', 'A4']);
  check('되돌리면 다시 통과한다', r.status === 0, `exit ${r.status}`);
  fs.writeFileSync(pg, good.replace('PH.deck({ progress: false });', 'nope.x = 1;\nPH.deck({ progress: false });'));
  r = run(['proposal/build.mjs', '--check', pg, '--canvas', 'A4']);
  check('스크립트 오류가 있으면 막는다', r.status === 2 && /ERROR 불러오는 동안 스크립트 오류/.test(r.stdout));
  fs.writeFileSync(pg, good.replace('</body>', '<img src="없는그림.png"></body>'));
  r = run(['proposal/build.mjs', '--check', pg, '--canvas', 'A4']);
  check('없는 파일을 가리키면 막는다', r.status === 2 && /ERROR 파일이 없습니다/.test(r.stdout));
  fs.writeFileSync(pg, good);

  r = run(['proposal/build.mjs', '--job', path.join(deck, 'job.json'), '--blind', '--no-web-check']);
  check('블라인드판: 이름을 바꾸면 남은 실명이 없다', !/블라인드판 \d+쪽에 실명/.test(r.stdout) && r.status !== 2, `exit ${r.status}`);
  job.blind = { '없는이름': '제안사' }; fs.writeFileSync(path.join(deck, 'job.json'), JSON.stringify(job, null, 1));
  const cover = path.join(deck, 'pages', '01-cover.html'); const cv = fs.readFileSync(cover, 'utf8');
  job.blind = { '가람': '○○' }; fs.writeFileSync(path.join(deck, 'job.json'), JSON.stringify(job, null, 1));
  fs.writeFileSync(cover, cv.replace('</body>', '<script>document.body.appendChild(document.createTextNode("가" + "람시"));</script></body>'));
  r = run(['proposal/build.mjs', '--job', path.join(deck, 'job.json'), '--blind', '--no-web-check']);
  check('블라인드판: 스크립트가 만들어 낸 실명도 그린 뒤에 잡는다', r.status === 2 && /블라인드판 1쪽에 실명이 남았습니다: 가람/.test(r.stdout), `exit ${r.status}`);
  fs.writeFileSync(cover, cv);

  r = run(['proposal/build.mjs', '--job', path.join(TMP, 'none.json')]);
  check('job 이 없으면 끝나는 값 3', r.status === 3);

  /* ── 5. 묶은 파일을 사람처럼 써 본다 ────────────── */
  console.log('묶은 파일');
  job.blind = { '한빛임팩트랩': '제안사' }; delete job.testClicks; fs.writeFileSync(path.join(deck, 'job.json'), JSON.stringify(job, null, 1));
  run(['proposal/build.mjs', '--job', path.join(deck, 'job.json'), '--no-web-check']);
  const b = await Browser.start({ w: 1123, h: 838 });
  try {
    await b.setViewport(1123, 838, 1);
    await b.open(path.join(deck, 'deck.html'), { settleMs: 1800 });
    const count = () => b.evaluate('document.getElementById("count").textContent');
    check('첫 장에서 연다', (await count()) === '1 / 16');
    await b.key(39); await sleep(1500);
    check('오른쪽 키로 다음 장', (await count()) === '2 / 16');
    await b.evaluate('location.hash="#p9",1'); await sleep(2200);
    check('주소의 #p9 로 9쪽이 열린다', (await count()) === '9 / 16');
    const onCount = 'document.querySelector("#stage iframe[style*=\\"display: block\\"]").contentDocument.querySelectorAll(".pp-steps > .is-on").length';
    await b.click(800, 500); await sleep(600);
    const afterClick = await count(); const lit = await b.evaluate(onCount);
    check('빈 곳을 누르면 장을 넘기기 전에 칸을 하나 켠다', afterClick === '9 / 16' && lit === 1, `${afterClick}, 켜진 칸 ${lit}`);
    for (let i = 0; i < 6; i += 1) { await b.click(800, 500); await sleep(250); }
    check('칸을 다 보고 전체를 한 번 보인 뒤에도 같은 장이다', (await count()) === '9 / 16' && (await b.evaluate(onCount)) === 0);
    await b.click(800, 500); await sleep(1500);
    check('한 번 더 누르면 다음 장으로 간다', (await count()) === '10 / 16');
    await b.key(71); await sleep(400);
    check('G 로 목록이 열리고 단추로 고를 수 있다', await b.evaluate('document.body.className.indexOf("grid")>=0 && document.querySelectorAll("#grid button.th").length===16'));
    await b.key(27); await sleep(200);
    const errs = await b.evaluate('[].map.call(document.querySelectorAll("#stage iframe"),function(f){return f.contentDocument.documentElement.getAttribute("data-ih-err")||""}).join("")');
    check('써 보는 동안 스크립트 오류가 없다', errs === '', errs);
    check('살아 있는 장을 한꺼번에 10장 넘게 두지 않는다', (await b.evaluate('document.querySelectorAll("#stage iframe").length')) <= 10);
  } finally { await b.close(); }

  /* ── 6. 작업대(사진 고르기·톤) ───────────────────── */
  console.log('작업대');
  const imgs = path.join(TMP, 'imgs'); fs.mkdirSync(imgs);
  fs.copyFileSync(path.join(ROOT, 'references/examples/mysc-2026/assets/mysc-logo.png'), path.join(imgs, 'a.png'));
  fs.writeFileSync(path.join(TMP, 'secret.png'), 'x');
  const PORT = 18941;
  const srv = spawn(NODE, ['proposal/serve.mjs', '--job', path.join(deck, 'job.json'), '--images', imgs, '--port', String(PORT)], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, MERRY_FACTS_DIR: path.join(TMP, 'facts'), MERRY_CLAUDE: path.join(ROOT, 'tests/fixtures/fake-claude.mjs') } });
  const get = async (u, opt) => { try { const x = await fetch(`http://127.0.0.1:${PORT}${u}`, { signal: AbortSignal.timeout(8000), ...opt }); return { s: x.status, t: await x.text() }; } catch (e) { return { s: 0, t: String(e) }; } };
  try {
    for (let i = 0; i < 40; i += 1) { if ((await get('/ping')).s === 200) break; await sleep(250); }
    check('작업대가 뜬다', (await get('/')).s === 200);
    check('장 미리보기에 사진 고르기 코드가 들어 있다', (await get('/page/9')).t.includes('merryPick'));
    check('폴더의 사진 목록을 준다', JSON.parse((await get('/api/images')).t).some((x) => x.name === 'a.png' && x.kind === 'file'));
    check('폴더 밖의 파일은 주지 않는다', (await get('/img/..%2Fsecret.png')).s === 404 && (await get('/img/%2E%2E%2Fsecret.png')).s === 404);
    const lan = Object.values(os.networkInterfaces()).flat().find((n) => n && n.family === 'IPv4' && !n.internal);
    if (lan) { let reach = true; try { await fetch(`http://${lan.address}:${PORT}/ping`, { signal: AbortSignal.timeout(1500) }); } catch { reach = false; } check('같은 네트워크의 다른 PC 에서는 열리지 않는다(127.0.0.1 에만 묶임)', !reach, lan.address); }
    else skip('다른 PC 에서 열리지 않는지', '이 PC 에 외부 네트워크 주소가 없습니다');
    const post = (u, d, h = {}) => get(u, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body: JSON.stringify(d) });
    check('다른 사이트에서 온 요청은 거절한다', (await post('/api/slot', { slot: 'case-1', file: 'a.png' }, { Origin: 'https://example.com' })).s === 403);
    check('폴더에 없는 파일은 자리에 넣지 않는다', (await post('/api/slot', { slot: 'case-1', file: '../secret.png' })).s === 400);
    await post('/api/slot', { slot: 'case-1', file: 'a.png' });
    check('사진을 고르면 job 에 적힌다', JSON.parse(fs.readFileSync(path.join(deck, 'job.json'), 'utf8')).assets['case-1'] === path.join(imgs, 'a.png'));
    check('고른 사진이 그 자리의 주소로 나온다', (await get('/asset/case-1')).s === 200 && (await get('/asset/case-9')).s === 404);
    const tone = JSON.parse((await post('/api/tone', { tone: '#0B6E4F' })).t);
    check('톤을 바꾸면 테마 파일이 생기고 job 이 그것을 가리킨다', tone.ok && fs.existsSync(path.join(deck, 'kit', 'theme-tone-0b6e4f.css')) && JSON.parse(fs.readFileSync(path.join(deck, 'job.json'), 'utf8')).theme === 'kit/theme-tone-0b6e4f.css');
    check('톤이 아닌 값은 받지 않는다', (await post('/api/tone', { tone: 'javascript:1' })).s === 400);
    /* 디자인 고르기, 레퍼런스, 채팅으로 사례 넣기 */
    const http = await import('node:http');
    const evil = await new Promise((resolve) => { const q = http.request({ host: '127.0.0.1', port: PORT, path: '/ping', headers: { Host: 'evil.example' } }, (x) => { x.resume(); resolve(x.statusCode); }); q.on('error', () => resolve(0)); q.end(); });
    check('주소를 바꿔치기한 요청은 거절한다(Host 확인)', evil === 403, String(evil));
    const tk = JSON.parse((await post('/api/tokens', { tone: '#0B6E4F', signal: '#FFB300', radius: 0, font: 'serif' })).t);
    check('고른 값의 미리 보기 색을 준다', tk.ok && tk.t.signal === '#FFB300' && tk.t.r === '0px' && /Serif/.test(tk.font));
    const ds = JSON.parse((await post('/api/design', { tone: '#0B6E4F', signal: '#FFB300', radius: 6, font: 'pretendard' })).t);
    const jd = JSON.parse(fs.readFileSync(path.join(deck, 'job.json'), 'utf8'));
    check('디자인을 적용하면 테마 파일과 job 에 적힌다', ds.ok && jd.theme === 'kit/theme-deck.css' && jd.design.signal === '#FFB300' && /--pp-signal: #FFB300/.test(fs.readFileSync(path.join(deck, 'kit', 'theme-deck.css'), 'utf8')));
    const raw = (u, file, name) => get(`${u}?name=${encodeURIComponent(name)}`, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: fs.readFileSync(file) });
    const up = JSON.parse((await raw('/api/upload', path.join(imgs, 'a.png'), '../../사진 1.png')).t);
    check('올린 파일은 덱의 assets 폴더 안에만 저장된다', up.ok && fs.existsSync(path.join(deck, 'assets', up.name)) && !up.name.includes('/'));
    check('그림·영상이 아닌 파일은 받지 않는다', JSON.parse((await raw('/api/upload', path.join(deck, 'job.json'), 'x.json')).t).ok === false);
    check('올린 적 없는 이름은 자리에 넣지 않는다', (await post('/api/slot', { slot: 'logo', upload: '../job.json' })).s === 400);
    const ref = JSON.parse((await raw('/api/reference', path.join(ROOT, 'references/examples/mysc-2026/assets/cover-gradient-blue.jpg'), 'ref.jpg')).t);
    check('레퍼런스 그림에서 톤 후보를 읽는다', ref.ok && ref.tones.length >= 1 && /^#[0-9A-F]{6}$/.test(ref.tones[0]), JSON.stringify(ref.tones));
    check('레퍼런스는 덱의 refs 폴더에만 저장된다', fs.readdirSync(path.join(deck, 'refs')).length === 1);
    const c1 = JSON.parse((await post('/api/case', { name: '시험기업 · 대표', field: '분야', tag: '투자 2026', desc: '설명 </script><b>', upload: up.name })).t);
    const src = fs.readFileSync(path.join(deck, 'pages', '09-cases.html'), 'utf8');
    check('채팅에서 넣은 사례가 그 장의 자료 블록에 적힌다', c1.ok && src.includes('"시험기업 · 대표"') && !src.includes('가람과일'), c1.message || c1.error);
    check('사례의 글이 스크립트를 깨지 않게 적힌다', !src.includes('설명 </script>') && src.includes('\\u003c/script>'));
    const cl = JSON.parse((await get('/api/cases')).t);
    check('넣은 사례와 사진 여부를 돌려준다', cl.cases.length === 1 && cl.cases[0].photo === true);
    for (let i = 0; i < 5; i += 1) await post('/api/case', { name: `기업 ${i}` });
    check('한 장에 여섯을 넘기면 넣지 않고 이유를 말한다', JSON.parse((await post('/api/case', { name: '일곱째' })).t).ok === false);
    await post('/api/case/delete', { slot: c1.slot });
    check('사례를 빼면 자료 블록과 사진 자리에서 함께 빠진다', !fs.readFileSync(path.join(deck, 'pages', '09-cases.html'), 'utf8').includes('시험기업') && !JSON.parse(fs.readFileSync(path.join(deck, 'job.json'), 'utf8')).assets[c1.slot]);
    /* 발표 미리보기: 빌드 없이 지금 원본으로 */
    const pres = (await get('/present')).t; const presStill = (await get('/present?mode=still')).t;
    check('발표 미리보기가 빌드 없이 덱 틀로 나온다', /var DECK = \{/.test(pres) && /"still":false/.test(pres) && (pres.match(/"html":"/g) || []).length === 16);
    check('PPT·PDF 보기는 움직임 없는 정지 화면으로 나온다', /"still":true/.test(presStill));
    /* 화면에서 고친 글자를 원본에 적기 */
    const pgFile = (n) => path.join(deck, 'pages', n);
    let te = JSON.parse((await post('/api/text', { page: 6, old: '진단과 출발', text: '진단 & <출발>', k: 0, n: 1 })).t);
    check('자료 블록의 글을 고치면 원본의 그 문자열만 바뀐다', te.ok && /자료 블록/.test(te.message) && fs.readFileSync(pgFile('06-strategy.html'), 'utf8').includes('"진단 & <출발>"'), JSON.stringify(te));
    te = JSON.parse((await post('/api/text', { page: 6, old: '목표와 전략', text: '목표 & <b>전략</b>', k: 0, n: 1 })).t);
    check('본문의 글을 고치면 태그가 되지 않게 적힌다', te.ok && fs.readFileSync(pgFile('06-strategy.html'), 'utf8').includes('<span class="pp-tag">목표 &amp; &lt;b&gt;전략&lt;/b&gt;</span>'), JSON.stringify(te));
    te = JSON.parse((await post('/api/text', { page: 13, old: '책임연구원', text: '수석연구원', k: 1, n: 3 })).t);
    check('같은 글이 여러 곳이고 화면의 개수와 맞지 않으면 고치지 않는다', te.ok === false && te.why === 'ambiguous', JSON.stringify(te));
    te = JSON.parse((await post('/api/text', { page: 5, old: '180', text: '200', k: 0, n: 1 })).t);
    const kpiSrc = fs.readFileSync(pgFile('05-kpi.html'), 'utf8');
    check('계산되어 나온 글자는 고치지 않고 이유를 말한다', te.ok === false && te.why === 'computed' && kpiSrc.includes('180'));
    te = JSON.parse((await post('/api/text', { page: 8, old: '과제 발표로 참여 기업의 이해도 확보', text: '', k: 0, n: 1 })).t);
    check('글자를 모두 지우는 것은 받지 않는다', te.ok === false && te.why === 'blank');
    const chk = run(['proposal/build.mjs', '--check', pgFile('06-strategy.html'), '--canvas', 'A4']);
    check('고친 뒤에도 그 장이 문제 없이 그려진다', chk.status === 0, `exit ${chk.status}`);
    /* 채팅 요청을 Claude CLI 에 맡긴다(가짜 claude) */
    await post('/api/chat', { text: '6쪽 제목을 바꿔 줘' });
    let st = {}; for (let i = 0; i < 40; i += 1) { st = JSON.parse((await get('/api/chat?since=0')).t); if (!st.working && st.messages.some((x) => x.from === 'claude')) break; await sleep(250); }
    check('채팅 요청을 Claude CLI 가 받아 그 장을 고친다', fs.readFileSync(path.join(deck, 'pages', '06-strategy.html'), 'utf8').includes('가짜 claude 가 고친 제목'));
    check('Claude 의 답이 채팅에 나온다', st.messages.some((x) => x.from === 'claude' && x.text === '6쪽 제목을 고쳤습니다.'));
    const fa = JSON.parse(fs.readFileSync(path.join(deck, 'fake-claude-args.json'), 'utf8'));
    const tools = fa.argv[fa.argv.indexOf('--allowedTools') + 1];
    check('Claude 는 덱 폴더에서, 좁은 권한으로 돈다', fs.realpathSync(fa.cwd) === fs.realpathSync(deck) && fa.argv.includes('--no-session-persistence') && /Bash\(node .*proposal\/build\.mjs:\*\)/.test(tools) && !/(^|,)Bash(,|$)/.test(tools) && fa.argv.includes('acceptEdits'), tools);
    check('프롬프트가 편집할 수 있는 장으로 다시 만들라고 한다', /편집할 수 있게/.test(fa.argv[fa.argv.indexOf('-p') + 1]));
    fs.rmSync(path.join(deck, 'fake-claude-args.json'));
    await post('/api/chat', { text: '3쪽 제목을 바꿔 줘' });
    for (let i = 0; i < 40; i += 1) { st = JSON.parse((await get('/api/chat?since=0')).t); if (!st.working) break; await sleep(250); }
    const w = spawnSync(NODE, ['proposal/chat.mjs', '--job', path.join(deck, 'job.json'), '--wait', '--timeout', '5'], { cwd: ROOT, encoding: 'utf8' });
    check('Claude CLI 가 맡은 요청은 세션이 다시 꺼내 가지 않는다', (w.stdout || '').trim() === '{}', w.stdout);
  } finally { srv.kill(); }
  r = run(['proposal/build.mjs', '--job', path.join(deck, 'job.json'), '--no-web-check']);
  check('바꾼 톤과 사진으로도 문제 없이 빌드된다', r.status === 4 && !/ERROR/.test(r.stdout), `exit ${r.status} ${r.stdout.split('\n').filter((l) => /ERROR/.test(l)).slice(0, 3).join(' ')}`);

  /* ── 7. ppt-html 의 예시 장도 그대로 돈다 ────────── */
  console.log('가져온 키트');
  const d2 = path.join(TMP, 'review');
  run(['proposal/new-deck.mjs', '--to', d2, '--recipe', 'review']);
  r = run(['proposal/build.mjs', '--job', path.join(d2, 'job.json')]);
  check('ppt-html 의 분기 보고 묶음 8장이 고치지 않은 채로 빌드되고 모두 살아 있다', r.status === 0 && /web version: 8\/8 LIVE/.test(r.stdout), `exit ${r.status}`);
}

fs.rmSync(TMP, { recursive: true, force: true });
console.log(`\n${failed ? `실패 ${failed}건` : '모두 통과'}${unmeasured ? ` · 재지 못함 ${unmeasured}건(통과가 아닙니다)` : ''}\n`);
process.exit(failed ? 1 : 0);
