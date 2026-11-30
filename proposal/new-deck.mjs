#!/usr/bin/env node
/* 덱 시작: 키트와 예시 장을 작업 폴더로 복사하고 job.json 을 쓴다. ppt-html 의 new-deck.ps1 을 옮긴 것이다.

     node proposal/new-deck.mjs --list
     node proposal/new-deck.mjs --to ~/work/kepco --recipe proposal --tone mysc-navy --name "2027 OO 용역 제안서"
     node proposal/new-deck.mjs --to ~/work/x --pages cover,kpi,gantt,end --tone "#0B6E4F"
     node proposal/new-deck.mjs --to ~/work/y --recipe review --theme cobalt        (ppt-html 의 예시 23종·순서 묶음 5종도 그대로 쓴다)

   --tone 은 실측 프리셋(mysc-navy, mysc-orange)이나 색 하나(#RRGGBB)다. 그 색에서 테마 전체를 만든다.
   이미 있는 파일은 --force 없이는 덮어쓰지 않는다. */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ROOT, KIT, PPHTML, PP } from './lib/page.mjs';
import { themeCss, resolveTone, PRESETS } from './lib/theme.mjs';

const args = {}; const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) { const k = argv[i].replace(/^--/, ''); if (['list', 'force', 'blind'].includes(k)) args[k] = true; else { args[k] = argv[i + 1]; i += 1; } }
const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const ours = read(path.join(ROOT, 'proposal', 'templates', 'index.json'));
const theirs = read(path.join(PPHTML, 'templates', 'index.json'));
const fail = (m) => { console.error(`STOP: ${m}`); process.exit(3); };

if (args.list) {
  console.log('제안서 순서 묶음 (A4 가로):'); ours.recipes.forEach((r) => console.log(`  ${r.id.padEnd(16)} ${r.title} — ${r.what}\n${' '.repeat(19)}${r.pages}`));
  console.log('제안서 예시 장:'); ours.templates.forEach((t) => console.log(`  ${t.id.padEnd(16)} ${t.title} — ${t.what}`));
  console.log('ppt-html 순서 묶음 (16:9):'); theirs.recipes.forEach((r) => console.log(`  ${r.id.padEnd(16)} ${r.title} — ${r.what}`));
  console.log('ppt-html 예시 장: ' + theirs.templates.map((t) => t.id).join(', '));
  console.log('톤: ' + Object.keys(PRESETS).join(', ') + ', 또는 #RRGGBB');
  console.log('키트 테마: ' + theirs.themes.map((t) => t.id).join(', '));
  process.exit(0);
}
if (!args.to) fail('--to <폴더> 가 필요합니다 (--list 로 고를 수 있는 것을 봅니다).');
const to = path.resolve(args.to.replace(/^~/, os.homedir()));
const recipe = args.recipe && (ours.recipes.find((r) => r.id === args.recipe) || theirs.recipes.find((r) => r.id === args.recipe));
if (args.recipe && !recipe) fail(`순서 묶음이 없습니다: ${args.recipe}`);
const isOurs = recipe ? ours.recipes.includes(recipe) : (args.pages || '').split(',').every((id) => ours.templates.some((t) => t.id === id.trim()) || id.trim() === 'blank');
const ids = (args.pages || (recipe && recipe.pages) || 'cover,end').split(',').map((s) => s.trim()).filter(Boolean);
const canvas = args.canvas || (isOurs ? 'A4' : '16:9');

fs.mkdirSync(path.join(to, 'kit'), { recursive: true }); fs.mkdirSync(path.join(to, 'pages'), { recursive: true });
/* 사실 값 창고는 이 덱 폴더 안에 둔다: 이 덱에 올린 자료에서 나온 값만 담긴다 */
fs.mkdirSync(path.join(to, 'facts'), { recursive: true });
for (const f of fs.readdirSync(KIT)) if (/\.(css|js|json)$/.test(f)) fs.copyFileSync(path.join(KIT, f), path.join(to, 'kit', f));
for (const f of fs.readdirSync(PP)) fs.copyFileSync(path.join(PP, f), path.join(to, 'kit', f));

/* 테마: 톤(프리셋이나 색 하나)에서 만들거나, 키트 테마를 그대로 쓴다 */
let themeName; let themeNotes = [];
const wanted = args.theme || args.tone || (recipe && recipe.theme) || (isOurs ? 'mysc-navy' : 'cobalt');
if (fs.existsSync(path.join(KIT, `theme-${wanted}.css`))) themeName = wanted;            /* 키트 테마는 그대로 쓴다 */
else {
  let r; try { r = resolveTone(wanted); } catch (e) { fail(e.message); }
  const t = themeCss(r.spec, r.name); themeName = r.name; themeNotes = t.notes;
  fs.writeFileSync(path.join(to, 'kit', `theme-${themeName}.css`), t.css);
  fs.writeFileSync(path.join(to, 'style.json'), JSON.stringify({ name: themeName, base: r.spec, notes: t.notes }, null, 1));
}

const pages = []; let kept = 0; let chapterNo = 0;
ids.forEach((id, i) => {
  const src = [path.join(ROOT, 'proposal', 'templates', `${id}.html`), path.join(PPHTML, 'templates', `${id}.html`)].find((f) => fs.existsSync(f));
  if (!src) fail(`예시 장이 없습니다: ${id} (--list 로 봅니다)`);
  const name = `${String(i + 1).padStart(2, '0')}-${id}.html`; const dest = path.join(to, 'pages', name);
  pages.push({ html: name });
  if (fs.existsSync(dest) && !args.force) { kept += 1; return; }
  let html = fs.readFileSync(src, 'utf8').replace(/theme-[\w-]+\.css/, `theme-${themeName}.css`);
  /* 쪽 번호는 순서대로, 간지의 장 번호는 나온 차례대로 */
  html = html.replace(/(<span class="pp-no">)[^<]*(<\/span>)/, `$1${i + 1}$2`);
  if (id === 'divider') { chapterNo += 1; html = html.replace(/(<div class="pp-div-n">)[^<]*(<\/div>)/, `$1${chapterNo}$2`); }
  fs.writeFileSync(dest, html);
});
const jobFile = path.join(to, 'job.json');
if (!fs.existsSync(jobFile) || args.force) {
  fs.writeFileSync(jobFile, JSON.stringify({ title: args.name || (recipe ? recipe.title : '발표'), out: 'deck.html', pdf: 'deck.pdf', htmlDir: 'pages', canvas, theme: `kit/theme-${themeName}.css`, minutes: 0, facts: 'facts', blind: {}, pages }, null, 1) + '\n');
}
console.log(`덱을 시작했습니다: ${to}`);
console.log(`  장 ${pages.length}개 (pages/)${kept ? `, 그중 ${kept}개는 이미 있어 그대로 두었습니다(--force 로 덮어씁니다)` : ''} · 캔버스 ${canvas} · 테마 ${themeName}`);
themeNotes.forEach((n) => console.log(`  note: ${n}`));
console.log(`  다음: 각 장의 글과 "바꿀 곳"을 고친 뒤  node ${path.relative(process.cwd(), path.join(ROOT, 'proposal', 'build.mjs'))} --job ${jobFile}`);
