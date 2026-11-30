/* 페이지 한 장을 "어디서나 혼자 도는 문서"로 준비한다.
   ppt-html 의 페이지 계약을 그대로 따른다: 머리에 window.pptHtml, 꼬리에 호스트 연결 코드(웹용).
   그래서 kit.js / kit-deck.js 와 예시 페이지가 고치지 않은 채로 돈다. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inlinePage, dataUri } from './inline.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..', '..');
export const PPHTML = path.join(ROOT, 'third_party', 'pphtml', 'assets');
export const KIT = path.join(PPHTML, 'kit');
export const PP = path.join(ROOT, 'proposal', 'kit');

const read = (f) => fs.readFileSync(f, 'utf8');
const HEAD = () => read(path.join(PPHTML, 'harness-head.txt')).trim();
const TAIL = () => read(path.join(ROOT, 'proposal', 'shell', 'harness-tail.html')).trim();
/* 덱 틀 안에서는 그 장이 처음 화면에 나올 때까지 CSS 애니메이션을 멈춰 둔다(미리 불러온 장이 혼자 돌지 않게) */
const HOLD = '<script>(function(){if(!(window.parent&&window.parent!==window)){return;}try{var s=document.createElement("style");s.id="ihHold";s.textContent="*,*::before,*::after{animation-play-state:paused!important}";document.head.appendChild(s);setTimeout(function(){if(s.parentNode){s.parentNode.removeChild(s);}},20000);}catch(e){}})();</script>';
const HARNESS_RX = /<!--ih:(head|tail)-->[\s\S]*?<!--\/ih:\1-->\n?/g;

export const FONTS_MARK = '/*@@FONTS@@*/';
export const DECK_MARK = '/*@@DECK@@*/null';

/* 글꼴 이름 → 함께 넣어 둔 파일. 가변 글꼴은 굵기 범위를, 고정 글꼴은 굵기 하나를 적는다. */
const FONT_FILES = {
  'pretendard': [['Pretendard-VF.subset.ttf', '100 900']],
  'noto sans kr': [['NotoSansKR-VF.subset.ttf', '100 900']],
  'noto serif kr': [['NotoSerifKR-VF.subset.ttf', '200 900']],
  'inter': [['Inter-VF.subset.ttf', '100 900']],
  'roboto': [['Roboto-VF.subset.ttf', '100 900']],
  'open sans': [['OpenSans-VF.subset.ttf', '300 800']],
  'geist': [['Geist-VF.subset.ttf', '100 900']],
  'ibm plex sans kr': [['IBMPlexSansKR-Light.subset.ttf', '300'], ['IBMPlexSansKR-Regular.subset.ttf', '400'], ['IBMPlexSansKR-SemiBold.subset.ttf', '600']],
};

