// LOCALTRIP_WIDGET — 지방 출장 위젯 본체 (Scriptable 앱용)
// 로더가 실행될 때마다 이 파일을 새로 받아 씁니다. 여기만 고쳐서 올리면 모든 폰의 위젯이 바뀝니다.
// 모양: 3안 '지금 할 일' + 앱 출장 카드(2안)의 흰 카드·파란 큰 숫자 — 맨 위에 곧 탈 지하철(실시간 위치 띠)·기차·타는 중인 기차·다음 회의를 크게,
//        그 아래 다음 기차표, 큰 위젯은 오늘 일정. 오늘 할 일이 없으면 다음 기차표(예전 A안).
// 크기: 작은·중간·큰 위젯, 잠금 화면(사각형·한 줄·원)

const APP_URL = "https://friese8807.github.io/local-trip/";

// 앱의 출장 카드(2안)와 같은 모양: 흰 카드, 큰 숫자는 파랑 (어두운 화면이면 남색 카드)
const DARK = (() => { try { return Device.isUsingDarkAppearance(); } catch (e) { return false; } })();
const C = DARK
  ? { ink: Color.white(), sub: new Color("#aab4c3"), pill: new Color("#2a3a52"), pillInk: new Color("#cfe3f7"), warn: new Color("#ffd27a"), big: new Color("#8cc4f5"), band: new Color("#ffffff", 0.08), track: new Color("#ffffff", 0.25), bg: "#18212f" }
  : { ink: new Color("#16202c"), sub: new Color("#6b7684"), pill: new Color("#e7f0fa"), pillInk: new Color("#1f4f80"), warn: new Color("#ffe1a3"), big: new Color("#1f6fb2"), band: new Color("#eef5fc"), track: new Color("#d3dce6"), bg: "#ffffff" };
const pad = n => String(n).padStart(2, "0");
const FONT = { r: "systemFont", m: "mediumSystemFont", s: "semiboldSystemFont", b: "boldSystemFont", rb: "boldRoundedSystemFont" };
function txt(st, s, size, color, w, scale) {
  const t = st.addText(String(s)); t.font = Font[FONT[w || "r"]](size); t.textColor = color || C.ink;
  t.lineLimit = 1; t.minimumScaleFactor = scale || 0.6;
  return t;
}
function hstack(p) { const s = p.addStack(); s.layoutHorizontally(); s.centerAlignContent(); return s; }
function vstack(p) { const s = p.addStack(); s.layoutVertically(); return s; }
function pill(p, s, warn) {
  const b = p.addStack(); b.backgroundColor = warn ? C.warn : C.pill; b.cornerRadius = 9; b.setPadding(2, 7, 2, 7);
  txt(b, s, 11, warn ? new Color("#4a3200") : C.pillInk, "s", 0.7); return b;
}
const toMin = t => { const [h, m] = t.split(":").map(Number); return h * 60 + m; };
const dur = n => n >= 60 ? `${Math.floor(n / 60)}시간${n % 60 ? " " + (n % 60) + "분" : ""}` : `${n}분`;
// 콘센트 있는 자리 (앱과 같은 기준): 산천·이음·청룡·SRT 모든 자리, 구형 KTX는 1·3·5·7·10·12·14·15번 줄 A·D
const plug = k => { if (/산천|이음|청룡|SRT/.test(k.line || "")) return " 🔌";
  const m = String(k.seat || "").match(/^(\d+)([A-D])$/i);
  return /^KTX/.test(k.line || "") && m && [1, 3, 5, 7, 10, 12, 14, 15].includes(+m[1]) && /[AD]/i.test(m[2]) ? " 🔌" : ""; };
const md = d => `${+d.slice(5, 7)}/${+d.slice(8)}`;

/* 자료: 서버에서 새로 받고, 실패하면 마지막 값을 '오프라인'으로 */
async function getData(o) {
  const fm = FileManager.local(), path = fm.joinPath(fm.cacheDirectory(), "local-trip-widget.json");
  let d = null, stale = false;
  try {
    if (!o.srv || !o.tok) throw new Error("no server");
    const r = new Request(o.srv); r.method = "POST"; r.timeoutInterval = o.fresh ? 25 : 12;   // 위젯은 오래 기다리면 아이폰이 끊어 버림 → 12초 안에 못 받으면 마지막 자료로
    r.headers = { "Content-Type": "text/plain;charset=utf-8" };
    r.body = JSON.stringify({ action: "widget", token: o.tok, fresh: !!o.fresh });
    const j = await r.loadJSON();
    if (j && j.ok) { d = j.data; fm.writeString(path, JSON.stringify(d)); }
  } catch (e) { d = null; }
  if (!d && fm.fileExists(path)) { try { d = JSON.parse(fm.readString(path)); stale = true; } catch (e) {} }
  if (d) { const n = new Date(); d.when = (stale ? "오프라인 " : "") + pad(n.getHours()) + ":" + pad(n.getMinutes()); }
  return d;
}

/* 배경: 카드 색만 (물결은 뺌 — 앱 출장 카드와 같게) */
function bg(w, fam) { w.backgroundColor = new Color(C.bg); }
const nextLine = d => { const a = (d.after || [])[0]; return a ? `다음: ${a.d !== (d.train || {}).d ? md(a.d) + " " : ""}${a.s} ${a.k === "meet" ? "회의" : a.t}` : ""; };
const YEL = C.big;
/* 중간 위젯 안쪽 폭(pt): 아이폰 화면 폭마다 위젯 폭이 달라서(338~364) 고정 폭을 넘기면 내용이 왼쪽 끝에 붙어 버림 → 화면 폭으로 계산, 좌우 여백 14씩 */
const MED_W = (() => { let sw = 393; try { sw = Device.screenSize().width; } catch (e) {}
  const t = [[440, 364], [430, 364], [428, 364], [414, 360], [402, 345], [393, 338], [390, 338], [375, 329], [360, 322]].find(([k]) => sw >= k);
  return (t ? t[1] : Math.round(sw * 0.86)) - 28 - 2; })();
