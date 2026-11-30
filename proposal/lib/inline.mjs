/* 페이지를 한 파일로 만든다: 상대 경로의 CSS·스크립트·그림·영상·글꼴을 문서 안으로 합친다.
   인터넷 주소는 그대로 두고 알려 준다(발표장에서 안 열릴 수 있다). */
import fs from 'node:fs';
import path from 'node:path';

const MIME = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.otf': 'font/otf',
};
const isRemote = (u) => /^(https?:)?\/\//i.test(u);
const isInlineAlready = (u) => /^(data|blob|javascript|about|#)/i.test(u) || u.startsWith('#');

export function dataUri(file) {
  const mime = MIME[path.extname(file).toLowerCase()];
  if (!mime) throw new Error(`UNSUPPORTED-ASSET: 합칠 수 없는 파일 형식입니다 (${file}).`);
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

function resolveLocal(ref, baseDir, ctx) {
  const clean = decodeURIComponent(ref.split('#')[0].split('?')[0]);
  const file = path.resolve(baseDir, clean);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) { ctx.missing.push(ref); return null; }
  return file;
}

function inlineCssUrls(css, baseDir, ctx) {
  return css.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g, (m, q, ref) => {
    if (isInlineAlready(ref)) return m;
    if (isRemote(ref)) { ctx.remote.push(ref); return m; }
    const file = resolveLocal(ref, baseDir, ctx);
    return file ? `url("${dataUri(file)}")` : m;
  });
}

/** @returns {{html:string, remote:string[], missing:string[]}} */
export function inlinePage(html, baseDir) {
  const ctx = { remote: [], missing: [] };

  html = html.replace(/<link\b[^>]*rel=["']?stylesheet["']?[^>]*>/gi, (tag) => {
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) return tag;
    if (isRemote(href)) { ctx.remote.push(href); return tag; }
    const file = resolveLocal(href, baseDir, ctx);
    if (!file) return tag;
    return `<style data-from="${path.basename(file)}">\n${inlineCssUrls(fs.readFileSync(file, 'utf8'), path.dirname(file), ctx)}\n</style>`;
  });

  html = html.replace(/<style\b([^>]*)>([\s\S]*?)<\/style>/gi, (m, attrs, css) => (
    /data-from=/.test(attrs) ? m : `<style${attrs}>${inlineCssUrls(css, baseDir, ctx)}</style>`));

  html = html.replace(/<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (tag, a, src, b) => {
    if (isRemote(src)) { ctx.remote.push(src); return tag; }
    const file = resolveLocal(src, baseDir, ctx);
    if (!file) return tag;
    /* 문서 안에 넣은 스크립트가 닫는 태그로 읽히지 않게 한다 */
    const code = fs.readFileSync(file, 'utf8').replace(/<\/script/gi, '<\\/script');
    return `<script${a}${b} data-from="${path.basename(file)}">\n${code}\n</script>`;
  });

  html = html.replace(/<(img|video|audio|source)\b[^>]*>/gi, (tag) => tag.replace(/\b(src|poster)=["']([^"']+)["']/gi, (m, attr, ref) => {
    if (isInlineAlready(ref)) return m;
    if (isRemote(ref)) { ctx.remote.push(ref); return m; }
    const file = resolveLocal(ref, baseDir, ctx);
    return file ? `${attr}="${dataUri(file)}"` : m;
  }));

  html = html.replace(/\bstyle=(["'])([^"']*url\([^"']*)\1/gi, (m, q, css) => `style=${q}${inlineCssUrls(css, baseDir, ctx)}${q}`);

  return { html, remote: [...new Set(ctx.remote)], missing: [...new Set(ctx.missing)] };
}
