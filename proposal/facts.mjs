#!/usr/bin/env node
/* 사실 값 창고 명령.

     node proposal/facts.mjs list                         창고에 든 값
     node proposal/facts.mjs check                        충돌과 확인 전 값
     node proposal/facts.mjs import-projects <json>       MYSCube 사업 목록(project_list 결과)을 실적 MD 로
     node proposal/facts.mjs set <key> --label 운용자산 --value "1,107" --unit "억 원" --asOf 2026-11-30 --source "…" [--verifiedBy 이름] [--blind "약 1,100"]

   창고 위치: --dir, 없으면 MERRY_FACTS_DIR, 없으면 ~/.merry-slide/facts (저장소 밖). */
import fs from 'node:fs';
import path from 'node:path';
import { loadFacts, importProjects, factsDir } from './lib/facts.mjs';

const argv = process.argv.slice(2); const cmd = argv[0]; const rest = []; const o = {};
for (let i = 1; i < argv.length; i += 1) { if (argv[i].startsWith('--')) { o[argv[i].slice(2)] = argv[i + 1]; i += 1; } else rest.push(argv[i]); }
const dir = factsDir(o.dir);
if (cmd === 'list' || cmd === 'check') {
  const s = loadFacts(dir);
  console.log(`창고: ${s.dir}  (값 ${s.facts.size}개)`);
  if (cmd === 'list') for (const f of s.facts.values()) console.log(`  ${f.key.padEnd(28)} ${(f.label || '').padEnd(18)} ${f.value || ''}${f.unit || ''}  ${f.asOf ? `(${f.asOf})` : ''}${f.verifiedBy ? '' : '  · 확인 전'}`);
  for (const c of s.conflicts) console.log(`  ERROR 값이 파일마다 다릅니다 — ${c}`);
  for (const f of s.skipped) console.log(`  note: key 가 없어 건너뛴 파일: ${f}`);
  const un = [...s.facts.values()].filter((f) => !f.verifiedBy);
  if (cmd === 'check') console.log(`  확인 전 값 ${un.length}개${un.length ? `: ${un.slice(0, 12).map((f) => f.key).join(', ')}${un.length > 12 ? ' …' : ''}` : ''}`);
  process.exit(s.conflicts.length ? 2 : 0);
} else if (cmd === 'import-projects') {
  if (!rest[0] || !fs.existsSync(rest[0])) { console.error('STOP: 사업 목록 JSON 파일이 필요합니다.'); process.exit(3); }
  const r = importProjects(JSON.parse(fs.readFileSync(rest[0], 'utf8')), dir);
  console.log(`실적 ${r.written}건을 적었습니다: ${r.dir}\n  담당자 이름은 옮기지 않았습니다. 값은 모두 "확인 전"입니다: 계약서와 대조한 뒤 verifiedBy 를 채우세요.`);
} else if (cmd === 'set') {
  const key = rest[0];
  if (!key || !/^[\w.-]+$/.test(key) || o.value === undefined) { console.error('STOP: set <key> --value … 가 필요합니다 (key 는 영문·숫자·점·밑줄).'); process.exit(3); }
  fs.mkdirSync(dir, { recursive: true });
  const fields = ['label', 'value', 'unit', 'asOf', 'source', 'verifiedBy', 'aliases', 'blind', 'kind'];
  const body = ['---', `key: ${key}`, ...fields.filter((k) => o[k] !== undefined).map((k) => `${k}: ${k === 'value' || k === 'blind' ? JSON.stringify(String(o[k])) : o[k]}`), '---', ''].join('\n');
  const f = path.join(dir, `${key}.md`); fs.writeFileSync(f, body); console.log(`적었습니다: ${f}`);
} else { console.log('명령: list · check · import-projects <json> · set <key> --value …'); process.exit(cmd ? 3 : 0); }
