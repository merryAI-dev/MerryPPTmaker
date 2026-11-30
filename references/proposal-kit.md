# 제안서 키트 (HTML 트랙)

장마다 웹 페이지 한 장을 쓰고, 그것을 한 파일짜리 웹 발표와 PDF로 묶는다.
만드는 방식과 키트는 [PPHTML-BD(ppt-html)](https://github.com/Krocean/PPHTML-BD)에서 가져왔다(`third_party/pphtml/`, MIT).
PowerPoint 안에서 HTML을 돌리는 Windows 호스트는 가져오지 않았다. 대신 브라우저 덱 틀이 같은 일을 한다.

**페이지를 쓰기 전에** `third_party/pphtml/references/kit.md`(부품과 `PH.*` 함수)와 `storytelling.md`(제목·숫자·말투)를 읽는다.
이 문서는 그 위에 얹은 제안서용 부품과 흐름만 적는다.

## 하려는 일과 명령

| 하려는 일 | 명령 | 결과 |
|---|---|---|
| 고를 수 있는 것 보기 | `node proposal/new-deck.mjs --list` | 순서 묶음, 예시 장, 톤, 테마 |
| 덱 시작 | `node proposal/new-deck.mjs --to <폴더> --recipe proposal --tone mysc-navy --name "…"` | `pages/`, `kit/`, `job.json` |
| 한 장만 확인(몇 초) | `node proposal/build.mjs --check <폴더>/pages/05-kpi.html --canvas A4` | 그림과 ERROR·warn·note |
| 전체 빌드 | `node proposal/build.mjs --job <폴더>/job.json` | `deck.html`, `deck.pdf`, 장 그림, 보고서 |
| 블라인드판 | 위에 `--blind` | job 의 `blind` 목록대로 이름을 바꾼 판 |
| 작업대(레퍼런스·톤·글자·사진·사례) | `node proposal/serve.mjs --job <폴더>/job.json [--images <사진폴더>]` | 브라우저 작업대(이 PC 에서만 열림) |
| 작업대의 채팅 요청 받기 | `node proposal/chat.mjs --job <폴더>/job.json --wait` | 요청 한 건(JSON) |
| 그림 PPTX | `node proposal/export-pptx.mjs --job <폴더>/job.json` | 장마다 그림 한 장인 `deck.pptx` |
| 사실 값 창고 | `node proposal/facts.mjs list \| check \| set \| import-projects` | 실적·수치 MD |

명령은 한 번에 하나만 돌린다. 빌드는 장 수에 따라 수십 초가 걸리니 제한 시간을 5분 이상으로 둔다.
끝나는 값: `0` 다 됨 · `2` 장을 고쳐야 함 · `3` 입력이나 이 PC로는 할 수 없음 · `4` 만들었지만 살아 있는지 확인 못 함 · `1` 예상 못 한 오류.
마지막 줄 `Details: …/result.json`에 결과가 남는다.

## 먼저 세 가지를 정한다

| 물음 | 갈래 |
|---|---|
| 내용 | 사용자가 준 글·숫자·표가 전부다. 없는 숫자나 후기를 지어내지 않는다. 예시 장의 숫자는 모두 지어낸 것이니 남기지 않는다. |
| 디자인 | ① 실측 프리셋(`mysc-navy`, `mysc-orange`) ② 색 하나(`--tone "#RRGGBB"`) ③ 키트 테마 17종 ④ 레퍼런스 덱을 실측(`scripts/extract-brand.py`)한 값 |
| 무엇으로 낼지 | 발표평가는 웹 발표(`deck.html`), 제출은 PDF. 편집해서 넘겨야 하면 Native 트랙을 쓴다. |

꼭 필요한 것만 묻는다. 톤에 대한 말이 없으면 발주기관에 어울리는 톤으로 만들고, 그림을 보여 준 뒤 고친다.

## 기본 길

1. **덱을 시작한다.** `--recipe proposal`(16장) 또는 `--pages cover,kpi,…`. 평가항목표가 있으면 그 순서대로 장을 고른다.
2. **사실 값을 먼저 채운다.** 아래 "사실 값 창고". 다시 쓰는 숫자는 장에 직접 적지 않고 `{{fact:키}}`로 가리킨다.
3. **장을 쓴다.** 각 장의 글과 스크립트 맨 위 `/* 바꿀 곳 */` 자료 블록만 고친다. 한 장을 고칠 때마다 `--check`로 그림을 본다.
4. **사진을 고른다.** `serve.mjs`를 띄워 사용자가 사진 자리를 눌러 고르게 한다. 주소를 사용자에게 알려 준다.
5. **빌드하고 그림을 본다.** `all_pages.png`를 먼저 Read 도구로 열어 본다. 숫자상 통과해도 겹침과 어색한 빈 곳은 그림에서만 보인다.
6. **블라인드판이 필요하면** job 의 `blind`에 `{ "실명": "제안사" }`를 적고 `--blind`로 한 번 더 빌드한다.

## 캔버스와 세로 예산

제안서 장은 A4 가로 **1123 × 794 px** 고정이다(16:9 덱은 1280 × 720, ppt-html 예시 장).
반응형으로 쓰지 않는다. 정확한 자리가 필요하면 px로 적는다.

```
머리띠 54 + 위 여백 14 + 주장 줄 40 + 리드 문단 60 + 본문 562 + 꼬리말 34 + 여유 30 = 794
```

넘치면 빌드가 `ERROR 내용이 캔버스 아래로 넘칩니다`로 막는다. 글을 줄이거나 장을 나눈다. 글자를 12px 아래로 줄여서 맞추지 않는다(빌드가 `warn`으로 알린다).

## 장의 뼈대

```html
<div class="pp-page">
  <div class="pp-hdr"><div class="pp-chapter">II. 사업수행계획</div><div class="pp-section">2. 추진전략</div><div class="pp-hdr-r"><span class="pp-no">9</span></div></div>
  <div class="pp-main">
    <div class="pp-claim"><span class="pp-tag">꼬리표</span><h1>그 장의 결론 한 문장, 강조할 낱말만 <em>…</em></h1></div>
    <p class="pp-lead">두세 줄. 강조는 <mark>형광</mark> 한 곳.</p>
    <div class="pp-body">…부품…</div>
  </div>
  <div class="pp-foot"><span>※ 주석</span><span>출처</span></div>
</div>
```

테마 → `kit.css` → `proposal.css` 순서로 걸고, 스크립트는 `kit.js` → `kit-deck.js` → `proposal.js` 순서다.
색·모서리·그림자는 페이지에서 직접 정하지 않고 테마 변수(`--ph-*`, `--pp-*`)만 쓴다. 그래야 톤을 바꿔도 깨지지 않는다.

## 부품

| 부품 | 마크업 |
|---|---|
| 패널 | `.pp-panel > .pp-panel-h + .pp-panel-b`. 머리띠 색: 기본(머리띠색) · `.pp-signal` · `.pp-soft`. 바탕을 옅게: `.pp-panel.pp-tinted` |
| 나란히 | `.pp-cols`(가로, 14px 간격) · `.pp-col`(세로) · 너비 `.pp-w30 .pp-w40 .pp-w60 .pp-auto` · 남는 높이 `.pp-grow` |
| 표 | `table.pp-table`(진한 머리) · `.pp-light`(옅은 머리) · 칸 `.pp-r`(오른쪽 정렬 숫자) `.pp-c` · 합계 줄 `tr.pp-sum` · `PP.rows(tbody, rows, {cls})` |
| 단계 화살표 | `.pp-flow > .pp-chev`(`b` 제목 + `span` 설명) · 색 `.is-mute .is-strong .is-deep` |
| 큰 숫자 타일 | `.pp-kpis > .pp-kpi`(`.pp-kpi-l`, `.pp-kpi-v > span[data-count] + small`, `.pp-kpi-s`) · 강조 `.pp-hot` |
| 일정표 | `PP.gantt(table, { months: 12, rows: [{ label, bars: [[시작, 끝, 색]], kpi }], kpiHead })` |
| 결론 띠 | `.pp-band > b + .pp-pill …` · 테두리만 `.pp-band.pp-line` |
| 알약·번호 | `.pp-pill`(`.pp-line .pp-signal .pp-soft`) · `.pp-num` · 큰 글자 칸 `.pp-letter` |
| 목록 | `ul.pp-ul > li` · 작은 제목 `h3.pp-sub` |
| 사진 자리 | `.pp-photo[data-slot="이름"]`(높이는 페이지 CSS에서) · 설명 `.pp-cap` |
| 카드 | `.pp-card > .pp-photo + .pp-card-t(b + span)` · 세 칸 격자 `.pp-grid3` |

ppt-html 키트의 부품(`ph-card`, `PH.bars`, `PH.donut`, `PH.table`, `data-zoom`, `data-tip`, `ph-frag` …)도 같은 장에서 그대로 쓴다.
빽빽한 표나 차트에는 `data-zoom`을 붙여 두면 질의응답 때 눌러서 크게 볼 수 있다.

## 움직이는 부품 네 가지

모든 움직임은 **마지막 모습이 정해져 있다.** 미리 불러올 때와 정지 그림, PDF에는 그 모습이 찍힌다.
그래서 눌러야만 보이는 내용에 꼭 전해야 할 것을 두지 않는다.

| 부품 | 쓰는 법 | 정지 그림·PDF |
|---|---|---|
| 움직이는 표지 층 | `svg.pp-ambient[data-settle="8"]` 안에 `.arc`(그려지는 곡선) `.orbit`(흐르는 점선) `.dot`(떠다니는 점) `.tw`(반짝이는 별). 8초 뒤 잦아들어 별만 남는다 | 다 그려진 곡선과 멈춘 점 |
| 하나씩 켜기 | `.pp-steps > [data-step]`. 다음(키·클릭·포인터)을 누를 때마다 한 칸. 다 본 뒤 전체, 그다음 다음 장 | 모든 칸이 보인다 |
| 영상 카드 | 켜지는 칸 안에 `<video>`(사진 자리에 mp4를 넣으면 된다). 켜질 때 처음부터 재생, 꺼지면 멈춤 | 영상의 첫 화면 |
| 시연 영상 | `PP.demo(video, 단추 자리, [{ label, at: [시작, 끝] }])`. 장에 들어오면 전체 재생, 단추로 장면만 | 첫 화면, 단추는 인쇄에서 빠진다 |

움직임은 뜻이 있을 때만 쓴다. 표지·간지·사례처럼 "보여 주는" 장에 두고, 표와 예산 장에는 두지 않는다.
큰 요소를 움직이면 빌드가 `warn 큰 요소 N개가 움직입니다`로 알린다.

## 톤 컬러

- `--tone mysc-navy` : 남색 머리띠, 파랑, 빨강 강조 (공공기관 용역 제안서에서 실측)
- `--tone mysc-orange` : 주황 머리띠, 노랑 형광 (기업 사회공헌 제안서에서 실측)
- `--tone "#0B6E4F"` : 색 하나에서 테마 변수 40개와 머리띠·표지 색을 만든다

차가운 색은 어두운 머리띠, 따뜻한 색은 주색 머리띠가 된다. 본문 글자와 강조 글자는 바탕과 4.5:1 이상이 되도록 스스로 맞춘다.
대비가 모자라 값을 바꿨거나 강조색 위 글자가 약하면 `note:`로 알린다. 그 줄은 사용자에게 전한다.
세부를 고치려면 `job.json`의 `themeOptions`(예: `{ "band": "#0C2044", "signal": "#E8211C" }`)나 `kit/theme-*.css`의 값을 직접 고친다.

## 작업대 (`serve.mjs`)

사용자가 브라우저에서 직접 고르고 고치는 화면이다. 띄운 뒤 주소(`http://127.0.0.1:18920/`)를 사용자에게 알려 준다.

| 사용자가 하는 일 | 어디에 적히나 |
|---|---|
| 레퍼런스 자료 올리기(PDF·PPTX·그림·HTML) | 덱의 `refs/`. 색을 바로 읽어 톤 후보로 보여 준다 |
| 톤·두 번째 색·표지 그라데이션·모서리·글꼴 고르기 | `kit/theme-deck.css`, job 의 `design` |
| 글자를 두 번 눌러 고치기 | 그 장의 HTML 원본(본문이나 자료 블록의 그 문자열) |
| 사진 자리를 누르거나 파일을 끌어다 놓기 | 덱의 `assets/`, job 의 `assets` |
| 옆 채팅의 "육성 사례 추가하기" | 사례 장의 자료 블록 `var CASES` |
| ▶ 발표 미리보기 | 아무것도 적지 않는다. 빌드 없이 지금 원본을 덱 틀로 띄운다. "발표 화면"은 웹 발표 그대로(클릭·움직임), "PPT·PDF 로 볼 때"는 움직임 없이 마지막 모습만 |
| 채팅에 자유롭게 적기 | 덱의 `chat.jsonl` (Claude 세션이 처리한다) |

**처음에는 레퍼런스를 달라고 한다.** 예전 제안서나 따라 하고 싶은 장표가 있으면 톤과 내용을 거기서 가져온다.
조직의 다른 시스템에서 사람·재무 정보를 끌어오는 것보다 개인정보가 덜 움직인다: 자료는 이 PC 의 덱 폴더에만 있고, 값은 그 덱의 창고(`facts/`)에만 담긴다.

**채팅은 Claude CLI 가 바로 처리한다.** 작업대가 이 PC 에서 `claude` 를 찾으면, 채팅 요청마다 덱 폴더에서 `claude -p` 를 띄워 그 장을 고치고 그려서 확인한 뒤 채팅에 답한다. 고치는 대로 미리보기가 새로 고쳐진다.

- 그림을 붙여(＋ 단추, 끌어다 놓기, 붙여넣기) "이거 3쪽에 넣어 줘"라고 하면 **그림을 붙이지 않고 편집할 수 있는 장으로 다시 만든다**. 글자는 글자로, 상자와 표는 부품으로, 색은 덱의 테마로. 로고처럼 글자로 만들 수 없는 것만 사진 자리로 남긴다. 그림 그대로 넣으려면 "그림으로"라고 말한다.
- "표지를 이 그림으로 동적으로 만들어 줘": 그림을 표지 그림 자리에 넣고 그 위에 움직이는 층(`pp-ambient`)을 얹는다.
- 권한: 고치기는 덱 폴더 안만, 명령은 `build.mjs`·`facts.mjs`만, 웹 접근 없음, 세션 기록을 남기지 않는다. 한 번에 한 요청, 10분이 넘으면 멈춘다. 작업대의 "멈추기"로 끊을 수 있다.
- 쓰는 것은 그 PC 에 로그인된 Claude 계정의 사용량이다. 끄려면 `serve.mjs --no-claude`, 모델을 고르려면 `MERRY_CLAUDE_MODEL`.

**CLI 가 없을 때 채팅 요청을 받는 법.** 작업대를 띄운 세션은 아래를 되풀이한다.

```bash
node proposal/chat.mjs --job <job.json> --wait --timeout 600     # 요청 한 건이 JSON 으로 나온다. 없으면 {}
# … 요청대로 장을 고친다(고칠 때마다 --check 로 그림 확인) …
node proposal/chat.mjs --job <job.json> --reply <id> "무엇을 고쳤는지 한두 문장"
```

- 레퍼런스가 올라오면 "이 자료를 읽고 다시 쓸 값을 창고에 넣어 달라"는 요청이 쌓인다. 자료를 Read 도구로 읽고 `facts.mjs set … --dir <덱>/facts`로 넣되 `verifiedBy`는 비운다. 무엇을 넣었는지 답한다.
- 답을 적으면 작업대의 미리보기가 저절로 새로 고쳐진다.
- 세션이 요청을 읽고 있지 않으면 채팅의 자유 요청은 처리되지 않는다. 사례·사진·글자 고치기·디자인은 세션 없이도 된다.

**글자 고치기가 닿는 범위.** 화면의 글자와 내용이 같은 조각을 원본에서 찾아 그 자리만 바꾼다.
계산되어 나온 글자(세어 올린 숫자, `PP.won`의 "5.7억 원", `{{fact:…}}` 값)와, 같은 글이 여러 곳에 있어 가릴 수 없는 것은 고치지 않고 이유를 말한다. 그때는 "Claude 세션에 맡기기" 단추가 요청으로 넘긴다.

## 표지 그라데이션

톤 하나에서 다섯 가지를 만든다: `dawn`(위는 깊게, 아래는 밝게) · `deep`(어두운 대각선) · `glow`(한쪽에서 번지는 빛) · `duo`(이웃한 색으로) · `flat`(단색에 가깝게).
흰 제목이 놓이는 쪽은 흰 글자와 4.5:1 이 될 때까지 어둡게 맞춘다. job 의 `design.gradient`나 `themeOptions.gradient`로 정한다. 실측 프리셋은 정하지 않으면 실측한 두 색을 쓴다.

## 사진 자리

사진은 `job.json`의 `assets`에 `{ "자리 이름": "파일 경로" }`로 적힌다. 손으로 적어도 되고, 작업대에서 눌러 골라도 된다.
작업대(`serve.mjs`)는 127.0.0.1에만 열리고, 지정한 폴더의 그림·영상만 이름으로 내준다. 사진을 복사하지 않고 경로만 적는다.
빌드할 때 그림과 영상이 `deck.html` 안으로 합쳐지므로, 받는 사람은 파일 하나만 있으면 된다. 40MB가 넘으면 경고가 나온다.

## 사실 값 창고

실적·수치·기관 정보처럼 다시 쓰는 값을 항목마다 MD 파일 하나로 둔다.
창고는 **덱 폴더 안의 `facts/`** 가 기본이다(`new-deck.mjs`가 job 의 `facts`에 적는다): 그 덱에 올린 자료에서 나온 값만 담긴다. 여러 덱이 함께 쓰는 창고가 필요하면 `MERRY_FACTS_DIR`이나 job 의 `facts`로 저장소 밖의 폴더를 가리킨다. 금액과 사람 이름이 공개 저장소에 들어가면 안 된다.

```markdown
---
key: aum
label: 운용자산
value: "1,107"
unit: 억 원
asOf: 2026-11-30
source: 재경팀 월간 보고
verifiedBy: 확인한 사람
aliases: AUM, 총 운용자산
blind: 약 1,100
---
```

- 장에서는 `{{fact:aum}}`(값과 단위), `{{fact:aum.value}}`, `.unit`, `.asOf`, `.source`, `.label`로 가리킨다.
- 같은 키가 두 파일에서 값이 다르면 덮어쓰지 않고 `ERROR`로 올린다.
- 장에 직접 적은 숫자가 창고 값과 다르면 `warn 숫자가 어긋납니다`로 쪽 번호와 함께 알린다.
- `verifiedBy`가 빈 값을 쓰면 `note: 사람이 아직 확인하지 않은 값`으로 알린다. 재무 수치와 이력은 사람이 확인한 뒤에 넣는다.

### MYSCube에서 실적 가져오기

MYSCube 연결(`mcp__claude_ai_MYSCube__*`)이 있으면 실적 표를 채울 수 있다.

1. `project_list`를 `includeCheckedOut: true`로 부른다(끝난 사업도 실적이다). `complete`가 `false`면 `nextOffset`으로 나머지를 받는다.
2. 결과의 `items`를 JSON 파일로 저장한다. **`managerName`은 빼고 저장한다.**
3. `node proposal/facts.mjs import-projects <그 파일>` → 창고의 `실적/` 아래에 사업마다 MD가 생긴다.
4. `records` 장의 `{{projects:client=재단|since=2024-01-01|limit=10}}`이 빌드할 때 그 실적으로 채워진다.

가져온 값은 모두 "확인 전"이다. 계약서와 대조한 뒤 `verifiedBy`를 채운다. 등록 금액의 부가세 포함 여부는 사업마다 확인이 필요한 사항이다.
MYSCube 연결에는 지금 경력·참여율·재무제표 조회가 없다. 그 값은 사용자에게 받아 `facts.mjs set`으로 넣는다.

### EMA Station에서 유관 기업 찾기

EMA Station 연결이 세션에 있을 때만 쓴다(없으면 사용자에게 그렇게 말하고 기업 목록을 받는다).
기업 원장을 분야 코드로 걸러 후보를 만들고, 기업명·분야·투자 여부·공개된 성과만 장에 넣는다.
오피스아워 기록과 자가진단 내용은 제안서에 넣지 않는다.

## 블라인드판

job 의 `blind`에 바꿀 이름을 적는다: `{ "한빛임팩트랩": "제안사", "김가람": "***" }`. 긴 이름부터 바뀐다.
`--blind`로 빌드하면 글과 자료 블록의 이름이 바뀌고, 그린 뒤의 화면 글자에서 남은 실명을 다시 찾는다. 남아 있으면 `ERROR`로 막는다.
그림 속 글자(로고, 사진의 간판)는 찾지 못한다. 블라인드판에서는 로고 자리를 비우고 그림을 눈으로 확인한다.

## 빌드 보고 읽기

```
page 9: …/pages/09-cases.html  ->  1123 x 794 px
    ERROR 내용이 캔버스 아래로 넘칩니다: 높이 861px (캔버스 794px)
    warn  글자가 상자에서 잘립니다: div.pp-card-t 「…」
    note: 사진 자리가 비어 있습니다: case-1
    picture (2x): …/page_09.png
deck:
    warn  숫자가 어긋납니다 — 4쪽: "운용자산 약 1,100억" 은 창고의 운용자산 1,107억 원 과 다릅니다
web version: 16/16 LIVE
```

- `ERROR` : 고쳐야 넘어간다(없는 파일, 스크립트 오류, 넘침, 창고에 없는 키, 블라인드판의 실명).
- `warn` : 볼 가치가 있다(잘린 글자, 12px 미만, 큰 요소의 움직임, 어긋난 숫자, 쪽마다 다른 장 이름, 인터넷이 필요한 주소).
- `note:` : 알림과 자동으로 바꾼 것(빈 사진 자리, 확인 전 값, 대체한 글꼴).
- `LIVE` : 묶은 파일을 열어 그 장이 불러와지고 스크립트가 오류 없이 끝까지 돈 것을 확인했다는 뜻이다. 배치가 좋다는 뜻은 아니다.

`--force`는 문제를 남긴 채 묶는다. 쓰면 사용자에게 그렇게 했다고 말한다.

## 사용자에게 전달할 때 꼭 말할 것

- `deck.html` 파일 하나를 보내면 된다. 받는 사람은 Chrome이나 Edge로 연다. 인터넷이 없어도 열린다.
- 넘기기: 방향키·스페이스·클릭·발표 포인터. `G` 목록, `N` 발표자 메모, `F` 전체 화면, `T` 발표 시계. 오른쪽 아래 구석에 마우스를 가져가면 도구 막대가 나온다(연필로 글자 고치기, 펜, 길게 눌러 장 고르기).
- 발표 중 고친 글자는 그 브라우저에만 남는다. 남기려면 `고친 내용 내보내기`로 받은 파일을 job 의 `state`에 적고 다시 빌드한다.
- 제출용은 `deck.pdf`다. 글자가 살아 있어 검색된다. 움직이는 장은 마지막 모습으로 찍힌다.
- **확인한 것과 확인하지 않은 것을 나눠 말한다.** 이 PC의 헤드리스 브라우저에서 모든 장이 살아 있는 것은 확인했다. 사람이 실제 발표 화면에서 눌러 본 것은 아니다.
- `warn`과 `note:` 줄 가운데 사용자가 판단해야 할 것(어긋난 숫자, 확인 전 값, 빈 사진 자리)을 옮겨 적는다.

## 한계 (물어보면 정확히, 과장 없이)

- **글자를 고칠 수 있는 PPTX는 이 트랙에서 나오지 않는다.** `export-pptx.mjs`의 PPTX는 장마다 그림 한 장이다. 편집본이 필요하면 Native 트랙을 쓴다. HTML을 편집 가능한 PPTX로 바꾸는 `html-to-pptx` 스킬은 한 문서에 모든 장이 있는 HTML을 받으므로, 장마다 문서가 따로인 이 덱과는 아직 이어지지 않았다.
- PowerPoint 안에서 HTML을 돌리는 기능(.pptm)은 가져오지 않았다. Windows와 매크로가 필요하고, 심사장 PC에서는 쓸 수 없다.
- 톤에서 테마를 만드는 셈법은 ppt-html의 것을 그대로 옮겼다(감마 보정 없는 sRGB 섞기). 원본의 출력과 값이 같은지는 대조하지 못했다: 이 PC에 PowerShell이 없다.
- 넣어 둔 한글 글꼴은 KS X 1001의 2,350자만 담은 것이다. 그 밖의 글자는 보는 PC의 글꼴로 나온다.
- 살아 있는 장은 한꺼번에 10장까지다. 오래 안 본 장은 내려가고, 돌아오면 다시 불러온다(보관한 값은 남는다).
- 그림 속 글자는 블라인드 검사와 숫자 대조가 닿지 않는다.
- 확인한 것: macOS, Chrome 헤드리스에서 제안서 16장과 ppt-html 분기 보고 8장의 빌드, 장 넘김, 하나씩 켜기, 목록, PDF 쪽수, 작업대의 사진·톤.
- 확인하지 못한 것: 사람이 실제 화면에서 누르는 것, 발표 포인터 기기, 터치, 영상의 실제 재생과 장면 단추(영상 파일을 넣어 시험하지 않았다), Windows와 Edge, 다른 사람의 PC, 인쇄기로 뽑은 종이.

## 가져온 것과 가져오지 않은 것

| ppt-html | 여기서 |
|---|---|
| 키트(`kit.css`, `kit.js`, `kit-deck.js`), 테마 17종, 예시 장 23종, 순서 묶음 5종, 글꼴 | 고치지 않고 그대로(`third_party/pphtml/`) |
| 페이지 계약(`window.pptHtml`, show/hide, 보관한 값) | 그대로. 웹 쪽 연결 코드는 WebView2 쪽 규칙으로 다시 썼다(`proposal/shell/harness-tail.html`) |
| `html2ppt.ps1`, `check-html.ps1`의 빌드·검사·보고 | `proposal/build.mjs`로 옮김(끝나는 값, ERROR·warn·note, `result.json`, 한 장에 모은 그림) |
| `EdgeKit.cs`(헤드리스 브라우저 구동) | `proposal/lib/chrome.mjs`(의존성 없이 DevTools 프로토콜) |
| `New-ThemeTokens`(값 몇 개 → 테마) | `proposal/lib/theme.mjs` |
| `viewer-template`(웹 뷰어) | `proposal/shell/viewer.html`(다음 장 미리 불러오기, 10장 제한, 시계, 보관한 값 내보내기를 더함) |
| `new-deck.ps1` | `proposal/new-deck.mjs` |
| 글꼴을 쓰인 글자만 잘라 넣기, 레퍼런스에서 스타일 뽑기(`get-style`), 그림 줄이기 | 아직 옮기지 않음 |
| Windows 호스트(VBA·WebView2), IE11 대비 엔진, Star를 묻는 단계 | 가져오지 않음 |
