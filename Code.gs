/**
 * 지방 출장 원스톱 — 서버 (Google Apps Script, 서의성 구글 계정)
 * 구글 캘린더에서 출장을 찾아 앱이 쓰기 좋은 모양으로 돌려준다.
 *  · '업무할일' 캘린더의 기차표 일정 "KTX-산천 313 (동탄 → 부산) @ 3호차 3C" 로 출장(가는 날~오는 날)을 잡는다
 *  · 같은 캘린더의 "[지하철] 기흥(7:30경 2-1) → 구성(7:43 2-2, 7-2) → 동탄(7:50)" 을 지하철 구간으로 나눈다
 *  · 다른 업무 캘린더에서 출장지 이름이 들어간 회의를 가져온다
 *  · '해양사업본부(휴가&출장)' 캘린더에서 같은 곳 가는 사람·휴가자를 찾는다
 * 처음 한 번: 편집기에서 setup 실행 → 권한 허용 → 실행 기록에 나온 '연결 링크'를 휴대폰에서 연다.
 * 요청(POST, text/plain JSON): { action: 'load' | 'calendar' | 'ping', token, ... } → { ok, data } / { ok:false, code, message }
 */

// 서버 배포 다시 돌리기 (비밀값 넣은 뒤 첫 실행)
var TZ = 'Asia/Seoul';
var APP_URL = 'https://friese8807.github.io/local-trip/';
/* 설정 — 바꾸려면 스크립트 속성에 같은 이름으로 넣는다 */
var DEF = {
  TRAIN_CAL: '업무할일',
  ABS_CAL: '해양사업본부(휴가&출장)',
  ME: '서의성',
  SKIP_CALS: '개인할일,캠핑관련,가족할일,캠핑 & 골프',
  OWN_CALS: '업무할일,서의성',                          // 출장 날의 시간 일정은 모두 가져옴
  ATTEND_CALS: '해양사업본부(SI팀),해양사업본부(공통)',   // 참석자(설명·제목)에 ME 가 있으면 가져옴
  ALARM_MIN: '30',
};
/* 수도권 쪽 역 — 여기서 떠나면 '가는 기차', 여기로 오면 '오는 기차' */
var HOME_ST = ['동탄', '수서', '광명', '서울', '용산', '평택지제', '행신', '영등포', '수원', '청량리', '상봉'];
/* 도착역 → 도시 (도시 이름으로 회의·동행자를 찾는다) */
var CITY = {
  '부산': ['부산', '부산광역시'], '오송': ['세종', '세종특별자치시'], '세종': ['세종', '세종특별자치시'], '대전': ['대전', '대전광역시'],
  '울산': ['울산', '울산광역시'], '포항': ['포항', '경상북도 포항시'], '창원중앙': ['창원', '경상남도 창원시'], '창원': ['창원', '경상남도 창원시'],
  '마산': ['창원', '경상남도 창원시'], '광주송정': ['광주', '광주광역시'], '목포': ['목포', '전라남도 목포시'], '여수엑스포': ['여수', '전라남도 여수시'],
  '익산': ['군산', '전북특별자치도 군산시'], '강릉': ['강릉', '강원특별자치도 강릉시'], '동대구': ['대구', '대구광역시'], '신경주': ['경주', '경상북도 경주시'],
  '김천구미': ['김천', '경상북도 김천시'], '진주': ['진주', '경상남도 진주시'], '순천': ['순천', '전라남도 순천시'], '정읍': ['정읍', '전북특별자치도 정읍시'],
  '전주': ['전주', '전북특별자치도 전주시'], '천안아산': ['천안', '충청남도 천안시'], '서대전': ['대전', '대전광역시'], '구포': ['부산', '부산광역시'],
};
/* 도시 → 회의·출장 글에서 같이 찾을 이름 (예: 세종이면 정부세종청사) */
var CITY_WORDS = { '부산': ['부산', '영도'], '세종': ['세종'], '대전': ['대전'], '군산': ['군산', '새만금'], '목포': ['목포'], '여수': ['여수'] };

function cfg_(k) { var v = PropertiesService.getScriptProperties().getProperty(k); return v === null || v === '' ? DEF[k] : v; }

/* ───────── 요청 ───────── */

