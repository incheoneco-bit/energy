/* 인천업사이클에코센터 에너지 현황 화면 스크립트 (천장 모니터용 큰 글씨) */
(function(){
"use strict";
var CFG = {
  DATA_URL: "data.json",
  REFRESH_MIN: 5,          // 데이터 다시 읽기(분)
  ROTATE_SEC: 30,          // 로비에서 page 를 안 줬을 때 화면 넘김(초)
  CO2: 0.4173              // kgCO2/kWh (국가 전력 배출계수)
};
var USES = ["cooling","hotwater","lighting","ventilation","etc"];
var TITLES = {1:"태양광 발전 현황", 2:"에너지 생산·사용 현황"};

var q = new URLSearchParams(location.search);
var KIOSK = q.has("kiosk");
var root = document.getElementById("root"), stage = document.getElementById("stage");
if ((q.get("theme") || "light") === "dark") root.classList.add("dark");
if (KIOSK) { root.classList.add("kiosk"); document.body.style.overflow = "hidden"; }
document.documentElement.style.background = document.body.style.background = getComputedStyle(root).getPropertyValue("--bg").trim();

var $ = function(id){ return document.getElementById(id); };
var css = function(v){ return getComputedStyle(root).getPropertyValue(v).trim(); };
function n(v){ return (typeof v === "number" && isFinite(v)) ? v : 0; }
function fmt(v, d){
  if (v == null || !isFinite(v)) return "-";
  if (d == null) d = Math.abs(v) < 10 ? 1 : 0;
  return v.toLocaleString("ko-KR", {maximumFractionDigits:d, minimumFractionDigits:0});
}
function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]; }); }
function unit(v, u, d){ return fmt(v, d) + "<span>" + u + "</span>"; }
function sum(p){
  p = p || {};
  var solar = n(p.tracker)+n(p.roof)+n(p.bipv), geo = n(p.geo), elec = 0;
  USES.forEach(function(u){ elec += n(p[u]); });
  var load = elec + geo, prod = solar + geo;
  return {solar:solar, geo:geo, elec:elec, load:load, prod:prod, rate: load > 0 ? Math.round(prod/load*100) : null};
}
function hm(t){ return String(t.getHours()).padStart(2,"0") + ":" + String(t.getMinutes()).padStart(2,"0"); }

/* ---------- 화면 크기 맞춤 ---------- */
function fit(){
  var W = document.documentElement.clientWidth, H = window.innerHeight, s;
  if (KIOSK) s = Math.min(W/1920, H/1080);
  else s = Math.max(W/1920, 0.5);
  stage.style.transform = "scale(" + s + ")";
  if (KIOSK){
    root.style.width = W + "px"; root.style.height = H + "px";
    stage.style.left = (W - 1920*s)/2 + "px"; stage.style.top = (H - 1080*s)/2 + "px";
  } else {
    root.style.width = 1920*s + "px"; root.style.height = 1080*s + "px";
  }
}

