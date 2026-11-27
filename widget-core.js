// LOCALTRIP_WIDGET — 지방 출장 위젯 본체 (Scriptable 앱용)
// 로더가 실행될 때마다 이 파일을 새로 받아 씁니다. 여기만 고쳐서 올리면 모든 폰의 위젯이 바뀝니다.
// 모양: A안 '기차표' — 다음 기차 시각·구간·호차·좌석·방향. 기차가 없으면 출장 요약과 다음 일정.
// 크기: 작은·중간·큰 위젯, 잠금 화면(사각형·한 줄·원)

const APP_URL = "https://friese8807.github.io/local-trip/";

// 기차표 파란색은 밝은·어두운 화면 모두 같은 색 (앱의 기차표와 같게)
const C = { ink: Color.white(), sub: new Color("#ffffff", 0.78), pill: new Color("#ffffff", 0.2), warn: new Color("#ffd27a") };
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
  txt(b, s, 11, warn ? new Color("#4a3200") : C.ink, "s", 0.7); return b;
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
    const r = new Request(o.srv); r.method = "POST"; r.timeoutInterval = 20;
    r.headers = { "Content-Type": "text/plain;charset=utf-8" };
    r.body = JSON.stringify({ action: "widget", token: o.tok });
    const j = await r.loadJSON();
    if (j && j.ok) { d = j.data; fm.writeString(path, JSON.stringify(d)); }
  } catch (e) { d = null; }
  if (!d && fm.fileExists(path)) { try { d = JSON.parse(fm.readString(path)); stale = true; } catch (e) {} }
  if (d) { const n = new Date(); d.when = (stale ? "오프라인 " : "") + pad(n.getHours()) + ":" + pad(n.getMinutes()); }
  return d;
}

function bg(w) {
  const g = new LinearGradient(); g.colors = [new Color("#3f86c9"), new Color("#2c5f93")]; g.locations = [0, 1];
  g.startPoint = new Point(0, 0); g.endPoint = new Point(1, 1); w.backgroundGradient = g;
}
const nextLine = d => { const a = (d.after || [])[0]; return a ? `다음: ${a.d !== (d.train || {}).d ? md(a.d) + " " : ""}${a.s} ${a.k === "meet" ? "회의" : a.t}` : ""; };