const SMALL_W = (() => { let sw = 393; try { sw = Device.screenSize().width; } catch (e) {} return (sw >= 428 ? 170 : sw >= 390 ? 158 : 148) - 28 - 2; })();   // 작은 위젯 안쪽 폭   // 큰 숫자 색 (예전 이름 그대로)
// 지하철 노선 공식 색 (앱 LINE_COLOR 와 같게, 자주 타는 것만)
const LC = [[/수인|분당/, "#F5A200"], [/GTX/i, "#9A6292"], [/공항/, "#0090D2"], [/9호선/, "#BDB092"], [/신분당/, "#D4003B"], [/1호선/, "#0052A4"], [/2호선/, "#00A84D"], [/3호선/, "#EF7C1C"], [/4호선/, "#00A5DE"]];
const lineCol = l => new Color((LC.find(([r]) => r.test(l || "")) || [0, "#F5A200"])[1]);
const DOT = { bus: new Color("#1f9d55"), air: new Color("#2f8fc4"), ktx: new Color("#4f93c9"), meet: new Color("#a58ae6"), sub: new Color("#F5A200"), gtx: new Color("#9A6292"), walk: C.sub };
const left = n => n >= 60 ? dur(n) : `${Math.max(0, n)}분`;
/* 출발까지 D-n / 출장 n일째 (앱 출장 카드와 같게) */
function dday(d) { const t = d.trip; if (!t) return null; const n = Math.round((new Date(t.from) - new Date(d.today)) / 864e5);
  return n > 0 ? { big: "D-" + n, txt: "출발까지" } : d.today <= t.to ? { big: (1 - n) + "일째", txt: "출장 중" } : null; }

/* C안(서이사님 고름 12/8, '위젯 갱신 주기가 너무 늦어'): 큰 글씨는 출발·도착 시각(늘 맞음) + 바로 아래 남은 시간을 아이폰이 스스로 줄이는 실시간 글씨
   (addDate + applyRelativeStyle — 위젯이 다시 그려지지 않아도 숫자가 줄어듦). 시각이 지났거나 시각이 없으면 예전 'n분 뒤' 글씨 */
function dueOf(f, d) { if (!f || f.min == null) return null; const t = f.k === "ride" ? f.e : f.s; return t ? new Date(`${d.today}T${t}:00+09:00`) : null; }
function bigT(st, h, size, color, scale) {
  if (!h || !h.due || h.due <= new Date()) return txt(st, h ? h.big : "일정 끝", size, color, "rb", scale);
  const r = hstack(st); r.bottomAlignContent();
  txt(r, h.dueS, size, color, "rb", scale); r.addSpacer(4); txt(r, h.ride ? "도착" : "출발", Math.round(size * 0.5), color, "b");
  const s2 = hstack(st), t = s2.addDate(h.due); t.font = Font[FONT.b](13); t.textColor = color; t.lineLimit = 1; t.minimumScaleFactor = 0.6; t.applyRelativeStyle();
  s2.addSpacer(2); txt(s2, h.ride ? "남음" : "뒤", 13, color, "b");
  return r;
}
/* 3안: 맨 위 '지금 할 일'(곧 탈 지하철·기차, 타고 있는 기차, 다음 회의)을 크게 → 그 아래 기차표 → (큰 위젯) 오늘 일정 */
function hero(f, d) { const o = hero0(f, d); if (o) { o.due = dueOf(f, d); o.ride = f.k === "ride"; o.dueS = o.ride ? f.e : f.s; } return o; }
function hero0(f, d) {
  const live = (f.live || []).find(a => a.mine);   // 내가 탈 쪽에서 오는 가장 가까운 열차
  if (f.k === "sub" || f.k === "move") return {
    head: `지금 · ${f.s} ${f.st || f.from}역에서 ${f.line}${f.tag ? ` (빠른환승 ${f.tag})` : ""}`, sm: `🚇 ${f.st || f.from}역 ${f.s}`,
    /* 큰 글씨는 캘린더에 적은 출발 시각 기준(서이사님: 'GTX-A 15:10 출발인데?') — 실시간 열차는 아래 줄·노선 띠로만.
       종착·시발역(동탄 등)에서는 실시간 자료에 들어오는 열차만 잡혀 내가 탈 열차와 다를 수 있음 */
    big: `${left(f.min)} 뒤`, cap: `${f.s} ${f.st || f.from} → ${f.to}`,
    foot: live ? `실시간 · ${live.at} ${live.lbl}` : f.nokey ? "실시간은 인증키를 넣으면 보여요" : `${f.line}`, strip: f.rt && f.live && f.live.length ? f : null };
  if (f.k === "ktx" && f.m && f.m !== "ktx") { const T = TK[f.m]; return { head: `지금 · ${f.s} ${T.at(f)}에서 ${T.name(f)}`, sm: `${T.ic} ${T.at(f)} ${f.s}`,
    big: `${left(f.min)} 뒤`, cap: `${T.a(f)} ${f.s} → ${T.b(f)} ${f.e}`, foot: T.seat(f) ? "좌석 " + T.seat(f) : T.name(f) }; }
  if (f.k === "ktx") return { head: `지금 · ${f.s} ${f.from}역에서 ${f.line}`, sm: `🚄 ${f.from}역 ${f.s}`,
    big: `${left(f.min)} 뒤`, cap: `${f.from} ${f.s} → ${f.to} ${f.e}`, foot: [f.car ? `${f.car}호차 ${f.seat}${plug(f)}` : f.line, f.dir ? (f.dir === "역방향" ? "⇠ " : "⇢ ") + f.dir : ""].filter(String).join(" · ") };
  if (f.k === "ride") return { head: `지금 · ${f.m && f.m !== "ktx" ? TK[f.m].name(f) : f.line} 타는 중`, sm: `${TK[f.m || "ktx"].ic} ${f.to} ${f.e}`, big: left(f.min), cap: `${f.to} ${f.e} 도착까지`, foot: `${f.from} → ${f.to}` };
  return { head: `지금 · 다음 회의 ${f.s}`, sm: `💼 ${f.s}`, big: `${left(f.min)} 뒤`, cap: f.title, foot: f.place };
}
/* 실시간 노선 띠 X안 (앱 상세 시트·'내 주변 실시간' 위젯과 같게): 가운데가 내가 타는 역, 양쪽 3역.
   내가 가는 쪽(→)으로 오는 열차는 선 위·진하게, 반대쪽(←)은 역 이름 아래·옅게, 열차 모양은 달리는 쪽을 향함.
   글은 서울시 안내문을 줄인 것('3전역'·'4분'·'도착'), 옆 칸과 겹치면 가까운 열차만 글, 급행은 빨간 '급', 맨 아래 방면 줄 ← → */
