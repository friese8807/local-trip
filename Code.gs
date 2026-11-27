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
    if (req.action === 'load') return { ok: true, data: load_() };
    if (req.action === 'calendar') return { ok: true, data: addEvents_(req.events || []) };
    return { ok: false, code: 'bad', message: '모르는 요청이에요' };
  } catch (err) {
    return { ok: false, code: 'error', message: '서버에서 처리하지 못했어요: ' + String(err && err.message || err) };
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
        date: ymd_(x.getStartTime()), loc: String(x.getLocation() || ''), desc: String(x.getDescription() || '') });
    });
  });
  out.sort(function (a, b) { return a.start - b.start; });
  return out;
}

var TRAIN_RE = /^((?:KTX|SRT|ITX|무궁화|새마을)[^(]*?)\s*\(\s*([^→)]+?)\s*→\s*([^)]+?)\s*\)\s*(?:@\s*(.*))?$/;

function parseTrain_(x) {
  var m = x.title.match(TRAIN_RE); if (!m) return null;
  var seat = (m[4] || '').trim(), car = (seat.match(/(\d+)\s*호차/) || [])[1] || '', st = seat.replace(/.*호차\s*/, '').replace(/\s*\(.*$/, '').trim();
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
  trips.forEach(function (tr) { fillTrip_(tr, ev, trainCal); });
  return trips;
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
    tr.days[x.date].push({ k: 'meet', s: hm_(x.start), e: hm_(x.end), title: at[0].trim(), place: shortPlace_(x.loc) || (at[1] || '').trim() || tr.dest.city });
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