function doPost(e) {
  var req = {};
  try { req = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (x) {}
  return out_(handle_(req));
}
/* 주소창으로 열면 앱으로 보낸다. JSONP(callback)도 받는다 */
function doGet(e) {
  var p = (e && e.parameter) || {};
  if (!p.action) return HtmlService.createHtmlOutput('<meta http-equiv="refresh" content="0;url=' + APP_URL + '">');
  var res = handle_(p);
  if (p.callback && /^[A-Za-z_$][\w$]{0,40}$/.test(p.callback))
    return ContentService.createTextOutput(p.callback + '(' + JSON.stringify(res) + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return out_(res);
}
function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function handle_(req) {
  try {
    var tok = PropertiesService.getScriptProperties().getProperty('APP_TOKEN');
    if (req.action === 'ping') return { ok: true, data: { ready: !!tok } };
    if (!tok) return { ok: false, code: 'setup', message: '서버 준비가 아직 안 됐어요. 편집기에서 setup 을 한 번 실행해 주세요.' };
    if (String(req.token || '') !== tok) return { ok: false, code: 'auth', message: '연결 암호가 맞지 않아요. 설정에서 다시 연결해 주세요.' };
    var pr = pushRoute_(req, 'me', ''); if (pr) return { ok: true, data: pr };
    if (req.action === 'load') return { ok: true, data: load_() };
    if (req.action === 'widget') return { ok: true, data: widget_() };
    if (req.action === 'arrival') return { ok: true, data: arrival_(String(req.station || ''), String(req.toward || '')) };
    if (req.action === 'calendar') return { ok: true, data: addEvents_(req.events || []) };
    return { ok: false, code: 'bad', message: '모르는 요청이에요' };
  } catch (err) {
    var em = String(err && err.message || err);
    // 새 기능(기차 알림)이 쓰는 권한을 아직 허용하지 않았을 때 — 무엇을 하면 되는지 알려 준다
    if (/permission|authoriz|권한|허가/i.test(em)) return { ok: false, code: 'auth-scope', message: '기차 알림에 필요한 권한이 아직 없어요. 스크립트 편집기에서 setup 을 한 번 실행하고 \'허용\'을 눌러 주세요.' };
    return { ok: false, code: 'error', message: '서버에서 처리하지 못했어요: ' + em };
  }
}

/* ───────── 처음 한 번 ───────── */

function setup() {
  var props = PropertiesService.getScriptProperties();
  var tok = props.getProperty('APP_TOKEN');
  if (!tok) { tok = Utilities.getUuid().replace(/-/g, '').slice(0, 20); props.setProperty('APP_TOKEN', tok); }
  // 캘린더 읽기·쓰기 권한 확인 (처음 실행 때 허용 창이 뜬다)
  var names = CalendarApp.getAllCalendars().map(function (c) { return c.getName(); });
  var url = ScriptApp.getService().getUrl() || '(배포 → 배포 관리의 웹 앱 주소, /exec 로 끝나는 것)';
  var link = APP_URL + '#setup=' + Utilities.base64EncodeWebSafe(JSON.stringify({ url: url, token: tok }));
  Logger.log('서버 주소: ' + url);
  Logger.log('연결 암호: ' + tok);
  Logger.log('휴대폰에서 이 링크를 열면 바로 연결돼요: ' + link);
  Logger.log('찾은 캘린더 ' + names.length + '개 · 기차표 캘린더 "' + cfg_('TRAIN_CAL') + '" ' + (names.indexOf(cfg_('TRAIN_CAL')) >= 0 ? '있음' : '없음 ✗')
    + ' · 휴가&출장 캘린더 "' + cfg_('ABS_CAL') + '" ' + (names.indexOf(cfg_('ABS_CAL')) >= 0 ? '있음' : '없음 ✗'));
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'trainAlerts') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('trainAlerts').timeBased().everyMinutes(1).create();
  UrlFetchApp.fetch('https://web.push.apple.com/', { muteHttpExceptions: true });   // 푸시 보내기(외부 연결) 권한 확인
  Logger.log('기차 알림: 1분마다 확인해서 출발 5분 전·도착 5분 전에 휴대폰으로 알려요 (앱 설정에서 이 휴대폰으로 받기를 켜 주세요)');
  var d = load_();
  Logger.log('다가오는 출장: ' + (d.trip ? d.trip.dest.city + ' ' + d.trip.from + '~' + d.trip.to : '없음') + ' · 지난 출장 ' + d.history.length + '번');
}

/* ───────── 출장 찾기 ───────── */

function load_() {
  var today = ymd_(new Date());
  var from = addDays_(today, -200), to = addDays_(today, 70);
  var ev = events_(from, to);
  var trips = findTrips_(ev, today);
  var next = trips.filter(function (t) { return t.to >= today; })[0] || null;
  var past = trips.filter(function (t) { return t.to < today; }).reverse();
  var history = (next ? [next] : []).concat(past).slice(0, 60).map(function (t) {
    var meets = [], trains = [];
    Object.keys(t.days).forEach(function (d) { t.days[d].forEach(function (x) { if (x.k === 'meet') meets.push(x); if (x.m === 'ktx') trains.push(x.no || x.line); }); });
    return { id: t.id, city: t.dest.city, from: t.from, to: t.to, soon: t === next,
      place: uniq_(meets.map(function (m) { return shortPlace_(m.place); })).join(' · ') || t.dest.station + '역',
      title: uniq_(meets.map(function (m) { return m.title.replace(/^\[[^\]]+\]\s*/, ''); })).join(' · ') || t.dest.city + ' 출장',
      mates: t.mates.same.length, train: (trains[0] && /^\d+$/.test(trains[0]) ? 'KTX ' : '') + uniq_(trains).join(' / ') };
  });
  var months = [];
  for (var i = 4; i >= -1; i--) {   // 지난 넉 달 + 이번 달 + 다음 달
    var m = monthShift_(today.slice(0, 7), -i);
    months.push({ ym: m, m: (+m.slice(5)) + '월', n: trips.filter(function (t) { return t.from.slice(0, 7) === m; }).length });
  }
  return { today: today, trip: next, trips: trips.slice(-40), history: history, monthly: months, at: new Date().toISOString() };
}

/** 아이폰 위젯(Scriptable)용 짧은 자료 (3안 '지금 할 일'). 1분 동안은 캐시
 *  focus: 지금 할 일 하나 — 곧 탈 지하철(실시간 위치 live) · 곧 탈 기차 · 타고 있는 기차 · 다음 회의
 *  train: 다음 기차 한 장, list: 오늘 일정, after: 기차 다음 일정 (예전 위젯용) */
