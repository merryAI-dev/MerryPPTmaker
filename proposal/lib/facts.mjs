/* 사실 값 창고: 실적·수치·인력 같은 "다시 쓰는 값"을 항목마다 MD 파일 하나로 둔다.
   숫자는 한 곳에만 적고 모든 장이 그 값을 가리킨다. 값마다 출처·기준일·확인한 사람을 단다.
   창고는 저장소 밖에 둔다(기본 ~/.merry-slide/facts): 금액과 사람 이름이 공개 저장소에 들어가지 않게.

   ---
   key: aum
   label: 운용자산
   value: "1,107"
   unit: 억 원
   asOf: 2026-11-30
   source: 재경팀 월간 보고
   verifiedBy: 홍길동
   aliases: AUM, 총 운용자산
   blind: 약 1,100
   kind: metric
   ---
   (아래는 자유 메모) */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_DIR = path.join(os.homedir(), '.merry-slide', 'facts');
export function factsDir(d) { return path.resolve((d || process.env.MERRY_FACTS_DIR || DEFAULT_DIR).replace(/^~/, os.homedir())); }

function parseFront(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const o = {};
  for (const line of m[1].split(/\r?\n/)) {
    const k = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!k) continue;
    let v = k[2].trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    o[k[1]] = v;
  }
  o.note = m[2].trim();
  return o;
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.md') && e.name !== 'README.md') out.push(p);
  }
  return out;
}