function small(w, d) {
  const k = d.train;
  if (!k) return noTrain(w, d, true);
  const h = hstack(w); txt(h, "🚄 " + k.line, 11, C.sub, "s"); h.addSpacer(4); txt(h, md(k.d), 11, C.sub, "s");
  w.addSpacer(6);
  txt(w, k.s, 32, C.ink, "rb", 0.5);
  txt(w, `${k.from} → ${k.to}`, 13, C.ink, "b");
  w.addSpacer();
  const p = hstack(w); if (k.car) { pill(p, `${k.car}호차 ${k.seat}${plug(k)}`); p.addSpacer(4); } if (k.dir) pill(p, (k.dir === "역방향" ? "⇠ " : "⇢ ") + k.dir, k.dir === "역방향");
}
function medium(w, d, big) {
  const k = d.train, t = d.trip;
  const h = hstack(w); txt(h, `지방 출장 · ${t ? t.city : ""}${k ? " · " + k.dl : ""}`, 11, C.sub, "s"); h.addSpacer(); txt(h, d.when + " 갱신", 10, C.sub);
  if (!k) return noTrain(w, d, false);
  w.addSpacer(6);
  const r = hstack(w);
  const a = vstack(r); txt(a, k.s, 32, C.ink, "rb", 0.5); txt(a, k.from, 13, C.ink, "b");
  r.addSpacer();
  const m = vstack(r); m.centerAlignContent(); txt(m, dur(toMin(k.e) - toMin(k.s)), 11, C.sub, "m"); txt(m, "────→", 11, C.sub);
  r.addSpacer();
  const b = vstack(r); txt(b, k.e, 32, C.ink, "rb", 0.5); const bt = txt(b, k.to, 13, C.ink, "b"); bt.rightAlignText();
  w.addSpacer(8);
  const p = hstack(w); pill(p, k.line); p.addSpacer(4);
  if (k.car) { pill(p, `${k.car}호차 ${k.seat}${plug(k)}`); p.addSpacer(4); }
  if (k.dir) { pill(p, (k.dir === "역방향" ? "⇠ " : "⇢ ") + k.dir, k.dir === "역방향"); p.addSpacer(4); }
  if (!big && nextLine(d)) pill(p, nextLine(d));
  if (big) {
    w.addSpacer(12);
    txt(w, "그다음 일정", 11, C.sub, "s"); w.addSpacer(4);
    (d.after || []).slice(0, 4).forEach(x => { const l = hstack(w); txt(l, (x.d !== k.d ? md(x.d) + " " : "") + x.s, 13, C.ink, "b"); l.addSpacer(8); txt(l, (x.k === "meet" ? "💼 " : x.k === "ktx" ? "🚄 " : "🚇 ") + x.t, 13, C.ink, "m"); l.addSpacer(); w.addSpacer(3); });
  }
  w.addSpacer();
}
function noTrain(w, d, sm) {
  const t = d.trip; w.addSpacer(6);
  if (!t) { txt(w, "다가오는 출장 없음", sm ? 15 : 18, C.ink, "b"); txt(w, "캘린더에 기차표를 넣으면 보여요", 11, C.sub); w.addSpacer(); return; }
  txt(w, `${t.city} 출장`, sm ? 22 : 26, C.ink, "rb", 0.6);
  txt(w, `${t.fromL} ~ ${t.toL}`, 12, C.sub, "s");
  w.addSpacer();
  const a = (d.after || [])[0]; if (a) txt(w, `다음 ${a.d !== d.today ? md(a.d) + " " : ""}${a.s} ${a.t}`, 12, C.ink, "s");
}
function accessory(w, d, fam) {
  const k = d.train;
  if (fam === "accessoryInline") { txt(w, k ? `🚄 ${k.s} ${k.from}→${k.to} ${k.car ? k.car + "호차 " + k.seat : ""}` : (d.trip ? `${d.trip.city} 출장 ${md(d.trip.from)}~` : "출장 없음"), 12, Color.white(), "s"); return; }
  if (fam === "accessoryCircular") { const s = vstack(w); s.centerAlignContent(); txt(s, "🚄", 11, Color.white()); txt(s, k ? k.s : "–", 13, Color.white(), "b", 0.5); return; }
  if (!k) { txt(w, d.trip ? `${d.trip.city} 출장` : "출장 없음", 13, Color.white(), "b"); if (d.trip) txt(w, `${md(d.trip.from)} ~ ${md(d.trip.to)}`, 12, Color.white()); return; }
  txt(w, `🚄 ${k.s} ${k.from}→${k.to}`, 12, Color.white(), "s");
  txt(w, k.car ? `${k.car}호차 ${k.seat}` : k.line, 18, Color.white(), "rb", 0.5);
  if (k.dir) txt(w, k.dir, 10, Color.white());
}

module.exports = async function (opts) {
  opts = opts || {};
  const fam = config.widgetFamily || String(args.widgetParameter || opts.preview || "medium");
  const w = new ListWidget();
  w.url = APP_URL + "?via=widget";
  if (!fam.startsWith("accessory")) { bg(w); w.setPadding(13, 14, 12, 14); }
  const d = await getData(opts);
  if (!d) {
    txt(w, "지방 출장", 13, C.ink, "b"); txt(w, opts.srv ? "불러오지 못했어요" : "앱 설정에서 코드를 다시 복사해 주세요", 11, C.sub);
    w.refreshAfterDate = new Date(Date.now() + 10 * 60 * 1000);
  } else {
    if (fam.startsWith("accessory")) accessory(w, d, fam);
    else if (fam === "small") small(w, d); else if (fam === "large") medium(w, d, true); else medium(w, d, false);
    // 기차 출발 2시간 안이면 5분, 아니면 15분 뒤 새로 (실제 시각은 아이폰이 정함)
    const soon = d.train && d.train.d === d.today && toMin(d.train.s) - toMin(d.at) < 120;
    w.refreshAfterDate = new Date(Date.now() + (soon ? 5 : 15) * 60 * 1000);
  }
  if (config.runsInWidget || config.runsInAccessoryWidget) Script.setWidget(w);
  else if (fam === "small") await w.presentSmall(); else if (fam === "large") await w.presentLarge(); else await w.presentMedium();
  Script.complete();
};