function widget_() {
  var now = new Date(), c = CacheService.getScriptCache(), k = 'wg2:' + Utilities.formatDate(now, TZ, 'yyyyMMddHHmm');
  var hit = c.get(k); if (hit) return JSON.parse(hit);
  var today = ymd_(now), hm = hm_(now), at = toMin_(hm), out = { at: hm, today: today, day: mdw_(today) };
  var trips = findTrips_(events_(addDays_(today, -10), addDays_(today, 70)), today);
  var t = trips.filter(function (x) { return x.to >= today; })[0];
  if (t) {
    out.trip = { city: t.dest.city, from: t.from, to: t.to, fromL: mdw_(t.from), toL: mdw_(t.to), now: t.from <= today };
    var all = [];
    Object.keys(t.days).sort().forEach(function (d) { t.days[d].forEach(function (x) { all.push({ d: d, x: x }); }); });
    var up = all.filter(function (o) { return o.d > today || (o.d === today && o.x.e >= hm); });
    var tr = up.filter(function (o) { return o.x.m === 'ktx'; })[0];
    var lab = function (o) { var x = o.x; return { d: o.d, dl: mdw_(o.d), s: x.s, e: x.e, k: x.k === 'meet' ? 'meet' : x.m, t: x.k === 'meet' ? x.title.replace(/^\[[^\]]+\]\s*/, '') : x.from + ' → ' + x.to }; };
    if (tr) {
      var x = tr.x;
      out.train = { d: tr.d, dl: mdw_(tr.d), line: x.line, s: x.s, e: x.e, from: x.from, to: x.to, car: x.car || '', seat: x.seat || '', dir: dirOf_(x) };
      out.after = up.filter(function (o) { return o.d > tr.d || (o.d === tr.d && o.x.s > tr.x.s); }).slice(0, 4).map(lab);
    } else out.after = up.slice(0, 4).map(lab);
    var day = (t.days[today] || []).filter(function (x) { return x.k === 'move' || x.k === 'meet'; });
    out.list = day.map(function (x) {
      var mv = x.k === 'move', tg = (x.tags || []).join(' ').replace(/빠른(환승|하차)\s*/, '');
      return { s: x.s, e: x.e, k: mv ? x.m : 'meet', done: x.e < hm,
        t: mv ? (x.m === 'ktx' ? x.line + ' ' : '') + x.from + ' → ' + x.to : x.title.replace(/^\[[^\]]+\]\s*/, ''),
        sub: mv ? (x.m === 'ktx' ? (x.car ? x.car + '호차 ' + x.seat : '') : String(x.line || '').replace(/선$/, '') + (tg ? ' · ' + tg : '')) : (x.place || '') };
    });
    out.focus = focus_(day, hm, at);
  }
  c.put(k, JSON.stringify(out), 60);
  return out;
}
function dirOf_(x) { var tg = (x.tags || []).join(' '); return /역방향/.test(tg) ? '역방향' : (/순방향/.test(tg) || /산천/.test(x.line)) ? '순방향' : ''; }
function toMin_(t) { var p = String(t).split(':'); return +p[0] * 60 + +p[1]; }
/** 위젯 맨 위 '지금 할 일': 타고 있는 기차 → 1시간 안에 탈 지하철(실시간 위치) → 다음 기차 → 다음 회의 */
function focus_(day, hm, at) {
  var ride = day.filter(function (x) { return x.m === 'ktx' && x.s <= hm && hm < x.e; })[0];
  if (ride) return { k: 'ride', s: ride.s, e: ride.e, from: ride.from, to: ride.to, line: ride.line, min: toMin_(ride.e) - at };
  var nx = day.filter(function (x) { return x.s >= hm; })[0];
  if (!nx) return null;
  var min = toMin_(nx.s) - at;
  if (nx.k === 'move' && (nx.m === 'sub' || nx.m === 'gtx') && min <= 60) {
    var f = { k: 'sub', s: nx.s, st: nx.from, to: nx.to, line: nx.line, tag: (nx.tags || []).join(' ').replace(/빠른(환승|하차)\s*/, ''), min: min };
    var a = arrival_(nx.from, nx.to);
    if (a && a.list) {
      f.live = a.list.filter(function (x) { return x.toward && x.cd !== 2 && isFinite(x.away) && x.away <= 8; }).slice(0, 3)
        .map(function (x) { return { away: Math.max(0, x.away - (x.cd === 3 || x.cd === 0 ? 0.5 : 0)), sec: x.sec, at: x.at, exp: x.exp }; });
      f.liveAt = a.at ? a.at.slice(0, 5) : '';
    } else if (a && a.nokey) f.nokey = true;
    return f;
  }
  if (nx.k === 'move' && nx.m === 'ktx') return { k: 'ktx', s: nx.s, e: nx.e, from: nx.from, to: nx.to, line: nx.line, car: nx.car || '', seat: nx.seat || '', dir: dirOf_(nx), min: min };
  if (nx.k === 'meet') return { k: 'meet', s: nx.s, title: nx.title.replace(/^\[[^\]]+\]\s*/, ''), place: nx.place || '', min: min };
  return { k: 'move', s: nx.s, from: nx.from, to: nx.to, line: nx.line, min: min };
}

/** 캘린더 전부에서 한 번에 받아 날짜별로 둔다 (캘린더를 날마다 다시 부르지 않게) */
function events_(from, to) {
  var skip = cfg_('SKIP_CALS').split(',').map(function (s) { return s.trim(); });
  var s = new Date(from + 'T00:00:00+09:00'), e = new Date(addDays_(to, 1) + 'T00:00:00+09:00');
  var out = [];
  CalendarApp.getAllCalendars().forEach(function (c) {
    var name = c.getName();
    if (skip.indexOf(name) >= 0) return;
    c.getEvents(s, e).forEach(function (x) {
      out.push({ cal: name, title: String(x.getTitle() || ''), allDay: x.isAllDayEvent(), start: x.getStartTime(), end: x.getEndTime(),
        date: ymd_(x.getStartTime()), loc: String(x.getLocation() || ''), desc: String(x.getDescription() || ''), ev: x });
    });
  });
  out.sort(function (a, b) { return a.start - b.start; });
  return out;
}