function trainImg(col, faceRight, alpha) {
  const c = new DrawContext(); c.size = new Size(27, 14); c.opaque = false; c.respectScreenScale = true;
  const X = x => faceRight ? x : 27 - x, poly = pts => { const p = new Path(); p.move(new Point(X(pts[0][0]), pts[0][1])); pts.slice(1).forEach(([x, y]) => p.addLine(new Point(X(x), y))); p.closeSubpath(); return p; };
  c.setFillColor(new Color(col, alpha)); c.addPath(poly([[2, 2], [17, 2], [22, 4], [25, 9], [25, 12], [2, 12]])); c.fillPath();
  c.setFillColor(new Color("#ffffff", alpha)); [[4, 4], [9, 4], [14, 4]].forEach(([x, y]) => { c.addPath(poly([[x, y], [x + 3.5, y], [x + 3.5, y + 3], [x, y + 3]])); c.fillPath(); });
  return c.getImage();
}
function strip(p, f, width) {
  const n = f.rt.length, W = (n - 1) / 2, cw = Math.floor(width / n), hex = (LC.find(([r]) => r.test(f.line || "")) || [0, "#F5A200"])[1], col = new Color(hex), none = new Color("#000000", 0);
  const cellOf = x => Math.sign(x) * Math.min(W, Math.ceil(Math.abs(x)));   // 두 역 사이(전역 출발)면 떠난 역 칸에
  const pick = goR => { const at = {}, lab = {}; (f.live || []).filter(t => !!t.mine === goR).sort((a, b) => Math.abs(a.x) - Math.abs(b.x)).forEach(t => { const k = cellOf(t.x); if (at[k]) return; at[k] = t; lab[k] = !lab[k - 1] && !lab[k + 1]; }); return { at, lab }; };
  const U = pick(true), D = pick(false);
  const icon = (st, t) => { st.addSpacer(); if (t) { const im = st.addImage(trainImg(hex, !!t.mine, t.mine ? 1 : 0.4)); im.imageSize = new Size(20, 10);
      if (t.exp) { const e = st.addStack(); e.backgroundColor = new Color("#E5342A"); e.cornerRadius = 4; e.setPadding(0, 2, 0, 2); txt(e, "급", 7, Color.white(), "b"); } } st.addSpacer(); };
  const label = (st, t, on) => { st.addSpacer(); txt(st, t && on ? t.lbl : " ", 9, t && t.mine ? C.ink : C.sub, t && t.mine ? "b" : "r", 0.5); st.addSpacer(); };
  const row = hstack(p); row.topAlignContent();
  f.rt.forEach((name, i) => {
    const k = i - W, u = U.at[k], d = D.at[k];
    const c = vstack(row); c.size = new Size(cw, 0); c.centerAlignContent();
    const ul = hstack(c); ul.size = new Size(cw, 11); label(ul, u, U.lab[k]);
    const ui = hstack(c); ui.size = new Size(cw, 11); icon(ui, u);
    const mid = hstack(c); mid.size = new Size(cw, 9);
    const l1 = mid.addStack(); l1.size = new Size((cw - 9) / 2, 3); l1.backgroundColor = i === 0 || !name ? none : col;
    const dot = mid.addStack(); dot.size = new Size(9, 9); dot.cornerRadius = 4.5; dot.backgroundColor = k === 0 ? col : name ? C.track : none;
    const l2 = mid.addStack(); l2.size = new Size((cw - 9) / 2, 3); l2.backgroundColor = i === n - 1 || !name ? none : col;
    const nm = hstack(c); nm.size = new Size(cw, 12); nm.addSpacer(); txt(nm, name ? (k !== 0 && name.length > 4 ? name.slice(0, 3) + "…" : name) : " ", k === 0 ? 10 : 8.5, k === 0 ? C.ink : C.sub, k === 0 ? "b" : "r", 0.6); nm.addSpacer();
    const di = hstack(c); di.size = new Size(cw, 11); icon(di, d);
    const dl = hstack(c); dl.size = new Size(cw, 11); label(dl, d, D.lab[k]);
  });
  if (f.ends) { const e = hstack(p); e.size = new Size(cw * n, 0); const dw = x => x + (/순환$/.test(x) ? "" : " 방면");
    txt(e, "← " + dw(f.ends[0]), 8.5, C.sub, "s", 0.6); e.addSpacer(); txt(e, dw(f.ends[1]) + " →", 8.5, C.sub, "s", 0.6); }
}
/* 기차표 띠 (A안 모양을 한 줄로) */
function ticket(w, k, label) {
  const t = vstack(w); t.backgroundColor = C.band; t.cornerRadius = 12; t.setPadding(6, 10, 6, 10);
  const t1 = hstack(t); txt(t1, label, 11, C.sub, "s"); t1.addSpacer(6);
  txt(t1, [k.line, k.car ? `${k.car}호차 ${k.seat}${plug(k)}` : "", k.dir ? (k.dir === "역방향" ? "⇠ " : "⇢ ") + k.dir : ""].filter(String).join(" · "), 11, k.dir === "역방향" ? new Color("#b26b00") : C.ink, "s", 0.5);
  const t2 = hstack(t); txt(t2, k.s, 22, C.ink, "rb", 0.6); t2.addSpacer(6); txt(t2, k.from, 13, C.ink, "b"); t2.addSpacer();
  txt(t2, `── ${dur(toMin(k.e) - toMin(k.s))} ─→`, 11, C.sub); t2.addSpacer(); txt(t2, k.to, 13, C.ink, "b"); t2.addSpacer(6); txt(t2, k.e, 22, C.ink, "rb", 0.6);
}
/* 지금 타는·곧 탈 표 (앱 기차표·버스 승차권·항공권과 같은 색): 종류별 이름·출발·도착·좌석 */
const TK = {
  ktx: { ic: "🚄", col: "#1f6fb2", name: f => f.line, at: f => f.from + "역", a: f => f.from, b: f => f.to,
    seat: f => f.seat, seatSub: f => f.car ? f.car + "호차" : "", note: f => [plug(f).trim(), f.dir ? (f.dir === "역방향" ? "⇠ " : "⇢ ") + f.dir : ""].filter(String).join(" ") },
  bus: { ic: "🚌", col: "#1f9d55", name: f => f.kind + (f.co ? " · " + f.co : ""), at: f => f.ft + " 터미널", a: f => f.ft || f.from, b: f => f.et || f.to,
    seat: f => f.seat ? f.seat + "번" : "", seatSub: f => f.grade || "", note: () => "" },
  air: { ic: "✈︎", col: "#2f8fc4", name: f => [f.air, f.no].filter(String).join(" ") || "비행기", at: f => f.from + "공항", a: f => f.fc || f.from, b: f => f.tc || f.to,
    seat: f => f.seat, seatSub: f => f.cls || "", note: () => "" } };
