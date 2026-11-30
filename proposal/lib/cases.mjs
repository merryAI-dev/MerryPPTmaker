/* 육성 사례 장의 자료 블록(var CASES = [...])을 읽고 쓴다. 작업대의 채팅에서 사례를 넣고 뺄 때 쓴다.
   한 줄은 [사진 자리, 분야, 꼬리표, 이름, 설명] 이다. 자료 블록이 손으로 크게 바뀌어 읽을 수 없으면 건드리지 않는다. */
import fs from 'node:fs';
import path from 'node:path';

export const MAX_CASES = 6;                       /* 한 장에 여섯 칸까지가 읽힌다 */
const MARK = 'var CASES = ';

function span(src) {
  const at = src.indexOf(MARK); if (at < 0) return null;
  let i = at + MARK.length; if (src[i] !== '[') return null;
  let depth = 0; let q = '';
  for (let k = i; k < src.length; k += 1) {
    const c = src[k];
    if (q) { if (c === '\\') k += 1; else if (c === q) q = ''; continue; }
    if (c === '"' || c === "'") q = c; else if (c === '[') depth += 1; else if (c === ']') { depth -= 1; if (!depth) return [i, k + 1]; }
  }
  return null;
}

export function findCasesPage(job, jobDir) {
  const dir = path.resolve(jobDir, job.htmlDir || '.');
  for (let i = 0; i < job.pages.length; i += 1) {
    const file = path.join(dir, job.pages[i].html);
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').includes(MARK)) return { file, n: i + 1 };
  }
  return null;
}

export function readCases(file) {
  const src = fs.readFileSync(file, 'utf8'); const s = span(src); if (!s) return null;
  try {
    const arr = JSON.parse(src.slice(s[0], s[1]));
    if (!Array.isArray(arr) || !arr.every((r) => Array.isArray(r) && r.length >= 5 && r.every((v) => typeof v === 'string'))) return null;
    return arr.map((r) => ({ slot: r[0], field: r[1], tag: r[2], name: r[3], desc: r[4] }));
  } catch { return null; }
}

export function writeCases(file, cases) {
  const src = fs.readFileSync(file, 'utf8'); const s = span(src); if (!s) return false;
  const lit = '[' + cases.map((c) => JSON.stringify([c.slot, c.field, c.tag, c.name, c.desc]).replace(/</g, '\\u003c')).join(',\n             ') + ']';
  fs.writeFileSync(file, src.slice(0, s[0]) + lit + src.slice(s[1]));
  return true;
}

export function nextSlot(cases) { let n = 1; const used = new Set(cases.map((c) => c.slot)); while (used.has(`case-${n}`)) n += 1; return `case-${n}`; }
const clean = (v, max) => String(v || '').replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
export function cleanCase(d) { return { name: clean(d.name, 40), field: clean(d.field, 20), tag: clean(d.tag, 20), desc: clean(d.desc, 60) }; }