var TRAIN_RE = /^((?:KTX|SRT|ITX|무궁화|새마을)[^(→]*?)\s*\(\s*([^→)]+?)\s*→\s*([^)]+?)\s*\)\s*(?:@\s*(.*))?$/;
var TRAIN_RE2 = /^((?:KTX|SRT|ITX|무궁화|새마을)(?:-[^\s]+)?\s*\d{1,5})\s+([^\s→]+)\s*→\s*([^\s@(]+)\s*(?:@\s*(.*))?$/;

function parseTrain_(x) {
  var m = x.title.match(TRAIN_RE) || x.title.match(TRAIN_RE2); if (!m) return null;
  var seat = (m[4] || '').trim();
  // 제목에 좌석이 없으면 설명 "KTX 018, 5호차 (일반실) 10B (순방향)" 에서
  if (!seat && x.desc) { var dm = String(x.desc).match(/(\d+)\s*호차\s*(?:\([^)]*\))?\s*([0-9]+[A-D])\s*(\((?:순|역)방향\))?/); if (dm) seat = dm[1] + '호차 ' + dm[2] + (dm[3] ? ' ' + dm[3] : ''); }
  else if (x.desc && !/방향/.test(seat)) { var dd = String(x.desc).match(/\((순|역)방향\)/); if (dd) seat += ' (' + dd[1] + '방향)'; }
  var car = (seat.match(/(\d+)\s*호차/) || [])[1] || '', st = seat.replace(/.*호차\s*/, '').replace(/\s*\(.*$/, '').trim();
  var extra = (seat.match(/\(([^)]*)\)/) || [])[1] || '';
  return { k: 'move', m: 'ktx', s: hm_(x.start), e: hm_(x.end), from: m[2].trim(), to: m[3].trim(), line: m[1].trim(),
    no: (m[1].match(/(\d{2,5})\s*$/) || [])[1] || '', car: car, seat: car ? st.split(/\s+/)[0] : '',
    tags: [seat.replace(/\s*\(.*$/, '').trim(), extra.replace(/일반실|특실/, '').trim()].filter(String) };
}

/** "[지하철] 기흥(7:30경 2-1) → 구성(7:43 2-2, 7-2) → 동탄(7:50)" → 구간 2개 */
function parseSubway_(x) {
  if (!/^\[(지하철|전철|GTX|버스)\]/.test(x.title)) return [];
  var segs = [], re = /([^\s()→\]]+)\s*\(([^)]*)\)/g, m;
  var body = x.title.replace(/^\[[^\]]+\]\s*/, '');
  while ((m = re.exec(body))) {
    var info = m[2], t = (info.match(/(\d{1,2}):(\d{2})/) || []);
    segs.push({ st: m[1], t: t[0] ? ('0' + t[1]).slice(-2) + ':' + t[2] : '', approx: /경|쯤|약/.test(info),
      tag: info.replace(/\d{1,2}:\d{2}\s*(경|쯤)?/, '').trim() });
  }
  var out = [];
  for (var i = 0; i + 1 < segs.length; i++) {
    var a = segs[i], b = segs[i + 1];
    var gtx = /동탄|구성|수서|성남|용인|삼성|서울역|연신내|킨텍스|대곡|운정/.test(a.st) && /동탄|구성|수서|성남|용인|삼성|서울역|연신내|킨텍스|대곡|운정/.test(b.st) && !(a.st === '기흥' || b.st === '기흥');
    // 일정 제목에는 역마다 '타는 시각'만 있다 → 중간 구간의 도착은 다음 역 출발 시각으로 두고 endApprox 표시(앱이 환승 여유를 계산하지 않게)
    var last = i + 2 === segs.length;
    out.push({ k: 'move', m: gtx ? 'gtx' : 'sub', s: a.t || hm_(x.start), e: last ? (b.t || hm_(x.end)) : b.t, endApprox: !last, from: a.st, to: b.st,
      line: gtx ? 'GTX-A' : a.st === '기흥' || b.st === '기흥' ? '수인분당선' : '지하철', approx: a.approx,
      tags: a.tag ? [(i === 0 ? '빠른환승 ' : '빠른하차 ') + a.tag] : [] });
  }
  return out;
}

function findTrips_(ev, today) {
  var trainCal = cfg_('TRAIN_CAL');
  var trains = ev.filter(function (x) { return x.cal === trainCal && !x.allDay; }).map(function (x) { var t = parseTrain_(x); if (t) t.date = x.date; return t; }).filter(Boolean);
  var isHome = function (s) { return HOME_ST.some(function (h) { return s.indexOf(h) === 0; }); };
  var trips = [], used = {};
  trains.forEach(function (t, i) {
    if (used[i] || !isHome(t.from) || isHome(t.to)) return;
    // 같은 곳에서 7일 안에 돌아오는 기차
    var back = -1;
    for (var j = i + 1; j < trains.length; j++) {
      var r = trains[j]; if (addDays_(t.date, 7) < r.date) break;
      if (!isHome(r.from) && isHome(r.to)) { back = j; break; }
    }
    used[i] = 1; if (back >= 0) used[back] = 1;
    var to = back >= 0 ? trains[back].date : t.date;
    var cityInfo = CITY[t.to] || [t.to, ''];
    trips.push({ id: 't' + t.date.replace(/-/g, ''), from: t.date, to: to, dest: { city: cityInfo[0], region: cityInfo[1], station: t.to } });
  });
  // 휴가&출장 캘린더의 내 출장 기간, 업무할일의 '[출장] 도시' 종일 일정 → 기차 출장의 기간을 늘리거나, 기차가 없으면 출장을 새로 만든다
  periods_(ev, trainCal).forEach(function (p) {
    var hit = trips.filter(function (tr) { return tr.from <= p.to && tr.to >= p.from; })[0];
    if (hit) { if (p.from < hit.from) hit.from = p.from; if (p.to > hit.to) hit.to = p.to; if (!hit.place && p.place) hit.place = p.place; return; }
    var c = cityOf_(p.place); if (!c) return;
    trips.push({ id: 't' + p.from.replace(/-/g, ''), from: p.from, to: p.to, place: p.place, dest: { city: c[0], region: c[1], station: c[2] } });
  });
  trips.sort(function (a, b) { return a.from < b.from ? -1 : 1; });
  trips.forEach(function (tr) { fillTrip_(tr, ev, trainCal); });
  return trips;
}

/* 기관·글 → [도시, 지역, 역] (휴가&출장 글에는 '해양수산부(별관)'처럼 도시가 없을 때가 많다) */
var ORG_CITY = [[/해양수산부|해수부|국립해양조사원|해양조사원|해양과학기술원|KIOST|해양환경공단|부산/, '부산'], [/세종|행정안전부|행안부|국토교통부|국토부/, '세종'],
  [/대전/, '대전'], [/목포/, '목포'], [/여수/, '여수'], [/군산|새만금/, '군산'], [/울산/, '울산'], [/포항/, '포항'], [/광주/, '광주'], [/강릉/, '강릉'], [/창원|마산/, '창원'], [/대구/, '대구']];