/** CSS 에서 쓰인 글꼴 이름을 모아, 가진 파일은 @font-face 로 넣고 없는 것은 알려 준다. */
export function fontsFor(cssTexts) {
  const wanted = new Set();
  for (const css of cssTexts) {
    for (const m of css.matchAll(/(?:font-family|--ph-(?:display|body))\s*:\s*([^;}{]+)/gi)) {
      for (const name of m[1].split(',')) {
        const n = name.trim().replace(/^["']|["']$/g, '').toLowerCase();
        if (n && !/^(var\(|inherit|initial|sans-serif|serif|monospace|system-ui|ui-|-apple|blinkmac|cursive)/.test(n)) wanted.add(n);
      }
    }
  }
  const faces = []; const embedded = []; const left = [];
  for (const n of wanted) {
    const files = FONT_FILES[n];
    if (!files) { left.push(n); continue; }
    embedded.push(n);
    for (const [file, weight] of files) {
      faces.push(`@font-face{font-family:"${n.replace(/\b\w/g, (c) => c.toUpperCase()).replace('Kr', 'KR').replace('Ibm', 'IBM')}";src:url("${dataUri(path.join(PPHTML, 'fonts', file))}") format("truetype");font-weight:${weight};font-style:normal;font-display:block}`);
    }
  }
  return { css: faces.join('\n'), embedded, left };
}

/**
 * @param {string} file     페이지 HTML
 * @param {object} o
 * @param {string} o.themeCss  이 덱의 테마(:root 변수). 페이지가 건 theme-*.css 자리에 들어간다
 * @param {(html:string)=>string} [o.transform] 합치기 전에 본문에 하는 일(사실 값 채우기, 블라인드)
 * @param {string} [o.state]   발표 중 보관한 값(URI 인코딩)
 * @returns {{html:string, title:string, remote:string[], missing:string[], cssTexts:string[]}}
 */
export function preparePage(file, { themeCss, transform, state, assets, assetUrl } = {}) {
  let html = read(file);
  const baseDir = path.dirname(file);
  if (!/<head[\s>]/i.test(html) || !/<\/body>/i.test(html)) throw new Error(`BAD-PAGE: <head> 와 </body> 가 있는 온전한 HTML 문서여야 합니다 (${file}).`);
  html = html.replace(HARNESS_RX, '');                    /* 이미 빌드한 페이지를 다시 넣어도 된다 */
  if (transform) html = transform(html);

  /* 테마는 덱이 정한다: 페이지가 건 theme-*.css 는 덱 테마로 바꾼다 */
  let themed = false;
  html = html.replace(/<link\b[^>]*href=["'][^"']*theme-[\w-]+\.css["'][^>]*>/gi, () => {
    if (themed || !themeCss) return themed ? '' : '';
    themed = true; return `<style data-from="theme">\n${themeCss}\n</style>`;
  });
  if (!themed && themeCss) html = html.replace(/<head([^>]*)>/i, (m) => `${m}\n<style data-from="theme">\n${themeCss}\n</style>`);

  /* 사진 자리에 넣을 자료: 이 장에 그 자리 이름이 나올 때만 싣는다. assetUrl 이 있으면(미리보기 서버) 주소로, 없으면 문서 안에 합친다 */
  const missingAssets = [];
  if (assets && Object.keys(assets).length) {
    const mine = {};
    for (const [slot, file2] of Object.entries(assets)) {
      const id = slot.split(':')[0];
      if (!html.includes(`"${id}"`) && !html.includes(`'${id}'`)) continue;
      if (!file2) continue;
      if (!fs.existsSync(file2)) { missingAssets.push(`${slot} → ${file2}`); continue; }
      mine[slot] = assetUrl ? assetUrl(slot, file2) : dataUri(file2);
    }
    if (Object.keys(mine).length) html = html.replace(/<head([^>]*)>/i, (m) => `${m}\n<script data-from="assets">window.__ppAssets=${JSON.stringify(mine).replace(/</g, '\\u003c')};</script>`);
  }
  const r = inlinePage(html, baseDir);
  r.missing.push(...missingAssets);
  html = r.html;
  const cssTexts = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]);
  const title = (/<title>([\s\S]*?)<\/title>/i.exec(html)?.[1] || path.basename(file, '.html')).trim();

  /* 머리 코드는 맨 앞에: 페이지의 어떤 스크립트보다 먼저 오류를 받아 적어야 한다 */
  const boot = `<!--ih:head-->${HEAD()}${HOLD}<style id="ihFonts">${FONTS_MARK}</style><script>window.__ihDeck=${DECK_MARK};${state ? `window.__ihState=${JSON.stringify(state)};` : ''}</script><!--/ih:head-->`;
  html = html.replace(/<head([^>]*)>/i, (m) => `${m}\n${boot}`);
  const at = html.toLowerCase().lastIndexOf('</body>');
  html = html.slice(0, at) + TAIL() + '\n' + html.slice(at);
  return { html, title, remote: r.remote, missing: r.missing, cssTexts };
}

/** 표식 자리에 글꼴과 덱 정보를 넣어 혼자 열리는 문서로 만든다(정지 그림·검사용). */
export function standalone(html, fontsCss, deck) {
  return html.replace(FONTS_MARK, () => fontsCss || '').replace(DECK_MARK, () => JSON.stringify(deck || null).replace(/</g, '\\u003c'));
}
