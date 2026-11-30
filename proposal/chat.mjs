#!/usr/bin/env node
/* 작업대 채팅을 Claude 세션이 받는 통로. 사용자가 채팅에 적은 자유로운 요청("3쪽 제목을 … 로 바꿔 줘")은
   서버가 처리하지 않고 덱 폴더의 chat.jsonl 에 쌓인다. 이 명령으로 꺼내 처리하고 답을 적는다.

     node proposal/chat.mjs --job <job.json> --wait [--timeout 600]   다음 요청이 올 때까지 기다렸다가 한 건을 JSON 으로 낸다
     node proposal/chat.mjs --job <job.json> --reply <id> "고쳤습니다. 3쪽 제목을 … 로 바꿨어요."

   요청을 처리한 뒤에는 반드시 --reply 로 무엇을 했는지 한두 문장으로 답한다(작업대의 미리보기는 저절로 새로 고쳐진다). */
import fs from 'node:fs';
import path from 'node:path';

const argv = process.argv.slice(2); const o = { _: [] };
for (let i = 0; i < argv.length; i += 1) { const k = argv[i]; if (k === '--wait') o.wait = true; else if (k.startsWith('--')) { o[k.slice(2)] = argv[i + 1]; i += 1; } else o._.push(k); }
if (!o.job || !fs.existsSync(o.job)) { console.error('STOP: --job <job.json> 이 필요합니다.'); process.exit(3); }
const file = path.join(path.dirname(path.resolve(o.job)), 'chat.jsonl');
const read = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean) : []);
const append = (m) => fs.appendFileSync(file, JSON.stringify(m) + '\n');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

if (o.reply) {
  const text = o._.join(' ').trim();
  if (!text) { console.error('STOP: 답할 글이 필요합니다.'); process.exit(3); }
  append({ id: Date.now().toString(36), ts: Date.now(), from: 'claude', text, re: o.reply });
  console.log('답을 적었습니다.');
} else if (o.wait) {
  const until = Date.now() + Number(o.timeout || 600) * 1000;
  for (;;) {
    const all = read(); const done = new Set(all.filter((m) => m.from === 'claude' && m.re).map((m) => m.re)); const seen = new Set(all.filter((m) => m.from === 'seen').map((m) => m.re));
    const next = all.find((m) => m.from === 'user' && m.queued && !done.has(m.id) && !seen.has(m.id));
    if (next) { append({ from: 'seen', re: next.id, ts: Date.now() }); console.log(JSON.stringify({ id: next.id, text: next.text, page: next.page || null, file: next.file || null })); break; }
    if (Date.now() > until) { console.log('{}'); break; }
    await sleep(1000);
  }
} else console.log('명령: --wait · --reply <id> "글"');
