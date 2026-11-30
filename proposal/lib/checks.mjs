/* 페이지를 실제로 그린 뒤 재는 것들. ppt-html 의 검사(tool.js info, render.ps1 의 넘침·움직임 검사)를 옮기고,
   빽빽한 제안서 장에 필요한 둘(상자 안에서 잘린 글자, 너무 작은 글자)을 더했다.
   낱말은 고정이다: ERROR(고쳐야 넘어감) · warn(볼 가치가 있음) · note(알림, 자동으로 바꾼 것 포함) · look(눈으로 볼 것). */

/* 브라우저 안에서 돈다 */
export const PAGE_PROBE = `(function(){
  var d=document,e=d.documentElement,b=d.body,W=e.clientWidth,H=e.clientHeight;
  function nameOf(el){var c=(typeof el.className==="string"&&el.className)?"."+el.className.replace(/^\\s+|\\s+$/g,"").split(/\\s+/).slice(0,2).join("."):"";return el.tagName.toLowerCase()+(el.id?"#"+el.id:"")+c;}
  function words(el){return (el.textContent||"").replace(/\\s+/g," ").replace(/^ | $/g,"").slice(0,24);}
  function col(el){if(!el){return "";}var m=/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/.exec(getComputedStyle(el).backgroundColor);if(!m||(m[4]!==undefined&&parseFloat(m[4])<0.5)){return "";}return "#"+[m[1],m[2],m[3]].map(function(x){return ("0"+parseInt(x,10).toString(16)).slice(-2);}).join("").toUpperCase();}
  var all=b?b.getElementsByTagName("*"):[],i,el,r,p,clip,cs,sw=W,sh=H,over=[],clipped=[],small=[],smallSeen={};
  for(i=0;i<all.length&&i<8000;i++){
    el=all[i];cs=getComputedStyle(el);
    if(cs.display==="none"||cs.visibility==="hidden"){continue;}
    r=el.getBoundingClientRect();if(r.width<=0||r.height<=0){continue;}
    /* 1) 캔버스 밖으로 나간 요소: 잘라 내는 조상 안에 있거나 fixed 면 세지 않는다 */
    if(r.right>W+2||r.bottom>H+2){
      clip=false;p=el.parentNode;
      while(p&&p!==b&&p.nodeType===1){if(getComputedStyle(p).overflow!=="visible"){clip=true;break;}p=p.parentNode;}
      if(!clip&&cs.position!=="fixed"&&!el.closest(".ph-dock,.ph-picker,.ph-shade,.ph-ring,.ph-hint,.ph-tip,[data-off-ok]")){
        if(r.right>sw){sw=Math.round(r.right);}if(r.bottom>sh){sh=Math.round(r.bottom);}
        if(over.length<4){over.push(nameOf(el)+" \\u300c"+words(el)+"\\u300d");}
      }
    }
    /* 2) 상자 안에서 잘린 글자: 넘치는 것을 감추는 상자의 내용이 상자보다 크다 */
    if(/(hidden|clip)/.test(cs.overflowX+cs.overflowY)&&el!==b&&(el.scrollHeight>el.clientHeight+2||el.scrollWidth>el.clientWidth+2)&&/\\S/.test(el.textContent||"")&&!el.hasAttribute("data-clip-ok")&&!el.closest("[data-clip-ok],.ph-chart,.ph-picker,svg")&&clipped.length<6){
      clipped.push(nameOf(el)+" \\u300c"+words(el)+"\\u300d ("+el.scrollWidth+"x"+el.scrollHeight+" > "+el.clientWidth+"x"+el.clientHeight+")");
    }
    /* 3) 너무 작은 글자: 제 글자를 가진 요소만 */
    var own=false,n;for(n=el.firstChild;n;n=n.nextSibling){if(n.nodeType===3&&/\\S/.test(n.nodeValue)){own=true;break;}}
    if(own){var px=parseFloat(cs.fontSize)||16;if(px<SMALLPX&&!el.closest(".ph-dock,.ph-picker,svg,[data-small-ok]")){var key=px+"|"+nameOf(el);if(!smallSeen[key]&&small.length<5){smallSeen[key]=1;small.push(px+"px "+nameOf(el)+" \\u300c"+words(el)+"\\u300d");}}}
  }
  /* 4) 큰 것이 움직이는가: 화면의 1/8 이 넘는 요소의 애니메이션·전환 */
  var big=W*H*0.125,motion=[],mN=0,mInf=0;
  function dur(t){var m=0;String(t||"").split(",").forEach(function(x){var v=parseFloat(x)||0;if(/ms/.test(x)){v=v/1000;}if(v>m){m=v;}});return m;}
  for(i=0;i<all.length&&i<6000;i++){
    el=all[i];cs=getComputedStyle(el);var prop=String(cs.transitionProperty||""),dd=dur(cs.transitionDuration),an=!!cs.animationName&&cs.animationName!=="none"&&dur(cs.animationDuration)>0;
    if(!an&&(dd<=0||!/all|opacity|transform|width|height|left|top|right|bottom|margin|padding|box-shadow|filter/.test(prop))){continue;}
    r=el.getBoundingClientRect();if(r.width*r.height<big){continue;}
    mN++;if(an&&/infinite/.test(String(cs.animationIterationCount||""))){mInf++;}
    if(motion.length<4){motion.push(nameOf(el)+" "+Math.round(r.width)+"x"+Math.round(r.height)+(an?" animation":" transition "+prop));}
  }
  var slots=[].map.call(d.querySelectorAll("[data-slot]"),function(s){return {id:s.getAttribute("data-slot"),filled:!!s.querySelector("img,video")||/url\\(/.test(getComputedStyle(s).backgroundImage)};});
  return JSON.stringify({ready:!!(b&&b.getAttribute("data-ih-ready")==="1"),errors:(window.__ihErr||[]).join(" | "),title:d.title||"",bg:col(b)||col(e),
    clientW:W,clientH:H,scrollW:Math.max(e.scrollWidth,b?b.scrollWidth:0),scrollH:Math.max(e.scrollHeight,b?b.scrollHeight:0),elemW:sw,elemH:sh,
    meta:{chapter:(d.querySelector(".pp-chapter")||{}).textContent||"",section:(d.querySelector(".pp-section")||{}).textContent||"",toc:[].map.call(d.querySelectorAll("[data-toc]"),function(x){return x.textContent.replace(/\\s+/g," ").replace(/^ | $/g,"");})},over:over,clipped:clipped,small:small,motionN:mN,motionInf:mInf,motion:motion,slots:slots,text:(b?b.innerText:"").replace(/[ \\t]+/g," ").slice(0,20000)});
})()`;

