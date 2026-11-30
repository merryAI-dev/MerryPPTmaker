/* 제안서 키트 - 동작. kit.js, kit-deck.js 다음에 불러온다.

   스크립트 없이 되는 것:
     .pp-steps > [data-step]     "다음"(키·클릭·포인터)을 누를 때마다 한 칸씩 켜진다. 칸 안의 <video> 는 켜질 때 재생.
                                 다 본 뒤 한 번 더 누르면 전체가 보이고, 또 누르면 다음 장으로 간다.
     .pp-ambient[data-settle=8]  표지의 움직이는 층. 8초 뒤 잦아들어 별 반짝임만 남는다.
     .pp-photo[data-slot]        사진 자리. <img> 나 <video> 가 들어 있으면 채워진 것으로 본다.
     빈 곳을 누르면 다음 장(왼쪽 1/3 은 이전 장). 끄려면 <body data-noclick>.

   함수:
     PP.gantt(table, { months: 12, rows: [{ label, bars: [[시작월, 끝월, "accent"]], kpi }], kpiHead: "KPI" })
     PP.rows(tbody, [[칸, 칸, …], …], { cls: ["", "pp-r"] })
     PP.demo(video, 단추를 둘 요소, [{ label: "예약 신청", at: [3.2, 11] }, …])   장면 단추가 달린 시연 영상
     PP.won(572000000) → "5.7억 원"

   모든 움직임은 마지막 모습이 정해져 있다: 미리 불러올 때·정지 그림·인쇄에는 그 모습이 찍힌다(PH.still()). */