const isTk = f => f && (f.k === "ride" || f.k === "ktx");
/* A안(서이사님 고름, 12/3): 오른쪽 작은 표 — 색 머리띠(종류·이름), 출발 → 도착 크게, 시각, 좌석 칸 */
function tkMini(p, f, wd) {
  const T = TK[f.m || "ktx"], col = new Color(T.col), b = vstack(p); b.size = new Size(wd, 0); b.cornerRadius = 12; b.backgroundColor = new Color(T.col, DARK ? 0.18 : 0.08);
  const hd = hstack(b); hd.size = new Size(wd, 20); hd.backgroundColor = col; hd.setPadding(0, 8, 0, 8); txt(hd, `${T.ic} ${T.name(f)}`, 10.5, Color.white(), "b", 0.6); hd.addSpacer();
  const bd = vstack(b); bd.setPadding(5, 8, 6, 8);
  const r = hstack(bd); r.size = new Size(wd - 16, 0); txt(r, T.a(f), 15, C.ink, "b", 0.5); r.addSpacer(); txt(r, "→", 12, col, "b"); r.addSpacer(); txt(r, T.b(f), 15, C.ink, "b", 0.5);
  const t = hstack(bd); t.size = new Size(wd - 16, 0); txt(t, f.s, 11, C.sub, "s"); t.addSpacer(); txt(t, f.e, 11, C.sub, "s");
  bd.addSpacer(4);
  if (T.seat(f)) { const s = hstack(bd); s.size = new Size(wd - 16, 0); const c = s.addStack(); c.backgroundColor = col; c.cornerRadius = 6; c.setPadding(1, 6, 1, 6);
    txt(c, [T.seatSub(f), T.seat(f)].filter(String).join(" "), 12, Color.white(), "b", 0.6); s.addSpacer(4); txt(s, T.note(f), 10, C.sub, "s", 0.6); s.addSpacer(); }
}
function listRow(p, x) {
  const r = hstack(p); r.setPadding(3, 0, 3, 0);
  const dt = r.addStack(); dt.size = new Size(8, 8); dt.cornerRadius = 4; dt.backgroundColor = x.done ? C.track : DOT[x.k] || C.sub; r.addSpacer(7);
  const c = x.done ? C.sub : C.ink;
  txt(r, x.s, 13, c, "b"); r.addSpacer(8); txt(r, x.t, 13, c, "m"); r.addSpacer(6); r.addSpacer(); txt(r, x.sub || "", 11, x.done ? c : C.sub, "r", 0.7);
}

function small(w, d) {
  const f = d.focus, k = d.train;
  if (!f) return k ? smallTrain(w, d) : noTrain(w, d, true);
  const h = hero(f, d);   /* 중간·큰 위젯과 같은 방식: 위 한 줄 · 큰 글씨 · 설명 · 아래 하루 24시간 막대 (누르면 앱 — 작은 위젯은 누르는 곳이 하나뿐) */
  const top = hstack(w); txt(top, h.sm, 12, C.sub, "s", 0.7); top.addSpacer(4); txt(top, d.when, 11, C.sub);
  w.addSpacer(3);
  bigT(w, h, 30, YEL, 0.45); txt(w, h.cap, 13, C.ink, "b", 0.6);
  if (h.foot) txt(w, h.foot, 12, C.sub, "s", 0.6);
  else if (k && f.k !== "ktx" && f.k !== "ride") txt(w, `🚄 ${k.d !== d.today ? md(k.d) + " " : ""}${k.s} ${k.from}${k.car ? " " + k.car + "-" + k.seat : ""}`, 12, C.sub, "s", 0.6);
  w.addSpacer();
  if ((d.list || []).length) timeBar(w, d.list, d.at, SMALL_W);
}
function smallTrain(w, d) {
  const k = d.train;
  const h = hstack(w); const dd = dday(d); txt(h, dd ? `${dd.txt} ${dd.big}` : "🚄 " + k.line, 11, dd ? C.big : C.sub, "b"); h.addSpacer(4); txt(h, md(k.d), 11, C.sub, "s");
  w.addSpacer(6); txt(w, k.s, 32, C.ink, "rb", 0.5); txt(w, `${k.from} → ${k.to}`, 13, C.ink, "b");
  w.addSpacer();
  const p = hstack(w); if (k.car) { pill(p, `${k.car}호차 ${k.seat}${plug(k)}`); p.addSpacer(4); } if (k.dir) pill(p, (k.dir === "역방향" ? "⇠ " : "⇢ ") + k.dir, k.dir === "역방향");
}

/* ── 중간 위젯 A안: 지금 할 일 + 시간 막대 + 남은 일정 (오늘 일정이 있는 날) ── */
const DOTH = { bus: "#1f9d55", air: "#2f8fc4", ktx: "#4f93c9", meet: "#a58ae6", sub: "#F5A200", gtx: "#9A6292", walk: "#8a94a3" };
/* 시간 막대: 오늘 일정 칸(종류 색, 지난 건 옅게) + 지금 빨간 선 + 아래 시각 눈금 */
/* 시간 막대: 하루 0~24시 전체. 오늘 일정 칸(종류 색, 지난 건 옅게) + 지금 빨간 선 + 아래 6시간 눈금 */
function timeBar(p, L, at, width) {
  const H = 26, X = m => Math.max(0, Math.min(width, m / 1440 * width));
  const c = new DrawContext(); c.size = new Size(width, H); c.opaque = false; c.respectScreenScale = true;
  const rr = (x, y, w, h, r, col) => { const q = new Path(); q.addRoundedRect(new Rect(x, y, w, h), r, r); c.addPath(q); c.setFillColor(col); c.fillPath(); };
  rr(0, 1, width, 10, 5, C.track);
  L.forEach(x => { const a = X(toMin(x.s)), b = X(toMin(x.e)); rr(a, 1, Math.max(4, b - a), 10, 3, new Color(DOTH[x.k] || "#8a94a3", x.done ? 0.35 : 1)); });
  rr(X(toMin(at)) - 1.25, 0, 2.5, 12, 1, new Color("#E5342A"));
  c.setFont(Font.semiboldSystemFont(10)); c.setTextColor(C.sub);
  (width < 200 ? [0, 12, 24] : [0, 6, 12, 18, 24]).forEach(hh => { const x = X(hh * 60); c.drawTextInRect(`${hh}시`, new Rect(hh === 0 ? 0 : hh === 24 ? width - 24 : x - 12, 14, 24, 12)); });
  const im = p.addImage(c.getImage()); im.imageSize = new Size(width, H);
}
const KI = { bus: "🚌", air: "✈︎", ktx: "🚄", meet: "💼", sub: "🚇", gtx: "🚇", walk: "🚶" };
function miniRow(p, x, now, w, fs = 13) {
  const r = hstack(p); if (w) r.size = new Size(w, fs + 6);
  const c = x.done ? C.sub : C.ink;
  const dt = r.addStack(); dt.size = new Size(7, 7); dt.cornerRadius = 3.5; dt.backgroundColor = x.done ? C.track : new Color(DOTH[x.k] || "#8a94a3"); r.addSpacer(5);
  txt(r, x.s, fs, now ? C.big : c, "b", 0.8); r.addSpacer(5); txt(r, x.t, fs, now ? C.big : c, now ? "b" : "m", 0.6); r.addSpacer();
}