var CITY_ST = { 부산: '부산', 세종: '오송', 대전: '대전', 목포: '목포', 여수: '여수엑스포', 군산: '익산', 울산: '울산', 포항: '포항', 광주: '광주송정', 강릉: '강릉', 창원: '창원중앙', 대구: '동대구' };
function cityOf_(txt) {
  for (var i = 0; i < ORG_CITY.length; i++) if (ORG_CITY[i][0].test(txt || '')) { var c = ORG_CITY[i][1], st = CITY_ST[c]; return [c, (CITY[st] || [c, ''])[1], st]; }
  return null;
}
/** 내 출장 기간들: 휴가&출장 설명의 "…/(이사) 서의성 : 해양수산부(별관)(11/27~11/29)_목적" 과 업무할일의 "[출장] 부산" 종일 일정 */
function periods_(ev, trainCal) {
  var me = cfg_('ME'), absCal = cfg_('ABS_CAL'), out = [], seen = {};
  ev.forEach(function (x) {
    if (x.cal === absCal) {
      String(x.desc).split(/\n/).forEach(function (line) {
        var m = line.match(/^\s*[^/]+\/\([^)]+\)\s*(\S+)\s*:\s*(.*)$/); if (!m || m[1] !== me) return;
        var rest = m[2], pd = rest.match(/\((\d{1,2})\/(\d{1,2})~(\d{1,2})\/(\d{1,2})\)/); if (!pd || /휴가|연차|반차/.test(rest)) return;
        var y = +x.date.slice(0, 4), f = y + '-' + ('0' + pd[1]).slice(-2) + '-' + ('0' + pd[2]).slice(-2), t = (+pd[3] < +pd[1] ? y + 1 : y) + '-' + ('0' + pd[3]).slice(-2) + '-' + ('0' + pd[4]).slice(-2);
        if (+pd[1] === 12 && +x.date.slice(5, 7) === 1) f = (y - 1) + f.slice(4);
        var place = rest.split('_')[0].replace(/\(\d{1,2}\/\d{1,2}~\d{1,2}\/\d{1,2}\)/, '').trim(), k = f + t + place;
        if (!seen[k]) { seen[k] = 1; out.push({ from: f, to: t, place: place }); }
      });
    }
    if (x.cal === trainCal && x.allDay) {
      var mm = x.title.match(/^\[출장\]\s*(.+)$/); if (!mm) return;
      var end = ymd_(new Date(x.end.getTime() - 864e5));   // 종일 일정 끝은 다음 날 0시
      out.push({ from: x.date, to: end < x.date ? x.date : end, place: mm[1].trim() });
    }
  });
  return out;
}

function cityHit_(tr, s) {
  var w = (CITY_WORDS[tr.dest.city] || [tr.dest.city]).concat([tr.dest.station]);
  return w.some(function (k) { return k && s.indexOf(k) >= 0; });
}
function shortPlace_(p) { return String(p || '').split(/,|\s{2,}/)[0].replace(/\s*\d+층.*$/, '').trim(); }

function fillTrip_(tr, ev, trainCal) {
  var absCal = cfg_('ABS_CAL'), me = cfg_('ME');
  var own = cfg_('OWN_CALS').split(','), attend = cfg_('ATTEND_CALS').split(',');
  tr.days = {}; tr.cal = []; tr.origin = '';
  for (var d = tr.from; d <= tr.to; d = addDays_(d, 1)) tr.days[d] = [];
  var same = {}, off = {};
  ev.forEach(function (x) {
    if (x.date < tr.from || x.date > tr.to) return;
    if (x.cal === trainCal && !x.allDay) {
      var t = parseTrain_(x), subs = t ? [] : parseSubway_(x);
      if (t) { tr.days[x.date].push(t); tr.cal.push({ title: x.title, when: mdw_(x.date) + ' ' + t.s, has: true }); }
      if (subs.length) { subs.forEach(function (s) { tr.days[x.date].push(s); }); tr.cal.push({ title: x.title, when: mdw_(x.date) + ' ' + subs[0].s, has: true });
        if (!tr.origin && x.date === tr.from) tr.origin = subs[0].from; }
      return;
    }
    if (x.cal === absCal) { absPeople_(x, tr, me, same, off); return; }
    if (x.allDay) return;
    if (/^\[(지하철|전철|GTX|버스)\]|^(KTX|SRT)/.test(x.title)) return;
    // 내 캘린더(업무할일·서의성)는 출장 날 일정 모두, 본부 캘린더(해양SI·공통)는 참석자에 내 이름이 있으면, 그 밖은 출장지 이름이 있으면
    var mine = own.indexOf(x.cal) >= 0, invited = attend.indexOf(x.cal) >= 0 && (x.desc + ' ' + x.title).indexOf(me) >= 0;
    if (!mine && !invited && !cityHit_(tr, x.title + ' ' + x.loc)) return;
    var at = x.title.split(/\s+@\s+/);
    tr.days[x.date].push({ k: 'meet', s: hm_(x.start), e: hm_(x.end), title: at[0].trim(), place: shortPlace_(x.loc) || (at[1] || '').trim() || tr.dest.city, att: attendees_(x) });
  });
  Object.keys(tr.days).forEach(function (d) { tr.days[d].sort(function (a, b) { return a.s < b.s ? -1 : a.s > b.s ? 1 : 0; }); });
  // 출발지: 첫날 첫 지하철의 출발역, 없으면 첫 기차가 서는 역으로 집(기흥)·숙소(마곡)를 고른다. 앱 설정에서 직접 고르면 그게 먼저
  if (!tr.origin) { var k0 = (tr.days[tr.from] || []).filter(function (y) { return y.m === 'ktx'; })[0];
    tr.origin = k0 ? (/^(동탄|수서|평택지제|수원)/.test(k0.from) ? '기흥' : '마곡') : (new Date(tr.from + 'T12:00:00+09:00').getUTCDay() % 6 === 0 ? '기흥' : '마곡'); }
  if (tr.origin === '구성' || tr.origin === '기흥역') tr.origin = '기흥';
  tr.mates = { same: Object.keys(same).map(function (k) { return same[k]; }), off: Object.keys(off).map(function (k) { return off[k]; }) };
  tr.project = '';
}

/** 휴가&출장 일정 설명: "해양SI 1팀/(이사) 서의성 : 해양수산부(별관)(11/27~11/29)_목적…" 한 줄에 한 사람 */
function absPeople_(x, tr, me, same, off) {
  var kind = /휴가|연차|반차/.test(x.title) ? '휴가' : /출장/.test(x.title) ? '출장' : '';
  String(x.desc).split(/\n/).forEach(function (line) {
    var m = line.match(/^\s*([^/]+)\/\(([^)]+)\)\s*(\S+)\s*:\s*(.*)$/); if (!m) return;
    var name = m[3], rest = m[4], who = { n: name, r: m[1].trim() + ' · ' + m[2].trim(), w: mdw_(x.date) + ' ' + rest.split('_')[0].replace(/\(\d+\/\d+~\d+\/\d+\)/, '').trim() };
    if (name === me) return;
    var k = /휴가|연차|반차/.test(rest) ? '휴가' : kind;
    if (k === '출장' && cityHit_(tr, rest) && !same[name]) same[name] = who;
    if (k === '휴가' && !off[name]) { who.w = mdw_(x.date) + ' ' + (rest.match(/연차|반차|반반차|휴가|경조사/) || ['휴가'])[0]; off[name] = who; }
  });
}