/* ---------- 시간대별 막대 (축 숫자 없이 막대 위에 값) ---------- */
function barPath(x, y0, w, h, r, color){
  if (h <= 0.5) return "";
  r = Math.min(r, w/2, h);
  return '<path fill="'+color+'" d="M'+x+','+(y0+h)+' V'+(y0+r)+' Q'+x+','+y0+' '+(x+r)+','+y0+' H'+(x+w-r)+' Q'+(x+w)+','+y0+' '+(x+w)+','+(y0+r)+' V'+(y0+h)+' Z"/>';
}
function hourChart(box, rows, color){
  var W = box.clientWidth || 1000, H = box.clientHeight || 300, T = 44, B = 44;
  var max = Math.max.apply(null, rows.map(function(r){ return r.v; }).concat([0.5]));
  var cw = W/rows.length, bw = Math.min(cw*0.66, 64), ph = H-T-B;
  var g = '<svg viewBox="0 0 '+W+' '+H+'"><line class="bl" x1="0" x2="'+W+'" y1="'+(T+ph)+'" y2="'+(T+ph)+'"/>';
  rows.forEach(function(r, i){
    var x0 = cw*i + (cw-bw)/2, h = ph*r.v/max, cx = cw*i + cw/2;
    g += barPath(x0, T+ph-h, bw, h, 8, color);
    if (r.v >= 0.05) g += '<text class="axv" x="'+cx+'" y="'+(T+ph-h-10)+'" text-anchor="middle">'+fmt(r.v, r.v < 10 ? 1 : 0)+'</text>';
    if (r.h % 2 === 0) g += '<text class="ax" x="'+cx+'" y="'+(H-6)+'" text-anchor="middle">'+r.h+'시</text>';
  });
  box.innerHTML = g + '</svg><div class="tip"></div>';
  if (KIOSK) return;
  var tip = box.querySelector(".tip");
  box.onmousemove = function(ev){
    var rect = box.getBoundingClientRect(), i = Math.floor((ev.clientX-rect.left)/rect.width*rows.length);
    if (i < 0 || i >= rows.length){ tip.style.opacity = 0; return; }
    tip.innerHTML = '<b>'+rows[i].h+'시 ~ '+(rows[i].h+1)+'시</b><div>발전량<span>'+fmt(rows[i].v, 1)+' kWh</span></div>';
    tip.style.opacity = 1;
    var left = cw*(i+1);
    if (left + tip.offsetWidth > W) left = cw*i - tip.offsetWidth;
    tip.style.left = Math.max(0, left) + "px";
  };
  box.onmouseleave = function(){ tip.style.opacity = 0; };
}
function ringSvg(rate, size, sw){
  var r = size/2 - sw/2 - 4, C = 2*Math.PI*r, p = rate == null ? 0 : Math.min(rate, 100);
  return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 '+size+' '+size+'">' +
    '<circle cx="'+size/2+'" cy="'+size/2+'" r="'+r+'" fill="none" stroke="var(--surface-2)" stroke-width="'+sw+'"/>' +
    '<circle cx="'+size/2+'" cy="'+size/2+'" r="'+r+'" fill="none" stroke="var(--accent)" stroke-width="'+sw+'" stroke-linecap="round" stroke-dasharray="'+(C*p/100)+' '+C+'" transform="rotate(-90 '+size/2+' '+size/2+')"/>' +
    '<text x="'+size/2+'" y="'+(size/2 + size*0.1)+'" text-anchor="middle" font-size="'+Math.round(size/3.3)+'" font-weight="850" letter-spacing="-4" fill="var(--text-primary)">'+(rate == null ? "-" : rate+"%")+'</text></svg>';
}
/* 큰 숫자가 칸을 넘으면 글자를 줄임 */
function fitText(){
  document.querySelectorAll("#p" + page + " .tile .val, #p" + page + " .vs .v").forEach(function(el){
    el.style.fontSize = "";
    var fs = parseFloat(getComputedStyle(el).fontSize), w = el.parentNode.clientWidth - (el.classList.contains("v") ? 0 : 76);
    if (el.classList.contains("v")) w = el.clientWidth;
    while (el.scrollWidth > w + 1 && fs > 40){ fs -= 4; el.style.fontSize = fs + "px"; }
  });
}
function setBar(el, pct){ requestAnimationFrame(function(){ el.style.width = Math.max(0, Math.min(pct, 100)) + "%"; }); }