/* 새로 고침 버튼: 위젯은 누르는 순간 코드를 돌릴 수 없어서(Scriptable 한계), 누르면 Scriptable 에서 이 스크립트를 다시 실행 →
   새 자료를 받아 미리보기로 보여 주고 아이폰이 위젯도 다시 그림. 위젯 나머지 부분을 누르면 앱이 열림(w.url). */
const RUN_URL = (() => { try { return "scriptable:///run/" + encodeURIComponent(Script.name()) + "?refresh=1"; } catch (e) { return ""; } })();
function refreshBtn(p, when) {
  const b = p.addStack(); if (RUN_URL) b.url = RUN_URL; b.centerAlignContent();
  b.backgroundColor = C.pill; b.cornerRadius = 10; b.setPadding(2, 8, 2, 8); txt(b, "↻ " + when, 11, C.pillInk, "s");   // A안: 갱신 시각 = 알약 버튼
}
function mediumToday(w, d, big) {
  const f = d.focus, L = d.list, at = d.at, cur = L.findIndex(x => !x.done), h = f ? hero(f, d) : null, CW = MED_W, rest = L.slice(Math.max(0, cur));
  const hd = hstack(w); txt(hd, h ? h.head : `오늘 일정 · ${d.trip.city} 출장`, 12, C.sub, "s", 0.7); hd.addSpacer(); refreshBtn(hd, d.when);
  const heroCol = (p, wd) => { const a = vstack(p); if (wd) a.size = new Size(wd, 0); bigT(a, h, 30, YEL, 0.5); txt(a, h ? h.cap : "", 14, C.ink, "b", 0.6); if (h && !h.strip && h.foot) txt(a, h.foot, 13, C.sub, "s", 0.6); return a; };
  /* A안: 왼쪽 지금 할 일(큰 글씨), 오른쪽 남은 일정(지하철 타기 전이면 실시간 노선 띠), 아래 하루 24시간 막대 */
  w.addSpacer(4); const r = hstack(w); r.topAlignContent(); const LW = Math.round(CW * 0.52), RW = CW - LW - 8;   // 왼쪽 큰 글씨 52%, 오른쪽 일정·실시간 띠
  heroCol(r, LW); r.addSpacer(8);
  if (isTk(f)) tkMini(r, f, RW);   // 기차·버스·비행기 타기 전·타는 중: 오른쪽에 작은 표
  else if (h && h.strip) { const s = vstack(r); strip(s, f, RW); }
  else if (!big) { const b = vstack(r); rest.slice(0, 4).forEach((x, j) => miniRow(b, x, j === 0, RW, 12.5)); }
  else if (d.train && !(f && (f.k === "ktx" || f.k === "ride"))) {   // 큰 위젯 오른쪽: 다음 기차 (아래 목록과 겹치지 않게)
    const k = d.train, b = vstack(r); b.size = new Size(RW, 0); b.backgroundColor = C.band; b.cornerRadius = 12; b.setPadding(7, 10, 7, 10);
    txt(b, `🚄 ${k.d === d.today ? "다음 기차" : k.dl + " 기차"}`, 11, C.sub, "s"); txt(b, `${k.s} ${k.from} → ${k.to}`, 14, C.ink, "b", 0.6);
    txt(b, [k.car ? `${k.car}호차 ${k.seat}${plug(k)}` : k.line, k.dir ? (k.dir === "역방향" ? "⇠ " : "⇢ ") + k.dir : ""].filter(String).join(" · "), 12, C.sub, "s", 0.6); }
  else if ((d.after || []).length) {   // 기차가 지금 할 일이면 오른쪽은 그다음 일정
    const b = vstack(r); b.size = new Size(RW, 0); txt(b, "그다음", 11, C.sub, "s"); b.addSpacer(2);
    d.after.slice(0, 3).forEach(x => miniRow(b, { s: (x.d !== d.today ? md(x.d) + " " : "") + x.s, t: x.t, k: x.k }, false, RW, 12)); }
  if (!big) { w.addSpacer(); timeBar(w, L, at, CW); return; }
  /* 큰 위젯: 같은 위쪽 + 24시간 막대 + 오늘 일정 전부(지난 건 흐리게, 지금 할 일은 파랑) */
  w.addSpacer(10); timeBar(w, L, at, CW); w.addSpacer(8);
  txt(w, `오늘 일정 ${L.length}개`, 12, C.sub, "s"); w.addSpacer(3);
  const i0 = Math.max(0, Math.min(cur, L.length - 7)); L.slice(i0, i0 + 7).forEach((x, j) => bigRow(w, x, i0 + j === cur, CW));
  const more = (d.after || []).filter(x => x.d !== d.today).slice(0, Math.max(0, 6 - L.length));   // 오늘 일정이 적으면 그다음 날 일정까지
  if (more.length) { w.addSpacer(8); txt(w, "그다음 일정", 12, C.sub, "s"); w.addSpacer(3); more.forEach(x => bigRow(w, { s: md(x.d) + " " + x.s, t: x.t, k: x.k, sub: "" }, false, CW)); }
  else if (L.length <= 3 && d.trip) { w.addSpacer(10); const t = d.trip, b = vstack(w); b.size = new Size(CW, 0); b.backgroundColor = C.band; b.cornerRadius = 12; b.setPadding(8, 12, 8, 12);   // 일정이 적은 날: 출장 요약
    txt(b, `${t.city} 출장`, 15, C.ink, "b"); txt(b, `${t.fromL} ~ ${t.toL}${d.today === t.to ? " · 오늘 돌아가는 날" : ""}`, 12.5, C.sub, "s"); }
  w.addSpacer();
}
function bigRow(p, x, now, wd) {
  const r = hstack(p); r.size = new Size(wd, 22); const c = x.done ? C.sub : now ? C.big : C.ink;
  const dt = r.addStack(); dt.size = new Size(8, 8); dt.cornerRadius = 4; dt.backgroundColor = x.done ? C.track : new Color(DOTH[x.k] || "#8a94a3"); r.addSpacer(7);
  txt(r, x.s, 14, c, "b"); r.addSpacer(8); txt(r, x.t, 14, c, now ? "b" : "m", 0.6); r.addSpacer(6); r.addSpacer(); txt(r, x.sub || "", 12, x.done ? c : C.sub, "r", 0.6);
}
function medium(w, d, big) {
  if ((d.list || []).some(x => !x.done)) return mediumToday(w, d, big);   // 오늘 남은 일정이 있으면 A안, 하루가 끝나면 다음 기차표
  const f = d.focus, k = d.train;
  if (!f) {
    const h = hstack(w); txt(h, `지방 출장 · ${d.trip ? d.trip.city : ""}${k ? " · " + k.dl : ""}`, 11, C.sub, "s"); h.addSpacer(); refreshBtn(h, d.when);
    if (!k) return noTrain(w, d, false);
    const dd = dday(d); if (dd) { w.addSpacer(2); const r = hstack(w); txt(r, dd.big, 30, C.big, "rb", 0.6); r.addSpacer(8); const v = vstack(r); txt(v, dd.txt, 11, C.sub, "s"); txt(v, `${d.trip.city} ${d.trip.fromL} ~ ${d.trip.toL}`, 13, C.ink, "b", 0.6); }
    w.addSpacer(6); ticket(w, k, k.d === d.today ? "🚄 다음 기차" : `🚄 ${k.dl} 기차`);
  } else {
    const h = hero(f, d);
    const hd = hstack(w); txt(hd, h.head, 11, C.sub, "s"); hd.addSpacer(); refreshBtn(hd, d.when);
    w.addSpacer(3);
    const r = hstack(w);
    const a = vstack(r); bigT(a, h, 32, YEL, 0.5); txt(a, h.cap, 12, C.ink, "b", 0.6); if (!h.strip && h.foot) txt(a, h.foot, 11, C.sub, "s", 0.6);
    if (h.strip) { r.addSpacer(10); const s = vstack(r); strip(s, f, Math.min(196, MED_W - 140)); } else r.addSpacer();
    w.addSpacer(8);
    const same = k && (f.k === "ktx" || f.k === "ride") && f.s === k.s && k.d === d.today;
    if (k && !same) ticket(w, k, k.d === d.today ? "🚄 다음 기차" : `🚄 ${k.dl} 기차`);
    else if (nextLine(d)) { const p = hstack(w); pill(p, nextLine(d)); }
  }
  if (big && (d.list || []).length) {
    w.addSpacer(8); txt(w, "오늘 일정", 11, C.sub, "s"); w.addSpacer(2);
    const L = d.list, i0 = Math.max(0, Math.min(L.findIndex(x => !x.done), L.length - 6));
    L.slice(i0 < 0 ? 0 : i0, (i0 < 0 ? 0 : i0) + 6).forEach(x => listRow(w, x));
  } else if (big) {
    w.addSpacer(10); txt(w, "그다음 일정", 11, C.sub, "s"); w.addSpacer(4);
    (d.after || []).slice(0, 4).forEach(x => { const l = hstack(w); txt(l, (x.d !== (k || {}).d ? md(x.d) + " " : "") + x.s, 13, C.ink, "b"); l.addSpacer(8); txt(l, (x.k === "meet" ? "💼 " : x.k === "ktx" ? "🚄 " : "🚇 ") + x.t, 13, C.ink, "m"); l.addSpacer(); w.addSpacer(3); });
  }
  w.addSpacer();
}
/* ── 출장 없는 날: B안 '출장 기록'(서이사님 고름 12/13, '출장 없을 때 너무 휑해') — 지난 출장 크게 + 최근 6달 막대 + 다음 일정 한 줄.
   큰 위젯은 아래에 이번 주 7일 띠와 일정, 작은 위젯은 지난 출장만 ── */
