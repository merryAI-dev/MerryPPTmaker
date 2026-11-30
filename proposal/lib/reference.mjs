/* 레퍼런스 자료(장표·PDF·그림·HTML)에서 톤 후보를 읽는다. 자료는 이 PC 의 덱 폴더에만 두고 밖으로 보내지 않는다.
   그림의 색 고르기는 ppt-html 의 방식(96x96 으로 줄여 4비트 칸에 모으고 거리 34 안은 합친다; ImgKit.Palette)을 옮겼다.
   읽는 것은 색뿐이다. 글꼴·배치·내용은 여기서 읽지 않는다(내용은 Claude 세션이 자료를 직접 읽는다). */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Browser, toUrl } from './chrome.mjs';
import { ROOT } from './page.mjs';
import { saturation, contrast, colorNear } from './theme.mjs';

const PALETTE_JS = `(function(){return new Promise(function(done){var im=new Image();im.onload=function(){
  var c=document.createElement("canvas");c.width=96;c.height=96;var x=c.getContext("2d");x.imageSmoothingEnabled=true;x.drawImage(im,0,0,96,96);
  var d=x.getImageData(0,0,96,96).data,bins={},i,k,b,list=[],out=[],j,m,dr,dg,db,total=96*96;
  for(i=0;i<d.length;i+=4){k=((d[i]>>4)<<8)|((d[i+1]>>4)<<4)|(d[i+2]>>4);b=bins[k]||(bins[k]={n:0,r:0,g:0,b:0});b.n++;b.r+=d[i];b.g+=d[i+1];b.b+=d[i+2];}
  for(k in bins){b=bins[k];list.push({n:b.n,r:b.r/b.n,g:b.g/b.n,b:b.b/b.n});}
  list.sort(function(a,z){return z.n-a.n;});
  for(i=0;i<list.length;i++){m=null;for(j=0;j<out.length;j++){dr=list[i].r-out[j].r;dg=list[i].g-out[j].g;db=list[i].b-out[j].b;if(dr*dr+dg*dg+db*db<34*34){m=out[j];break;}}if(m){m.n+=list[i].n;}else{out.push(list[i]);}}
  out.sort(function(a,z){return z.n-a.n;});
  done(JSON.stringify(out.slice(0,14).map(function(o){return {hex:"#"+[o.r,o.g,o.b].map(function(v){return ("0"+Math.round(v).toString(16)).slice(-2);}).join("").toUpperCase(),share:o.n/total};})));
 };im.onerror=function(){done("[]");};im.src=SRC;});})()`;

async function imagePalette(file) {
  const b = await Browser.start({ w: 400, h: 300 });
  try {
    const holder = path.join(os.tmpdir(), `merry-pal-${process.pid}.html`); fs.writeFileSync(holder, '<!DOCTYPE html><meta charset="utf-8"><body></body>');
    await b.open(holder, { settleMs: 50 });
    const r = JSON.parse(await b.evaluate(PALETTE_JS.replace('SRC', JSON.stringify(toUrl(file))), 20000));
    fs.rmSync(holder, { force: true });
    return r;
  } finally { await b.close(); }
}
async function htmlShot(file, out) {
  const b = await Browser.start({ w: 1280, h: 720 });
  try { await b.setViewport(1280, 720, 1); await b.open(file, { settleMs: 1800 }); await b.screenshot(out); return out; } finally { await b.close(); }
}

function pickTones(colors) {
  if (!colors.length) return [];
  const bg = colors[0].hex;
  const vivid = colors.filter((c) => saturation(c.hex) >= 0.3 && c.share >= 0.002 && contrast(c.hex, bg) >= 2.0)
    .sort((a, z) => z.share * saturation(z.hex) - a.share * saturation(a.hex));
  const out = [];
  for (const c of vivid) { if (!out.some((o) => colorNear(o, c.hex))) out.push(c.hex); if (out.length >= 4) break; }
  return out;
}

/** @returns {Promise<{kind:string, tones:string[], notes:string[]}>} */
export async function readReference(file, workDir) {
  const ext = path.extname(file).toLowerCase(); const notes = [];
  try {
    if (ext === '.pptx') {
      const out = path.join(workDir, 'brand'); fs.mkdirSync(out, { recursive: true });
      execFileSync('python3', [path.join(ROOT, 'scripts', 'extract-brand.py'), file, '--name', 'ref', '--out', out], { stdio: 'ignore', timeout: 120000 });
      const pal = JSON.parse(fs.readFileSync(path.join(out, 'ref', 'brand.json'), 'utf8')).palette || {};
      const total = [...(pal.fill || []), ...(pal.text || [])].reduce((s, c) => s + c.count, 0) || 1;
      const colors = [{ hex: '#FFFFFF', share: 1 }, ...[...(pal.fill || []).map((c) => ({ hex: '#' + c.hex, share: (c.count * 2) / total })), ...(pal.text || []).map((c) => ({ hex: '#' + c.hex, share: c.count / total }))]];
      return { kind: '장표(PPTX)', tones: pickTones(colors), notes };
    }
    if (['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)) return { kind: '그림', tones: pickTones(await imagePalette(file)), notes };
    if (ext === '.pdf') {
      /* macOS 의 sips 로 첫 쪽을 그림으로 바꿔 읽는다 */
      const png = path.join(workDir, 'ref-pdf.png');
      try { execFileSync('sips', ['-s', 'format', 'png', file, '--out', png], { stdio: 'ignore', timeout: 60000 }); } catch { return { kind: 'PDF', tones: [], notes: ['이 PC 에서는 PDF 의 색을 읽지 못했습니다. 표지를 그림으로 저장해 올려 주세요.'] }; }
      notes.push('PDF 는 첫 쪽의 색만 읽었습니다.');
      return { kind: 'PDF', tones: pickTones(await imagePalette(png)), notes };
    }
    if (ext === '.html' || ext === '.htm') { const png = path.join(workDir, 'ref-html.png'); await htmlShot(file, png); notes.push('HTML 은 첫 화면의 색만 읽었습니다.'); return { kind: 'HTML', tones: pickTones(await imagePalette(png)), notes }; }
    return { kind: '자료', tones: [], notes: ['이 형식에서는 색을 읽지 않습니다.'] };
  } catch (e) { return { kind: '자료', tones: [], notes: [`색을 읽지 못했습니다 (${e.message.split('\n')[0]}).`] }; }
}
