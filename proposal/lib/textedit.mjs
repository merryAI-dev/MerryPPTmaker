/* 화면에서 고친 글자를 그 장의 HTML 원본에 적는다 (화면의 DOM ↔ 원본 HTML 잇기).

   화면의 글자는 원본의 두 곳 가운데 하나에서 온다:
     ① 태그 사이의 글          <h1>결론 한 문장</h1>
     ② 자료 블록의 문자열       var ROWS = [["사업총괄(PM)", "책임연구원", …
   원본을 훑어 이 두 가지 "글 조각"의 목록을 만들고, 화면에서 고친 글과 내용이 같은 조각을 찾아 그 자리만 바꾼다.

   같은 글이 여러 번 나오면 화면에서 몇 번째였는지로 고른다(원본과 화면의 개수가 같을 때만).
   찾지 못하면 고치지 않는다: 계산되어 나온 글자(세어 올린 숫자, "5.7억 원", 창고 값)는 원본에 그 모양으로 없다.
   추측으로 다른 곳을 바꾸느니 고치지 않고 이유를 말한다. */
import fs from 'node:fs';

const norm = (s) => String(s).replace(/\s+/g, ' ').trim();
const unHtml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
const toHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** 원본에서 글 조각을 모은다. @returns {{kind:'html'|'js', start:number, end:number, value:string, quote?:string}[]} */
export function textSpans(src) {
  const out = []; const n = src.length;
  const lower = src.toLowerCase();
  let i = Math.max(0, lower.indexOf('<body'));               /* 머리(<title> 등)의 글은 화면에 없다 */
  while (i < n) {
    if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i + 4); i = e < 0 ? n : e + 3; continue; }
    if (src[i] === '<') {
      const close = src.indexOf('>', i); if (close < 0) break;
      const tag = /^<\s*([a-zA-Z][\w-]*)/.exec(src.slice(i, close + 1));
      const name = tag ? tag[1].toLowerCase() : '';
      i = close + 1;
      if (name === 'style') { const e = lower.indexOf('</style', i); i = e < 0 ? n : e; continue; }
      if (name === 'script') {
        const e = lower.indexOf('</script', i); const stop = e < 0 ? n : e;
        /* 자료 블록의 문자열: 주석은 건너뛴다 */
        let k = i;
        while (k < stop) {
          const c = src[k];
          if (c === '/' && src[k + 1] === '/') { const nl = src.indexOf('\n', k); k = nl < 0 || nl > stop ? stop : nl; continue; }
          if (c === '/' && src[k + 1] === '*') { const ce = src.indexOf('*/', k + 2); k = ce < 0 || ce > stop ? stop : ce + 2; continue; }
          if (c === '"' || c === "'") {
            let j = k + 1; while (j < stop && src[j] !== c) { if (src[j] === '\\') j += 1; if (src[j] === '\n') break; j += 1; }
            if (src[j] === c) {
              const raw = src.slice(k + 1, j); let value = null;
              try { value = JSON.parse('"' + (c === '"' ? raw : raw.replace(/\\'/g, "'").replace(/"/g, '\\"')) + '"'); } catch { value = null; }
              if (value !== null && /\S/.test(value)) out.push({ kind: 'js', start: k, end: j + 1, value, quote: c });
              k = j + 1; continue;
            }
          }
          k += 1;
        }
        i = stop; continue;
      }
      continue;
    }
    const next = src.indexOf('<', i); const end = next < 0 ? n : next;
    const raw = src.slice(i, end);
    if (/\S/.test(raw)) out.push({ kind: 'html', start: i, end, value: unHtml(raw) });
    i = end;
  }
  return out;
}

/**
 * @param {string} file  장의 HTML 원본
 * @param {{old:string, text:string, k:number, n:number}} e  화면의 옛 글, 새 글, 같은 글 가운데 몇 번째(0부터), 화면에 같은 글이 몇 개
 * @returns {{ok:boolean, where?:string, error?:string, why?:string}}
 */
export function applyTextEdit(file, e) {
  const old = norm(e.old); const text = String(e.text || '').replace(/[\u0000-\u001f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!old) return { ok: false, why: 'empty', error: '고칠 글자를 찾지 못했습니다.' };
  if (!text) return { ok: false, why: 'blank', error: '글자를 모두 지울 수는 없습니다. 그 칸을 없애려면 요청으로 알려 주세요.' };
  if (text.length > 600) return { ok: false, why: 'long', error: '한 번에 600자까지 고칠 수 있습니다.' };
  if (text === old) return { ok: true, where: 'same' };
  const src = fs.readFileSync(file, 'utf8');
  const hits = textSpans(src).filter((s) => norm(s.value) === old);
  if (!hits.length) return { ok: false, why: 'computed', error: '이 글자는 원본에 그대로 적혀 있지 않습니다(계산된 값이거나, 창고에서 온 값이거나, 다른 글과 이어 붙인 것입니다).' };
  let hit;
  if (hits.length === 1) hit = hits[0];
  /* 화면의 순서와 원본의 순서가 같다고 볼 수 있는 것은 같은 종류끼리일 때뿐이다 */
  else if (hits.every((h) => h.kind === hits[0].kind) && Number(e.n) === hits.length && Number(e.k) >= 0 && Number(e.k) < hits.length) hit = hits[Number(e.k)];
  else return { ok: false, why: 'ambiguous', error: `같은 글이 원본에 ${hits.length}곳 있어 어느 것인지 가릴 수 없습니다.` };
  let piece;
  if (hit.kind === 'html') {
    const raw = src.slice(hit.start, hit.end); const lead = /^\s*/.exec(raw)[0]; const tail = /\s*$/.exec(raw)[0];
    piece = lead + toHtml(text) + tail;
  } else {
    const body = JSON.stringify(text).slice(1, -1).replace(/<\//g, '<\\/');
    piece = hit.quote === '"' ? `"${body}"` : `'${body.replace(/\\"/g, '"').replace(/'/g, "\\'")}'`;
  }
  fs.writeFileSync(file, src.slice(0, hit.start) + piece + src.slice(hit.end));
  return { ok: true, where: hit.kind === 'html' ? '본문' : '자료 블록' };
}