(function (window, document) {
  "use strict";
  var PH = window.PH, PP = window.PP = {};
  if (!PH) { return; }

  /* ---------------------------------------------------------------- 하나씩 켜기 */
  function boxes() { return PH.$$(".pp-steps"); }
  function items(box) { var out = [], c; for (c = box.firstElementChild; c; c = c.nextElementSibling) { if (c.hasAttribute("data-step")) { out.push(c); } } return out; }
  function setStep(box, n) {
    var list = items(box), i, on, v;
    n = PH.clamp(n, 0, list.length + 1);
    box.ppStep = n;
    PH.toggle(box, "is-stepping", n > 0 && n <= list.length);
    for (i = 0; i < list.length; i++) {
      on = (i === n - 1);
      PH.toggle(list[i], "is-on", on);
      v = list[i].querySelector("video");
      if (v) { if (on && !PH.still()) { try { v.currentTime = 0; v.play(); } catch (e) { } } else { try { v.pause(); } catch (e2) { } } }
    }
  }
  function advance(dir) {
    var bs = boxes(), i, len, st;
    if (dir > 0) {
      for (i = 0; i < bs.length; i++) { len = items(bs[i]).length; st = bs[i].ppStep || 0; if (len && st < len + 1) { setStep(bs[i], st + 1); return true; } }
    } else {
      for (i = bs.length - 1; i >= 0; i--) { st = bs[i].ppStep || 0; if (st > 0) { setStep(bs[i], st - 1); return true; } }
    }
    return false;
  }
  PP.step = function (dir) { return advance(dir); };
  /* 키트의 "하나씩 보이기"(ph-frag) 다음에 우리 칸을 잇는다 */
  var kitBefore = PH.beforeNext;
  PH.beforeNext = function () { if (kitBefore && kitBefore()) { return true; } return advance(1); };

  function editable(el) {
    if (!el || !el.tagName) { return false; }
    var t = el.tagName.toLowerCase();
    return t === "textarea" || t === "select" || t === "input" || el.isContentEditable === true;
  }
  /* 발표 포인터와 키보드의 "다음"도 칸을 먼저 넘긴다. 여기서 쓴 키는 덱으로 가지 않는다(preventDefault). */
  PH.on(document, "keydown", function (e) {
    var k = e.keyCode;
    if ((window.pptHtml && window.pptHtml.keepKeys) || e.ctrlKey || e.altKey || e.metaKey || editable(e.target)) { return; }
    if (k === 39 || k === 40 || k === 34 || k === 32 || k === 13) { if (PH.beforeNext()) { e.preventDefault(); } }
    else if (k === 37 || k === 38 || k === 33 || k === 8) { if (advance(-1)) { e.preventDefault(); } }
  }, true);
  var QUIET = "a,button,input,select,textarea,video,audio,summary,label,[data-goto],[data-next],[data-prev],[data-tab],[data-zoom],[data-tip],[data-noclick],[contenteditable=true],.ph-hot,.ph-chip,.ph-btn,.ph-seg,.ph-switch,.ph-acc-q,.ph-step,.ph-dock,.ph-picker,.ph-editbar,.ph-pen,.ph-tr,.ph-chart,.ph-slider,.pp-scenes,.pp-pickable";
  PH.on(document, "click", function (e) {
    var t = e.target;
    if (document.body.hasAttribute("data-noclick") || e.defaultPrevented) { return; }
    if (t && (t.id === "ihCmd" || t.id === "ihShow" || t.id === "ihHide")) { return; }       /* 호스트의 신호는 청중의 클릭이 아니다 */
    if ((PH.edit && PH.edit.active && PH.edit.active()) || PH.has(document.body, "ph-editing")) { return; }
    if (t && t.closest && t.closest(QUIET)) { return; }
    if (String(window.getSelection ? window.getSelection() : "").replace(/\s/g, "")) { return; }
    if (e.clientX < document.documentElement.clientWidth / 3) { if (!advance(-1)) { PH.prev(); } } else { PH.next(); }
  });

  /* ---------------------------------------------------------------- 표지의 움직이는 층, 사진 자리 */
  /* 사진 자리: 빌드가 넣어 준 자료(window.__ppAssets)가 있으면 그 자리에 그림이나 영상을 넣는다 */
  function fills() {
    var A = window.__ppAssets || {};
    PH.$$(".pp-photo").forEach(function (s) {
      var id = s.getAttribute("data-slot"), src = id ? A[id] : "", m;
      if (src && !s.querySelector("img,video")) {
        if (/^data:video|\.(mp4|webm)(\?|$)/i.test(src)) {
          m = document.createElement("video"); m.muted = true; m.loop = true; m.playsInline = true; m.setAttribute("preload", "auto");
          if (A[id + ":poster"]) { m.setAttribute("poster", A[id + ":poster"]); }
        } else { m = document.createElement("img"); m.alt = s.getAttribute("data-alt") || ""; }
        m.src = src; s.appendChild(m);
      }
      PH.toggle(s, "is-filled", !!s.querySelector("img,video"));
    });
  }
  PP.refresh = fills;
  fills();
  PH.onShow(function () {
    boxes().forEach(function (b) { setStep(b, 0); });
    fills();
    PH.$$(".pp-ambient[data-settle]").forEach(function (a) {
      PH.remove(a, "is-calm");
      PH.wait(Number(a.getAttribute("data-settle")) * 1000, function () { PH.add(a, "is-calm"); });
    });
  });

  /* ---------------------------------------------------------------- 시연 영상 */
  PP.demo = function (video, bar, scenes) {
    var cur = -1, end = 0, btns = [];
    function mark() { btns.forEach(function (b, i) { PH.toggle(b, "is-on", i - 1 === cur); }); }
    function play() { var q; try { q = video.play(); if (q && q.catch) { q.catch(function () { }); } } catch (e) { } }
    function go(i) {
      var s = scenes[i];
      cur = i; mark(); video.muted = true;
      if (i < 0) { end = 0; video.loop = true; video.currentTime = 0; play(); return; }
      video.loop = false;
      if (s.src && video.getAttribute("src") !== s.src) { video.src = s.src; end = 0; play(); return; }
      end = s.at ? s.at[1] : 0;
      try { video.currentTime = s.at ? s.at[0] : 0; } catch (e) { }
      play();
    }
    PH.add(bar, "pp-scenes"); bar.textContent = "";
    [{ label: "▶ 전체" }].concat(scenes).forEach(function (s, i) {
      var b = PH.make("button", "", (i ? i + " " : "") + s.label, bar);
      b.type = "button"; b.setAttribute("title", i ? s.label + " 장면만 재생하고 멈춥니다" : "처음부터 끝까지 이어서 재생합니다");
      PH.on(b, "click", function (e) { e.stopPropagation(); b.blur(); go(i - 1); });
      btns.push(b);
    });
    PH.on(video, "timeupdate", function () { if (end && video.currentTime >= end) { video.pause(); } });
    PH.on(video, "click", function (e) { e.stopPropagation(); if (video.paused) { play(); } else { video.pause(); } });
    video.style.cursor = "pointer"; video.setAttribute("title", "누르면 멈춤/재생"); video.playsInline = true; video.muted = true;
    PH.onShow(function () { if (PH.still()) { cur = -1; mark(); return; } go(-1); });
    PH.onHide(function () { try { video.pause(); } catch (e) { } });
    mark();
    return { go: go };
  };

  /* ---------------------------------------------------------------- 그려 주는 것 */
  PP.gantt = function (table, cfg) {
    var n = cfg.months || 12, labels = cfg.labels, thead = PH.make("thead", "", null, table), tr = PH.make("tr", "", null, thead), tbody = PH.make("tbody", "", null, table), i;
    PH.add(table, "pp-gantt");
    PH.make("th", "", cfg.head || "과업", tr);
    for (i = 0; i < n; i++) { PH.make("th", "", labels ? labels[i] : "M" + (i + 1), tr); }
    if (cfg.kpiHead) { PH.make("th", "", cfg.kpiHead, tr).style.width = "220px"; }
    cfg.rows.forEach(function (r) {
      var row = PH.make("tr", "", null, tbody), cell;
      PH.make("td", "", r.label, row);
      cell = PH.make("td", "", null, row); cell.colSpan = n;
      (r.bars || []).forEach(function (b, k) {
        var bar = PH.make("div", "pp-bar" + (b[2] ? " c-" + b[2] : ""), null, cell);
        bar.style.left = ((b[0] - 1) / n * 100 + 0.4) + "%"; bar.style.width = ((b[1] - b[0] + 1) / n * 100 - 0.8) + "%";
        bar.style.transitionDelay = (k * 60) + "ms";
      });
      if (cfg.kpiHead) { PH.make("td", "pp-kpi-cell", r.kpi || "", row); }
    });
    return table;
  };
  PP.rows = function (tbody, rows, opt) {
    var cls = (opt && opt.cls) || [];
    tbody.textContent = "";
    rows.forEach(function (r) {
      var tr = PH.make("tr", r.sum ? "pp-sum" : "", null, tbody);
      (r.cells || r).forEach(function (c, i) { var td = PH.make(i === 0 && opt && opt.head ? "th" : "td", cls[i] || "", null, tr); td.textContent = c; });
    });
  };
  PP.won = function (n) {
    n = Number(n) || 0;
    if (n >= 1e8) { return PH.fmt(n / 1e8, n % 1e8 ? 1 : 0) + "억 원"; }
    if (n >= 1e4) { return PH.fmt(Math.round(n / 1e4), 0) + "만 원"; }
    return PH.fmt(n, 0) + "원";
  };
}(window, document));