const agoS = n => n <= 0 ? "오늘" : n === 1 ? "어제" : `${n}일 전`;
const lastS = l => `${l.fromL}${l.to !== l.from ? " ~ " + l.toL : " 당일"}`;
function weekStrip(p, I, width) {   // 7일 띠: 요일 · 날짜(오늘 파란 동그라미) · 일정 수만큼 점
  const cw = Math.floor(width / 7), r = hstack(p);
  I.days.forEach((x, i) => {
    const c = vstack(r); c.size = new Size(cw, 0); c.centerAlignContent();
    const a = hstack(c); a.size = new Size(cw, 13); a.addSpacer(); txt(a, x.w, 10, x.w === "일" ? new Color("#d9534f") : x.w === "토" ? C.big : C.sub, "s"); a.addSpacer();
    const b = hstack(c); b.size = new Size(cw, 24); b.addSpacer(); const o = b.addStack(); o.size = new Size(24, 24); o.cornerRadius = 12; o.centerAlignContent();
    if (i === 0) o.backgroundColor = C.big; o.addSpacer(); txt(o, x.n, 13, i === 0 ? Color.white() : C.ink, "b"); o.addSpacer(); b.addSpacer();
    const dd = hstack(c); dd.size = new Size(cw, 7); dd.addSpacer();
    for (let k = 0; k < Math.min(3, x.c); k++) { const t = dd.addStack(); t.size = new Size(5, 5); t.cornerRadius = 2.5; t.backgroundColor = DOT.meet; if (k < Math.min(3, x.c) - 1) dd.addSpacer(2); }
    dd.addSpacer();
  });
}
function evRow(p, x, d, wd, fs = 12.5) {
  const r = hstack(p); r.size = new Size(wd, fs + 7);
  const dt = r.addStack(); dt.size = new Size(7, 7); dt.cornerRadius = 3.5; dt.backgroundColor = DOT.meet; r.addSpacer(6);
  txt(r, (x.d === d.today ? "오늘 " : md(x.d) + " ") + x.s, fs, C.ink, "b", 0.7); r.addSpacer(6); txt(r, x.t, fs, C.ink, "m", 0.6); r.addSpacer();
}
function monthBars(p, I, width, H) {   // 최근 6달 출장 횟수 막대 (이번 달 파랑, 0번은 낮은 회색)
  const mx = Math.max(1, ...I.months.map(x => x.n)), cw = width / 6, c = new DrawContext(); c.size = new Size(width, H); c.opaque = false; c.respectScreenScale = true;
  const top = 12, base = H - 13;
  c.setFont(Font.semiboldSystemFont(10));
  I.months.forEach((x, i) => {
    const bw = Math.min(18, cw - 8), bx = i * cw + (cw - bw) / 2, bh = x.n ? Math.max(6, (base - top) * x.n / mx) : 3, q = new Path();
    q.addRoundedRect(new Rect(bx, base - bh, bw, bh), 4, 4); c.addPath(q); c.setFillColor(x.n ? (x.now ? C.big : new Color(DARK ? "#5b7da3" : "#a9c6e2")) : C.track); c.fillPath();
    if (x.n) { c.setTextColor(x.now ? C.big : C.sub); c.drawTextInRect(String(x.n), new Rect(i * cw, base - bh - 13, cw, 12)); }
    c.setTextColor(x.now ? C.ink : C.sub); c.drawTextInRect(x.m, new Rect(i * cw, base + 2, cw, 12));
  });
  const im = p.addImage(c.getImage()); im.imageSize = new Size(width, H);
}
function idle(w, d, fam) {
  const I = d.idle, CW = fam === "small" ? SMALL_W : MED_W, L = I.last, wk = I.week || [];
  if (fam === "small") {
    const h = hstack(w); txt(h, "지난 출장", 11, C.sub, "s"); h.addSpacer(); txt(h, d.when, 10, C.sub);
    w.addSpacer(4);
    if (L) { txt(w, L.city, 30, C.ink, "rb", 0.5); txt(w, `${agoS(L.ago)} · ${md(L.from)}${L.to !== L.from ? "~" + md(L.to) : ""}`, 12, C.sub, "s", 0.6); }
    else txt(w, "없음", 26, C.ink, "rb");
    w.addSpacer(); txt(w, `최근 6달 출장 ${I.n}번`, 12, C.big, "b");
    if (wk[0]) txt(w, `다음 ${wk[0].d === d.today ? "오늘" : md(wk[0].d)} ${wk[0].s} ${wk[0].t}`, 11, C.sub, "s", 0.6);
    return;
  }
  const hd = hstack(w); txt(hd, "지방 출장 · 다가오는 출장 없음", 12, C.sub, "s", 0.7); hd.addSpacer(); refreshBtn(hd, d.when);
  w.addSpacer(6);
  const r = hstack(w); r.topAlignContent(); const LW = Math.round(CW * 0.46), RW = CW - LW - 8;
  const a = vstack(r); a.size = new Size(LW, 0); txt(a, "지난 출장", 11, C.sub, "s");
  if (L) { txt(a, L.city, 28, C.ink, "rb", 0.5); txt(a, `${agoS(L.ago)} · ${lastS(L)}`, 11.5, C.sub, "s", 0.6); } else txt(a, "없음", 26, C.ink, "rb");
  r.addSpacer(8); const b = vstack(r); b.size = new Size(RW, 0); txt(b, `최근 6달 ${I.n}번`, 11, C.sub, "s"); monthBars(b, I, RW, 52);
  if (fam === "large") w.addSpacer(12); else w.addSpacer();
  if (wk[0]) { const p = hstack(w); pill(p, `다음 일정 · ${wk[0].d === d.today ? "오늘" : md(wk[0].d)} ${wk[0].s} ${wk[0].t}`); }
  else txt(w, "이번 주 캘린더에 회의가 없어요", 11, C.sub, "s");
  if (fam === "large") { w.addSpacer(12); weekStrip(w, I, CW); w.addSpacer(6); wk.slice(0, 5).forEach(x => evRow(w, x, d, CW, 13.5)); w.addSpacer(); }
}
function noTrain(w, d, sm) {
  const t = d.trip; w.addSpacer(6);
  if (!t) { txt(w, "다가오는 출장 없음", sm ? 15 : 18, C.ink, "b"); txt(w, "캘린더에 기차표를 넣으면 보여요", 11, C.sub); w.addSpacer(); return; }
  const dd = dday(d); if (dd) txt(w, `${dd.txt} ${dd.big}`, 12, C.big, "b");
  txt(w, `${t.city} 출장`, sm ? 22 : 26, C.ink, "rb", 0.6);
  txt(w, `${t.fromL} ~ ${t.toL}`, 12, C.sub, "s");
  w.addSpacer();
  const a = (d.after || [])[0]; if (a) txt(w, `다음 ${a.d !== d.today ? md(a.d) + " " : ""}${a.s} ${a.t}`, 12, C.ink, "s");
}
/* 잠금 화면도 같은 방식: 사각형 = 위 한 줄 · 큰 글씨 · 하루 0~24시 막대, 원형 = 하루 24시간 고리(30분 칸 48개) 가운데 큰 글씨, 한 줄 = 그대로.
   잠금 화면은 아이폰이 한 가지 색으로 칠하므로 흰색 + 투명도로만 구분 (일정 진하게 · 지난 건 흐리게 · 빈 시간 아주 옅게 · 지금 크게) */
