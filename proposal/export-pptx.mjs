#!/usr/bin/env node
/* 빌드가 찍어 둔 장 그림으로 PPTX 를 만든다(장마다 그림 한 장 + 발표자 메모).
   글자를 고칠 수 있는 PPTX 는 아니다: 글자까지 살리는 변환은 html-to-pptx 스킬이 맡고, 아직 이 덱 형식과 이어지지 않았다.

     node proposal/export-pptx.mjs --job deck/job.json [--out deck.pptx]

   먼저 build.mjs 를 돌려야 한다(가장 최근 빌드의 그림을 쓴다). pptxgenjs 는 scripts/setup-deps.sh 가 vendor/ 에 설치한다. */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { ROOT } from './lib/page.mjs';

const args = {}; const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 1) { args[argv[i].replace(/^--/, '')] = argv[i + 1]; i += 1; }
const stop = (m) => { console.error(`STOP: ${m}`); process.exit(3); };
if (!args.job || !fs.existsSync(args.job)) stop('--job <job.json> 이 필요합니다.');
const jobFile = path.resolve(args.job); const jobDir = path.dirname(jobFile); const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
const workRoot = path.join(jobDir, '.merry-work');
const runs = fs.existsSync(workRoot) ? fs.readdirSync(workRoot).filter((d) => d.startsWith('build-') && fs.existsSync(path.join(workRoot, d, 'result.json'))).sort() : [];
if (!runs.length) stop('빌드 결과가 없습니다. 먼저 node proposal/build.mjs --job … 을 돌리세요.');
const work = path.join(workRoot, runs[runs.length - 1]);
const result = JSON.parse(fs.readFileSync(path.join(work, 'result.json'), 'utf8'));
if (!result.pages.every((p) => p.picture && fs.existsSync(p.picture))) stop('그림이 없는 장이 있습니다. 빌드를 다시 돌리세요.');
let PptxGenJS;
try { PptxGenJS = createRequire(path.join(ROOT, 'vendor', 'package.json'))('pptxgenjs'); } catch { stop('pptxgenjs 가 없습니다. bash scripts/setup-deps.sh 를 먼저 돌리세요.'); }
const pptx = new (PptxGenJS.default || PptxGenJS)();
const W = result.canvas.w / 96, H = result.canvas.h / 96;
pptx.defineLayout({ name: 'DECK', width: W, height: H }); pptx.layout = 'DECK'; pptx.title = job.title || '발표';
for (const p of result.pages) {
  const s = pptx.addSlide();
  s.addImage({ path: p.picture, x: 0, y: 0, w: W, h: H, altText: p.title || '' });
  if (p.notes) s.addNotes(p.notes);
}
const out = path.resolve(jobDir, args.out || 'deck.pptx');
await pptx.writeFile({ fileName: out });
console.log(`pptx: ${out}  (${result.pages.length}장, 장마다 그림 한 장 — 글자를 고칠 수 있는 파일이 아닙니다)`);
