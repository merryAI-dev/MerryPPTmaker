/* 값 몇 개에서 테마 변수 40개를 만든다.
   ppt-html 의 New-ThemeTokens (scripts/lib/style.ps1, MIT) 를 그대로 옮긴 것이다: 상수와 순서를 바꾸지 않는다.
   덧붙인 것은 둘뿐이다. (1) 강조색 위 글자의 대비를 확인해 알린다. (2) 제안서 머리띠용 값(pp-*)을 따로 낸다. */

const WHITE = '#FFFFFF'; const BLACK = '#000000';

export function isColor(s) { return typeof s === 'string' && /^#?[0-9a-f]{6}$/i.test(s.trim()); }
export function toRgb(hex) { const n = parseInt(hex.trim().replace('#', ''), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
export function toHex(rgb) { return '#' + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase(); }
const norm = (hex) => toHex(toRgb(hex));
/* 감마 보정 없는 sRGB 선형 섞기 (원본과 같다) */
export function mix(from, to, t) { const a = toRgb(from), b = toRgb(to); return toHex(a.map((v, i) => v + (b[i] - v) * t)); }
export function luminance(hex) {
  const [r, g, b] = toRgb(hex).map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
export function saturation(hex) { const c = toRgb(hex), mx = Math.max(...c), mn = Math.min(...c); return mx ? (mx - mn) / mx : 0; }
function hue(hex) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (!d) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}
/* 가까운 색: RGB 거리 48 미만, 또는 둘 다 채도가 있고 색상 차 16도 미만에 거리 110 미만 */
export function colorNear(a, b) {
  const x = toRgb(a), y = toRgb(b), d = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
  if (d < 48) return true;
  if (saturation(a) > 0.3 && saturation(b) > 0.3) {
    let dh = Math.abs(hue(a) - hue(b)); if (dh > 180) dh = 360 - dh;
    if (dh < 16 && d < 110) return true;
  }
  return false;
}
const rgba = (hex, a) => `rgba(${toRgb(hex).join(',')},${a})`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * @param {object} S bg surface ink accent colors[] display body displayWeight strongWeight tracking
 *                   radius buttonRadius shadow(soft|lift|border|none) button(accent|ink) labelCase good bad warn
 * @returns {{tokens:Record<string,string>, notes:string[], dark:boolean}}
 */
export function themeTokens(S = {}) {
  const notes = [];
  const bg = isColor(S.bg) ? norm(S.bg) : WHITE;
  const dark = luminance(bg) < 0.2;
  let ink = dark ? '#F2F4F7' : '#111827';
  if (isColor(S.ink)) {
    const cand = norm(S.ink);
    if (contrast(cand, bg) >= 4.5) ink = cand;
    else notes.push(`글자색 ${cand} 은 바탕 ${bg} 위에서 대비가 낮아(${contrast(cand, bg).toFixed(1)}:1) ${ink} 를 대신 씁니다`);
  }
  const accent = isColor(S.accent) ? norm(S.accent) : (dark ? '#7C8CFF' : '#2563EB');
  if (contrast(accent, bg) < 1.6) notes.push(`강조색 ${accent} 은 바탕 ${bg} 위에서 잘 보이지 않습니다(${contrast(accent, bg).toFixed(1)}:1)`);
  const surface = isColor(S.surface) ? norm(S.surface) : (dark ? mix(bg, WHITE, 0.06) : WHITE);
  const bg2 = dark ? mix(bg, WHITE, 0.035) : mix(bg, ink, 0.045);
  const ink2 = mix(ink, bg, 0.34), ink3 = mix(ink, bg, 0.56);
  const line = mix(ink, bg, dark ? 0.82 : 0.87);
  const accentInk = contrast(accent, WHITE) >= contrast(accent, '#111111') ? WHITE : '#111111';
  if (contrast(accent, accentInk) < 4.5) notes.push(`강조색 ${accent} 위의 글자는 대비가 ${contrast(accent, accentInk).toFixed(1)}:1 입니다: 큰 글자에만 쓰세요`);
  const softT = dark ? 0.80 : 0.88;
  const accentSoft = mix(accent, bg, softT);
  let deep = accent, step = 0;
  while (contrast(deep, bg) < 4.5 && step < 14) { deep = mix(deep, ink, 0.12); step += 1; }
  if (!dark && step === 0) deep = mix(accent, BLACK, 0.14);
  const status = dark ? { good: '#4ADE80', bad: '#F87171', warn: '#FBBF24' } : { good: '#15803D', bad: '#DC2626', warn: '#B45309' };
  for (const k of ['good', 'bad', 'warn']) if (isColor(S[k])) status[k] = norm(S[k]);
  const chart = [accent];
  const spare = dark ? ['#2DD4BF', '#FBBF24', '#A78BFA', '#F87171', '#94A3B8', '#4ADE80', '#F472B6']
    : ['#0EA5A4', '#F59E0B', '#8B5CF6', '#EF4444', '#64748B', '#22C55E', '#EC4899'];
  for (const c of [...(S.colors || []), ...spare]) {
    if (chart.length >= 6) break;
    if (!isColor(c)) continue;
    const h = norm(c);
    if (contrast(h, surface) < 1.35) continue;
    if (!chart.some((e) => colorNear(h, e))) chart.push(h);
  }
  let press = accent, pressInk = accentInk;
  if (S.button === 'ink') { press = ink; pressInk = bg; }
  const display = S.display || '"Pretendard", sans-serif';
  const body = S.body || '"Pretendard", sans-serif';
  const dw = clamp(Math.round((S.displayWeight || 700) / 100) * 100, 100, 900);
  const sw = clamp(Math.round((S.strongWeight || 600) / 100) * 100, 400, 900);
  let tr = dw < 500 ? -0.01 : -0.02;
  if (S.tracking !== undefined && S.tracking !== null && S.tracking !== '') tr = clamp(Number(S.tracking), -0.06, 0.1);
  const trText = Math.abs(tr) >= 0.0005 ? `${Number(tr.toFixed(3))}em` : '0';
  const upper = S.labelCase === 'uppercase';
  const radius = (S.radius !== undefined && S.radius !== null && S.radius !== '') ? Math.trunc(clamp(Number(S.radius), 0, 36)) : 14;
  const radiusS = Math.round(radius * 0.6);
  let radiusBtn = `${radiusS}px`;
  if (S.buttonRadius === 'pill') radiusBtn = '999px';
  else if (S.buttonRadius !== undefined && S.buttonRadius !== null && S.buttonRadius !== '') radiusBtn = `${Math.trunc(clamp(Number(S.buttonRadius), 0, 60))}px`;
  const shadowKind = S.shadow || (dark ? 'border' : 'soft');
  const shadeInk = dark ? BLACK : ink;
  let cardBorder = '0 solid transparent', shadow;
  if (shadowKind === 'none') { shadow = '0 0 0 0 transparent'; if (surface === bg) cardBorder = `1px solid ${line}`; }
  else if (shadowKind === 'border') { shadow = '0 0 0 0 transparent'; cardBorder = `1px solid ${line}`; }
  else if (shadowKind === 'lift') shadow = `0 1px 2px ${rgba(shadeInk, 0.1)}, 0 6px 16px -6px ${rgba(shadeInk, 0.22)}`;
  else shadow = `0 0 0 1px ${rgba(ink, 0.06)}, 0 2px 6px -2px ${rgba(shadeInk, 0.14)}`;
  const shadowPop = `0 0 0 1px ${rgba(ink, 0.08)}, 0 12px 28px -8px ${rgba(shadeInk, dark ? 0.7 : 0.28)}`;

  const t = {};
  Object.assign(t, { bg, bg2, surface, ink, ink2, ink3, line, accent, 'accent-ink': accentInk, 'accent-soft': accentSoft, 'accent-deep': deep });
  for (const k of ['good', 'bad', 'warn']) { t[k] = status[k]; t[`${k}-soft`] = mix(status[k], bg, softT); }
  for (let i = 0; i < 6; i += 1) t[`c${i + 1}`] = chart[Math.min(i, chart.length - 1)];
  t.hover = rgba(ink, dark ? 0.07 : 0.05); t.hover2 = rgba(ink, dark ? 0.12 : 0.09);
  t.press = press; t['press-ink'] = pressInk;
  t.display = display; t['display-weight'] = String(dw); t['display-tracking'] = trText;
  t.body = body; t['strong-weight'] = String(sw);
  t['label-tracking'] = upper ? '0.08em' : '0.04em'; t['label-case'] = upper ? 'uppercase' : 'none';
  t.radius = `${radius}px`; t['radius-s'] = `${radiusS}px`; t['radius-btn'] = radiusBtn;
  t['card-border'] = cardBorder; t.shadow = shadow; t['shadow-pop'] = shadowPop;
  if (contrast(ink2, bg) < 4.0) notes.push('보조 글자색이 이 바탕에서 옅습니다: 짧은 꼬리표에만 쓰세요');
  return { tokens: t, notes, dark };
}

/* ---------------------------------------------------------------- 그라데이션: 색 하나에서 표지 바탕을 만든다 */
function toHsl(hex) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  return [hue(hex), d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
}
function fromHsl(h, s, l) {
  h = ((h % 360) + 360) % 360; s = clamp(s, 0, 1); l = clamp(l, 0, 1);
  const a = s * Math.min(l, 1 - l), f = (n) => { const k = (n + h / 30) % 12; return 255 * (l - a * Math.max(-1, Math.min(k - 3, Math.min(9 - k, 1)))); };
  return toHex([f(0), f(8), f(4)]);
}
/* 흰 제목이 놓이는 쪽(왼쪽 위)은 흰 글자와 4.5:1 이 될 때까지 어둡게 한다 */
function darkEnough(hex) { let c = hex, n = 0; while (contrast(c, WHITE) < 4.5 && n < 20) { c = mix(c, BLACK, 0.12); n += 1; } return c; }
export const GRADIENTS = { dawn: '새벽 (위는 깊게, 아래는 밝게)', deep: '깊게 (어두운 대각선)', glow: '빛 (한쪽에서 번지는 빛)', duo: '두 색 (이웃한 색으로)', flat: '단색에 가깝게' };
/** @returns {Record<string,string>} 이름 → CSS background 값 */
export function gradientsFrom(accent) {
  const [h, s0] = toHsl(accent); const s = Math.max(0.35, Math.min(0.9, s0));
  const night = darkEnough(fromHsl(h, Math.min(0.7, s), 0.10)), deepC = darkEnough(fromHsl(h, s, 0.20)), mid = darkEnough(fromHsl(h, s, 0.34));
  const tone = fromHsl(h, s, 0.46), light = fromHsl(h, Math.min(0.55, s), 0.86), pale = fromHsl(h, Math.min(0.45, s), 0.93);
  const near = darkEnough(fromHsl(h + 38, s, 0.30)), far = fromHsl(h - 28, Math.min(0.85, s + 0.1), 0.52);
  return {
    dawn: `linear-gradient(180deg, ${night} 0%, ${mid} 38%, ${tone} 66%, ${light} 90%, ${pale} 100%)`,
    deep: `linear-gradient(155deg, ${night} 0%, ${deepC} 45%, ${mid} 100%)`,
    glow: `radial-gradient(120% 90% at 88% 12%, ${tone} 0%, ${mid} 32%, ${night} 74%)`,
    duo: `linear-gradient(135deg, ${near} 0%, ${mid} 48%, ${far} 100%)`,
    flat: `linear-gradient(180deg, ${deepC} 0%, ${mid} 100%)`,
  };
}

/* 제안서 뼈대가 쓰는 값. 머리띠는 차가운 톤이면 어두운 띠, 따뜻한 톤이면 주색 띠가 실측 덱의 관례다.
   signal 은 장 번호·꼬리표에 쓰는 두 번째 색이다(남색 덱의 빨강, 주황 덱의 노랑). */
export function proposalTokens(S, t) {
  const h = hue(t.accent), warm = h < 70 || h > 330;
  const band = isColor(S.band) ? norm(S.band) : (warm ? t.accent : mix(t.accent, '#05070D', 0.74));
  const bandInk = contrast(band, WHITE) >= contrast(band, '#111111') ? WHITE : '#111111';
  const signal = isColor(S.signal) ? norm(S.signal) : (warm ? '#FFB300' : '#E8211C');
  const mark = isColor(S.mark) ? norm(S.mark) : (warm ? '#FFE680' : mix(t.accent, WHITE, 0.80));
  /* 표지 바탕: 따로 정한 두 색이 있으면(실측 프리셋) 그것으로, 아니면 강조색 하나에서 뽑는다 */
  const grads = gradientsFrom(t.accent); const style = GRADIENTS[S.gradient] ? S.gradient : 'dawn';
  const fixed = !S.gradient && isColor(S.cover1) && isColor(S.cover2);
  return {
    'cover-bg': fixed ? `linear-gradient(180deg, ${norm(S.cover1)} 0%, ${norm(S.cover2)} 62%, #DDEFF6 100%)` : grads[style],
    'cover-bg2': fixed ? `linear-gradient(160deg, ${norm(S.cover1)} 0%, ${norm(S.cover2)} 100%)` : grads[style === 'deep' ? 'flat' : 'deep'],
    band, 'band-ink': bandInk, signal, 'signal-ink': contrast(signal, WHITE) >= contrast(signal, '#111111') ? WHITE : '#111111',
    mark, head: isColor(S.head) ? norm(S.head) : band, tint: mix(t.accent, WHITE, 0.93),
    cover1: isColor(S.cover1) ? norm(S.cover1) : mix(band, BLACK, warm ? 0.82 : 0.35),
    cover2: isColor(S.cover2) ? norm(S.cover2) : (warm ? mix(t.accent, '#1B1F5A', 0.78) : mix(t.accent, '#7FD3E8', 0.45)),
  };
}

export function themeCss(S, name = 'tone') {
  const { tokens, notes, dark } = themeTokens(S);
  const pp = proposalTokens(S, tokens);
  const lines = [`/* 테마 "${name}" — 값 몇 개에서 만든 것이다. 이름은 그대로 두고 값만 고친다. */`, ':root {'];
  for (const [k, v] of Object.entries(tokens)) lines.push(`  --ph-${k}: ${v};`);
  for (const [k, v] of Object.entries(pp)) lines.push(`  --pp-${k}: ${v};`);
  lines.push('}');
  return { css: lines.join('\n') + '\n', tokens, pp, notes, dark };
}

/* 톤 하나만 받는 입구. 이름이면 실측 프리셋, #RRGGBB 면 그 색에서 만든다. */
export const PRESETS = {
  /* 남색 머리띠 · 파랑 · 빨강 강조 (공공기관 용역 제안서에서 실측한 톤) */
  'mysc-navy': { accent: '#0A3FCF', ink: '#111111', bg: '#FFFFFF', band: '#0C2044', signal: '#E8211C', mark: '#CFE0F8', button: 'ink', radius: 10, buttonRadius: 'pill', shadow: 'border', display: '"Pretendard", sans-serif', body: '"Pretendard", sans-serif', displayWeight: 800, strongWeight: 700, colors: ['#E8211C', '#6B7A99', '#1D6FB8'], cover1: '#081633', cover2: '#1D6FB8' },
  /* 주황 머리띠 · 노랑 형광 (기업 사회공헌 제안서에서 실측한 톤) */
  'mysc-orange': { accent: '#F04E00', ink: '#1B1512', bg: '#FFFFFF', band: '#F04E00', signal: '#FFB300', mark: '#FFE680', button: 'accent', radius: 10, buttonRadius: 'pill', shadow: 'border', display: '"Pretendard", sans-serif', body: '"Pretendard", sans-serif', displayWeight: 800, strongWeight: 700, colors: ['#FFB300', '#2F6FE4', '#E8381B'], cover1: '#0E1030', cover2: '#2A2F6B' },
};
export function resolveTone(tone, extra = {}) {
  if (!tone) tone = 'mysc-navy';
  if (PRESETS[tone]) return { name: tone, spec: { ...PRESETS[tone], ...extra } };
  if (!isColor(tone)) throw new Error(`BAD-TONE: 톤은 프리셋 이름(${Object.keys(PRESETS).join(', ')})이나 #RRGGBB 여야 합니다: ${tone}`);
  return { name: 'tone-' + norm(tone).slice(1).toLowerCase(), spec: { accent: norm(tone), radius: 10, buttonRadius: 'pill', shadow: 'border', displayWeight: 800, strongWeight: 700, ...extra } };
}