const WH = a => new Color("#ffffff", a);
function lockBar(p, L, at, width) {
  const H = 12, X = m => m / 1440 * width, c = new DrawContext(); c.size = new Size(width, H); c.opaque = false; c.respectScreenScale = true;
  const rr = (x, y, w, h, r, col) => { const q = new Path(); q.addRoundedRect(new Rect(x, y, w, h), r, r); c.addPath(q); c.setFillColor(col); c.fillPath(); };
  rr(0, 3, width, 6, 3, WH(0.28));
  (L || []).forEach(x => { const a = X(toMin(x.s)), b = X(toMin(x.e)); rr(a, 3, Math.max(3, b - a), 6, 2, WH(x.done ? 0.5 : 1)); });
  rr(X(toMin(at)) - 1.5, 0, 3, 12, 1.5, WH(1));
  const im = p.addImage(c.getImage()); im.imageSize = new Size(width, H);
}
function lockRing(L, at) {
  const S = 72, c = new DrawContext(); c.size = new Size(S, S); c.opaque = false; c.respectScreenScale = true;
  const busy = m => (L || []).find(x => toMin(x.s) <= m && m < Math.max(toMin(x.e), toMin(x.s) + 30));
  for (let i = 0; i < 48; i++) { const m = i * 30, a = (m / 1440) * 2 * Math.PI - Math.PI / 2, r = 31, x = S / 2 + r * Math.cos(a), y = S / 2 + r * Math.sin(a);
    const now = toMin(at) >= m && toMin(at) < m + 30, it = busy(m), d = now ? 3.4 : it ? 2.6 : 1.6;
    const q = new Path(); q.addEllipse(new Rect(x - d, y - d, d * 2, d * 2)); c.addPath(q); c.setFillColor(WH(now ? 1 : it ? (it.done ? 0.5 : 1) : 0.3)); c.fillPath(); }
  return c.getImage();
}
function accessory(w, d, fam) {
  const k = d.train, f = d.focus, h = f ? hero(f, d) : null, L = d.list || [];
  const live = h && h.due && h.due > new Date();   // C안(12/8): 시각 + 아이폰이 스스로 줄이는 남은 시간
  if (fam === "accessoryInline") { txt(w, h ? (live ? `${h.sm} ${h.ride ? "도착" : "출발"}` : `${h.sm} · ${h.big}`) : k ? `🚄 ${k.s} ${k.from}→${k.to} ${k.car ? k.car + "호차 " + k.seat : ""}` : (d.trip ? `${d.trip.city} 출장 ${md(d.trip.from)}~` : "출장 없음"), 12, Color.white(), "s"); return; }
  if (fam === "accessoryCircular") {
    w.backgroundImage = lockRing(L, d.at);
    w.addSpacer();
    if (live) {   // 위 기호·시각, 가운데 남은 시간 타이머(16:35 — 원 안이라 짧은 모양)
      const top = hstack(w); top.addSpacer(); txt(top, `${h.sm.slice(0, 2)}${h.dueS}`, 10, Color.white(), "s", 0.6); top.addSpacer();
      const mid = hstack(w); mid.addSpacer(); const t = mid.addDate(h.due); t.font = Font[FONT.rb](14); t.textColor = Color.white(); t.lineLimit = 1; t.minimumScaleFactor = 0.45; t.applyTimerStyle(); t.centerAlignText(); mid.addSpacer();
      w.addSpacer(); return;
    }
    const top = hstack(w); top.addSpacer(); txt(top, h ? h.sm.slice(0, 2) : "🚄", 10, Color.white()); top.addSpacer();
    const mid = hstack(w); mid.addSpacer(); txt(mid, h ? h.big.replace(" 뒤", "").replace(/(\d+)시간\s*\d+분/, "$1시간") : k ? k.s : "–", 14, Color.white(), "rb", 0.45); mid.addSpacer();   // 원 안은 짧게(5시간 36분 → 5시간)
    w.addSpacer(); return;
  }
  /* 사각형 */
  const top = hstack(w);
  if (live) {   // 위 줄: 기호·역 · 오른쪽에 남은 시간(아이폰이 줄임) / 큰 글씨: 08:22 출발
    txt(top, h.sm.replace(/\s*\d{1,2}:\d{2}/, ""), 11, Color.white(), "s", 0.6); top.addSpacer(4);
    const t = top.addDate(h.due); t.font = Font[FONT.b](11); t.textColor = Color.white(); t.lineLimit = 1; t.minimumScaleFactor = 0.7; t.applyRelativeStyle(); t.rightAlignText();
    top.addSpacer(2); txt(top, h.ride ? "남음" : "뒤", 11, Color.white(), "b");
    const r = hstack(w); r.bottomAlignContent(); txt(r, h.dueS, 19, Color.white(), "rb", 0.5); r.addSpacer(3); txt(r, h.ride ? "도착" : "출발", 11, Color.white(), "b");
    txt(w, h.cap, 10.5, WH(0.85), "s", 0.55);
  } else { txt(top, h ? h.sm : k ? `🚄 ${k.from} ${k.s}` : "지방 출장", 11, Color.white(), "s", 0.6); top.addSpacer(4); txt(top, d.at, 10, WH(0.7), "r", 0.8); }
  if (h && live) {}
  else if (h) { txt(w, h.big, 19, Color.white(), "rb", 0.5); txt(w, h.cap, 10.5, WH(0.85), "s", 0.55); }
  else if (k) { txt(w, k.car ? `${k.car}호차 ${k.seat}` : k.line, 19, Color.white(), "rb", 0.5); txt(w, `${k.from} → ${k.to}${k.dir ? " · " + k.dir : ""}`, 10.5, WH(0.85), "s", 0.55); }
  else if (!d.trip && d.idle && d.idle.last) { const l = d.idle.last; txt(w, `지난 출장 ${l.city}`, 17, Color.white(), "b", 0.6); txt(w, `${agoS(l.ago)} · 최근 6달 ${d.idle.n}번`, 11, WH(0.85), "s", 0.6); }   // B안 잠금 화면
  else { txt(w, d.trip ? `${d.trip.city} 출장` : "출장 없음", 17, Color.white(), "b"); if (d.trip) txt(w, `${md(d.trip.from)} ~ ${md(d.trip.to)}`, 11, WH(0.85)); }
  w.addSpacer(2); if (L.length) lockBar(w, L, d.at, 144);
}