/** @returns {{dir:string, facts:Map<string,object>, conflicts:string[], skipped:string[]}} */
export function loadFacts(dir) {
  dir = factsDir(dir);
  const facts = new Map(); const conflicts = []; const skipped = [];
  for (const file of walk(dir).sort()) {
    const f = parseFront(fs.readFileSync(file, 'utf8'));
    if (!f || !f.key) { skipped.push(path.relative(dir, file)); continue; }
    f.file = path.relative(dir, file);
    const prev = facts.get(f.key);
    /* 같은 값이 두 파일에서 다르면 덮어쓰지 않고 충돌로 올린다 */
    if (prev) { if ((prev.value || '') !== (f.value || '') || (prev.unit || '') !== (f.unit || '')) conflicts.push(`${f.key}: ${prev.file} 은 "${prev.value}${prev.unit || ''}", ${f.file} 은 "${f.value}${f.unit || ''}"`); continue; }
    facts.set(f.key, f);
  }
  return { dir, facts, conflicts, skipped };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const joinUnit = (v, u) => (!u ? v : /^[%]/.test(u) ? v + u : /^[가-힣]/.test(u) ? v + u : `${v} ${u}`);

/** 본문의 {{fact:key}} · {{fact:key.value|unit|asOf|source|label}} 를 창고 값으로 바꾼다. */
export function fillFacts(html, store, { blind = false } = {}) {
  const used = new Set(); const unknown = new Set();
  /* 실적 표: {{projects:client=재단|since=2024-01-01|limit=10}} → 창고의 실적을 JSON 배열로 */
  html = html.replace(/\{\{\s*projects(?::([^}]*))?\}\}/g, (m, q) => {
    const o = {};
    for (const part of (q || '').split('|')) { const i = part.indexOf('='); if (i > 0) o[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
    if (o.limit) o.limit = Number(o.limit) || 30;
    const rows = projectRows(store, o);
    rows.forEach((r) => { if (!r.verified) used.add('project:unverified'); });
    return JSON.stringify(rows).replace(/</g, '\\u003c');
  });
  const out = html.replace(/\{\{\s*fact:([\w.-]+?)(?:\.(value|unit|asOf|source|label))?\s*\}\}/g, (m, key, part) => {
    const f = store.facts.get(key);
    if (!f) { unknown.add(key); return m; }
    used.add(key);
    const value = blind && f.blind ? f.blind : (f.value || '');
    if (part === 'value') return esc(value);
    if (part) return esc(f[part] || '');
    return esc(joinUnit(value, f.unit || ''));
  });
  const projectsUnverified = used.delete('project:unverified');
  return { html: out, used: [...used], unknown: [...unknown], projectsUnverified };
}

/** 블라인드판: 실명을 대체어로 바꾼다. 긴 이름부터 바꿔 겹치는 이름이 깨지지 않게 한다. */
export function applyBlind(html, map) {
  let out = html;
  for (const [real, alias] of Object.entries(map).sort((a, b) => b[0].length - a[0].length)) {
    if (real) out = out.split(real).join(alias);
  }
  return out;
}
export function findLeaks(text, map) { return Object.keys(map).filter((real) => real && text.includes(real)); }

const num = (s) => { const n = Number(String(s).replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : null; };
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 장에 직접 적힌 숫자가 창고 값과 다른 곳을 찾는다 ("운용자산 약 1,100억" ↔ 창고의 1,107). */
export function findMismatches(pages, store, { blind = false } = {}) {
  const out = [];
  for (const f of store.facts.values()) {
    const want = num(blind && f.blind ? String(f.blind).replace(/[^\d.,]/g, '') : f.value);
    if (want === null || !f.label) continue;
    const labels = [f.label, ...(f.aliases ? f.aliases.split(',').map((s) => s.trim()).filter(Boolean) : [])];
    const unitHead = (f.unit || '').trim().charAt(0);
    const pat = new RegExp(`(?:${labels.map(rx).join('|')})[^0-9\\n]{0,14}?(\\d[\\d,]*(?:\\.\\d+)?)\\s*${unitHead ? rx(unitHead) : ''}`, 'g');
    for (const p of pages) {
      for (const m of p.text.matchAll(pat)) {
        const got = num(m[1]);
        if (got !== null && got !== want) out.push(`${p.label}: "${m[0].replace(/\s+/g, ' ')}" 은 창고의 ${f.label} ${f.value}${f.unit || ''}${f.asOf ? ` (${f.asOf} 기준)` : ''} 와 다릅니다`);
      }
    }
  }
  return [...new Set(out)];
}

/** 장 이름이 쪽마다 같은지 본다 ("I. 일반현황" 과 "I. 제안사 현황" 이 섞이지 않게). */
export function findHeadingDrift(pages) {
  const byNo = new Map(); const out = [];
  for (const p of pages) {
    const ch = (p.chapter || '').replace(/\s+/g, ' ').trim();
    const m = /^([IVXⅠ-Ⅻ\d]+)[.\s]/.exec(ch);
    if (!m) continue;
    if (!byNo.has(m[1])) byNo.set(m[1], new Map());
    const names = byNo.get(m[1]);
    names.set(ch, [...(names.get(ch) || []), p.label]);
  }
  for (const [no, names] of byNo) {
    if (names.size > 1) out.push(`${no} 장의 이름이 쪽마다 다릅니다: ${[...names].map(([n, where]) => `"${n}" (${where.slice(0, 3).join(', ')}${where.length > 3 ? ' 등' : ''})`).join(' ↔ ')}`);
  }
  return out;
}

/* MYSCube 연결의 사업 목록(project_list 결과 JSON)을 실적 MD 로 옮긴다.
   담당자 이름은 옮기지 않는다: 개인정보를 어디까지 담을지는 따로 정한 뒤에 넓힌다. */
export function importProjects(json, dir) {
  dir = path.join(factsDir(dir), '실적');
  fs.mkdirSync(dir, { recursive: true });
  const items = Array.isArray(json) ? json : (json.items || []);
  const today = new Date().toISOString().slice(0, 10);
  let written = 0;
  for (const p of items) {
    if (!p.projectId || !p.name) continue;
    const amount = Number(p.contractAmount || 0);
    const body = ['---', `key: project.${p.projectId}`, 'kind: project', `label: ${p.name}`, `name: ${p.name}`, `client: ${p.clientOrg || ''}`,
      `start: ${p.contractStart || ''}`, `end: ${p.contractEnd || ''}`, `value: "${amount ? amount.toLocaleString('en-US') : ''}"`, `unit: ${amount ? '원' : ''}`,
      `currency: ${p.currency || 'KRW'}`, `status: ${p.status || ''}`, `cic: ${p.cic || ''}`, `asOf: ${today}`, 'source: MYSCube project_list', 'verifiedBy: ', '---', ''].join('\n');
    fs.writeFileSync(path.join(dir, `${p.projectId}.md`), body);
    written += 1;
  }
  return { dir, written };
}

/** 실적 표에 쓸 행: 발주기관·이름·기간으로 거른다. */
export function projectRows(store, { client, name, since, status, limit = 30 } = {}) {
  const rows = [...store.facts.values()].filter((f) => f.kind === 'project')
    .filter((f) => !client || (f.client || '').includes(client))
    .filter((f) => !name || (f.name || '').includes(name))
    .filter((f) => !since || (f.end || f.start || '') >= since)
    .filter((f) => !status || f.status === status)
    .sort((a, b) => (b.start || '').localeCompare(a.start || ''));
  return rows.slice(0, limit).map((f) => ({ name: f.name, client: f.client, start: f.start, end: f.end, amount: num(f.value) || 0, status: f.status, verified: !!f.verifiedBy }));
}