/** 회의 참석자: 설명의 '참석인원 : 서의성 이사, 이상준 과장' 줄 + 캘린더 초대 손님(이름, 없으면 메일 앞부분) */
function attendees_(x) {
  var out = [], seen = {};
  var add = function (n) { n = String(n || '').trim(); var k = n.replace(/\s+/g, ''); if (n && !seen[k]) { seen[k] = 1; out.push(n); } };
  var m = String(x.desc || '').match(/참석(?:인원|자)\s*[:：]\s*([^\n]+)/);
  if (m) m[1].split(/[,，、·\/]|\s{2,}/).forEach(add);
  try { if (x.ev && x.ev.getGuestList) x.ev.getGuestList(true).forEach(function (g) { add(g.getName() || String(g.getEmail()).split('@')[0]); }); } catch (e) {}
  return out.slice(0, 20);
}

/* ───────── 캘린더에 넣기 ───────── */

/** events: [{ title, date:'YYYY-MM-DD', s:'HH:mm', e:'HH:mm', location, description }] — 같은 날 같은 제목은 건너뛴다 */
function addEvents_(events) {
  var cal = CalendarApp.getCalendarsByName(cfg_('TRAIN_CAL'))[0];
  if (!cal) throw new Error('"' + cfg_('TRAIN_CAL') + '" 캘린더를 찾지 못했어요');
  var made = 0, skipped = 0, alarm = +cfg_('ALARM_MIN') || 30;
  events.slice(0, 20).forEach(function (x) {
    if (!x || !/^\d{4}-\d{2}-\d{2}$/.test(x.date) || !/^\d{2}:\d{2}$/.test(x.s)) return;
    var s = new Date(x.date + 'T' + x.s + ':00+09:00'), e = new Date(x.date + 'T' + (x.e || x.s) + ':00+09:00');
    if (e <= s) e = new Date(s.getTime() + 30 * 60e3);
    var day0 = new Date(x.date + 'T00:00:00+09:00'), day1 = new Date(day0.getTime() + 864e5);
    if (cal.getEvents(day0, day1).some(function (o) { return o.getTitle() === x.title; })) { skipped++; return; }
    var ev = cal.createEvent(String(x.title).slice(0, 200), s, e, { location: String(x.location || '').slice(0, 200), description: String(x.description || '').slice(0, 1000) });
    ev.addPopupReminder(alarm); made++;
  });
  return { made: made, skipped: skipped };
}

/* ───────── 도우미 ───────── */

function ymd_(d) { return Utilities.formatDate(d, TZ, 'yyyy-MM-dd'); }
function hm_(d) { return Utilities.formatDate(d, TZ, 'HH:mm'); }
function addDays_(s, n) { var d = new Date(s + 'T12:00:00+09:00'); d.setTime(d.getTime() + n * 864e5); return ymd_(d); }
function monthShift_(m, n) { var y = +m.slice(0, 4), mo = +m.slice(5) - 1 + n; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return y + '-' + ('0' + (mo + 1)).slice(-2); }
function mdw_(s) { var d = new Date(s + 'T12:00:00+09:00'); return (+s.slice(5, 7)) + '/' + (+s.slice(8)) + '(' + '일월화수목금토'.charAt(+Utilities.formatDate(d, TZ, 'u') % 7) + ')'; }
function uniq_(a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); }

/* ───────── 기차 알림 (1분마다) — 출발 5분 전 · 도착 5분 전 ─────────
 * '업무할일'의 오늘 기차표 일정을 보고, 출발·도착까지 5분 남은 때 한 번씩 휴대폰으로 보낸다. 같은 알림은 하루 한 번 */
function trainAlerts() {
  var now = new Date(), hr = +Utilities.formatDate(now, TZ, 'H');
  if (hr < 5) return;
  if (!pushCount_()) return;
  var cal = CalendarApp.getCalendarsByName(cfg_('TRAIN_CAL'))[0]; if (!cal) return;
  var props = PropertiesService.getScriptProperties(), day = ymd_(now);
  var from = new Date(now.getTime() - 3 * 3600e3), to = new Date(now.getTime() + 30 * 60e3);
  cal.getEvents(from, to).forEach(function (x) {
    if (x.isAllDayEvent()) return;
    var t = parseTrain_({ title: String(x.getTitle() || ''), desc: String(x.getDescription() || ''), start: x.getStartTime(), end: x.getEndTime() }); if (!t) return;
    var tg = t.tags.join(' '), dir = /역방향/.test(tg) ? '역방향' : (/순방향/.test(tg) || /산천/.test(t.line)) ? '순방향' : '';
    var seat = (t.car ? t.car + '호차 ' + t.seat : '') + (dir ? ' · ' + dir : '');
    [['dep', x.getStartTime(), '🚄 ' + t.line + ' 출발 5분 전', t.s + ' ' + t.from + ' → ' + t.to + (seat ? ' · ' + seat : '')],
     ['arr', x.getEndTime(), '🛬 ' + t.to + ' 도착 5분 전', t.e + ' ' + t.to + '역 도착 · 내릴 준비하세요' + (t.car ? ' · ' + t.car + '호차' : '')]].forEach(function (a) {
      var left = (a[1].getTime() - now.getTime()) / 60e3;
      var key = 'ta:' + day + ':' + a[0] + ':' + t.line + ':' + t.s;
      if (left > 5.5 || left < 0 || props.getProperty(key)) return;
      props.setProperty(key, '1');
      pushTo_(function () { return true; }, a[2], a[3]);
    });
  });
  props.getKeys().forEach(function (k) { if (k.indexOf('ta:') === 0 && k.split(':')[1] !== day) props.deleteProperty(k); });
}