function setupHash(o) {
  if (!o || !o.srv || !o.tok) return "";
  try { return "#setup=" + Data.fromString(JSON.stringify({ url: o.srv, token: o.tok })).toBase64String().replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""); } catch (e) { return ""; }
}
/* 다음 새로 고침(분). 아이폰은 위젯마다 하루 갱신 횟수(대략 40~70번)를 정해 두고, 너무 자주 달라고 하면 그 뒤로 더 늦춤
   (서이사님: '위젯 갱신 주기가 너무 늦어' 12/8 — 예전엔 곧 탈 게 있으면 1분마다 달라고 해서 횟수를 일찍 다 썼음).
   → 일이 바뀌는 때(다음 일정 시작·지금 일정 끝)에 맞춰 달라고 하고, 곧 탈 게 있을 때만 5분, 밤(0~6시)은 60분 */
function nextRefresh(d) {
  const at = toMin(d.at), hr = Math.floor(at / 60), f = d.focus;
  if (hr < 6) return 60;
  if (f && f.min != null && f.min <= 30) return 5;                     // 곧 탈 지하철·기차·회의, 타는 중
  const next = (d.list || []).map(x => [toMin(x.s), toMin(x.e || x.s)]).flatMap(a => a).filter(m => m > at + 1).sort((a, b) => a - b)[0];
  const gap = next != null ? next - at - 30 : 30;                       // 다음 일이 바뀌기 30분 전에 한 번 (그때부터는 5분)
  return Math.max(5, Math.min(f ? 15 : 30, gap));
}
module.exports = async function (opts) {
  opts = opts || {};
  try { if ((args.queryParameters || {}).refresh) opts.fresh = true; } catch (e) {}   // 위젯의 ↻ 버튼(scriptable:///run/…?refresh=1)으로 실행됨
  const fam = config.widgetFamily || String(args.widgetParameter || opts.preview || "medium");
  const w = new ListWidget();
  w.url = APP_URL + "?via=widget" + setupHash(opts);   // 누르면 사파리로 열릴 수 있음 → 연결 정보를 같이 넘겨 '서버 연결' 화면이 안 나오게
  if (!fam.startsWith("accessory")) { bg(w, fam); w.setPadding(13, 14, 12, 14); } else w.setPadding(1, 2, 1, 2);   // 잠금 화면은 여백을 직접 정함(기본 여백이면 글이 눌림)
  const d = await getData(opts);
  if (!d) {
    txt(w, "지방 출장", 13, C.ink, "b"); txt(w, opts.srv ? "불러오지 못했어요" : "앱 설정에서 코드를 다시 복사해 주세요", 11, C.sub);
    w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  } else {
    if (fam.startsWith("accessory")) accessory(w, d, fam);
    else if (!d.trip && d.idle) idle(w, d, fam);   // 출장 없는 날
    else if (fam === "small") small(w, d); else if (fam === "large") medium(w, d, true); else medium(w, d, false);
    w.refreshAfterDate = new Date(Date.now() + nextRefresh(d) * 60 * 1000);
  }
  if (config.runsInWidget || config.runsInAccessoryWidget) Script.setWidget(w);
  else if (opts.fresh) { Script.setWidget(w); await w.presentMedium(); }   // ↻ 버튼으로 앱에서 실행: 서버 캐시를 건너뛴 새 자료로 미리보기, 위젯에도 넘김
  else if (fam === "small") await w.presentSmall(); else if (fam === "large") await w.presentLarge(); else await w.presentMedium();
  Script.complete();
};