/* ---------- 그리기 ---------- */
var DATA = null, page = 1;
function render(){
  var d = DATA; if (!d) return;
  var now = new Date(), ref = d.updated ? new Date(d.updated) : now; if (isNaN(ref)) ref = now;
  var Y0 = ref.getFullYear(), M0 = ref.getMonth()+1;
  var T = sum(d.today), M = sum(d.month), Y = sum(d.year);

  var last = d.lastReading ? new Date(d.lastReading) : null;
  $("upd").textContent = last ? hm(last) + " 측정값" : "";
  var msg = d.sample ? "지금 보이는 값은 화면 확인용 예시 데이터입니다."
          : (!last || now - last > 2*3600*1000) ? "계량기 데이터 수집이 늦어지고 있어요. 마지막으로 받은 값을 보여 드립니다." : "";
  $("notice").textContent = msg; $("notice").classList.toggle("on", !!msg);

  var mm = {}; (d.monthly || []).forEach(function(m){ if (m.y === Y0) mm[m.m] = m; });

  if (page === 1){
    $("k1").innerHTML = unit(T.solar, "kWh");
    var peak = null; (d.hourly||[]).forEach(function(h){ var v = n(h.tracker)+n(h.roof)+n(h.bipv); if (!peak || v > peak.v) peak = {h:n(h.h), v:v}; });
    $("k1f").innerHTML = peak && peak.v > 0 ? "가장 많이 만든 시간 <b>" + fmt(peak.h, 0) + "시</b>" : "&nbsp;";
    var mxs = Math.max(n(d.today && d.today.tracker), n(d.today && d.today.roof), n(d.today && d.today.bipv), 0.001);
    $("src").innerHTML = [["tracker","추적식 태양광"],["roof","옥상 태양광"],["bipv","건물일체형"]].map(function(s){
      var v = n(d.today && d.today[s[0]]);
      return '<div class="r"><div class="nm">'+s[1]+'</div><div class="tr"><i data-w="'+(v/mxs*100)+'"></i></div><div class="v">'+unit(v, "kWh")+'</div></div>';
    }).join("");
    requestAnimationFrame(function(){ document.querySelectorAll("#src .tr i").forEach(function(i){ i.style.width = i.dataset.w + "%"; }); });
    $("k2").innerHTML = unit(M.solar, "kWh");
    $("k2f").innerHTML = "하루 평균 <b>" + fmt(M.solar / Math.max(ref.getDate() - 1 + ref.getHours()/24, 1), 0) + "</b> kWh";
    $("k3l").textContent = Y0 + "년";
    $("k3").innerHTML = Y.solar >= 100000 ? unit(Y.solar/1000, "MWh", 1) : unit(Y.solar, "kWh");
    var co2 = Y.solar * CFG.CO2;
    $("k3f").innerHTML = co2 > 0 ? "온실가스 <b>" + (co2 >= 1000 ? fmt(co2/1000, 1) + "톤" : fmt(co2, 0) + "kg") + "</b> 줄였어요" : "&nbsp;";

    var hr = {}; (d.hourly||[]).forEach(function(h){ hr[h.h] = h; });
    var rows = []; for (var h=6; h<=19; h++){ var o = hr[h] || {}; rows.push({h:h, v:n(o.tracker)+n(o.roof)+n(o.bipv)}); }
    hourChart($("chHour"), rows, css("--sun"));

    var H = ref.getHours(), recent = 0;
    (d.hourly||[]).forEach(function(x){ if (x.h >= H-1 && x.h <= H) recent = Math.max(recent, n(x.tracker)+n(x.roof)+n(x.bipv)); });
    if (H < 7) say("lookup", "곧 해가 떠요!<br>오늘도 햇빛으로 전기를 만들 거예요.");
    else if (H >= 18) say("smile", "해가 졌어요.<br>오늘 하루 수고했어요!");
    else if (recent >= 3) say("happy", "지금 햇빛으로<br><b>열심히</b> 전기를 만들고 있어요!");
    else say("lookup", "햇빛이 약해서<br>천천히 만들고 있어요.");
  } else {
    var rb = $("ring").parentNode, sz = Math.max(220, Math.min(480, rb.clientHeight - 70, rb.clientWidth));
    $("ring").innerHTML = ringSvg(T.rate, sz, Math.round(sz/9.5));
    var mx = Math.max(T.prod, T.load, 0.001);
    $("vsPv").innerHTML = unit(T.prod, "kWh"); $("vsLv").innerHTML = unit(T.load, "kWh");
    setBar($("vsP"), T.prod/mx*100); setBar($("vsL"), T.load/mx*100);
    $("rM").innerHTML = M.rate == null ? "-" : M.rate + "<span>%</span>"; setBar($("rMb"), n(M.rate));
    $("rYl").textContent = Y0 + "년 자립률";
    $("rY").innerHTML = Y.rate == null ? "-" : Y.rate + "<span>%</span>"; setBar($("rYb"), n(Y.rate));

    var rt = T.rate;
    if (rt == null) say("wow", "오늘 데이터를<br>기다리고 있어요.");
    else if (rt >= 60) say("happy", "오늘 쓴 에너지의 <b>" + rt + "%</b>를<br>우리 건물이 만들었어요!");
    else if (rt >= 30) say("smile", "자립률 <b>" + rt + "%</b>!<br>조금만 더 힘내요!");
    else say("worry", "안 쓰는 전기는<br>꼭 꺼 주세요!");
  }
}