/** 편집기에서 실행: 알림을 켠 휴대폰으로 기차 알림 모양을 시험으로 보낸다 */
function testTrainPush() {
  return pushTo_(function () { return true; }, '🚄 KTX-산천 313 출발 5분 전 · 시험', '08:22 동탄 → 부산 · 3호차 3C · 순방향 (시험 알림이에요)');
}

var PUSH_SUB_URL = 'https://friese8807.github.io/local-trip/';
// ════════════════════════ 휴대폰 푸시 알림 ════════════════════════
// friese-mobile-webapp-kit · web-push. 내용 없는 푸시를 VAPID 서명으로 보내고, 휴대폰(sw.js)이 pushMsg 로 문구를 받아 띄운다.
// 구독 목록·열쇠는 스크립트 속성(PUSH_SUBS·VAPID_*). 처음 한 번 편집기에서 allowPush() 실행 → 외부 연결 권한 허용.
// route: pushKey · pushMsg · pushSub · pushOff · pushTest (아래 pushRoute_ 한 줄로 연결)

/** 편집기에서 한 번 실행: '외부 서비스 연결' 권한 허용 창을 띄운다 */
function allowPush() {
  UrlFetchApp.fetch('https://web.push.apple.com/', { muteHttpExceptions: true });
  Logger.log('알림 권한이 허용돼 있어요. 이제 앱에서 휴대폰 알림을 켜 보세요.');
}
/** route 에서: const pr = pushRoute_(req, who, name); if (pr) return pr; — 푸시 요청이 아니면 null */
function pushRoute_(req, who, name) {
  const a = req.action, ep = String(req.endpoint || '');
  if (a === 'pushKey') return { key: vapid_().pub };
  if (a === 'pushMsg') return { msg: popMsg_(ep) };
  if (a === 'pushSub') { pushSub_(ep, who, name); return { on: true }; }
  if (a === 'pushOff') { pushOff_(ep); return { on: false }; }
  if (a === 'pushTest') { var r = pushTo_(function (x) { return x.endpoint === ep; }, '알림이 잘 와요 🔔', (name ? name + ' ' : '') + '휴대폰에 알림이 켜져 있어요');
    if (r.some(function (x) { return /^오류 .*(permission|authoriz|권한)/i.test(x); })) throw new Error('permission');
    return { res: r }; }
  return null;
}
function pushList_() { try { return JSON.parse(PropertiesService.getScriptProperties().getProperty('PUSH_SUBS') || '[]'); } catch (e) { return []; } }
function pushSave_(l) { PropertiesService.getScriptProperties().setProperty('PUSH_SUBS', JSON.stringify(l.slice(-30))); }
function pushSub_(ep, who, name) {
  if (!/^https:\/\/[^\s]{10,900}$/.test(ep)) throw new Error('알림 주소가 올바르지 않아요');
  const l = pushList_().filter(function (x) { return x.endpoint !== ep; });
  l.push({ endpoint: ep, who: String(who || ''), name: String(name || '').slice(0, 20), at: Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm') });
  pushSave_(l);
}
function pushOff_(ep) { pushSave_(pushList_().filter(function (x) { return x.endpoint !== ep; })); }
function pushCount_() { return pushList_().length; }
function msgKey_(ep) { return 'pm_' + pBig_(pSha_(String(ep))).toString(16); }
function popMsg_(ep) {
  const c = CacheService.getScriptCache(), k = msgKey_(ep); let list = [];
  try { list = JSON.parse(c.get(k) || '[]'); } catch (e) { list = []; }
  const m = list.shift() || null; c.put(k, JSON.stringify(list), 21600);
  return m;
}
/** 조건에 맞는 휴대폰마다 문구를 맡기고 내용 없는 푸시를 보낸다. 결과 문자열 배열. 오류는 삼킨다(본래 동작을 막지 않게). */
function pushTo_(match, title, body) {
  const out = [];
  try {
    const all = pushList_(), targets = all.filter(match); if (!targets.length) return out;
    const v = vapid_(), c = CacheService.getScriptCache(), gone = {};
    targets.forEach(function (t) {
      const k = msgKey_(t.endpoint); let list = [];
      try { list = JSON.parse(c.get(k) || '[]'); } catch (e) {}
      list.push({ title: String(title).slice(0, 80), body: String(body).slice(0, 300) }); c.put(k, JSON.stringify(list.slice(-5)), 21600);
      const res = UrlFetchApp.fetch(t.endpoint, { method: 'post', payload: '', muteHttpExceptions: true,
        headers: { TTL: '86400', Urgency: 'high', Authorization: 'vapid t=' + jwt_(v, t.endpoint.match(/^https:\/\/[^\/]+/)[0]) + ', k=' + v.pub } });
      const code = res.getResponseCode(), txt = code + ' ' + String(res.getContentText() || '').slice(0, 120);
      out.push(txt); t.last = Utilities.formatDate(new Date(), 'Asia/Seoul', 'MM-dd HH:mm') + ' ' + txt;
      if (code === 404 || code === 410) gone[t.endpoint] = 1;
    });
    pushSave_(all.filter(function (x) { return !gone[x.endpoint]; }));
  } catch (e) { out.push('오류 ' + e); }
  return out;
}
// ---- VAPID (ES256, P-256) — Apps Script V8 의 BigInt 로 직접 서명 ----
function pB64u_(x) { return (typeof x === 'string' ? Utilities.base64EncodeWebSafe(x, Utilities.Charset.UTF_8) : Utilities.base64EncodeWebSafe(x)).replace(/=+$/, ''); }
function pSha_(x) { return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, x); }
function pBig_(bytes) { var h = '0x0'; bytes.forEach(function (b) { h += ('0' + ((b + 256) % 256).toString(16)).slice(-2); }); return BigInt(h); }
function pBytes_(x, n) { var h = x.toString(16); while (h.length < n * 2) h = '0' + h; var o = []; for (var i = 0; i < n; i++) { var v = parseInt(h.substr(i * 2, 2), 16); o.push(v > 127 ? v - 256 : v); } return o; }
var P256_ = null;
function p256_() {
  if (!P256_) P256_ = { p: BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'), n: BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551'),
    G: [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')] };
  return P256_;
}
function pMod_(a, m) { a = a % m; return a < BigInt(0) ? a + m : a; }
function pInv_(a, m) { var t = BigInt(0), nt = BigInt(1), r = m, nr = pMod_(a, m), q, x; while (nr !== BigInt(0)) { q = r / nr; x = t - q * nt; t = nt; nt = x; x = r - q * nr; r = nr; nr = x; } return pMod_(t, m); }
function pAdd_(P, Q) {
  if (!P) return Q; if (!Q) return P;
  var p = p256_().p, l;
  if (P[0] === Q[0]) { if (pMod_(P[1] + Q[1], p) === BigInt(0)) return null; l = pMod_(BigInt(3) * P[0] * P[0] - BigInt(3), p) * pInv_(BigInt(2) * P[1], p) % p; }
  else l = pMod_(Q[1] - P[1], p) * pInv_(Q[0] - P[0], p) % p;
  var x = pMod_(l * l - P[0] - Q[0], p);
  return [x, pMod_(l * (P[0] - x) - P[1], p)];
}
function pMul_(k, P) { var R = null; while (k > BigInt(0)) { if (k % BigInt(2) === BigInt(1)) R = pAdd_(R, P); P = pAdd_(P, P); k = k / BigInt(2); } return R; }
function pRnd_(extra) { return pBig_(pSha_(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid() + String(extra || '') + Date.now())); }
function vapid_() {
  const P_ = PropertiesService.getScriptProperties();
  var d = P_.getProperty('VAPID_D'), pub = P_.getProperty('VAPID_PUB');
  if (!d || !pub) {
    var n = p256_().n, D = pMod_(pRnd_(), n - BigInt(1)) + BigInt(1), Q = pMul_(D, p256_().G);
    d = D.toString(16); pub = pB64u_([4].concat(pBytes_(Q[0], 32), pBytes_(Q[1], 32)));
    P_.setProperties({ VAPID_D: d, VAPID_PUB: pub });
  }
  return { d: BigInt('0x' + d), pub: pub };
}
function jwt_(v, aud) {
  var msg = pB64u_(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + pB64u_(JSON.stringify({ aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: PUSH_SUB_URL }));
  var c = p256_(), e = pBig_(pSha_(msg)), r = BigInt(0), s = BigInt(0);
  while (r === BigInt(0) || s === BigInt(0)) {
    var k = pMod_(pRnd_(v.d.toString(16) + msg), c.n - BigInt(1)) + BigInt(1);
    r = pMod_(pMul_(k, c.G)[0], c.n);
    s = pMod_(pInv_(k, c.n) * (e + r * v.d), c.n);
  }
  return msg + '.' + pB64u_(pBytes_(r, 32).concat(pBytes_(s, 32)));
}

/* ───────── 지하철 실시간 도착 (서울 열린데이터광장 '실시간 지하철 도착정보') ─────────
 * 스크립트 속성 SEOUL_SUBWAY_KEY 에 인증키(data.seoul.go.kr → 실시간 지하철 인증키, 무료)를 넣으면 동작한다.
 * station: 역 이름('기흥역'·'구성' 모두 됨), toward: 가는 쪽 다음 역(이 이름이 '○○방면'에 들어간 열차를 앞에) */
var DIR_HINT_ = { 기흥: [['상행', /신갈|구성|보정|죽전|정자|서현|야탑|모란|복정|수서|선릉|왕십리|청량리|동탄/], ['하행', /상갈|청명|영통|망포|수원|고색|오이도|인천/]] };
function arrival_(station, toward) {
  var key = PropertiesService.getScriptProperties().getProperty('SEOUL_SUBWAY_KEY');
  if (!key) return { nokey: true };
  var st = station.replace(/역$/, '').trim(); if (!st) return { list: [] };
  var cache = CacheService.getScriptCache(), ck = 'arr:' + st, hit = cache.get(ck), j;
  if (hit) j = JSON.parse(hit);
  else {
    var r = UrlFetchApp.fetch('http://swopenapi.seoul.go.kr/api/subway/' + encodeURIComponent(key) + '/json/realtimeStationArrival/0/20/' + encodeURIComponent(st), { muteHttpExceptions: true });
    try { j = JSON.parse(r.getContentText()); } catch (e) { return { error: '실시간 정보를 받지 못했어요 (' + r.getResponseCode() + ')' }; }
    cache.put(ck, JSON.stringify(j), 15);
  }
  var msg = (j.errorMessage && j.errorMessage.code !== 'INFO-000') ? j.errorMessage.message : (j.code && j.code !== 'INFO-000' ? j.message : '');
  var list = (j.realtimeArrivalList || []).map(function (a) {
    return { line: String(a.trainLineNm || ''), updn: String(a.updnLine || ''), msg: String(a.arvlMsg2 || ''), at: String(a.arvlMsg3 || ''),
      sec: +a.barvlDt || 0, last: a.lstcarAt === '1', exp: /급행/.test(a.btrainSttus || ''), toward: toward && String(a.trainLineNm || '').indexOf(toward.replace(/역$/, '')) >= 0,
      // 열차 위치: ordkey 3~5번째 글자 = 이 역까지 남은 정거장 수, arvlCd = 0 진입·1 도착·2 출발·3 전역출발·4 전역진입·5 전역도착·99 운행 중
      away: parseInt(String(a.ordkey || '').substr(2, 3), 10), cd: +a.arvlCd, no: String(a.btrainNo || '') };
  });
  // 열차 이름(○○방면)에 가는 쪽 역이 없으면 역별 방향 짐작 (앱 index.html 의 DIR_HINT 와 같게)
  if (toward && !list.some(function (a) { return a.toward; })) {
    var hint = (DIR_HINT_[st] || []).filter(function (h) { return h[1].test(toward); })[0];
    if (hint) list.forEach(function (a) { a.toward = a.updn === hint[0]; });
  }
  list.sort(function (a, b) { return (b.toward - a.toward) || (a.sec - b.sec); });
  return { list: list.slice(0, 8), at: Utilities.formatDate(new Date(), TZ, 'HH:mm:ss'), note: msg && !list.length ? msg : '' };
}
