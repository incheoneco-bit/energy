/* 인천업사이클에코센터 에너지 현황 화면 스크립트 */
(function(){
"use strict";
var CFG = {
  DATA_URL: "data.json",
  REFRESH_MIN: 5,          // 데이터 다시 읽기(분)
  ROTATE_SEC: 30,          // 로비에서 page 를 안 줬을 때 화면 넘김(초)
  CO2: 0.4173,             // kgCO2/kWh (2023년 국가 전력 배출계수)
  PRICE: function(m){ return (m>=6&&m<=8) ? 105.7 : (m>=11||m<=2) ? 92.3 : 62.2; }  // 원/kWh
};
var USES = [["cooling","냉난방"],["hotwater","급탕"],["lighting","조명"],["ventilation","환기"],["etc","공용·승강기"]];
var SOLAR = [["tracker","추적식(남측)","--s-tracker"],["roof","옥상","--s-roof"],["bipv","건물일체형","--s-bipv"]];
var TITLES = {1:"에너지 발전 현황", 2:"에너지 생산·사용 현황"};

var q = new URLSearchParams(location.search);
var KIOSK = q.has("kiosk");
var root = document.getElementById("root"), stage = document.getElementById("stage");
var theme = q.get("theme") || "light";
if (theme === "dark") root.classList.add("dark");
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
  USES.forEach(function(u){ elec += n(p[u[0]]); });
  var load = elec + geo, prod = solar + geo;
  return {solar:solar, geo:geo, elec:elec, load:load, prod:prod, rate: load > 0 ? Math.round(prod/load*100) : null, buy:n(p.buy), sell:n(p.sell), raw:p};
}

/* ---------- 화면 크기 맞춤 ---------- */
function fit(){
  var W = document.documentElement.clientWidth, H = window.innerHeight, s;
  if (KIOSK) s = Math.min(W/1920, H/1080);
  else s = Math.max(W/1920, 0.5);                 // 홈페이지: 가로폭에 맞춤 (아주 좁으면 옆으로 넘김)
  stage.style.transform = "scale(" + s + ")";
  if (KIOSK){
    root.style.width = W + "px"; root.style.height = H + "px";
    stage.style.left = (W - 1920*s)/2 + "px"; stage.style.top = (H - 1080*s)/2 + "px";
  } else {
    root.style.width = 1920*s + "px"; root.style.height = 1080*s + "px";
  }
}

/* ---------- 차트 ---------- */
function niceMax(v){
  if (v <= 0) return 1;
  var e = Math.pow(10, Math.floor(Math.log10(v/4))), s = [1,2,2.5,5,10];
  for (var i=0; i<s.length; i++) if (s[i]*e*4 >= v) return s[i]*e*4;
  return 40*e;
}
function frame(box){ return {W: box.clientWidth || 1000, H: box.clientHeight || 260, L: 70, R: 8, T: 26, B: 32}; }
function axes(f, max, yFmt){
  var g = "", ph = f.H-f.T-f.B;
  for (var k=0; k<=4; k++){
    var v = max*k/4, y = f.T + ph*(1-k/4);
    g += '<line class="'+(k?'gl':'bl')+'" x1="'+f.L+'" x2="'+(f.W-f.R)+'" y1="'+y+'" y2="'+y+'"/>';
    g += '<text class="ax" x="'+(f.L-10)+'" y="'+(y+6)+'" text-anchor="end">'+(yFmt ? yFmt(v) : fmt(v, v<10 && v%1 ? 1 : 0))+'</text>';
  }
  return g;
}
function barPath(x, y0, w, h, r, color){
  if (h <= 0.5) return "";
  r = Math.min(r, w/2, h);
  return '<path fill="'+color+'" d="M'+x+','+(y0+h)+' V'+(y0+r)+' Q'+x+','+y0+' '+(x+r)+','+y0+' H'+(x+w-r)+' Q'+(x+w)+','+y0+' '+(x+w)+','+(y0+r)+' V'+(y0+h)+' Z"/>';
}
/* 막대: 쌓기(stacked) 또는 나란히. labelTop: 막대 위 합계 표시 */
function barChart(box, rows, series, opt){
  opt = opt || {};
  var f = frame(box), max = 0;
  rows.forEach(function(r){
    var t = 0; series.forEach(function(s){ t = opt.stacked ? t + n(r.values[s.key]) : Math.max(t, n(r.values[s.key])); });
    max = Math.max(max, t);
  });
  max = niceMax(max);
  var pw = f.W-f.L-f.R, ph = f.H-f.T-f.B, cw = pw/rows.length;
  var y = function(v){ return f.T + ph*(1 - v/max); };
  var gw = opt.stacked ? Math.min(cw*0.62, 60) : Math.min(cw*0.72, 26*series.length + 2);
  var g = '<svg viewBox="0 0 '+f.W+' '+f.H+'">' + axes(f, max, opt.yFmt);
  rows.forEach(function(r, i){
    var x0 = f.L + cw*i + (cw-gw)/2, tot = 0;
    if (opt.stacked){
      var acc = 0, last = -1;
      series.forEach(function(s, si){ if (n(r.values[s.key]) > 0) last = si; });
      series.forEach(function(s, si){
        var v = n(r.values[s.key]); if (v <= 0) return;
        var top = y(acc+v), h = y(acc) - top - (acc > 0 ? 2 : 0);
        g += barPath(x0, top, gw, h, si === last ? 5 : 0, s.color); acc += v;
      });
      tot = acc;
    } else {
      var bw = (gw - 2*(series.length-1))/series.length;
      series.forEach(function(s, si){ var v = n(r.values[s.key]); if (v > 0) g += barPath(x0 + si*(bw+2), y(v), bw, y(0)-y(v), 5, s.color); });
    }
    if (opt.labelTop && tot > 0) g += '<text class="axv" x="'+(x0+gw/2)+'" y="'+(y(tot)-8)+'" text-anchor="middle">'+fmt(tot, tot<10?1:0)+'</text>';
    g += '<text class="ax" x="'+(f.L+cw*i+cw/2)+'" y="'+(f.H-6)+'" text-anchor="middle">'+esc(r.label)+'</text>';
  });
  box.innerHTML = g + '</svg><div class="tip"></div>';
  hover(box, f, rows, series, function(px){ var i = Math.floor((px-f.L)/cw); return (i>=0 && i<rows.length) ? i : -1; },
        function(i){ return f.L + cw*i + cw/2; }, null, opt.tipExtra);
}
function lineChart(box, rows, series){
  var f = frame(box), max = 0;
  rows.forEach(function(r){ series.forEach(function(s){ max = Math.max(max, n(r.values[s.key])); }); });
  max = niceMax(max);
  var pw = f.W-f.L-f.R, ph = f.H-f.T-f.B, step = pw/Math.max(rows.length-1, 1);
  var x = function(i){ return f.L + step*i; }, y = function(v){ return f.T + ph*(1 - v/max); };
  var g = '<svg viewBox="0 0 '+f.W+' '+f.H+'">' + axes(f, max);
  var every = Math.ceil(rows.length/8);
  rows.forEach(function(r, i){ if ((rows.length-1-i) % every === 0) g += '<text class="ax" x="'+x(i)+'" y="'+(f.H-6)+'" text-anchor="middle">'+esc(r.label)+'</text>'; });
  series.forEach(function(s){
    var d = ""; rows.forEach(function(r, i){ d += (i ? "L" : "M") + x(i).toFixed(1) + "," + y(n(r.values[s.key])).toFixed(1); });
    g += '<path d="'+d+'" fill="none" stroke="'+s.color+'" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>';
  });
  g += '<line class="xh" y1="'+f.T+'" y2="'+(f.T+ph)+'" stroke="var(--text-dim)" stroke-dasharray="4 4" style="display:none"/>';
  series.forEach(function(s, si){ g += '<circle class="d'+si+'" r="6" fill="'+s.color+'" stroke="var(--surface-1)" stroke-width="2.5" style="display:none"/>'; });
  box.innerHTML = g + '</svg><div class="tip"></div>';
  hover(box, f, rows, series, function(px){ var i = Math.round((px-f.L)/step); return (i>=0 && i<rows.length) ? i : -1; }, x,
    function(i){
      var svg = box.querySelector("svg"), xh = svg.querySelector(".xh");
      xh.style.display = i < 0 ? "none" : "";
      if (i >= 0){ xh.setAttribute("x1", x(i)); xh.setAttribute("x2", x(i)); }
      series.forEach(function(s, si){ var c = svg.querySelector(".d"+si);
        c.style.display = i < 0 ? "none" : "";
        if (i >= 0){ c.setAttribute("cx", x(i)); c.setAttribute("cy", y(n(rows[i].values[s.key]))); } });
    });
}
function hover(box, f, rows, series, pick, cx, onMove, extra){
  if (KIOSK) return;
  var tip = box.querySelector(".tip");
  box.onmousemove = function(ev){
    var rect = box.getBoundingClientRect(), k = f.W/rect.width, i = pick((ev.clientX-rect.left)*k);
    if (onMove) onMove(i);
    if (i < 0){ tip.style.opacity = 0; return; }
    var r = rows[i], h = '<b>'+esc(r.tip || r.label)+'</b>';
    series.forEach(function(s){ h += '<div><i style="background:'+s.color+'"></i>'+esc(s.label)+'<span>'+fmt(n(r.values[s.key]), 1)+' kWh</span></div>'; });
    if (extra) h += extra(r);
    tip.innerHTML = h; tip.style.opacity = 1;
    var left = cx(i) + 18, tw = tip.offsetWidth;
    if (left + tw > f.W) left = cx(i) - tw - 18;
    tip.style.left = Math.max(0, left) + "px";
  };
  box.onmouseleave = function(){ tip.style.opacity = 0; if (onMove) onMove(-1); };
}
function hbars(id, items){
  var max = Math.max.apply(null, items.map(function(x){ return x.v; }).concat([0.0001]));
  var tot = items.reduce(function(a, x){ return a + x.v; }, 0);
  $(id).innerHTML = items.map(function(x){
    var pct = tot > 0 ? Math.round(x.v/tot*100) : 0;
    return '<div class="hb"><div class="nm"><i style="background:'+x.c+'"></i>'+x.nm+'</div><div class="tr"><i style="background:'+x.c+'" data-w="'+(x.v/max*100)+'"></i></div><div class="v"><b>'+pct+'%</b>'+fmt(x.v)+' kWh</div></div>';
  }).join("");
  requestAnimationFrame(function(){ document.querySelectorAll("#"+id+" .tr i").forEach(function(i){ i.style.width = i.dataset.w + "%"; }); });
}
function ringSvg(rate, size){
  var r = size/2 - 16, C = 2*Math.PI*r, p = rate == null ? 0 : Math.min(rate, 100);
  return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 '+size+' '+size+'">' +
    '<circle cx="'+size/2+'" cy="'+size/2+'" r="'+r+'" fill="none" stroke="var(--surface-2)" stroke-width="22"/>' +
    '<circle cx="'+size/2+'" cy="'+size/2+'" r="'+r+'" fill="none" stroke="var(--accent)" stroke-width="22" stroke-linecap="round" stroke-dasharray="'+(C*p/100)+' '+C+'" transform="rotate(-90 '+size/2+' '+size/2+')"/>' +
    '<text x="'+size/2+'" y="'+(size/2+16)+'" text-anchor="middle" font-size="'+Math.round(size/4.6)+'" font-weight="800" fill="var(--text-primary)">'+(rate == null ? "-" : rate+"%")+'</text></svg>';
}

/* ---------- 그리기 ---------- */
var DATA = null, page = 1;
function render(){
  var d = DATA; if (!d) return;
  var now = new Date(), ref = d.updated ? new Date(d.updated) : now; if (isNaN(ref)) ref = now;
  var Y0 = ref.getFullYear(), M0 = ref.getMonth()+1;
  var T = sum(d.today), M = sum(d.month), Y = sum(d.year);

  var last = d.lastReading ? new Date(d.lastReading) : null;
  $("upd").textContent = last ? (last.getMonth()+1)+"월 "+last.getDate()+"일 "+String(last.getHours()).padStart(2,"0")+":"+String(last.getMinutes()).padStart(2,"0") : "-";
  var msg = d.sample ? "지금 보이는 값은 화면 확인용 예시 데이터입니다."
          : (!last || now - last > 2*3600*1000) ? "계량기 데이터 수집이 지연되고 있습니다. 마지막으로 받은 값을 보여 드립니다." : "";
  $("notice").textContent = msg; $("notice").classList.toggle("on", !!msg);

  var monthly = d.monthly || [], mm = {}, lm = {};
  monthly.forEach(function(m){ if (m.y === Y0) mm[m.m] = m; else if (m.y === Y0-1) lm[m.m] = m; });

  if (page === 1){
    // 숫자
    $("k1").innerHTML = unit(T.solar, "kWh");
    var peak = null; (d.hourly||[]).forEach(function(h){ var s = n(h.tracker)+n(h.roof)+n(h.bipv); if (!peak || s > peak.s) peak = {h:n(h.h), s:s}; });
    $("k1f").innerHTML = peak && peak.s > 0 ? "가장 많이 만든 시간 <b>"+fmt(peak.h,0)+"시</b> ("+fmt(peak.s,1)+" kWh)" : "&nbsp;";
    $("k2").innerHTML = unit(M.solar, "kWh");
    $("k2f").innerHTML = "하루 평균 <b>" + fmt(M.solar / Math.max(ref.getDate() - 1 + ref.getHours()/24, 1), 1) + "</b> kWh";
    $("k3l").textContent = Y0 + "년 태양광 발전량";
    $("k3").innerHTML = unit(Y.solar, "kWh");
    var lySame = 0, has = false;
    for (var i=1; i<M0; i++) if (lm[i]) { lySame += n(lm[i].solar); has = true; }
    var ySame = 0; for (i=1; i<M0; i++) if (mm[i]) ySame += n(mm[i].solar);
    $("k3f").innerHTML = has && lySame > 0 ? "작년 같은 기간(1~"+(M0-1)+"월) 대비 <b>" + Math.round(ySame/lySame*100) + "%</b>" : "&nbsp;";
    $("k4").innerHTML = d.lifetimeSolar ? unit(d.lifetimeSolar/1000, "MWh", 1) : "-";

    // 시간대별
    var hr = {}; (d.hourly||[]).forEach(function(h){ hr[h.h] = h; });
    var hrs = []; for (var h=5; h<=20; h++) hrs.push(h);
    barChart($("chHour"), hrs.map(function(h){ var o = hr[h] || {}; return {label:h+"시", tip:h+"시 ~ "+(h+1)+"시", values:{tracker:o.tracker, roof:o.roof, bipv:o.bipv}}; }),
      SOLAR.map(function(s){ return {key:s[0], label:s[1], color:css(s[2])}; }), {stacked:true, labelTop:true});

    // 설비별 (이번 달)
    hbars("srcBars", SOLAR.map(function(s){ return {nm:s[1], v:n(M.raw[s[0]]), c:css(s[2])}; }));

    // 월별 올해 vs 작년
    $("lgY").textContent = Y0 + "년"; $("lgLY").textContent = (Y0-1) + "년";
    var rows = []; for (i=1; i<=12; i++) rows.push({label:i+"월", tip:i+"월", values:{y:mm[i] ? n(mm[i].solar) : 0, ly:lm[i] ? n(lm[i].solar) : 0}});
    barChart($("chMon"), rows, [{key:"y", label:Y0+"년", color:css("--s-prod")}, {key:"ly", label:(Y0-1)+"년", color:css("--s-last")}], {});

    // 효과
    var save = 0; for (i=1; i<=12; i++) if (mm[i]) save += n(mm[i].solar) * CFG.PRICE(i);
    $("effSub").textContent = Y0 + "년";
    $("e1").innerHTML = Y.solar*CFG.CO2 >= 10000 ? unit(Y.solar*CFG.CO2/1000, "톤", 1) : unit(Y.solar*CFG.CO2, "kg");
    $("e2").innerHTML = unit(save, "원", 0);
    $("e3").innerHTML = unit(Y.geo, "kWh");

    // 캐릭터: 지금 발전 상황
    var H = ref.getHours(), recent = 0;
    (d.hourly||[]).forEach(function(x){ if (x.h >= H-1 && x.h <= H) recent = Math.max(recent, n(x.tracker)+n(x.roof)+n(x.bipv)); });
    if (H < 7) say("lookup", "곧 해가 떠요! 오늘도 햇빛으로 전기를 만들 거예요.");
    else if (H >= 18) say("smile", "해가 졌어요. 오늘은 햇빛으로 <b>" + fmt(T.solar) + " kWh</b>를 만들었어요!");
    else if (recent >= 3) say("happy", "지금 햇빛으로 열심히 전기를 만들고 있어요! 오늘 벌써 <b>" + fmt(T.solar) + " kWh</b>");
    else say("lookup", "햇빛이 약해서 천천히 만들고 있어요. 오늘 <b>" + fmt(T.solar) + " kWh</b>");
  } else {
    // 자립률 3개
    $("rings").innerHTML = [["오늘", T], ["이번 달", M], [Y0+"년", Y]].map(function(x, k){
      return '<div class="ring">' + ringSvg(x[1].rate, 172) + '<div class="nm">'+x[0]+'</div><div class="ex">'+fmt(x[1].prod)+' ÷ '+fmt(x[1].load)+' kWh</div></div>';
    }).join("");

    // 오늘 생산 vs 사용
    var mx = Math.max(T.prod, T.load, 0.001);
    function seg(parts){ return parts.filter(function(p){ return p[0] > 0; }).map(function(p){ return '<i style="flex:0 0 '+(p[0]/mx*100)+'%;background:'+p[1]+'"></i>'; }).join(""); }
    $("vsP").innerHTML = seg([[T.solar, css("--s-tracker")], [T.geo, css("--s-prod")]]);
    $("vsL").innerHTML = seg([[T.elec, css("--s-load")], [T.geo, css("--s-prod")]]);
    $("vsPv").innerHTML = unit(T.prod, "kWh"); $("vsLv").innerHTML = unit(T.load, "kWh");

    // 월별 생산·사용
    $("m2Sub").textContent = Y0 + "년 · kWh";
    var r2 = []; for (var j=1; j<=12; j++){ var o = mm[j] || {};
      r2.push({label:j+"월", tip:Y0+"년 "+j+"월", values:{p:n(o.solar)+n(o.geo), l:n(o.load)+n(o.geo)}}); }
    barChart($("chMon2"), r2, [{key:"p", label:"생산", color:css("--s-prod")}, {key:"l", label:"사용", color:css("--s-load")}],
      {tipExtra:function(r){ return r.values.l > 0 ? '<div>자립률<span>'+Math.round(r.values.p/r.values.l*100)+'%</span></div>' : ""; }});

    // 한전
    $("gBuy").textContent = fmt(M.buy) + " kWh"; $("gSell").textContent = fmt(M.sell) + " kWh";

    // 최근 30일
    lineChart($("chDay"), (d.daily||[]).map(function(x){ var dt = new Date(x.d+"T00:00:00");
      return {label:(dt.getMonth()+1)+"/"+dt.getDate(), tip:(dt.getMonth()+1)+"월 "+dt.getDate()+"일", values:{p:n(x.solar)+n(x.geo), l:n(x.load)+n(x.geo)}}; }),
      [{key:"p", label:"생산", color:css("--s-prod")}, {key:"l", label:"사용", color:css("--s-load")}]);

    // 용도별 (이번 달, 냉난방에 지열 포함)
    hbars("useBars", USES.map(function(u){ return {nm:u[1], v:n(M.raw[u[0]]) + (u[0] === "cooling" ? M.geo : 0), c:css("--s-bar")}; }));

    // 캐릭터: 오늘 자립률
    var rt = T.rate;
    if (rt == null) say("wow", "오늘 데이터를 기다리고 있어요.");
    else if (rt >= 60) say("happy", "오늘 쓴 에너지의 <b>" + rt + "%</b>를 우리 건물이 직접 만들었어요!");
    else if (rt >= 30) say("smile", "오늘 에너지 자립률은 <b>" + rt + "%</b>예요. 조금만 더 힘내요!");
    else say("worry", "오늘 자립률은 <b>" + rt + "%</b>예요. 안 쓰는 전기는 꼭 꺼 주세요!");
  }
}

function say(face, html){
  var img = $("char"), src = "img/char_" + face + ".png";
  if (img.getAttribute("src") !== src) img.setAttribute("src", src);
  $("bub").innerHTML = html;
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
function load(){
  fetch(CFG.DATA_URL + "?t=" + Date.now(), {cache:"no-store"})
    .then(function(r){ if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function(j){ DATA = j; render(); })
    .catch(function(){
      if (location.protocol !== "file:") {   // 서버에서는 data.json 만 사용
        if (!DATA){ $("notice").textContent = "데이터를 불러오지 못했습니다. 잠시 후 다시 시도합니다."; $("notice").classList.add("on"); }
        return;
      }
      var s = document.createElement("script");      // 파일로 직접 열었을 때(file://) 예비 경로
      s.src = "data.js?t=" + Date.now();
      s.onload = function(){ if (window.ENERGY_DATA){ DATA = window.ENERGY_DATA; render(); } };
      s.onerror = function(){ if (!DATA){ $("notice").textContent = "데이터를 불러오지 못했습니다. 잠시 후 다시 시도합니다."; $("notice").classList.add("on"); } };
      document.head.appendChild(s); setTimeout(function(){ s.remove(); }, 5000);
    });
}

function clock(){ var t = new Date(); $("clock").textContent = String(t.getHours()).padStart(2,"0") + ":" + String(t.getMinutes()).padStart(2,"0"); }

fit(); addEventListener("resize", function(){ fit(); });
clock(); setInterval(clock, 10000);
var start = parseInt(q.get("page"), 10); if (start !== 2) start = 1;
show(start);
load(); setInterval(load, CFG.REFRESH_MIN*60000);
if (KIOSK){
  if (!q.get("page")){ $("dots").classList.add("on"); setInterval(function(){ show(page === 1 ? 2 : 1); }, CFG.ROTATE_SEC*1000); }
  var t = new Date(); t.setHours(24, 1, 0, 0); setTimeout(function(){ location.reload(); }, t - new Date());
}
})();