function say(face, html){
  setTimeout(fitText, 0);
  var pg = $("p" + page), img = pg.querySelector(".char"), src = "img/char_" + face + ".png";
  if (img.getAttribute("src") !== src) img.setAttribute("src", src);
  pg.querySelector(".bub").innerHTML = html;
}
function show(p){
  page = p;
  $("p1").classList.toggle("on", p === 1); $("p2").classList.toggle("on", p === 2);
  $("pageTitle").textContent = TITLES[p];
  document.querySelectorAll(".tabs button").forEach(function(b){ b.setAttribute("aria-pressed", b.dataset.p === String(p) ? "true" : "false"); });
  document.querySelectorAll("#dots i").forEach(function(el, i){ el.classList.toggle("on", i === p-1); });
  if (!KIOSK) { try { history.replaceState(null, "", "?page=" + p + (q.get("theme") ? "&theme=" + q.get("theme") : "")); } catch(e){} }
  render();
}
document.querySelector(".tabs").addEventListener("click", function(e){ var b = e.target.closest("button"); if (b) show(+b.dataset.p); });

/* ---------- 데이터 ---------- */
function fail(){ if (!DATA){ $("notice").textContent = "데이터를 불러오지 못했습니다. 잠시 후 다시 시도합니다."; $("notice").classList.add("on"); } }
function load(){
  fetch(CFG.DATA_URL + "?t=" + Date.now(), {cache:"no-store"})
    .then(function(r){ if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function(j){ DATA = j; render(); })
    .catch(function(){
      if (location.protocol !== "file:") { fail(); return; }   // 서버에서는 data.json 만 사용
      var s = document.createElement("script");               // 파일로 직접 열었을 때(file://) 예비 경로
      s.src = "data.js?t=" + Date.now();
      s.onload = function(){ if (window.ENERGY_DATA){ DATA = window.ENERGY_DATA; render(); } };
      s.onerror = fail;
      document.head.appendChild(s); setTimeout(function(){ s.remove(); }, 5000);
    });
}

function clock(){ $("clock").textContent = hm(new Date()); }

fit(); addEventListener("resize", function(){ fit(); render(); });
clock(); setInterval(clock, 10000);
var start = parseInt(q.get("page"), 10); if (start !== 2) start = 1;
show(start);
load(); setInterval(load, CFG.REFRESH_MIN*60000);
if (KIOSK){
  if (!q.get("page")){ $("dots").classList.add("on"); setInterval(function(){ show(page === 1 ? 2 : 1); }, CFG.ROTATE_SEC*1000); }
  var t = new Date(); t.setHours(24, 1, 0, 0); setTimeout(function(){ location.reload(); }, t - new Date());
}
})();