/**
 * 잰 값을 보고서 줄로 바꾼다.
 * @returns {{lines:{level:string,text:string}[], problem:boolean, scrolls:boolean}}
 */
export function judgePage(info, { consoleErrors = [], remote = [], missing = [], free = false, canvas, bytes = 0 }) {
  const L = []; const add = (level, text) => L.push({ level, text });
  for (const m of missing) add('ERROR', `파일이 없습니다: ${m}`);
  for (const u of remote) add('warn', `발표장에서 인터넷이 있어야 보입니다: ${u}`);
  if (info.errors) add('ERROR', `불러오는 동안 스크립트 오류: ${info.errors}`);
  else if (!info.ready) add('ERROR', '페이지의 스크립트가 끝까지 돌지 않았습니다');
  /* 브라우저 콘솔의 오류: 위에서 이미 말한 것은 빼고, 한 장에 넷까지 */
  const said = info.errors || '';
  for (const c of [...new Set(consoleErrors)].filter((c) => !said.includes(c.slice(0, 30))).slice(0, 4)) add('warn', `브라우저 콘솔: ${c}`);
  const tall = info.scrollH > info.clientH + 2, wide = info.scrollW > info.clientW + 2;
  let scrolls = false;
  if (tall) {
    if (free) { add('note', `내용이 ${info.scrollH}px 로 길어 슬라이드 안에서 스크롤됩니다 (정지 그림과 PDF 에는 맨 위 화면만 나옵니다)`); scrolls = true; }
    else add('ERROR', `내용이 캔버스 아래로 넘칩니다: 높이 ${info.scrollH}px (캔버스 ${canvas.h}px). 글을 줄이거나 장을 나누세요`);
  }
  if (wide) add(free ? 'warn' : 'ERROR', `내용이 옆으로 넘칩니다: 폭 ${info.scrollW}px (캔버스 ${canvas.w}px)`);
  if (!tall && !wide && info.over.length) add('ERROR', `캔버스 밖으로 나간 요소: ${info.over.join(' · ')}`);
  for (const c of info.clipped) add('warn', `글자가 상자에서 잘립니다: ${c}`);
  if (info.small.length) add('warn', `글자가 ${SMALL_PX}px 보다 작습니다(발표 화면·인쇄에서 읽기 어렵습니다): ${info.small.join(' · ')}`);
  if (info.motionN) add('warn', `큰 요소 ${info.motionN}개가 움직입니다${info.motionInf ? ` (끝없이 도는 것 ${info.motionInf}개)` : ''}: ${info.motion.join('; ')}. 큰 것은 그냥 보이게 하고 그 안의 작은 것만 움직이세요`);
  const empty = info.slots.filter((s) => !s.filled).map((s) => s.id);
  if (empty.length) add('note', `사진 자리가 비어 있습니다: ${empty.join(', ')}`);
  if (bytes > 6 * 1024 * 1024) add('warn', `이 장에 합친 자료가 ${(bytes / 1048576).toFixed(1)}MB 입니다: 큰 그림·영상을 줄이세요`);
  return { lines: L, problem: L.some((l) => l.level === 'ERROR'), scrolls };
}

export const SMALL_PX = 12;
export const probeScript = () => PAGE_PROBE.replace(/SMALLPX/g, String(SMALL_PX));
