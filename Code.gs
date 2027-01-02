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
  ATTEND_CALS: '해양사업본부(SI팀),해양사업본부(공통)',
  MY_TAGS: '해빅SI',                                   // 본부 캘린더에서 참석자에 내가 없어도 넣을 사업 ([해빅SI] …) — 쉼표로 더 넣기   // 참석자(설명·제목)에 ME 가 있으면 가져옴
  ALARM_MIN: '30',
};
/* 수도권 쪽 역 — 여기서 떠나면 '가는 기차', 여기로 오면 '오는 기차' */
var HOME_AIR = ['김포', '인천'];   // 수도권 공항 (비행기 출장: 김포→제주)
var HOME_ST = ['동탄', '수서', '광명', '서울', '용산', '평택지제', '행신', '영등포', '수원', '청량리', '상봉'];
/* 도착역 → 도시 (도시 이름으로 회의·동행자를 찾는다) */
var CITY = {
  '부산': ['부산', '부산광역시'], '오송': ['세종', '세종특별자치시'], '세종': ['세종', '세종특별자치시'], '대전': ['대전', '대전광역시'],
  '울산': ['울산', '울산광역시'], '포항': ['포항', '경상북도 포항시'], '창원중앙': ['창원', '경상남도 창원시'], '창원': ['창원', '경상남도 창원시'],
  '마산': ['창원', '경상남도 창원시'], '광주송정': ['광주', '광주광역시'], '목포': ['목포', '전라남도 목포시'], '여수엑스포': ['여수', '전라남도 여수시'],
  '익산': ['군산', '전북특별자치도 군산시'], '강릉': ['강릉', '강원특별자치도 강릉시'], '동대구': ['대구', '대구광역시'], '신경주': ['경주', '경상북도 경주시'],
  '김천구미': ['김천', '경상북도 김천시'], '진주': ['진주', '경상남도 진주시'], '순천': ['순천', '전라남도 순천시'], '정읍': ['정읍', '전북특별자치도 정읍시'],
  '제주': ['제주', '제주특별자치도'], '제주공항': ['제주', '제주특별자치도'], '서귀포': ['제주', '제주특별자치도'],
  '전주': ['전주', '전북특별자치도 전주시'], '천안아산': ['천안', '충청남도 천안시'], '서대전': ['대전', '대전광역시'], '구포': ['부산', '부산광역시'],
};
/* 도시 → 회의·출장 글에서 같이 찾을 이름 (예: 세종이면 정부세종청사) */
var CITY_WORDS = { '부산': ['부산', '영도'], '세종': ['세종'], '대전': ['대전'], '군산': ['군산', '새만금'], '목포': ['목포'], '여수': ['여수'], '제주': ['제주', '서귀포'], '서울': ['서울', '송파', '가산', '코엑스', 'KOEM', '코엠'], '인천': ['인천', '송도'] };

/* 속도(2026-12, 올포오션과 같은 방법): Utilities.formatDate 는 부를 때마다 구글 서버를 거쳐 느리다(목록 수백 줄이면 수십 초).
   1990년 이후 한국 시각은 늘 UTC+9 라 계산으로 바로 만들고, 그 전(시트의 '시각만' 칸 = 1899-12-30)이나 처음 보는 형식은 Utilities 로 하고 결과를 기억한다 */
var kstF0_ = {};
function kstFmt_(d, f) {
  var t = (d instanceof Date ? d : new Date(d)).getTime();
  if (t > 6.3e11) {
    var z = new Date(t + 324e5), x = z.toISOString(), Y = x.slice(0, 4), M = x.slice(5, 7), D = x.slice(8, 10), h = x.slice(11, 13), m = x.slice(14, 16), s = x.slice(17, 19);
    switch (f) {
      case 'yyyy-MM-dd': return Y + '-' + M + '-' + D;
      case 'yyyyMMdd': return Y + M + D;
      case 'yyyyMMddHHmm': return Y + M + D + h + m;
      case 'yyyy-MM-dd HH:mm': return Y + '-' + M + '-' + D + ' ' + h + ':' + m;
      case 'yyyy-MM-dd HH:mm:ss': return Y + '-' + M + '-' + D + ' ' + h + ':' + m + ':' + s;
      case "yyyy-MM-dd'T'HH:mm": return Y + '-' + M + '-' + D + 'T' + h + ':' + m;
      case "yyyy-MM-dd'T'HH:mm:ss": return Y + '-' + M + '-' + D + 'T' + h + ':' + m + ':' + s;
      case 'MM/dd HH:mm': return M + '/' + D + ' ' + h + ':' + m;
      case 'MM-dd HH:mm': return M + '-' + D + ' ' + h + ':' + m;
      case 'HH:mm': return h + ':' + m;
      case 'HH:mm:ss': return h + ':' + m + ':' + s;
      case 'H': return String(+h);
      case 'u': return String(z.getUTCDay() || 7);
    }
  }
  var k = f + '|' + t;
  return kstF0_[k] || (kstF0_[k] = Utilities.formatDate(new Date(t), 'Asia/Seoul', f));
}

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
    if (req.action === 'ping') return { ok: true, data: req.tt ? { ready: !!tok, tt: ttCheck_() } : { ready: !!tok } };
    if (!tok) return { ok: false, code: 'setup', message: '서버 준비가 아직 안 됐어요. 편집기에서 setup 을 한 번 실행해 주세요.' };
    if (String(req.token || '') !== tok) return { ok: false, code: 'auth', message: '연결 암호가 맞지 않아요. 설정에서 다시 연결해 주세요.' };
    var pr = pushRoute_(req, 'me', ''); if (pr) return { ok: true, data: pr };
    if (req.action === 'load') return { ok: true, data: loadC_(!!req.fresh) };
    if (req.action === 'widget') return { ok: true, data: widget_(!!req.fresh) };
    if (req.action === 'station') return { ok: true, data: station_(String(req.station || ''), String(req.line || '')) };
    if (req.action === 'arrival') return { ok: true, data: arrival_(String(req.station || ''), String(req.toward || '')) };
    if (req.action === 'calendar') { var r = addEvents_(req.events || []); ldDrop_(); return { ok: true, data: r }; }
    // 내 주변 실시간 앱 (friese8807.github.io/nearby)
    if (req.action === 'near') return { ok: true, data: near_(req) };
    if (req.action === 'favs') return { ok: true, data: nbFavs_(req) };
    if (req.action === 'route') return { ok: true, data: nbRoute_(req) };
    if (req.action === 'subline') return { ok: true, data: nbSubLine_(req) };
    if (req.action === 'stlist') return { ok: true, data: nbStList_() };
    if (req.action === 'place') return { ok: true, data: nbPlace_(req.q) };
    if (req.action === 'path') return { ok: true, data: nbPath_(req) };
    if (req.action === 'xfer') return { ok: true, data: nbXfer_(String(req.st || '')) };
    if (req.action === 'nbdiag') return { ok: true, data: nbDiag_() };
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

/* ───────── 출장 자료 보관 (서이사님: '계속 로딩만 돌고' · '갱신이 너무 안 되고 너무 느려' 12/8) ─────────
 * load_ 는 1년(+앞 70일) 캘린더를 다 읽어 수십 초 걸림 → 결과를 압축해 스크립트 캐시에 보관(조각 90KB).
 * 기차 알림 트리거(1분마다)가 약 15분마다(밤에는 1시간마다) 미리 새로 계산해 두므로 앱은 바로 받음. 앱의 ↻ 는 fresh 로 바로 새로 계산.
 * 캘린더에 일정을 넣으면(calendar) 보관한 것을 지움 */
var LD_KEY_ = 'ld1', ldT_ = 0;
/* 보관은 6시간까지(날짜가 바뀌면 버림). 얼마나 오래된 것까지 쓸지는 쓰는 쪽이 정함:
 *   앱 load — 낮 20분·밤(0~5시) 70분까지는 그대로, 2시간까지는 우선 그걸 주고(stale) 트리거에 '새로 계산해 줘'(ld:want)를 남김 → 앱이 수십 초씩 기다리지 않음
 *   (서이사님: '로딩이 너무 길어' 12/10 — 30분 보관이 끝난 직후·새벽·트리거가 15분 눈금을 한 번 건너뛴 때는 앱이 계산이 끝날 때까지 기다렸음) */
function ldHead_() { try { var h = CacheService.getScriptCache().get(LD_KEY_); return h ? JSON.parse(h) : null; } catch (e) { return null; } }
function ldGet_(maxAge) {
  try {
    var c = CacheService.getScriptCache(), h = ldHead_(); if (!h) return null;
    if (h.day && h.day !== ymd_(new Date())) return null;   // 날짜가 바뀌면 새로
    if (maxAge && !(h.t && Date.now() - h.t <= maxAge)) return null;
    var keys = []; for (var i = 0; i < h.n; i++) keys.push(LD_KEY_ + ':' + i);
    var parts = c.getAll(keys), b64 = keys.map(function (k) { return parts[k] || ''; }).join('');
    if (b64.length !== h.len) return null;
    var d = JSON.parse(Utilities.ungzip(Utilities.newBlob(Utilities.base64Decode(b64), 'application/x-gzip')).getDataAsString());
    if (!d || d.today !== ymd_(new Date())) return null;
    ldT_ = h.t || 0; return d;
  } catch (e) { return null; }
}
function ldPut_(d) {
  try {
    var b64 = Utilities.base64Encode(Utilities.gzip(Utilities.newBlob(JSON.stringify(d), 'application/json')).getBytes()), o = {}, n = 0;
    for (var i = 0; i < b64.length; i += 90000) o[LD_KEY_ + ':' + (n++)] = b64.slice(i, i + 90000);
    o[LD_KEY_] = JSON.stringify({ n: n, len: b64.length, t: Date.now(), day: d.today });
    CacheService.getScriptCache().putAll(o, 21600);
  } catch (e) {}
}
function ldDrop_() { try { CacheService.getScriptCache().remove(LD_KEY_); } catch (e) {} }
function loadC_(fresh) {
  var t0 = Date.now(), d = fresh ? null : ldGet_();
  if (d) {
    var age = t0 - ldT_, c = CacheService.getScriptCache();
    if (age <= (+kstFmt_(new Date(t0), 'H') >= 6 ? 20 : 70) * 60e3) return d;
    // 좀 오래됐으면: 트리거가 살아 있을 때(1분마다 ld:beat)만 우선 이걸 주고 새로 계산을 맡김. 트리거가 멈췄으면 아래에서 바로 계산
    if (age <= 120 * 60e3 && c.get('ld:beat')) { try { c.put('ld:want', '1', 600); } catch (e) {} d.stale = true; return d; }
  }
  d = load_(); d.ms = Date.now() - t0; ldPut_(d); return d;
}
/** 트리거에서(1분마다 불림): 보관한 자료가 낮(6~23시) 14분·밤 59분보다 오래됐거나 앱이 부탁했으면(ld:want) 새로 계산해 둠.
 *  '15분 눈금'이 아니라 나이로 봄 — 트리거가 그 1분을 건너뛰어도 다음 1분에 계산. 앞 계산이 아직 돌고 있으면(ld:busy) 겹쳐 돌지 않음 */
function ldWarm_(now) {
  var c = CacheService.getScriptCache(), t = now.getTime();
  try { c.put('ld:beat', '1', 200); } catch (e) {}
  var h = ldHead_(), age = h && h.t && h.day === ymd_(now) ? t - h.t : Infinity, want = !!c.get('ld:want');
  if (!want && age < (+kstFmt_(now, 'H') >= 6 ? 14 : 59) * 60e3) return;
  if (c.get('ld:busy')) return;
  try { c.put('ld:busy', '1', 240); var d = load_(); d.ms = Date.now() - t; ldPut_(d); c.remove('ld:want'); } catch (e) {}
  try { c.remove('ld:busy'); } catch (e) {}
}

function load_() {
  var today = ymd_(new Date());
  var from = addDays_(today, -366), to = addDays_(today, 70);   // 지난 1년 (서이사님 1/2: 2026년 초 출장도 보관함·달력에)
  var ev = events_(from, to);
  var mine = learnFast_(ev);   // 캘린더에 적어 둔 지하철 칸 정보 (앱의 추천 구간에도 씀)
  var trips = findTrips_(ev, today);
  try { ttFill_(trips, today); } catch (e) {}   // 지하철 시간표 (키가 있을 때)
  var next = trips.filter(function (t) { return t.to >= today; })[0] || null;
  var past = trips.filter(function (t) { return t.to < today; }).reverse();
  var future = trips.filter(function (t) { return t.to >= today; });   // 지금 출장 + 다가오는 출장 모두 (보관함 달력에 표시)
  var history = future.concat(past).slice(0, 150).map(function (t) {
    var meets = [], trains = [];
    Object.keys(t.days).forEach(function (d) { t.days[d].forEach(function (x) { if (x.k === 'meet') meets.push(x); if (x.m === 'ktx') trains.push(x.no || x.line); }); });
    return { id: t.id, city: t.dest.city, cities: t.cities, dayCity: t.dayCity, from: t.from, to: t.to, soon: t === next,
      place: uniq_(meets.map(function (m) { return shortPlace_(m.place); })).join(' · ') || (t.dest.station ? t.dest.station + (/공항$/.test(t.dest.station) ? '' : '역') : t.place ? t.place.replace(/^.*@\s*/, '') : t.dest.city),
      title: uniq_(meets.map(function (m) { return m.title.replace(/^\[[^\]]+\]\s*/, ''); })).join(' · ') || t.dest.city + ' 출장',
      mates: t.mates.same.length, train: (trains[0] && /^\d+$/.test(trains[0]) ? 'KTX ' : '') + uniq_(trains).join(' / ') };
  });
  var months = [];
  for (var i = 4; i >= -1; i--) {   // 지난 넉 달 + 이번 달 + 다음 달
    var m = monthShift_(today.slice(0, 7), -i);
    months.push({ ym: m, m: (+m.slice(5)) + '월', n: trips.filter(function (t) { return t.from.slice(0, 7) === m; }).length });
  }
  return { today: today, trip: next, trips: trips.slice(-90), history: history, monthly: months, fast: mine, sugTT: (function () { try { return sugTT_(trips, today); } catch (e) { return null; } })(), at: new Date().toISOString() };
}


/* ───────── 지하철 시간표 (국토교통부 TAGO 지하철정보, data.go.kr 15098554) ─────────
 * apis.data.go.kr/1613000/SubwayInfo/GetKwrdFndSubwaySttnList(역 이름 → 역 ID) · GetSubwaySttnAcctoSchdulList(역·요일·상하행 → 하루 시간표)
 * 키: 스크립트 속성 DATA_GO_KR_KEY (공공데이터포털 개인 인증키, 'TAGO 지하철정보' 활용신청 — 자동승인). 없으면 BUSAN_SUBWAY_KEY 를 씀(같은 개인 키).
 * 역 ID 는 스크립트 속성에 영구 저장, 하루 시간표는 6시간 캐시. 서이사님: "GTX-A 15:10 출발인데 시간표 가지고 오는 거 아니야?" */
function ttKey_() { var P = PropertiesService.getScriptProperties(); return P.getProperty('DATA_GO_KR_KEY') || P.getProperty('BUSAN_SUBWAY_KEY') || ''; }
/** 시간표 키 점검 (ping 에 tt:1): 키가 있는지, 기흥역 검색이 되는지만 — 키 값은 돌려주지 않음, 5분 캐시 */
function ttCheck_() {
  var c = CacheService.getScriptCache(), h = c.get('ttcheck'); if (h) return JSON.parse(h);
  var P = PropertiesService.getScriptProperties(), key = ttKey_(), out = { key: P.getProperty('DATA_GO_KR_KEY') ? 'DATA_GO_KR_KEY' : P.getProperty('BUSAN_SUBWAY_KEY') ? 'BUSAN_SUBWAY_KEY' : '' };
  if (key) try {
    var r = UrlFetchApp.fetch('https://apis.data.go.kr/1613000/SubwayInfo/GetKwrdFndSubwaySttnList?serviceKey=' + (key.indexOf('%') >= 0 ? key : encodeURIComponent(key)) + '&_type=json&pageNo=1&numOfRows=20&subwayStationName=' + encodeURIComponent('기흥'), { muteHttpExceptions: true });
    var txt = r.getContentText(); out.http = r.getResponseCode();
    try { var j = JSON.parse(txt), hd = (j.response || {}).header || {}, it = (((j.response || {}).body || {}).items || {}).item;
      out.code = hd.resultCode; out.msg = hd.resultMsg; out.n = it ? [].concat(it).length : 0;
    } catch (e) { out.msg = String(txt).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120); }
  } catch (e) { out.err = String(e).slice(0, 120); }
  try { c.put('ttcheck', JSON.stringify(out), 300); } catch (e) {}
  return out;
}
function ttApi_(op, q) {
  var key = ttKey_(); if (!key) return null;
  var url = 'https://apis.data.go.kr/1613000/SubwayInfo/' + op + '?serviceKey=' + (key.indexOf('%') >= 0 ? key : encodeURIComponent(key)) + '&_type=json&pageNo=1&numOfRows=999';
  Object.keys(q).forEach(function (k) { url += '&' + k + '=' + encodeURIComponent(q[k]); });
  try {
    var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true }), j = JSON.parse(r.getContentText());
    var it = (((j.response || {}).body || {}).items || {}).item; return it ? [].concat(it) : [];
  } catch (e) { return null; }
}
function ttStation_(name, L) {
  var P = PropertiesService.getScriptProperties(), pk = 'TTID:' + L.n + ':' + name, hit = P.getProperty(pk); if (hit) return hit;
  var list = ttApi_('GetKwrdFndSubwaySttnList', { subwayStationName: name }); if (!list) return '';
  var m = list.filter(function (a) { return stNm_(a.subwayStationName) === name && L.r.test(String(a.subwayRouteName || '')); })[0]
    || list.filter(function (a) { return stNm_(a.subwayStationName) === name && /GTX|광역/.test(String(a.subwayRouteName)) === /GTX/.test(L.n); })[0];
  if (m && m.subwayStationId) { P.setProperty(pk, m.subwayStationId); return m.subwayStationId; }
  return '';
}
function ttDay_(id, day, ud) {
  var c = CacheService.getScriptCache(), k = 'TT:' + id + day + ud, h = c.get(k); if (h) return JSON.parse(h);
  var list = ttApi_('GetSubwaySttnAcctoSchdulList', { subwayStationId: id, dailyTypeCode: day, upDownTypeCode: ud }); if (!list) return [];
  var out = list.map(function (a) { var t = String(a.depTime && a.depTime !== '0' ? a.depTime : a.arrTime || ''); return t.length >= 4 ? [t.slice(0, 2) + ':' + t.slice(2, 4), stNm_(a.endSubwayStationNm || '')] : null; })
    .filter(Boolean).sort(function (a, b) { return a[0] < b[0] ? -1 : 1; });
  try { c.put(k, JSON.stringify(out), 21600); } catch (e) {}
  return out;
}
/** 이 구간(from → to, 노선)에서 그날 가는 쪽으로 출발하는 열차 시각들 [[HH:MM, 종점], …] */
function ttLeg_(x, date) {
  var a = stNm_(x.from), b = stNm_(x.to);
  var L = LINE_ST_.filter(function (L) { return L.r.test(x.line || '') && L.st.indexOf(a) >= 0 && L.st.indexOf(b) >= 0; })[0]
    || LINE_ST_.filter(function (L) { return L.st.indexOf(a) >= 0 && L.st.indexOf(b) >= 0; })[0];
  if (!L) return null;
  var id = ttStation_(a, L); if (!id) return null;
  var wd = new Date(date + 'T12:00:00+09:00').getUTCDay(), day = wd === 6 ? '02' : wd === 0 ? '03' : '01';
  var ia = L.st.indexOf(a), ib = L.st.indexOf(b), dir = ib > ia ? 1 : -1;
  var all = ttDay_(id, day, 'U').concat(ttDay_(id, day, 'D')).filter(function (t) {
    var ie = L.st.indexOf(t[1]); return ie >= 0 && (ie - ia) * dir >= Math.abs(ib - ia);   // 종점이 내릴 역보다 더 가는 쪽
  });
  var seen = {}; return all.filter(function (t) { if (seen[t[0]]) return false; seen[t[0]] = 1; return true; }).sort(function (p, q) { return p[0] < q[0] ? -1 : 1; });
}
/** 오늘~모레 출장 날의 지하철 구간에 시간표를 붙임: x.tt = 그 구간 시각 앞뒤 열차 4대, 캘린더 시각이 '경'(어림)이면 시간표 열차로 맞춤, 시간표에 없는 시각이면 x.ttOff */
function ttFill_(trips, today) {
  if (!ttKey_()) return;
  var last = addDays_(today, 2);
  trips.forEach(function (tr) { if (tr.to < today || tr.from > last) return;
    Object.keys(tr.days).forEach(function (d) { if (d < today || d > last) return;
      var L = tr.days[d];
      L.forEach(function (x, i) { if (x.k !== 'move' || (x.m !== 'sub' && x.m !== 'gtx')) return;
        var T = ttLeg_(x, d); if (!T || !T.length) return;
        var p = L[i - 1], xw = p && XFER_[stNm_(p.to || '')], ready = p && p.e ? toMin_(p.e) + (xw != null ? xw : p.m === 'ktx' ? 7 : 3) : 0;   // 앞 구간에서 내려 걸어올 시간 (구성 10분·동탄 3분)
        if (x.approx) { var pick = T.filter(function (t) { return toMin_(t[0]) >= Math.max(ready, toMin_(x.s) - 5); })[0];
          if (pick) { var dur = toMin_(x.e) - toMin_(x.s); x.ttFrom = x.s; x.s = pick[0]; x.e = addm_(pick[0], Math.max(dur, 1)); x.approx = false; } }
        var k = T.findIndex(function (t) { return toMin_(t[0]) >= toMin_(x.s) - 1; }); if (k < 0) return;
        x.tt = T.slice(Math.max(0, k - 1), k + 3).map(function (t) { return { t: t[0], end: t[1] }; });
        if (!T.some(function (t) { return Math.abs(toMin_(t[0]) - toMin_(x.s)) <= 1; })) x.ttOff = true;
      });
    });
  });
}


var SUG_LEGS_ = [['기흥', '구성', '수인분당선'], ['구성', '동탄', 'GTX-A'], ['양천향교', '마곡나루', '9호선'], ['마곡나루', '서울', '공항철도']];
/** 앱 추천 동선(집 → 역, 역 → 집)용 시간표: {날짜: {'A>B': ['HH:MM', …]}} — 출장 첫날은 가는 쪽, 마지막 날은 오는 쪽 */
function sugTT_(trips, today) {
  if (!ttKey_()) return null;
  var last = addDays_(today, 2), out = {};
  trips.forEach(function (tr) { if (tr.to < today || tr.from > last) return;
    [[tr.from, 0], [tr.to, 1]].forEach(function (p) { var d = p[0]; if (d < today || d > last) return;
      var o = out[d] = out[d] || {};
      SUG_LEGS_.forEach(function (l) { var a = p[1] ? l[1] : l[0], b = p[1] ? l[0] : l[1];
        if (o[a + '>' + b]) return;
        var T = ttLeg_({ from: a, to: b, line: l[2] }, d); if (T && T.length) o[a + '>' + b] = T.map(function (t) { return t[0]; }); });
    });
  });
  return out;
}


/** 역 상세 (앱 노선도에서 역을 누르면): 지나는 노선, 실시간 도착(양방향), 시간표 다음 열차(양방향, 키 있을 때) */
function station_(name, line) {
  var st = stNm_(name); if (!st) return {};
  var Ls = LINE_ST_.filter(function (L) { return L.st.indexOf(st) >= 0; });
  var L = Ls.filter(function (L) { return line && L.r.test(line); })[0] || Ls[0];
  var out = { name: st, lines: Ls.map(function (L) { return L.n; }), line: L ? L.n : '', ends: L ? [L.st[0], L.st[L.st.length - 1]] : [], arr: [], tt: [[], []] };
  var a = arrival_(st, ''); if (a && a.nokey) out.nokey = true;
  if (a && a.list) out.arr = a.list.filter(function (x) { return !L || !L.sid || !x.sid || x.sid === L.sid; });
  if (L && ttKey_()) {
    var id = ttStation_(st, L), now = hm_(new Date()), wd = new Date().getDay(), day = wd === 6 ? '02' : wd === 0 ? '03' : '01', si = L.st.indexOf(st);
    if (id) ttDay_(id, day, 'U').concat(ttDay_(id, day, 'D')).forEach(function (t) {
      var ie = L.st.indexOf(t[1]); if (ie < 0 || ie === si || t[0] < now) return;
      var side = ie < si ? 0 : 1; if (out.tt[side].length < 3 && !out.tt[side].some(function (u) { return u[0] === t[0]; })) out.tt[side].push(t);
    });
    out.tt.forEach(function (l) { l.sort(function (p, q) { return p[0] < q[0] ? -1 : 1; }); });
  }
  return out;
}

/** 아이폰 위젯(Scriptable)용 짧은 자료 (3안 '지금 할 일'). 1분 동안은 캐시
 *  focus: 지금 할 일 하나 — 곧 탈 지하철(실시간 위치 live) · 곧 탈 기차 · 타고 있는 기차 · 다음 회의
 *  train: 다음 기차 한 장, list: 오늘 일정, after: 기차 다음 일정 (예전 위젯용) */
function widget_(fresh) {   // fresh: 위젯 새로 고침 버튼 — 1분 캐시를 건너뛰고 새로 계산
  var now = new Date(), c = CacheService.getScriptCache(), k = 'wg2:' + kstFmt_(now, 'yyyyMMddHHmm');
  var hit = fresh ? null : c.get(k); if (hit) return JSON.parse(hit);
  var today = ymd_(now), hm = hm_(now), at = toMin_(hm), out = { at: hm, today: today, day: mdw_(today) };
  // 출장 찾기(캘린더 80일 읽기)는 무거워 5분 캐시 — 위젯은 아이폰이 정한 짧은 시간 안에 끝나야 하고, 넘기면 위젯이 빈 화면·처음 화면으로 돌아감
  var tk = 'wgt:' + today, th = fresh ? null : c.get(tk), t;
  var ld = th || fresh ? null : ldGet_(70 * 60e3);   // 앱용으로 보관한 출장 자료가 있으면 그걸로 (다시 읽지 않음)
  if (th) t = JSON.parse(th);
  else if (ld) t = ld.trip;
  else {
    var trips = findTrips_(events_(addDays_(today, -10), addDays_(today, 70)), today);
    try { ttFill_(trips, today); } catch (e) {}
    t = trips.filter(function (x) { return x.to >= today; })[0] || null;
    try { c.put(tk, JSON.stringify(t), 300); } catch (e) {}
  }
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
  } else { try { out.idle = idle_(today, hm, fresh); } catch (e) {} }   // 출장 없는 날: 지난 출장·달별 횟수·이번 주 내 일정 (위젯이 휑하지 않게, 12/13)
  c.put(k, JSON.stringify(out), 60);
  return out;
}
/** 출장 없는 날 위젯 자료: last(지난 출장) · months(최근 6달 횟수) · n(그 합) · week(오늘~6일 뒤 내 시간 일정, 지난 건 뺌) · days(7일 띠)
 *  지난 출장은 앱용 보관 자료(ldGet_, 오늘 것이면 나이 상관없이)를 쓰고, 없으면 200일 캘린더를 읽어 6시간 캐시. 이번 주 일정은 10분 캐시 */
function idle_(today, hm, fresh) {
  var c = CacheService.getScriptCache(), hk = 'wgh:' + today, hist = fresh ? null : c.get(hk), trips;
  if (hist) trips = JSON.parse(hist);
  else {
    var ld = ldGet_(), src = ld ? ld.trips : findTrips_(events_(addDays_(today, -366), today), today);
    trips = (src || []).filter(function (t) { return t.to < today; }).map(function (t) { return { city: t.dest.city, from: t.from, to: t.to }; });
    try { c.put(hk, JSON.stringify(trips), 21600); } catch (e) {}
  }
  var last = trips[trips.length - 1] || null, ym = today.slice(0, 7), months = [];
  for (var i = 5; i >= 0; i--) { var m = monthShift_(ym, -i); months.push({ m: (+m.slice(5)) + '월', n: trips.filter(function (t) { return t.from.slice(0, 7) === m; }).length, now: i === 0 }); }
  var wk = 'wgw:' + today + ':' + hm.slice(0, 4), wh = fresh ? null : c.get(wk), week;   // 10분 눈금
  if (wh) week = JSON.parse(wh);
  else {
    var own = cfg_('OWN_CALS').split(','), att = cfg_('ATTEND_CALS').split(','), me = cfg_('ME'), end = addDays_(today, 6);
    week = events_(today, end).filter(function (x) { return !x.allDay && x.cal !== cfg_('TRAIN_CAL') && isMine_(x, own, att, me) && !(x.date === today && hm_(x.end) < hm); })
      .map(function (x) { return { d: x.date, s: hm_(x.start), t: x.title.replace(/^\[[^\]]+\]\s*/, '').replace(/\s*@.*$/, ''), tag: (x.title.match(/^\[([^\]]+)\]/) || [])[1] || '', place: shortPlace_((x.title.match(/@\s*(.+)$/) || [])[1] || x.loc) }; });
    try { c.put(wk, JSON.stringify(week), 600); } catch (e) {}
  }
  var days = []; for (var j = 0; j < 7; j++) { var d = addDays_(today, j); days.push({ d: d, n: +d.slice(8), w: mdw_(d).slice(-2, -1), c: week.filter(function (x) { return x.d === d; }).length }); }
  return { last: last && { city: last.city, from: last.from, to: last.to, fromL: mdw_(last.from), toL: mdw_(last.to), ago: Math.round((new Date(today + 'T12:00:00+09:00') - new Date(last.to + 'T12:00:00+09:00')) / 864e5) },
    months: months, n: months.reduce(function (a, x) { return a + x.n; }, 0), week: week.slice(0, 6), days: days };
}
function dirOf_(x) { var tg = (x.tags || []).join(' '); return /역방향/.test(tg) ? '역방향' : (/순방향/.test(tg) || /산천/.test(x.line)) ? '순방향' : ''; }
function toMin_(t) { var p = String(t).split(':'); return +p[0] * 60 + +p[1]; }
/** 위젯 맨 위 '지금 할 일': 타고 있는 기차 → 1시간 안에 탈 지하철(실시간 위치) → 다음 기차 → 다음 회의 */
/* 노선별 역 순서 (앱 index.html 의 LINE_ST 와 같게, 실시간 자료가 있는 수도권 노선만) — 위젯의 노선 띠용 */
var LINE_ST_ = [
  { n: '수인분당선', sid: '1075', r: /수인|분당/, st: '청량리 왕십리 서울숲 압구정로데오 강남구청 선정릉 선릉 한티 도곡 구룡 개포동 대모산입구 수서 복정 가천대 태평 모란 야탑 이매 서현 수내 정자 미금 오리 죽전 보정 구성 신갈 기흥 상갈 청명 영통 망포 매탄권선 수원시청 매교 수원 고색 오목천 어천 야목 사리 한대앞 중앙 고잔 초지 안산 신길온천 정왕 오이도 달월 월곶 소래포구 인천논현 호구포 남동인더스파크 원인재 연수 송도 인하대 숭의 신포 인천'.split(' ') },
  { n: '신분당선', sid: '1077', r: /신분당/, st: '신사 논현 신논현 강남 양재 양재시민의숲 청계산입구 판교 정자 미금 동천 수지구청 성복 상현 광교중앙 광교'.split(' ') },
  { n: 'GTX-A', sid: '1032', r: /GTX/i, st: '운정중앙 킨텍스 대곡 연신내 서울 수서 성남 구성 동탄'.split(' ') },
  { n: '9호선', sid: '1009', r: /9호선/, st: '개화 김포공항 공항시장 신방화 마곡나루 양천향교 가양 증미 등촌 염창 신목동 선유도 당산 국회의사당 여의도 샛강 노량진 노들 흑석 동작 구반포 신반포 고속터미널 사평 신논현 언주 선정릉 삼성중앙 봉은사 종합운동장 삼전 석촌고분 석촌 송파나루 한성백제 올림픽공원 둔촌오륜 중앙보훈병원'.split(' ') },
  { n: '공항철도', sid: '1065', r: /공항/, st: '서울 공덕 홍대입구 디지털미디어시티 마곡나루 김포공항 계양 검암 청라국제도시 영종 운서 공항화물청사 인천공항1터미널 인천공항2터미널'.split(' ') }
];
/* 열차 위 짧은 글: 서울시 안내문(arvlMsg2) 그대로 줄이기만 (앱 mins 와 같게) — '3전역'·'4분'·'도착'·'전역 출발' */
function trainLbl_(m) {
  return String(m || '').replace(/\s*\(.*?\)\s*/g, '').replace(/[\[\]]/g, '').replace(/번째\s*/, '').replace(/(\d+)분(\s*\d+초)?\s*후/, '$1분')
    .replace(/(\d+)초\s*후/, '곧').replace(/^(?!전역).*\s(도착|출발|진입)$/, '$1').trim();
}
/* 기준역 양쪽 W역 띠와 그 위 열차 (앱 trainsAround 와 같은 규칙): 가는 쪽이 오른쪽, x<0 = 내가 탈 쪽에서 오는 열차. 띠 밖 열차는 끝에 붙임 */
function liveAround_(list, st, line, to, W) {
  var nm = function (s) { return String(s || '').replace(/역$/, '').replace(/\(.*\)$/, '').trim(); }, b = nm(st);
  var L = LINE_ST_.filter(function (L) { return line && L.r.test(line) && L.st.indexOf(b) >= 0; })[0] || LINE_ST_.filter(function (L) { return L.st.indexOf(b) >= 0; })[0];
  if (!L) return null;
  var bi = L.st.indexOf(b), ti = L.st.indexOf(nm(to)), rev = ti >= 0 && ti < bi;
  var mine = list.filter(function (a) { return !a.sid || a.sid === L.sid; }), anyTw = mine.some(function (a) { return a.toward; });
  var tr = mine.map(function (a) {
    var ai = L.st.indexOf(nm(a.at)); if (ai < 0 || (a.cd === 2 && ai === bi)) return null;
    var off = rev ? bi - ai : ai - bi; if (a.cd === 2 || a.cd === 3) off -= (off > 0 ? 1 : off < 0 ? -1 : 0) * 0.5;
    return { x: Math.max(-W, Math.min(W, off)), lbl: trainLbl_(a.msg), exp: !!a.exp, mine: off < 0 || (off === 0 && (a.toward || !anyTw)), at: a.at };
  }).filter(Boolean).sort(function (p, q) { return Math.abs(p.x) - Math.abs(q.x); });
  var sts = []; for (var k = -W; k <= W; k++) sts.push(L.st[rev ? bi - k : bi + k] || '');
  var last = L.st.length - 1;
  return { st: sts, tr: tr, ends: rev ? [L.st[last], L.st[0]] : [L.st[0], L.st[last]] };   // ends: 왼쪽·오른쪽 끝 방면 (위젯 X안 방면 줄)
}
/* 위젯 표 모양(기차표·버스 승차권·항공권)에 쓰는 칸 */
var TKT_M_ = { ktx: 1, bus: 1, air: 1 };
function tkt_(x, o) {
  o.m = x.m; o.line = x.line; o.s = x.s; o.e = x.e; o.from = x.from; o.to = x.to; o.seat = x.seat || '';
  if (x.m === 'ktx') { o.car = x.car || ''; o.dir = dirOf_(x); o.no = (String(x.line).match(/\d+/) || [''])[0]; }
  if (x.m === 'bus') { o.ft = x.ft || x.from; o.et = x.et || x.to; o.co = x.co || ''; o.grade = x.grade || ''; o.kind = x.kind || '고속버스'; }
  if (x.m === 'air') { o.fc = x.fc || ''; o.tc = x.tc || ''; o.air = x.air || ''; o.no = x.no || ''; o.cls = x.cls || ''; }
  return o;
}
function focus_(day, hm, at) {
  var ride = day.filter(function (x) { return TKT_M_[x.m] && x.s <= hm && hm < x.e; })[0];
  if (ride) return tkt_(ride, { k: 'ride', min: toMin_(ride.e) - at });
  var nx = day.filter(function (x) { return x.s >= hm; })[0];
  if (!nx) return null;
  var min = toMin_(nx.s) - at;
  if (nx.k === 'move' && (nx.m === 'sub' || nx.m === 'gtx') && min <= 60) {
    var f = { k: 'sub', s: nx.s, st: nx.from, to: nx.to, line: nx.line, tag: (nx.tags || []).join(' ').replace(/빠른(환승|하차)\s*/, ''), min: min };
    var a = arrival_(nx.from, nx.to);
    if (a && a.list) {
      var R = liveAround_(a.list, nx.from, nx.line, nx.to, 3);
      if (R && R.tr.length) { f.rt = R.st; f.live = R.tr; f.ends = R.ends; }
      f.liveAt = a.at ? a.at.slice(0, 5) : '';
    } else if (a && a.nokey) f.nokey = true;
    return f;
  }
  if (nx.k === 'move' && TKT_M_[nx.m]) return tkt_(nx, { k: 'ktx', min: min });   // 곧 탈 기차·버스·비행기 (k 는 예전 이름 그대로, 종류는 m)
  if (nx.k === 'meet') return { k: 'meet', s: nx.s, title: nx.title.replace(/^\[[^\]]+\]\s*/, ''), place: nx.place || '', min: min };
  return { k: 'move', s: nx.s, from: nx.from, to: nx.to, line: nx.line, min: min };
}

/** 내 구글 계정 주소 (기본 캘린더 ID = 계정 이메일, 새 권한 없이) */
function myMail_() { try { return String(CalendarApp.getDefaultCalendar().getId() || '').toLowerCase(); } catch (e) { return ''; } }

/** 캘린더 전부에서 한 번에 받아 날짜별로 둔다 (캘린더를 날마다 다시 부르지 않게) */
function events_(from, to) {
  // 업무 캘린더만 읽는다(업무할일·휴가&출장·OWN_CALS·ATTEND_CALS) — 다른 캘린더(운동 기록·식사·가족…)는 출장 찾기에 안 쓰는데
  //   일정마다 구글에 따로 묻느라 서버가 시간 안에 답을 못 줘 '서버에 연결하지 못했어요'가 났음(11/29). 초대 손님 확인도 본부 캘린더에서 내 이름이 없을 때만
  var skip = cfg_('SKIP_CALS').split(',').map(function (s) { return s.trim(); });
  var attend = cfg_('ATTEND_CALS').split(',').map(function (s) { return s.trim(); }), me = cfg_('ME');
  var want = [cfg_('TRAIN_CAL'), cfg_('ABS_CAL')].concat(cfg_('OWN_CALS').split(','), attend).map(function (s) { return String(s).trim(); });
  var s = new Date(from + 'T00:00:00+09:00'), e = new Date(addDays_(to, 1) + 'T00:00:00+09:00');
  var out = [], myMail = myMail_();
  CalendarApp.getAllCalendars().forEach(function (c) {
    var name = c.getName();
    if (skip.indexOf(name) >= 0 || want.indexOf(name) < 0) return;
    var att = attend.indexOf(name) >= 0;
    c.getEvents(s, e).forEach(function (x) {
      var title = String(x.getTitle() || ''), desc = String(x.getDescription() || '');
      out.push({ cal: name, title: title, allDay: x.isAllDayEvent(), start: x.getStartTime(), end: x.getEndTime(),
        date: ymd_(x.getStartTime()), loc: String(x.getLocation() || ''), desc: desc, ev: x,
        guestMe: att && !!myMail && (title + desc).indexOf(me) < 0 && !!(x.getGuestByEmail && x.getGuestByEmail(myMail)) });
    });
  });
  out.sort(function (a, b) { return a.start - b.start; });
  return out;
}

/* 화살표는 사람마다 달리 씀: '->'·'=>'·'⇒'·'➔' 도 '→' 로 (예: 'KTX-산천 360 (부산 -> 동탄)' 이 안 읽혀 당일치기 출장이 다음 출장까지 이어졌음) */
function arrow_(t) { return String(t || '').replace(/\s*(?:-+>|=+>|⇒|➔|➝|⟶)\s*/g, ' → '); }
/* 그 밖의 모양 (사람이 적은 것): '[기차] 광명 → 부산 (KTX 021, 14호차 11C)', 'KTX 4021 (동탄 → 부산) 10호차 4C'
 *  → 열차 이름·번호는 KTX/SRT… 낱말에서, 구간은 제목(없으면 장소 칸)의 'A → B', 좌석은 나머지에서. TRAIN_RE 와 같은 [_, 열차, 출발, 도착, 좌석] 모양으로 돌려줌 */
function trainLoose_(ti, loc) {
  var ln = ti.match(/(KTX(?:-[가-힣]+)?|SRT|ITX(?:-[가-힣]+)?|무궁화호?|새마을호?)\s*(\d{2,5})?/); if (!ln && !/^\s*\[(기차|KTX|SRT)\]/.test(ti)) return null;
  var rt = ti.match(/([가-힣A-Za-z]{2,})(?:역)?\s*→\s*([가-힣A-Za-z]{2,})/) || arrow_(loc).match(/([가-힣A-Za-z]{2,})\s*→\s*([가-힣A-Za-z]{2,})/); if (!rt) return null;
  var seat = (ti.match(/(\d+\s*호차.*?)(?:\)|$)/) || [])[1] || '';
  return [ti, ln ? (ln[1] + (ln[2] ? ' ' + ln[2] : '')) : '기차', rt[1], rt[2], seat.replace(/,\s*$/, '').trim()];
}
var TRAIN_RE = /^((?:KTX|SRT|ITX|무궁화|새마을)[^(→]*?)\s*\(\s*([^→)]+?)\s*→\s*([^)]+?)\s*\)\s*(?:@\s*(.*))?$/;
var TRAIN_RE2 = /^((?:KTX|SRT|ITX|무궁화|새마을)(?:-[^\s]+)?\s*\d{1,5})\s+([^\s→]+)\s*→\s*([^\s@(]+)\s*(?:@\s*(.*))?$/;

/* 버스표: '서부산(사상) → 여수 고속버스', '[버스] 부산 → 여수' — 설명의 '좌석: 일반1 (13번)'·'고속회사: 금호고속' 도 (10/16 여수 사례) */
function parseBus_(x) {
  var ti = arrow_(x.title); if (!/버스/.test(ti)) return null;
  var m = ti.replace(/^\s*\[[^\]]+\]\s*/, '').match(/^(.+?)\s*→\s*(.+?)(?:\s+(?:고속|시외|광역)?버스.*)?$/); if (!m) return null;
  var d = String(x.desc || ''), seat = (d.match(/좌석\s*[:：]\s*[^(\n]*\(?(\d+)\s*번/) || [])[1] || '', co = (d.match(/고속회사\s*[:：]\s*([^,\n]+)/) || [])[1] || '';
  var grade = (d.match(/등급\s*[:：]\s*([^,\n]+)/) || [])[1] || '', term = function (t) { return String(t).replace(/(고속|시외)?버스.*$/, '').replace(/\s+/g, '').trim(); };
  return { k: 'move', m: 'bus', s: hm_(x.start), e: hm_(x.end), from: stNm_(m[1]).replace(/\(.*$/, ''), to: stNm_(m[2].replace(/(고속|시외)?버스.*$/, '')), line: (/시외/.test(ti) ? '시외버스' : '고속버스') + (co ? ' · ' + co.trim() : ''),
    tags: seat ? [seat + '번 좌석'] : [], kind: /시외/.test(ti) ? '시외버스' : '고속버스', co: co.trim(), grade: grade.trim(), seat: seat, ft: term(m[1]), et: term(m[2]),
    rsv: (d.match(/예약번호\s*[:：]\s*([A-Z0-9-]{4,})/) || [])[1] || '' };
}
/* 비행기표: '✈️ 김포→제주 에어부산 BX8013 (가는 편) @ 51F', '[항공] 김포 → 제주 (TW732)' — 공항 이름은 '국제공항'·'(GMP)' 를 뗌 (9/9 제주 사례) */
function parseFlight_(x) {
  var ti = arrow_(x.title); if (!/✈|\[(항공|비행기)\]|항공|\b[A-Z0-9]{2}\d{3,4}\b/.test(ti)) return null;
  var m = ti.replace(/✈️?|^\s*\[[^\]]+\]\s*/g, '').match(/([가-힣]{2,})(?:국제)?(?:공항)?\s*→\s*([가-힣]{2,})(?:국제)?(?:공항)?\s*(.*)$/); if (!m) return null;
  var AL = /([가-힣]+항공|에어[가-힣]+|진에어|제주항공|이스타항공?)/, rest = m[3], no = (rest.match(/\b([A-Z0-9]{2}\s?\d{3,4})\b/) || [])[1] || '', al = (rest.match(AL) || String(x.desc || '').match(AL) || [])[1] || '';
  if (!no && !/✈|항공|비행기/.test(ti)) return null;
  var seat = (rest.match(/@\s*([0-9]{1,2}[A-K])/) || [])[1] || (String(x.desc || '').match(/좌석\s*[:：]\s*([0-9]{1,2}[A-K])/) || [])[1] || '';
  var ap = function (s) { return s.replace(/(국제)?공항$/, ''); };
  // 설명의 '출발: 김포(GMP)' 또는 '인천(ICN) 제2터미널 07:45 출발'(공항 이름 바로 뒤 괄호 코드)
  var d = String(x.desc || ''), cd = function (k, nm) { return (d.match(new RegExp(k + '\\s*[:：][^(\\n]*\\(([A-Z]{3})\\)')) || [])[1] || (d.match(new RegExp(ap(nm) + '(?:국제)?(?:공항)?\\s*\\(([A-Z]{3})\\)')) || [])[1] || ''; };
  return { k: 'move', m: 'air', s: hm_(x.start), e: hm_(x.end), from: ap(m[1]), to: ap(m[2]), line: (al + ' ' + no).trim() || '비행기', no: no.replace(/\s/g, ''),
    seat: seat, tags: seat ? [seat + ' 좌석'] : [], air: al, fc: cd('출발', m[1]), tc: cd('도착', m[2]),
    rsv: (d.match(/예약번호\s*[:：]?\s*([A-Z0-9]{5,8})/) || [])[1] || '', cls: (d.match(/좌석\s*[:：][^\n]*\(([^)]+석)\)/) || [])[1] || '' };
}
function parseTrain_(x) {
  // 'KTX 025 서울 - 부산'·'KTX 027 서울-부산' 처럼 하이픈으로 쓴 것도 (KTX-산천 의 하이픈은 그대로)
  var ti = arrow_(x.title).replace(/^((?:KTX|SRT|ITX|무궁화|새마을)(?:-[가-힣]+)?\s*\d{1,5})\s+([가-힣]+)\s*-\s*([가-힣]+)/, '$1 $2 → $3');
  var m = ti.match(TRAIN_RE) || ti.match(TRAIN_RE2) || trainLoose_(ti, x.loc); if (!m) return null;
  var seat = (m[4] || '').trim();
  // 제목에 좌석이 없으면 설명 "KTX 018, 5호차 (일반실) 10B (순방향)" 에서
  if (!seat && x.desc) { var dm = String(x.desc).match(/(\d+)\s*호차\s*(?:\([^)]*\))?\s*([0-9]+[A-D])\s*(\((?:순|역)방향\))?/); if (dm) seat = dm[1] + '호차 ' + dm[2] + (dm[3] ? ' ' + dm[3] : ''); }
  else if (x.desc && !/방향/.test(seat)) { var dd = String(x.desc).match(/\((순|역)방향\)/); if (dd) seat += ' (' + dd[1] + '방향)'; }
  var car = (seat.match(/(\d+)\s*호차/) || [])[1] || '', st = seat.replace(/.*호차\s*/, '').replace(/\([^)]*\)/g, ' ').trim();   // '11호차 (일반실) 3C' 의 괄호는 건너뜀
  var extra = (seat.match(/\(([^)]*)\)/) || [])[1] || '';
  return { k: 'move', m: 'ktx', s: hm_(x.start), e: hm_(x.end), from: m[2].trim(), to: m[3].trim(), line: m[1].trim(),
    no: (m[1].match(/(\d{2,5})\s*$/) || [])[1] || '', car: car, seat: car ? st.split(/\s+/)[0] : '',
    tags: [seat.replace(/\s*\(.*$/, '').trim(), extra.replace(/일반실|특실/, '').trim()].filter(String) };
}

/* ───────── 지하철 구간 읽기 · 빠른환승 칸 ─────────
 * 제목 모양이 여러 가지라 모두 읽는다:
 *   [지하철] 기흥(7:30경 2-1) → 구성(7:43 2-2, 7-2) → 동탄(7:50)      역(타는 시각 칸)
 *   [지하철] 기흥역(10:07, 2-1) → 구성역(10:18, 2-2, 7-2)→ 동탄역(10:25)
 *   [지하철] 양천향교(9:08 6-2) → 마곡나루(5-1) → 서울역(9:35)       중간 역 시각이 없으면 아래 '내 칸 정보'의 걸리는 시간으로 채움
 *   지하철 이동 (기흥 → 동탄)                                         구간 하나 (일정 시작·끝 시각)
 * 설명에 자세한 줄이 있으면 그걸 먼저 쓴다 (실제 도착 시각·노선·방면·칸·환승 도보):
 *   수인분당선 기흥 10:07 → 구성 10:11 (왕십리행, 빠른환승 2-1)
 *   GTX-A 구성 10:18 → 동탄 10:25 (동탄행, 빠른하차 2-2, 7-2)
 *   환승 도보 5분 */
var SUB_TITLE_ = /^\s*\[(지하철|전철|GTX|버스)\]|^\s*지하철\s*이동\s*\(/;
function stNm_(s) { s = String(s || '').replace(/\(.*?\)/g, '').replace(/\s+/g, ''); return s.length > 2 ? s.replace(/역$/, '') : s; }
function addm_(t, n) { if (!t) return ''; var m = toMin_(t) + n; return ('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + (m % 60)).slice(-2); }
var t2_ = function (t) { var m = String(t || '').match(/(\d{1,2}):(\d{2})/); return m ? ('0' + m[1]).slice(-2) + ':' + m[2] : ''; };

/** 설명의 자세한 줄 → 구간들 (없으면 []) */
function subDetail_(desc) {
  var out = [], alts = [];
  String(desc || '').split('\n').forEach(function (ln) {
    // '※ 대안: GTX 구성 08:00 → 동탄 08:07' · '참고 …' 는 탈 구간이 아님 → 같은 구간에 '대안 08:00' 꼬리표만
    if (/^\s*(※|\*|참고|대안)/.test(ln)) { var re = /(\S+?)\s+(\d{1,2}:\d{2})\s*→\s*(\S+?)\s+(\d{1,2}:\d{2})/g, a;   // '/' 로 여러 개 적어도 모두
      while ((a = re.exec(ln))) alts.push({ from: stNm_(a[1]), to: stNm_(a[3]), s: t2_(a[2]) }); return; }
    // '환승 도보 5분' 은 바로 앞 갈아타기(마지막 구간을 타기 전) 걷는 시간
    var w = ln.match(/환승\s*도보\s*(\d+)\s*분/); if (w) { if (out.length >= 2) out[out.length - 1].walk = +w[1]; else if (out.length) out[0].walkAfter = +w[1]; return; }
    var m = ln.match(/^[-·\s]*([^\s→-][^→]*?)\s+(\S+?)\s+(\d{1,2}:\d{2})\s*(경|쯤)?\s*→\s*(\S+?)\s+(\d{1,2}:\d{2})\s*(경|쯤)?\s*(?:\(([^)]*)\))?\s*$/);
    if (!m || /^\d{1,2}:\d{2}/.test(m[1]) || /KTX|SRT|ITX|무궁화|새마을/.test(m[1])) return;
    var info = String(m[8] || ''), term = (info.match(/([^\s,·]+?)(?:·[^\s,]+)?행/) || [])[1] || '', tag = (info.match(/빠른(환승|하차)\s*[\d\s,-]+\d/) || [])[0] || '';
    out.push({ line: m[1].trim(), from: stNm_(m[2]), s: t2_(m[3]), to: stNm_(m[5]), e: t2_(m[6]), approx: !!(m[4] || m[7]), term: stNm_(term), tag: tag.trim() });
  });
  out.forEach(function (x, i) { if (i && out[i - 1].walkAfter && !x.walk) x.walk = out[i - 1].walkAfter; delete x.walkAfter; });
  alts.forEach(function (a) { var l = out.filter(function (x) { return x.from === a.from && x.to === a.to; })[0]; if (l && a.s && a.s !== l.s) (l.alts = l.alts || []).push(a.s); });
  return out;
}
/** 제목 → 역 목록 [{st, t, approx, tag}] */
function subTitle_(x) {
  var title = arrow_(x.title).trim();
  var mv = title.match(/^지하철\s*이동\s*\((.+?)\s*(?:→|->)\s*(.+?)\)\s*$/);
  if (mv) return [{ st: stNm_(mv[1]), t: hm_(x.start), tag: '' }, { st: stNm_(mv[2]), t: hm_(x.end), tag: '' }];
  var segs = [], re = /([^\s()→\]>-]+)\s*\(([^)]*)\)|([^\s()→\]>-]+)\s*(?=→|->|$)/g, m;
  var body = title.replace(/^\s*\[[^\]]+\]\s*/, '');
  while ((m = re.exec(body))) {
    var info = m[2] || '', t = t2_(info);
    segs.push({ st: stNm_(m[1] || m[3]), t: t, approx: /경|쯤|약/.test(info),
      tag: info.replace(/\d{1,2}:\d{2}\s*(경|쯤)?/, '').replace(/^[\s,]+|[\s,]+$/g, '') });
  }
  return segs;
}
/** 캘린더 일정 하나 → 지하철 구간들. fill=false 면 빠른환승 칸·노선을 채우지 않은 날것 (내 칸 정보 모을 때) */
function parseSubway_(x, fill) {
  if (!SUB_TITLE_.test(x.title)) return [];
  var segs = subTitle_(x), det = subDetail_(x.desc), out = [];
  if (det.length) {
    det.forEach(function (d, i) {
      var g = segs.filter(function (z) { return z.st === d.from; })[0];   // 제목에만 칸을 적은 경우
      var tag = d.tag || (g && g.tag ? (i === 0 ? '빠른환승 ' : '빠른하차 ') + g.tag : '');
      out.push({ k: 'move', m: /GTX/i.test(d.line) ? 'gtx' : 'sub', s: d.s, e: d.e, from: d.from, to: d.to, line: d.line, term: d.term,
        approx: d.approx, walk: d.walk, tags: (tag ? [tag] : []).concat((d.alts || []).map(function (t) { return '대안 ' + t; })) });
    });
  } else {
    for (var i = 0; i + 1 < segs.length; i++) {
      var a = segs[i], b = segs[i + 1], last = i + 2 === segs.length;
      var gtx = /동탄|구성|수서|성남|용인|삼성|서울|연신내|킨텍스|대곡|운정/.test(a.st) && /동탄|구성|수서|성남|용인|삼성|서울|연신내|킨텍스|대곡|운정/.test(b.st) && !(a.st === '기흥' || b.st === '기흥')
        && !(a.st === '서울' || b.st === '서울');
      // 제목에는 역마다 '타는 시각'만 있다 → 중간 구간의 도착은 다음 역 출발 시각으로 두고 endApprox(앱이 환승 여유를 계산하지 않게)
      out.push({ k: 'move', m: gtx ? 'gtx' : 'sub', s: a.t || (i ? '' : hm_(x.start)), e: last ? (b.t || hm_(x.end)) : b.t, endApprox: !last, from: a.st, to: b.st,
        line: gtx ? 'GTX-A' : a.st === '기흥' || b.st === '기흥' ? '수인분당선' : '지하철', approx: a.approx,
        tags: a.tag ? [(i === 0 ? '빠른환승 ' : '빠른하차 ') + a.tag] : [] });
    }
  }
  if (fill === false) return out;
  return fastFill_(out);
}

/* 내 칸 정보: 캘린더에 적어 둔 지하철 일정에서 모은 '구간 → 칸·노선·걸리는 시간·환승 도보'.
 * 기본값은 2025-09 ~ 2026-11 캘린더에서 정리한 것, load 때마다 지난 200일 일정으로 덮어써 6시간 캐시 (새로 적으면 저절로 반영) */
/* 갈아타는 데 걸리는 시간(분) — 서이사님 확인 12/9: 구성(수인분당 → GTX-A) 약 10분, 동탄(GTX-A ↔ KTX) 내리면 바로 앞이라 3분 안.
   캘린더에 적은 '환승 도보 n분'보다 먼저 씀. 앱 XFER 와 같게 */
var XFER_ = { '구성': 10, '동탄': 3 };
var MINE_DEF_ = {
  '기흥>구성': { tag: '빠른환승 2-1', line: '수인분당선', min: 4, term: '왕십리' },
  '구성>동탄': { tag: '빠른하차 2-2, 7-2', line: 'GTX-A', min: 7, walk: 10, term: '동탄' },
  '양천향교>마곡나루': { tag: '빠른환승 6-2', line: '9호선', min: 2, term: '개화' },
  '마곡나루>서울': { tag: '빠른하차 5-1', line: '공항철도', min: 20, walk: 6 },
  '기흥>수원': { line: '수인분당선', min: 21, term: '인천' }
};
var MINE_ = null;
function mine_() {
  if (MINE_) return MINE_;
  var hit = CacheService.getScriptCache().get('fastMine');
  MINE_ = hit ? JSON.parse(hit) : JSON.parse(JSON.stringify(MINE_DEF_));
  return MINE_;
}
/** 캘린더 지하철 일정 → 내 칸 정보 (오래된 것부터 읽어 최근 것이 이김) */
function learnFast_(ev) {
  var mine = JSON.parse(JSON.stringify(MINE_DEF_)), trainCal = cfg_('TRAIN_CAL');
  ev.filter(function (x) { return x.cal === trainCal && !x.allDay && SUB_TITLE_.test(x.title); })
    .sort(function (a, b) { return a.start - b.start; })
    .forEach(function (x) {
      var legs = parseSubway_(x, false);
      legs.forEach(function (l, i) {
        var k = l.from + '>' + l.to, o = mine[k] || (mine[k] = {});
        var ft = (l.tags || []).filter(function (t) { return /^빠른/.test(t); })[0]; if (ft) o.tag = ft;   // 칸 정보만 ('대안 09:49' 같은 꼬리표는 아님)
        if (l.line && l.line !== '지하철') o.line = l.line;
        if (l.term) o.term = l.term;
        if (l.s && l.e && !l.endApprox && toMin_(l.e) > toMin_(l.s)) o.min = toMin_(l.e) - toMin_(l.s);
        if (l.walk) o.walk = l.walk;   // 걷는 시간은 '환승 도보 N분' 처럼 적어 둔 것만 (일정 사이 빈 시간에는 기다림이 섞임)
      });
      // 설명의 짧은 줄 "양천향교(6-2) → 마곡나루" 도 칸 정보
      String(x.desc || '').split('\n').forEach(function (ln) {
        var m = ln.match(/^[-\s]*([^\s(→]+)\s*\(\s*([\d\s,-]+\d)\s*\)\s*→\s*([^\s(]+)\s*$/);
        if (!m) return;
        var k = stNm_(m[1]) + '>' + stNm_(m[3]), o = mine[k] || (mine[k] = {});
        if (!o.tag || !/^빠른/.test(o.tag)) o.tag = (/서울|동탄|수서|광명|부산|용산/.test(stNm_(m[3])) ? '빠른하차 ' : '빠른환승 ') + m[2].trim();
      });
    });
  MINE_ = mine;
  try { CacheService.getScriptCache().put('fastMine', JSON.stringify(mine), 21600); } catch (e) {}
  return mine;
}

/** 구간들에 노선·칸·빠진 시각 채우기: 내 칸 정보 → 공식 빠른환승 자료(다음 구간으로 갈아탈 때) */
function fastFill_(legs) {
  var mine = mine_(), D = FAST_DATA_;
  legs.forEach(function (l, i) {
    var o = mine[l.from + '>' + l.to] || {};
    if ((!l.line || l.line === '지하철') && o.line) l.line = o.line;
    if (!l.line || l.line === '지하철') { var c = commonLines_(l.from, l.to); if (c.length) l.line = lineName_(D.L[c[0]]); }
    if (!l.term && o.term) l.term = o.term;
    // 빠진 시각: 앞 구간 도착 + 환승 도보, 걸리는 시간은 내 칸 정보로
    var p = legs[i - 1];
    var xw = XFER_[stNm_(l.from)];
    if (!l.s && p) { l.s = addm_(p.e || p.s, xw || o.walk || 5); l.approx = true; }
    if (l.endApprox && o.min && l.s) { var e = addm_(l.s, o.min); var n = legs[i + 1]; if (!n || !n.s || toMin_(e) <= toMin_(n.s)) { l.e = e; l.endApprox = false; l.estEnd = true; } }
    if (!l.e) { l.e = l.s; l.endApprox = true; }
    if (i && xw) l.walk = xw; else if (!l.walk && i && o.walk) l.walk = o.walk;
    if (!(l.tags || []).some(function (t) { return /^빠른/.test(t); })) {
      var t = /^빠른/.test(o.tag || '') ? o.tag : '';
      var n2 = legs[i + 1];
      if (!t && n2 && n2.from === l.to) { var f = fastOf_(l.from, l.to, n2.to, l.term); if (f) t = '빠른환승 ' + f; }
      if (t) { l.tags = [t].concat(l.tags || []); l.fastAuto = o.tag ? 'mine' : 'data'; }
    }
  });
  return legs;
}
function lineName_(k) { var p = String(k).split('|'), n = p[1]; n = /^(수인분당|경의중앙|경춘|경강|동해|우이신설)$/.test(n) ? n + '선' : n; return p[0] === '수도권' ? n : p[0] + ' ' + n; }
/** 두 역을 함께 지나는 노선 번호들. 부산·대구 역은 '부산|서면' 처럼 저장돼 있어 지역을 붙여 본다 */
function regionOf_(a, b) { var S = FAST_DATA_.S, R = ['', '부산|', '대구|'];
  for (var i = 0; i < R.length; i++) { var x = S[R[i] + a], y = S[R[i] + b]; if (x && y && x.slice(2).some(function (k) { return y.slice(2).indexOf(k) >= 0; })) return R[i]; }
  return null; }
function commonLines_(a, b, r) { var S = FAST_DATA_.S; if (r == null) r = regionOf_(a, b); if (r == null) return [];
  var x = S[r + a], y = S[r + b]; if (!x || !y) return []; return x.slice(2).filter(function (i) { return y.slice(2).indexOf(i) >= 0; }); }
/** 공식 빠른환승: a → b 로 와서 b 에서 c 쪽으로 갈아탈 때 탈 칸 ('2-1'). 모르면 '' */
function fastOf_(a, b, c, term) {
  var D = FAST_DATA_, S = D.S, r0 = regionOf_(a, b); if (r0 == null) return '';
  var l1 = commonLines_(a, b, r0), l2 = commonLines_(b, c, r0);
  if (!l1.length || !l2.length) return '';
  a = r0 + a; b = r0 + b; c = r0 + c; if (term) term = r0 + term;
  l2 = l2.filter(function (i) { return l1.indexOf(i) < 0; }); if (!l2.length) return '';   // 같은 노선이면 갈아타는 게 아님
  var d = function (p, q) { p = S[p]; q = S[q]; return p && q ? Math.sqrt(Math.pow(p[0] - q[0], 2) + Math.pow((p[1] - q[1]) * 0.8, 2)) : null; };
  var rows = D.F.filter(function (r) {
    if (r[1] !== b || l1.indexOf(r[0]) < 0 || l2.indexOf(r[3]) < 0) return false;
    if (term && r[2]) { if (r[2] !== term && d(b, r[2]) !== null && d(a, r[2]) !== null && !(d(b, r[2]) < d(a, r[2]))) return false; }
    else if (r[2] && d(b, r[2]) !== null && d(a, r[2]) !== null && !(d(b, r[2]) < d(a, r[2]))) return false;   // 타고 가는 쪽 종착역
    if (r[4] && r[4] !== c && d(r[4], c) !== null && d(b, c) !== null && !(d(r[4], c) < d(b, c))) return false;  // 갈아탄 뒤 가는 쪽
    return true;
  });
  if (rows.some(function (r) { return r[2]; })) rows = rows.filter(function (r) { return r[2]; });   // 종착역이 적힌 줄이 더 정확
  var cars = uniq_(rows.map(function (r) { return r[5]; }));
  return cars.length === 1 ? cars[0] : cars.length > 1 && uniq_(cars.map(function (x) { return x.split('-')[0]; })).length === 1 ? cars[0].split('-')[0] + '호차' : '';
}

function findTrips_(ev, today) {
  var trainCal = cfg_('TRAIN_CAL');
  var trains = ev.filter(function (x) { return x.cal === trainCal && !x.allDay; }).map(function (x) { var t = parseTrain_(x) || parseFlight_(x); if (t) t.date = x.date; return t; }).filter(Boolean);
  var isHome = function (s) { return HOME_ST.concat(HOME_AIR).some(function (h) { return s.indexOf(h) === 0; }); };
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
    trips.push({ id: 't' + t.date.replace(/-/g, ''), from: t.date, to: to, backD: back >= 0 ? to : '', dest: { city: cityInfo[0], region: cityInfo[1], station: t.m === 'air' ? t.to + '공항' : t.to } });
  });
  // 휴가&출장 캘린더의 내 출장 기간, 업무할일의 '[출장] 도시' 종일 일정 → 기차 출장의 기간을 늘리거나, 기차가 없으면 출장을 새로 만든다
  // 돌아오는 기차가 있는 출장은 그날로 끝 — 기간이 그 뒤까지 적혀 있으면 남은 날은 따로 출장으로
  //   (예: 10/29 당일치기 + [출장] 부산 10/29~10/30 → 10/29 출장, 10/30 출장 둘)
  var ps = periods_(ev, trainCal);
  // 회의 출장: '[출장]' 표시가 없어도 내가 참석하는(설명·제목에 내 이름·초대 손님) 업무 캘린더 회의 제목이 '@ 다른 곳'이면 그날 출장
  //   (서이사님: '@ 하고 올포랜드나 마곡사옥이 아닌 다른 지역·사무실·기관인데 참석자에 서의성이 있으면 다 출장') — 7/3 '@ KOEM(송파)' 사례
  //   우리 사무실(올포랜드·마곡사옥·본사)·회의실 번호만·온라인·화상은 빼고, [해빅SI] 처럼 모두 넣는 태그여도 참석해야
  var me = cfg_('ME'), ownC = cfg_('OWN_CALS').split(','), attC = cfg_('ATTEND_CALS').split(',');
  ev.forEach(function (x) {
    if (x.allDay || x.cal === trainCal || (ownC.indexOf(x.cal) < 0 && attC.indexOf(x.cal) < 0)) return;
    var at = ((x.title.match(/@\s*(.+)$/) || [])[1] || '').trim(); if (!at || !meetAway_(at, x.title)) return;
    if ((x.desc + ' ' + x.title).indexOf(me) < 0 && !x.guestMe) return;
    var c = cityOf_(at), pr = (at.match(/\(([^)]+)\)/) || [])[1] || '';
    ps.push({ from: x.date, to: x.date, place: at, city: c ? '' : (pr && !/^\d|호$|층$/.test(pr) ? pr.replace(/\s.*$/, '') : at.replace(/\(.*$/, '').trim()) });
  });
  for (var pi = 0; pi < ps.length; pi++) { var p = ps[pi];
    var hit = trips.filter(function (tr) { return tr.from <= p.to && tr.to >= p.from; })[0];
    if (hit) {
      if (p.from < hit.from) hit.from = p.from; if (!hit.place && p.place) hit.place = p.place;
      if (p.to > hit.to) { if (hit.backD) ps.push({ from: addDays_(hit.backD, 1), to: p.to, place: p.place }); else hit.to = p.to; }
      continue;
    }
    var c = p.city ? [p.city, '', ''] : cityOf_(p.place); if (!c) continue;
    trips.push({ id: 't' + p.from.replace(/-/g, ''), from: p.from, to: p.to, place: p.place, dest: { city: c[0], region: c[1], station: c[2] } });
  }
  trips.sort(function (a, b) { return a.from < b.from ? -1 : 1; });
  trips.forEach(function (tr) { fillTrip_(tr, ev, trainCal); });
  return trips;
}

/* 기관·글 → [도시, 지역, 역] (휴가&출장 글에는 '해양수산부(별관)'처럼 도시가 없을 때가 많다) */
var ORG_CITY = [[/해양수산부|해수부|국립해양조사원|해양조사원|해양과학기술원|KIOST|부산/, '부산'], [/세종|행정안전부|행안부|국토교통부|국토부/, '세종'],
  [/KOEM|코엠|해양환경공단|어촌어항공단|코엑스|COEX|송파|가산|강남|여의도|서울(?!역)|서울특별시/i, '서울'],   // 서울 출장 (7/14 KOEM @ 송파·11/17 가산 사례) — 부산 다음에 (글에 '부산'이 있으면 부산)
  [/대전/, '대전'], [/목포/, '목포'], [/여수/, '여수'], [/군산|새만금/, '군산'], [/울산/, '울산'], [/포항/, '포항'], [/광주/, '광주'], [/강릉/, '강릉'], [/창원|마산/, '창원'], [/대구/, '대구'], [/제주|서귀포/, '제주'], [/인천|송도/, '인천']];
var CITY_ST = { 부산: '부산', 세종: '오송', 대전: '대전', 목포: '목포', 여수: '여수엑스포', 군산: '익산', 울산: '울산', 포항: '포항', 광주: '광주송정', 강릉: '강릉', 창원: '창원중앙', 대구: '동대구', 제주: '제주공항' };
function cityOf_(txt) {
  for (var i = 0; i < ORG_CITY.length; i++) if (ORG_CITY[i][0].test(txt || '')) { var c = ORG_CITY[i][1], st = CITY_ST[c]; return [c, (CITY[st] || [c, ''])[1], st]; }
  return null;
}
/** 내 출장 기간들: 휴가&출장 설명의 "…/(이사) 서의성 : 해양수산부(별관)(11/27~11/29)_목적" 과 업무할일의 "[출장] 부산" 종일 일정 */
/* 회의 장소가 우리 사무실이 아닌 '다른 곳'인지: 올포랜드·마곡사옥·본사·회의실 번호(802-1)·온라인·화상은 사무실, [점심]·[저녁]·회식·미정도 빼기 */
function meetAway_(at, title) {
  if (/올포랜드|all4land|마곡|사옥|본사|우리\s*회사|온라인|화상|비대면|zoom|teams|webex|meet\.google|전화/i.test(at + ' ' + title)) return false;
  if (/^\s*\[(점심|저녁|아침|식사|회식|운동|개인)\]|회식|미정|^\s*\[운행\]/.test(title + ' ' + at)) return false;   // 밥·회식·장소 미정은 출장 아님
  return !/^[\d\s\-()호층]+$/.test(at) && !/^회의실/.test(at);
}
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
  var w = (CITY_WORDS[tr.dest.city] || [tr.dest.city]).concat(tr.dest.station ? [tr.dest.station] : []);
  return w.some(function (k) { return k && s.indexOf(k) >= 0; });
}
function shortPlace_(p) { return String(p || '').split(/,|\s{2,}/)[0].replace(/\s*\d+층.*$/, '').trim(); }

/** 참석자 줄 → 사람 이름들 (프리랜서(문설주, 송인원)·인턴(강우석) 의 괄호 안 이름, '이현걸 부장' 의 직급 뗌) */
function names_(att) { var out = [];
  (att || []).forEach(function (a) { var t = String(a).replace(/(프리랜서|프리렌서|인턴|외부|컨소시엄|담당자|협력사|외)\s*/g, ' ');
    (t.match(/[가-힣]{2,4}[A-Z]?/g) || []).forEach(function (n) { if (!/^(이사|부장|차장|과장|대리|주임|사원|책임|선임|팀장|본부장|연구원|담당|참석|일동|수석부장|전무이사)$/.test(n)) out.push(n.replace(/(수석부장|전무이사|이사|부장|차장|과장|대리|주임|사원|팀장)$/, '')); }); });
  return out.filter(function (n) { return n.length >= 2; }); }
/** 출장지에서 열린 팀 일정인가: 제목·장소·설명의 '장소 :' 줄에 출장지 이름이나 그 도시 기관이 있음 */
function atDest_(tr, x) { var t = x.title + ' ' + x.loc + ' ' + ((String(x.desc || '').match(/장소\s*[:：]\s*([^\n]+)/) || [])[1] || '');
  var c = cityOf_(t); return cityHit_(tr, t) || !!(c && c[0] === tr.dest.city); }

/** 출장 화면에 넣을 내 일정인가
 *  · 내 캘린더(OWN_CALS) → 모두 (단, 본부 캘린더가 OWN_CALS 에 들어 있어도 본부 기준을 씀)
 *  · 본부 캘린더(ATTEND_CALS) → 제목·설명에 내 이름 / 초대 손님 / 내가 만든 일정 / 제목에 출장지('@ 국립해양조사원(부산)')
 *    (장소 칸에만 출장지가 있는 남의 일정 — 예: 준공계 제출 — 은 빼고, 그 사람들은 '같은 곳 사람들'에)
 *  · 그 밖의 캘린더 → 출장지 이름이 있으면 */
function isMine_(x, own, attend, me, tr) {
  // 서이사님: '내가 없는 일정은 넣지 마' — 제목에 출장지만 있는 남의 일정(8/14 [K-OCEAN] 해도수로과 업무회의 @ 국립해양조사원(부산), 참석 양인권·유용락)이 들어왔음
  //  → 내 캘린더(OWN_CALS)가 아니면 내 이름·초대 손님·내가 만든 일정일 때만. 그 사람들은 '같은 곳 사람들'로
  if (own.indexOf(x.cal) >= 0 && attend.indexOf(x.cal) < 0) return true;
  if (attend.indexOf(x.cal) < 0) return false;   // 업무 캘린더(OWN_CALS·ATTEND_CALS)만 — 차량운행·식사·운동 기록 같은 개인 캘린더는 내가 만들었어도 넣지 않음(6/18 '[운행] 올포랜드 (130)')
  var tag = (x.title.match(/^\s*\[([^\]]+)\]/) || [])[1];   // 서이사님: '해빅SI 는 다 넣어줘' — 제목 [사업명] 이 MY_TAGS 에 있으면 참석자 없어도 넣음
  if (tag && cfg_('MY_TAGS').split(',').map(function (t) { return t.trim(); }).indexOf(tag.trim()) >= 0) return true;
  return (x.desc + ' ' + x.title).indexOf(me) >= 0 || !!x.guestMe;   // 내가 만들었어도 참석자(제목·설명의 내 이름, 초대 손님)가 아니면 뺌 — 서이사님 요청
}

/** 종일 일정(여러 날 포함): 시간 일정과 같은 기준(내 캘린더 / 참석자에 내 이름 / 출장지 이름)으로 출장 날짜마다 tr.allday[날짜] 에 */
function allDay_(x, tr, own, attend, me) {
  if (!isMine_(x, own, attend, me, tr)) return;
  var last = addDays_(ymd_(x.end), -1); if (last < x.date) last = x.date;
  var a = x.date > tr.from ? x.date : tr.from, b = last < tr.to ? last : tr.to;
  var at = x.title.split(/\s+@\s+/);
  for (var d = a; d <= b; d = addDays_(d, 1))
    (tr.allday[d] = tr.allday[d] || []).push({ title: at[0].trim(), place: shortPlace_(x.loc) || (at[1] || '').trim(), att: attendees_(x), from: x.date, to: last, cal: x.cal });
}

function fillTrip_(tr, ev, trainCal) {
  var absCal = cfg_('ABS_CAL'), me = cfg_('ME');
  var own = cfg_('OWN_CALS').split(','), attend = cfg_('ATTEND_CALS').split(',');
  tr.days = {}; tr.cal = []; tr.origin = '';
  for (var d = tr.from; d <= tr.to; d = addDays_(d, 1)) tr.days[d] = [];
  var same = {};
  tr.allday = {};
  ev.forEach(function (x) {
    if (x.cal !== absCal && x.cal !== trainCal && atDest_(tr, x)) {
      var last = x.allDay ? addDays_(ymd_(x.end), -1) : x.date; if (last < x.date) last = x.date;
      if (!(last < tr.from || x.date > tr.to)) (tr.teamAt = tr.teamAt || []).push({ att: attendees_(x), from: x.date < tr.from ? tr.from : x.date, to: last > tr.to ? tr.to : last,
        place: shortPlace_(x.loc) || ((String(x.desc || '').match(/장소\s*[:：]\s*([^\n]+)/) || [])[1] || tr.dest.city).trim(), title: x.title.replace(/^\[[^\]]+\]\s*/, '') });
    }
    if (x.allDay && x.cal !== absCal && x.cal !== trainCal) { allDay_(x, tr, own, attend, me); return; }
    if (x.allDay && x.cal === trainCal) { var cm = x.title.match(/^\[출장\]\s*(.+)$/); if (cm) { var cc = (cityOf_(cm[1]) || [cm[1].trim()])[0], cl = addDays_(ymd_(x.end), -1);   // 그날의 도시 ([출장] 여수)
      for (var cd = x.date; cd <= (cl < x.date ? x.date : cl); cd = addDays_(cd, 1)) if (cd >= tr.from && cd <= tr.to) (tr.dayCity = tr.dayCity || {})[cd] = cc; return; }
      allDay_(x, tr, own, attend, me); return; }   // 업무할일의 다른 종일 일정(날짜별 동선 '🗺️ 후쿠오카 12/17' 등)도 그날 종일 일정으로 (12/13 일본 여행)
    // 여러 날에 걸친 시간 일정(숙소 16:00 체크인 ~ 사흘 뒤 10:00)은 종일 일정처럼 묵는 날마다
    if (!x.allDay && ymd_(x.end) > x.date && x.cal !== absCal && !parseFlight_(x)) { allDay_(x, tr, own, attend, me); return; }
    // 휴가&출장: 하루짜리 일정에 사람마다 (MM/DD~MM/DD) 기간이 적혀 있어 출장 전 2주 일정까지 보고 기간으로 판단
    if (x.cal === absCal) { if (x.date >= addDays_(tr.from, -14) && x.date <= tr.to) absPeople_(x, tr, me, same); return; }
    if (x.date < tr.from || x.date > tr.to) return;
    if (x.cal === trainCal && !x.allDay) {
      var t = parseTrain_(x) || parseBus_(x) || parseFlight_(x), subs = t ? [] : parseSubway_(x);
      if (t) { tr.days[x.date].push(t); tr.cal.push({ title: x.title, when: mdw_(x.date) + ' ' + t.s, has: true }); }
      if (subs.length) { subs.forEach(function (s) { tr.days[x.date].push(s); }); tr.cal.push({ title: x.title, when: mdw_(x.date) + ' ' + subs[0].s, has: true });
        if (!tr.origin && x.date === tr.from) tr.origin = subs[0].from; }
      if (t || subs.length) return;   // 표가 아닌 업무할일 시간 일정(클리닉·약속 등)은 아래에서 일정으로 (12/13 일본 여행)
    }
    if (x.allDay) return;
    if (SUB_TITLE_.test(x.title) || /^(KTX|SRT)/.test(x.title)) return;
    // 내 캘린더(업무할일·서의성)는 출장 날 일정 모두, 본부 캘린더(해양SI·공통)는 참석자에 내 이름이 있으면, 그 밖은 출장지 이름이 있으면
    if (!isMine_(x, own, attend, me, tr)) return;
    var at = x.title.split(/\s+@\s+/);
    tr.days[x.date].push({ k: 'meet', s: hm_(x.start), e: hm_(x.end), title: at[0].trim(), place: shortPlace_(x.loc) || (at[1] || '').trim() || tr.dest.city, att: attendees_(x) });
  });
  Object.keys(tr.days).forEach(function (d) { tr.days[d].sort(function (a, b) { return a.s < b.s ? -1 : a.s > b.s ? 1 : 0; }); });
  // 여러 도시 출장(10/15 부산 → 10/16~17 여수): 날짜별 도시(dayCity, 없으면 출장지)와 다녀간 도시 순서(cities)
  tr.dayCity = tr.dayCity || {}; tr.cities = [];
  Object.keys(tr.days).sort().forEach(function (d) { var c = tr.dayCity[d] || tr.dest.city; tr.dayCity[d] = c; if (tr.cities.indexOf(c) < 0) tr.cities.push(c);
    if (c !== tr.dest.city) tr.days[d].forEach(function (x) { if (x.k === 'meet' && x.place === tr.dest.city) x.place = c; }); });   // 장소가 비어 출장지로 채운 회의는 그날 도시로
  // 출발지: 첫날 첫 지하철의 출발역, 없으면 첫 기차가 서는 역으로 집(기흥)·숙소(마곡)를 고른다. 앱 설정에서 직접 고르면 그게 먼저
  if (!tr.origin) { var k0 = (tr.days[tr.from] || []).filter(function (y) { return y.m === 'ktx'; })[0];
    tr.origin = k0 ? (/^(동탄|수서|평택지제|수원)/.test(k0.from) ? '기흥' : '마곡') : (new Date(tr.from + 'T12:00:00+09:00').getUTCDay() % 6 === 0 ? '기흥' : '마곡'); }
  if (tr.origin === '구성' || tr.origin === '기흥역') tr.origin = '기흥';
  // 내 신청서의 '(동행: …)' 에만 있는 사람(본부 밖)도 동행으로
  (same.__with || []).forEach(function (n) { if (!same[n]) same[n] = { n: n, r: '', team: '', rank: '', place: same.__myPlace || '', from: tr.from, to: tr.to, purpose: '', with: true, ext: true, w: '' }; });
  delete same.__with; delete same.__myPlace;
  // 출장지 회의·종일 일정의 참석자도 같은 곳에 있던 사람 (프리랜서(문설주, 송인원)·인턴(강우석) 처럼 괄호 안 이름도)
  // 우리 직원(휴가&출장 캘린더에 '팀/(직급) 이름' 으로 나온 적 있는 사람)만 — 다른 회사·외부 참석자는 뺌(서이사님: '우리 직원 아니면 빼줘', 12/3 메타지아·이에스 사례)
  var staff = staff_(ev);
  // 우리 쪽 사람 이름만: 직원 명단에 있거나, '프리랜서(문설주, 송인원)'·'인턴(강우석)' 처럼 우리 프리랜서·인턴으로 적힌 사람 (예전에 넣기로 한 것)
  var crew = function (att) { var free = {}; (att || []).forEach(function (a) { var re = /(프리랜서|프리렌서|인턴)\s*\(([^)]*)\)/g, m;
      while ((m = re.exec(String(a)))) names_([m[2]]).forEach(function (n) { free[n] = 1; }); });
    return names_(att).filter(function (n) { return staff[n] || free[n]; }); };
  var seenAt = function (n, d, place, title) {
    if (!n || n === me) return; var o = same[n];
    if (o) { if (d < o.from) o.from = d; if (d > o.to) o.to = d; return; }   // 신청서 기간보다 길게 출장지 일정에 있으면 막대를 늘림
    same[n] = { n: n, team: '', rank: '', r: '', place: place, from: d, to: d, purpose: title, with: false, src: '일정', w: mdw_(d) + ' ' + place };
  };

  // 내 일정이 아니어도, 장소가 출장지(부산 기관 등)인 팀 일정의 '인원·참석자·출장자' 도 같은 곳 사람
  (tr.teamAt || []).forEach(function (o) { crew(o.att).forEach(function (n) { for (var d = o.from; d <= o.to; d = addDays_(d, 1)) seenAt(n, d, o.place, o.title); }); });
  delete tr.teamAt;
  Object.keys(tr.days).forEach(function (d) {
    tr.days[d].forEach(function (x) { if (x.k === 'meet') crew(x.att).forEach(function (n) { seenAt(n, d, x.place, x.title.replace(/^\[[^\]]+\]\s*/, '')); }); });
    (tr.allday[d] || []).forEach(function (x) { crew(x.att).forEach(function (n) { seenAt(n, d, x.place || tr.dest.city, x.title.replace(/^\[[^\]]+\]\s*/, '')); }); });
  });
  var L = Object.keys(same).map(function (k) { return same[k]; });
  L.forEach(function (o) { if (!o.src) o.src = o.ext ? '동행' : '출장'; });
  L.sort(function (a, b) { return (b.with - a.with) || ((a.src === '일정') - (b.src === '일정')) || (a.from < b.from ? -1 : a.from > b.from ? 1 : 0) || (a.n < b.n ? -1 : 1); });
  tr.mates = { same: L };
  tr.project = '';
}

/** 우리 직원 명단 {이름: 1}: 휴가&출장 캘린더 최근 반년 설명의 '팀/(직급) 이름 : …' 줄에서 모음. 스크립트 속성 STAFF 에 7일 보관(처음 한 번만 반년 치를 읽음) */
var STAFF_MEMO_ = null;
function staff_(ev) {
  if (STAFF_MEMO_) return STAFF_MEMO_;
  var P = PropertiesService.getScriptProperties(), out = {}, at = 0;
  try { var j = JSON.parse(P.getProperty('STAFF') || 'null'); if (j && j.n) { out = j.n; at = j.at || 0; } } catch (e) {}
  // 이미 읽어 둔 휴가&출장 일정(ev)에서 모음 — 따로 반년 치를 다시 읽지 않음(그게 서버를 느리게 했음)
  var abs = cfg_('ABS_CAL'), add = 0;
  (ev || []).forEach(function (x) { if (x.cal !== abs) return;
    String(x.desc || '').split(/\n/).forEach(function (line) { var m = line.match(/^\s*([^/]+)\/\(([^)]+)\)\s*(\S+)\s*:/); if (m && !out[m[3]]) { out[m[3]] = 1; add++; } }); });
  if (add || Date.now() - at > 864e5) try { P.setProperty('STAFF', JSON.stringify({ at: Date.now(), n: out })); } catch (e) {}
  STAFF_MEMO_ = out;
  return out;
}

/** 휴가&출장 일정 설명: "해양SI 1팀/(이사) 서의성 : 해양수산부(별관)(11/27~11/29)_목적…" 한 줄에 한 사람 */
/** 휴가&출장 설명 한 줄 "팀/(직급) 이름 : 장소(MM/DD~MM/DD)_목적_사업" → 출장 기간이 겹치고 같은 지역(출장지 이름·기관)이면 같은 곳 출장자.
 *  휴가는 보지 않음(서이사님: 필요 없음). 내 줄의 '(동행: …)' 과 남의 줄의 '서의성 이사 신청서 동행' 으로 내 동행을 표시 */
function absPeople_(x, tr, me, same) {
  var y = +x.date.slice(0, 4), xm = +x.date.slice(5, 7);
  var ymd = function (m, d) { var yy = y + (m < xm - 6 ? 1 : m > xm + 6 ? -1 : 0); return yy + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); };
  String(x.desc).split(/\n/).forEach(function (line) {
    var m = line.match(/^\s*([^/]+)\/\(([^)]+)\)\s*(\S+)\s*:\s*(.*)$/); if (!m) return;
    var name = m[3], rest = m[4];
    if (/^(연차|반차|반반차|시간차|경조사|병가|공가|휴가|특별휴가|보건)/.test(rest) || (/휴가|연차|반차/.test(x.title) && !/출장/.test(x.title))) return;
    var rg = rest.match(/\((\d{1,2})\/(\d{1,2})\s*~\s*(\d{1,2})\/(\d{1,2})\)/);
    var from = rg ? ymd(+rg[1], +rg[2]) : x.date, to = rg ? ymd(+rg[3], +rg[4]) : x.date;
    if (to < tr.from || from > tr.to) return;
    var parts = rest.split('_'), place = parts[0].replace(/\(\d{1,2}\/\d{1,2}\s*~\s*\d{1,2}\/\d{1,2}\)/, '').trim();
    var c = cityOf_(place); if (!cityHit_(tr, place) && !(c && c[0] === tr.dest.city)) return;
    if (name === me) {
      var w = rest.match(/동행\s*[:：]\s*([^)]+)\)/);
      if (w) same.__with = w[1].split(/[,，]/).map(function (s) { return s.trim().replace(/\s*(이사|부장|차장|과장|대리|주임|사원|책임|선임|연구원|팀장)$/, ''); }).filter(String);
      same.__myPlace = place; return;
    }
    var purpose = String(parts[1] || '').replace(/\s*\(.*$/, '').trim();
    var prev = same[name];
    if (prev && prev.from <= from && prev.to >= to) return;
    same[name] = { n: name, team: m[1].trim(), rank: m[2].trim(), r: m[1].trim() + ' · ' + m[2].trim(), place: place, from: from, to: to, purpose: purpose,
      with: new RegExp(me + '\\s*\\S*\\s*신청서\\s*동행').test(rest), w: mdw_(from) + ' ' + place };
  });
}

/** 회의 참석자: 설명의 '참석인원 : 서의성 이사, 이상준 과장' 줄 + 캘린더 초대 손님(이름, 없으면 메일 앞부분) */
function attendees_(x) {
  var out = [], seen = {};
  var add = function (n) { n = String(n || '').trim(); var k = n.replace(/\s+/g, ''); if (n && !seen[k]) { seen[k] = 1; out.push(n); } };
  var m = String(x.desc || '').match(/(?:참석(?:인원|자)|출장자|인원)\s*[:：]\s*([^\n]+)/);
  // 괄호 안 쉼표는 나누지 않음: '프리랜서(문설주, 송인원)' 는 한 칸
  if (m) { var cur = '', dep = 0; (m[1] + ',').split('').forEach(function (ch) {
    if (ch === '(' || ch === '（') dep++; if ((ch === ')' || ch === '）') && dep) dep--;
    if (!dep && /[,，、·\/]/.test(ch)) { add(cur); cur = ''; } else cur += ch; }); }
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

function ymd_(d) { return kstFmt_(d, 'yyyy-MM-dd'); }
function hm_(d) { return kstFmt_(d, 'HH:mm'); }
function addDays_(s, n) { var d = new Date(s + 'T12:00:00+09:00'); d.setTime(d.getTime() + n * 864e5); return ymd_(d); }
function monthShift_(m, n) { var y = +m.slice(0, 4), mo = +m.slice(5) - 1 + n; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return y + '-' + ('0' + (mo + 1)).slice(-2); }
function mdw_(s) { var d = new Date(s + 'T12:00:00+09:00'); return (+s.slice(5, 7)) + '/' + (+s.slice(8)) + '(' + '일월화수목금토'.charAt(+kstFmt_(d, 'u') % 7) + ')'; }
function uniq_(a) { return a.filter(function (v, i) { return v && a.indexOf(v) === i; }); }

/* ───────── 기차 알림 (1분마다) — 출발 5분 전 · 도착 5분 전 ─────────
 * '업무할일'의 오늘 기차표 일정을 보고, 출발·도착까지 5분 남은 때 한 번씩 휴대폰으로 보낸다. 같은 알림은 하루 한 번 */
function trainAlerts() {
  var now = new Date(), hr = +kstFmt_(now, 'H');
  ldWarm_(now);   // 출장 자료 미리 계산 (15분마다)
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
  l.push({ endpoint: ep, who: String(who || ''), name: String(name || '').slice(0, 20), at: kstFmt_(new Date(), 'yyyy-MM-dd HH:mm') });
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
      out.push(txt); t.last = kstFmt_(new Date(), 'MM-dd HH:mm') + ' ' + txt;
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
      away: parseInt(String(a.ordkey || '').substr(2, 3), 10), cd: +a.arvlCd, no: String(a.btrainNo || ''),
      sid: String(a.subwayId || '') };   // 노선 번호(1009 9호선·1065 공항철도·1075 수인분당·1077 신분당·1032 GTX-A) — 환승역에서 내 노선만 고르려고
  }).filter(function (a) {
    // 이 역이 종점인 열차(동탄에서 '동탄행')는 탈 수 없으니 빼고, 이 역을 이미 떠난 열차(arvlCd 2 + 지금 역 = 이 역)도 뺌 — 시발역 동탄에서 엉뚱한 열차만 보였음
    return a.line.split(/\s*-\s*/)[0].replace(/행$/, '') !== st && !(a.cd === 2 && a.at.replace(/역$/, '') === st);
  });
  // 열차 이름(○○방면)에 가는 쪽 역이 없으면 역별 방향 짐작 (앱 index.html 의 DIR_HINT 와 같게)
  if (toward && !list.some(function (a) { return a.toward; })) {
    var hint = (DIR_HINT_[st] || []).filter(function (h) { return h[1].test(toward); })[0];
    if (hint) list.forEach(function (a) { a.toward = a.updn === hint[0]; });
  }
  list.sort(function (a, b) { return (b.toward - a.toward) || (a.sec - b.sec); });
  return { list: list.slice(0, 12), at: kstFmt_(new Date(), 'HH:mm:ss'), note: msg && !list.length ? msg : '' };
}

/* ───────── 내 주변 실시간 (nearby 앱: friese8807.github.io/nearby) ─────────
 * 같은 서버·같은 연결 암호를 쓴다. 키: 지하철 실시간 SEOUL_SUBWAY_KEY, 버스·시간표 DATA_GO_KR_KEY(공공데이터포털 일반 인증키)
 *  near   {lat, lon, r}   → 가까운 지하철역(실시간 열차 위치·노선 띠) + 버스 정류장(도착 예정)
 *  route  {src, rid, stop, ord, city} → 버스 노선 정류장 목록 + 지금 버스 위치
 *  nbdiag                 → 공공데이터 API 마다 되는지 점검 (활용신청 빠진 것 찾기)
 * 버스 자료: 서울 = 서울특별시 정류소·도착·노선·위치(ws.bus.go.kr), 경기 = 경기도 정류소·도착·노선·위치(apis.data.go.kr/6410000 v2), 그 밖 = 국토교통부 TAGO */

/* 노선별 역 순서 (노선 띠용). 이름은 '역'·괄호 뗀 모양. loop: 2호선 순환(목록 순서 = 내선순환 방향) */
var NB_LINES_ = [
  ['1호선', '1001', '소요산 동두천 보산 동두천중앙 지행 덕정 덕계 양주 녹양 가능 의정부 회룡 망월사 도봉산 도봉 방학 창동 녹천 월계 광운대 석계 신이문 외대앞 회기 청량리 제기동 신설동 동묘앞 동대문 종로5가 종로3가 종각 시청 서울 남영 용산 노량진 대방 신길 영등포 신도림 구로 구일 개봉 오류동 온수 역곡 소사 부천 중동 송내 부개 부평 백운 동암 간석 주안 도화 제물포 도원 동인천 인천'],
  ['1호선', '1001', '구로 가산디지털단지 독산 금천구청 석수 관악 안양 명학 금정 군포 당정 의왕 성균관대 화서 수원 세류 병점 세마 오산대 오산 진위 송탄 서정리 평택지제 평택 성환 직산 두정 천안 봉명 쌍용 아산 탕정 배방 온양온천 신창'],
  ['2호선', '1002', '시청 을지로입구 을지로3가 을지로4가 동대문역사문화공원 신당 상왕십리 왕십리 한양대 뚝섬 성수 건대입구 구의 강변 잠실나루 잠실 잠실새내 종합운동장 삼성 선릉 역삼 강남 교대 서초 방배 사당 낙성대 서울대입구 봉천 신림 신대방 구로디지털단지 대림 신도림 문래 영등포구청 당산 합정 홍대입구 신촌 이대 아현 충정로', 1],
  ['3호선', '1003', '대화 주엽 정발산 마두 백석 대곡 화정 원당 원흥 삼송 지축 구파발 연신내 불광 녹번 홍제 무악재 독립문 경복궁 안국 종로3가 을지로3가 충무로 동대입구 약수 금호 옥수 압구정 신사 잠원 고속터미널 교대 남부터미널 양재 매봉 도곡 대치 학여울 대청 일원 수서 가락시장 경찰병원 오금'],
  ['4호선', '1004', '진접 오남 별내별가람 당고개 상계 노원 창동 쌍문 수유 미아 미아사거리 길음 성신여대입구 한성대입구 혜화 동대문 동대문역사문화공원 충무로 명동 회현 서울 숙대입구 삼각지 신용산 이촌 동작 총신대입구 사당 남태령 선바위 경마공원 대공원 과천 정부과천청사 인덕원 평촌 범계 금정 산본 수리산 대야미 반월 상록수 한대앞 중앙 고잔 초지 안산 신길온천 정왕 오이도'],
  ['5호선', '1005', '방화 개화산 김포공항 송정 마곡 발산 우장산 화곡 까치산 신정 목동 오목교 양평 영등포구청 영등포시장 신길 여의도 여의나루 마포 공덕 애오개 충정로 서대문 광화문 종로3가 을지로4가 동대문역사문화공원 청구 신금호 행당 왕십리 마장 답십리 장한평 군자 아차산 광나루 천호 강동 길동 굽은다리 명일 고덕 상일동 강일 미사 하남풍산 하남시청 하남검단산'],
  ['5호선', '1005', '강동 둔촌동 올림픽공원 방이 오금 개롱 거여 마천'],
  ['6호선', '1006', '응암 새절 증산 디지털미디어시티 월드컵경기장 마포구청 망원 합정 상수 광흥창 대흥 공덕 효창공원앞 삼각지 녹사평 이태원 한강진 버티고개 약수 청구 신당 동묘앞 창신 보문 안암 고려대 월곡 상월곡 돌곶이 석계 태릉입구 화랑대 봉화산 신내'],
  ['7호선', '1007', '장암 도봉산 수락산 마들 노원 중계 하계 공릉 태릉입구 먹골 중화 상봉 면목 사가정 용마산 중곡 군자 어린이대공원 건대입구 뚝섬유원지 청담 강남구청 학동 논현 반포 고속터미널 내방 이수 남성 숭실대입구 상도 장승배기 신대방삼거리 보라매 신풍 대림 남구로 가산디지털단지 철산 광명사거리 천왕 온수 까치울 부천종합운동장 춘의 신중동 부천시청 상동 삼산체육관 굴포천 부평구청 산곡 석남'],
  ['8호선', '1008', '별내 다산 동구릉 구리 장자호수공원 암사역사공원 암사 천호 강동구청 몽촌토성 잠실 석촌 송파 가락시장 문정 장지 복정 남위례 산성 남한산성입구 단대오거리 신흥 수진 모란'],
  ['9호선', '1009', '개화 김포공항 공항시장 신방화 마곡나루 양천향교 가양 증미 등촌 염창 신목동 선유도 당산 국회의사당 여의도 샛강 노량진 노들 흑석 동작 구반포 신반포 고속터미널 사평 신논현 언주 선정릉 삼성중앙 봉은사 종합운동장 삼전 석촌고분 석촌 송파나루 한성백제 올림픽공원 둔촌오륜 중앙보훈병원'],
  ['수인분당선', '1075', '청량리 왕십리 서울숲 압구정로데오 강남구청 선정릉 선릉 한티 도곡 구룡 개포동 대모산입구 수서 복정 가천대 태평 모란 야탑 이매 서현 수내 정자 미금 오리 죽전 보정 구성 신갈 기흥 상갈 청명 영통 망포 매탄권선 수원시청 매교 수원 고색 오목천 어천 야목 사리 한대앞 중앙 고잔 초지 안산 신길온천 정왕 오이도 달월 월곶 소래포구 인천논현 호구포 남동인더스파크 원인재 연수 송도 인하대 숭의 신포 인천'],
  ['신분당선', '1077', '신사 논현 신논현 강남 양재 양재시민의숲 청계산입구 판교 정자 미금 동천 수지구청 성복 상현 광교중앙 광교'],
  ['공항철도', '1065', '서울 공덕 홍대입구 디지털미디어시티 마곡나루 김포공항 계양 검암 청라국제도시 영종 운서 공항화물청사 인천공항1터미널 인천공항2터미널'],
  ['경의중앙선', '1063', '문산 파주 월롱 금촌 금릉 운정 야당 탄현 일산 풍산 백마 곡산 대곡 능곡 행신 강매 한국항공대 수색 디지털미디어시티 가좌 홍대입구 서강대 공덕 효창공원앞 용산 이촌 서빙고 한남 옥수 응봉 왕십리 청량리 회기 중랑 상봉 망우 양원 구리 도농 양정 덕소 도심 팔당 운길산 양수 신원 국수 아신 오빈 양평 원덕 용문 지평'],
  ['GTX-A', '1032', '운정중앙 킨텍스 대곡 연신내 서울 수서 성남 구성 동탄'],
  ['우이신설선', '1092', '북한산우이 솔밭공원 4.19민주묘지 가오리 화계 삼양 삼양사거리 솔샘 북한산보국문 정릉 성신여대입구 보문 신설동'],
  ['부산 1호선', 'B1', '다대포해수욕장 다대포항 낫개 신장림 장림 동매 신평 하단 당리 사하 괴정 대티 서대신 동대신 토성 자갈치 남포 중앙 부산 초량 부산진 좌천 범일 범내골 서면 부전 양정 시청 연산 교대 동래 명륜 온천장 부산대 장전 구서 두실 남산 범어사 노포'],
  ['부산 2호선', 'B2', '장산 중동 해운대 동백 벡스코 센텀시티 민락 수영 광안 금련산 남천 경성대·부경대 대연 못골 지게골 문현 국제금융센터·부산은행 전포 서면 부암 가야 동의대 개금 냉정 주례 감전 사상 덕포 모덕 모라 구남 구명 덕천 수정 화명 율리 동원 금곡 호포 증산 부산대양산캠퍼스 남양산 양산'],
  ['부산 3호선', 'B3', '수영 망미 배산 물만골 연산 거제 종합운동장 사직 미남 만덕 남산정 숙등 덕천 구포 강서구청 체육공원 대저'],
  ['부산 4호선', 'B4', '미남 동래 수안 낙민 충렬사 명장 서동 금사 반여농산물시장 석대 영산대 윗반송 고촌 안평'],
].map(function (a) { return { n: a[0], sid: a[1], st: a[2].split(' '), loop: !!a[3] }; });
/* FAST_DATA_ 의 노선 이름 → 위 이름 */
function nbLineName_(fast) {
  var p = String(fast).split('|'), r = p[0], n = p[1] || '';
  if (r === '부산') { var m = n.match(/^(\d)호선$/); return m ? '부산 ' + m[1] + '호선' : n; }
  if (r !== '수도권') return r + ' ' + n;
  return { '수인분당': '수인분당선', '경의중앙': '경의중앙선', '우이신설': '우이신설선', '경춘': '경춘선', '경강': '경강선' }[n] || n;
}
var NB_SID_ = {}; NB_LINES_.forEach(function (L) { NB_SID_[L.sid] = L.n; });
function nbNm_(s) { return String(s || '').replace(/\(.*?\)/g, '').replace(/역$/, '').trim(); }
function nbDist_(a, b, c, d) { var R = 6371e3, r = Math.PI / 180, x = (d - b) * r * Math.cos((a + c) / 2 * r), y = (c - a) * r; return Math.round(Math.sqrt(x * x + y * y) * R); }
function nbKey_() { var k = ttKey_(); return k.indexOf('%') >= 0 ? k : encodeURIComponent(k); }
function nbQ_(base, q) { return base + Object.keys(q).map(function (k) { return '&' + k + '=' + encodeURIComponent(q[k]); }).join(''); }

/* 여러 주소를 한 번에. 공공데이터 오류(키 미등록 등)는 JSON 이 아니라 XML 로 오므로 글에서 이유를 찾아 err 로 돌려준다 */
function nbFetch_(urls, ttl) {
  var c = CacheService.getScriptCache(), out = new Array(urls.length), need = [];
  urls.forEach(function (u, i) { var h = ttl && c.get('nb:' + nbHash_(u)); if (h) out[i] = JSON.parse(h); else need.push(i); });
  if (need.length) {
    var res; try { res = UrlFetchApp.fetchAll(need.map(function (i) { return { url: urls[i], muteHttpExceptions: true }; })); }
    catch (e) { res = need.map(function (i) { try { return UrlFetchApp.fetch(urls[i], { muteHttpExceptions: true }); } catch (x) { return null; } }); }
    need.forEach(function (i, k) {
      var r = res[k], o;
      if (!r) o = { err: '연결 시간 초과' };
      else {
        var t = String(r.getContentText() || '');
        try { o = { j: JSON.parse(t) }; } catch (e) {
          var m = t.match(/<(returnAuthMsg|errMsg|resultMsg|headerMsg)>([^<]*)</); o = { err: ((m ? m[2] : t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80)) || '응답 없음') + ' (' + r.getResponseCode() + ')' };   // 응답 번호를 같이 (초정밀버스 'HTTP 에러' 원인 찾기)
        }
      }
      o.t = kstFmt_(new Date(), 'HH:mm:ss');   // 받은 시각 (캐시에서 꺼내도 그대로 — 화면의 '○○ 기준')
      out[i] = o;
      if (ttl && o.j) try { c.put('nb:' + nbHash_(urls[i]), JSON.stringify(o), ttl); } catch (e) {}
    });
  }
  return out;
}
function nbHash_(s) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, s)).slice(0, 22); }
function nbArr_(x) { return x == null || x === '' ? [] : [].concat(x); }
/* 공공데이터 JSON 껍데기 세 가지: TAGO {response:{header,body:{items:{item}}}} · 경기 v2 {response:{msgHeader,msgBody}} · 서울 {msgHeader,msgBody:{itemList}} */
function nbBody_(o, key) {
  if (!o || o.err) return { err: nbErrKo_(o ? o.err : '응답 없음') };
  var j = o.j, sr = j.OpenAPI_ServiceResponse || (j.response && j.response.OpenAPI_ServiceResponse);
  if (sr) { var h = sr.cmmMsgHeader || sr; return { err: nbErrKo_(h.returnAuthMsg || h.errMsg || h.returnReasonCode || '인증 오류') }; }   // 키·활용신청 오류는 JSON 이어도 이 껍데기로 옴
  if (j.error && j.status) return { err: nbErrKo_('HTTP ' + j.status + ' ' + (j.message || j.error)) };   // 게이트웨이 오류 {error, message, status}
  var r = j.response || j;
  if (r.header && r.header.resultCode && r.header.resultCode !== '00') return { err: r.header.resultMsg || r.header.resultCode };
  if (r.msgHeader) {
    var cd = String(r.msgHeader.resultCode != null ? r.msgHeader.resultCode : r.msgHeader.headerCd);
    if (cd === '4' || cd === '4.0') return { list: [] };   // 결과 없음
    if (cd !== '0' && cd !== '0.0') return { err: r.msgHeader.resultMessage || r.msgHeader.headerMsg || ('코드 ' + cd) };
    var b = r.msgBody || {}; return { list: nbArr_(key ? b[key] : b.itemList) };
  }
  if (r.body) { var it = r.body.items; return { list: Array.isArray(it) ? it : nbArr_((it || {}).item) }; }   // 표준데이터 API 는 items 가 바로 목록
  return { err: '알 수 없는 응답 (' + Object.keys(j).slice(0, 3).join(',') + ')' };
}
/* 공공데이터 오류 글을 쉬운 말로 */
function nbErrKo_(m) {
  m = String(m || '');
  if (/NOT_REGISTERED|등록되지 않은|unregistered/i.test(m)) return '활용신청이 안 된 API예요 (승인 직후면 1시간쯤 뒤 됨)';
  if (/LIMITED_NUMBER|요청.*초과/i.test(m)) return '오늘 쓸 수 있는 횟수를 넘었어요';
  if (/가용한 세션|세션이 존재하지/.test(m)) return '제공 기관 서버가 붐벼요 — 잠시 뒤 저절로 돼요 (' + m.slice(0, 40) + ')';
  if (/DEADLINE|기간.*만료/i.test(m)) return '활용 기간이 끝났어요';
  if (/INVALID_REQUEST_PARAMETER|필수/i.test(m)) return '요청 값이 잘못됐어요: ' + m;
  if (/HTTP 40[13]|Unauthorized|Forbidden/i.test(m)) return '키가 거절됐어요 — 활용신청이 안 됐거나 승인 직후예요 (' + m.slice(0, 60) + ')';
  return m.replace(/serviceKey=[^&\s]+/g, 'serviceKey=…');
}

/* ── 지하철 ── */
function nbStations_(lat, lon, r) {
  var S = FAST_DATA_.S, LN = FAST_DATA_.L, out = [], seen = {};
  Object.keys(S).forEach(function (k) {
    var v = S[k], d = nbDist_(lat, lon, v[0], v[1]); if (d > r) return;
    var name = k.split('|').pop(), reg = k.indexOf('|') > 0 ? k.split('|')[0] : '수도권';
    if (seen[reg + name]) return; seen[reg + name] = 1;
    out.push({ name: name, region: reg, dist: d, lat: v[0], lon: v[1], lines: v.slice(2).map(function (i) { return nbLineName_(LN[i]); }) });
  });
  return out.sort(function (a, b) { return a.dist - b.dist; }).slice(0, 4);
}
/* 서울 실시간 도착(전 노선, 15초 캐시 — arrival_ 과 같은 캐시) */
function nbSeoulArr_(st) {
  var key = PropertiesService.getScriptProperties().getProperty('SEOUL_SUBWAY_KEY'); if (!key) return { nokey: true, list: [] };
  var c = CacheService.getScriptCache(), ck = 'arr:' + st, h = c.get(ck), j;
  if (h) j = JSON.parse(h);
  else {
    try { j = JSON.parse(UrlFetchApp.fetch('http://swopenapi.seoul.go.kr/api/subway/' + encodeURIComponent(key) + '/json/realtimeStationArrival/0/40/' + encodeURIComponent(st), { muteHttpExceptions: true }).getContentText()); j.__t = kstFmt_(new Date(), 'HH:mm:ss'); }
    catch (e) { return { err: '지하철 실시간을 받지 못했어요', list: [] }; }
    try { c.put(ck, JSON.stringify(j), 15); } catch (e) {}
  }
  return { at: j.__t || '', list: (j.realtimeArrivalList || []).map(function (a) {
    return { sid: String(a.subwayId || ''), line: String(a.trainLineNm || ''), updn: String(a.updnLine || ''), msg: String(a.arvlMsg2 || ''), at: nbNm_(a.arvlMsg3),
      cd: +a.arvlCd, exp: /급행|특급/.test(a.btrainSttus || ''), last: a.lstcarAt === '1', sec: +a.barvlDt || 0, rt: String(a.recptnDt || '').slice(11, 19) };   // rt: 서울시가 자료를 받은 시각
  }).filter(function (a) { return a.line.split(/\s*-\s*/)[0].replace(/행$/, '') !== st && !(a.cd === 2 && a.at === st); }) };
}
/* 한 노선: 기준역 양쪽 W역 띠 + 열차 자리(x: 기준역에서 몇 칸, goR: 오른쪽으로 가는 열차) + 방면별 목록 */
function nbLine_(st, name, arr, W) {
  var cands = NB_LINES_.filter(function (L) { return L.n === name && L.st.indexOf(st) >= 0; });
  var L = cands.filter(function (L) { return arr.some(function (a) { return L.st.indexOf(a.at) >= 0 && a.at !== st; }); })[0] || cands[0];
  var out = { n: name, sid: L ? L.sid : '' };
  if (!L) { out.dirs = arr.length ? [{ dir: '', arr: arr.slice(0, 4).map(nbTrain_) }] : []; out.none = !arr.length; return out; }
  var bi = L.st.indexOf(st), N = L.st.length, at = function (k) { return L.loop ? L.st[((bi + k) % N + N) % N] : L.st[bi + k] || ''; };
  out.st = []; for (var k = -W; k <= W; k++) out.st.push(at(k));
  var term = function (a) { return L.st.indexOf(nbNm_(a.line.split(/\s*-\s*/)[0].replace(/행$/, '').replace(/\s*\(.*$/, ''))); };
  var right = function (a) { if (L.loop) return a.updn === '내선'; var t = term(a); return t >= 0 ? t > bi : a.updn === '하행'; };
  out.ends = L.loop ? ['외선순환', '내선순환'] : [L.st[0], L.st[N - 1]];
  out.tr = arr.map(function (a) {
    var ai = L.st.indexOf(a.at); if (ai < 0) return null;
    var off = ai - bi; if (L.loop) { off = ((off % N) + N) % N; if (off > N / 2) off -= N; }
    if ((a.cd === 2 || a.cd === 3) && off) off -= (off > 0 ? .5 : -.5);
    var goR = right(a); if (off && (off < 0) !== goR) return null;   // 이 역을 이미 지난 열차(방향과 자리가 안 맞음)는 그리지 않음
    var ll = FAST_DATA_.S[a.at];   // 지도용: 열차가 지금 있는 역 좌표
    return { x: Math.max(-W - .3, Math.min(W + .3, off)), lbl: trainLbl_(a.msg), exp: a.exp, goR: goR, at: a.at, lat: ll ? ll[0] : undefined, lon: ll ? ll[1] : undefined };
  }).filter(Boolean).sort(function (p, q) { return Math.abs(p.x) - Math.abs(q.x); }).slice(0, 8);
  out.dirs = [0, 1].map(function (s) { return { dir: out.ends[s], arr: arr.filter(function (a) { return right(a) === !!s; }).slice(0, 3).map(nbTrain_) }; });
  return out;
}
/* 지하철 노선 전체 + 지금 달리는 열차 전부 (서울시 실시간 열차 위치 realtimePosition, 같은 키) — 앱 '노선 전체' 시트, 버스 노선 시트처럼 위아래로 (서이사님) */
function nbSubLine_(q) {
  var st = nbNm_(q.st), name = String(q.n || '');
  var L = NB_LINES_.filter(function (L) { return L.n === name && L.st.indexOf(st) >= 0; })[0];
  if (!L) return { err: name + ' 노선 순서를 몰라요' };
  var out = { n: name, st: L.st, me: L.st.indexOf(st), loop: !!L.loop, tr: [] }, N = L.st.length;
  var key = PropertiesService.getScriptProperties().getProperty('SEOUL_SUBWAY_KEY');
  if (!/^\d+$/.test(L.sid)) { out.note = '이 지역은 실시간 열차 위치를 주지 않아요'; return out; }
  if (!key) { out.note = 'SEOUL_SUBWAY_KEY 가 없어요'; return out; }
  var c = CacheService.getScriptCache(), ck = 'pos:' + name, h = c.get(ck), j;
  if (h) j = JSON.parse(h);
  else {
    try { j = JSON.parse(UrlFetchApp.fetch('http://swopenapi.seoul.go.kr/api/subway/' + encodeURIComponent(key) + '/json/realtimePosition/0/200/' + encodeURIComponent(name), { muteHttpExceptions: true }).getContentText()); j.__t = kstFmt_(new Date(), 'HH:mm:ss'); }
    catch (e) { out.err = '열차 위치를 받지 못했어요'; return out; }
    try { c.put(ck, JSON.stringify(j), 15); } catch (e) {}
  }
  out.at = j.__t || '';
  var me = out.me, ST = ['진입', '도착', '출발', '전역 출발'];
  (j.realtimePositionList || []).forEach(function (a) {
    if (L.sid && a.subwayId && String(a.subwayId) !== L.sid) return;
    var i = L.st.indexOf(nbNm_(a.statnNm)); if (i < 0) return;
    var t = L.st.indexOf(nbNm_(a.statnTnm)), up = L.loop ? String(a.updnLine) === '1' : t >= 0 && t !== i ? t < i : String(a.updnLine) === '0';   // up: 노선 순서에서 앞쪽(위)으로 가는 열차
    var left = null;
    if (me >= 0) { var d = up ? i - me : me - i; if (L.loop) { d = ((d % N) + N) % N; } if (d >= 0 && (L.loop ? d <= N / 2 : true)) left = d; }   // 나에게 오는 열차: 몇 정거장 전
    out.tr.push({ i: i, up: up, term: nbNm_(a.statnTnm), s: ST[+a.trainSttus] || '', exp: a.directAt === '1', last: a.lstcarAt === '1', left: left });
  });
  return out;
}
function nbTrain_(a) { return { lbl: trainLbl_(a.msg), term: nbNm_(a.line.split(/\s*-\s*/)[0].replace(/행$/, '').replace(/\s*\(.*$/, '')), at: a.at, exp: a.exp, last: a.last }; }
/* 실시간이 없는 지역(부산 등): TAGO 지하철 시간표에서 방면별 다음 열차 */
function nbTT_(st, name) {
  var L = NB_LINES_.filter(function (L) { return L.n === name && L.st.indexOf(st) >= 0; })[0], out = { n: name, sid: L ? L.sid : '', tt: true };
  if (L) { var bi = L.st.indexOf(st); out.st = []; for (var k = -3; k <= 3; k++) out.st.push(L.st[bi + k] || ''); out.ends = [L.st[0], L.st[L.st.length - 1]]; out.tr = []; }
  var num = (name.match(/(\d)호선/) || [])[1], P = PropertiesService.getScriptProperties(), pk = 'TTID:' + name + ':' + st, id = P.getProperty(pk);
  if (!id && ttKey_()) {
    var list = ttApi_('GetKwrdFndSubwaySttnList', { subwayStationName: st }) || [];
    var same = list.filter(function (a) { return stNm_(a.subwayStationName) === st; }), rn = function (a) { return String(a.subwayRouteName || ''); };
    // 노선 이름이 '부산1호선'·'부산 도시철도 1호선'·'1호선' 등 제각각 → 번호·지역이 맞는 것 먼저, 없으면 번호만, 그 이름의 역이 한 곳뿐이면 그것
    var m = same.filter(function (a) { return (!num || rn(a).indexOf(num) >= 0) && (!/^부산/.test(name) || /부산/.test(rn(a))); })[0]
      || same.filter(function (a) { return num && rn(a).indexOf(num) >= 0 && !/서울|수도권|인천|대구|광주|대전/.test(rn(a)); })[0]
      || (same.length === 1 ? same[0] : null);
    if (m) { id = m.subwayStationId; P.setProperty(pk, id); }
  }
  if (!id) { out.dirs = []; out.note = !ttKey_() ? '시간표 키(DATA_GO_KR_KEY)가 없어요' : '국토교통부 시간표에서 ' + st + '역을 찾지 못했어요'; return out; }
  var k2 = new Date(Date.now() + 9 * 3600e3), wd = k2.getUTCDay(), day = wd === 6 ? '02' : wd === 0 ? '03' : '01', now = ('0' + k2.getUTCHours()).slice(-2) + ':' + ('0' + k2.getUTCMinutes()).slice(-2);
  out.dirs = ['U', 'D'].map(function (ud) {
    var T = ttDay_(id, day, ud).filter(function (t) { return t[0] >= now; }).slice(0, 3);
    return { dir: T[0] ? T[0][1] : (ud === 'U' ? '상행' : '하행'), arr: T.map(function (t) { var m = (+t[0].slice(0, 2) * 60 + +t[0].slice(3)) - (+now.slice(0, 2) * 60 + +now.slice(3)); return { lbl: m <= 0 ? '곧' : m + '분', term: t[1], at: t[0] }; }) };
  });
  return out;
}
function nbSubway_(lat, lon, r) {
  return nbStations_(lat, lon, Math.max(r, 400)).map(nbStation1_);
}
function nbStation1_(s) {
    if (s.region !== '수도권') return { name: s.name, dist: s.dist, region: s.region, lat: s.lat, lon: s.lon, lines: s.lines.map(function (n) { return nbTT_(s.name, n); }) };
    var A = nbSeoulArr_(s.name), by = {};
    A.list.forEach(function (a) { (by[a.sid] = by[a.sid] || []).push(a); });
    var names = s.lines.slice();
    Object.keys(by).forEach(function (sid) { var n = NB_SID_[sid]; if (n && names.indexOf(n) < 0) names.push(n); });
    var known = function (n) { return NB_LINES_.some(function (L) { return L.n === n; }) ? 0 : 1; };
    names.sort(function (a, b) { return known(a) - known(b); });   // 실시간·노선 띠가 있는 노선 먼저 (기흥: 수인분당 → 에버라인)
    var lines = names.map(function (n) { var sid = (NB_LINES_.filter(function (L) { return L.n === n; })[0] || {}).sid; return nbLine_(s.name, n, by[sid] || [], 3); });
    var rts = A.list.map(function (a) { return a.rt; }).filter(Boolean).sort();
    return { name: s.name, dist: s.dist, region: s.region, lat: s.lat, lon: s.lon, at: rts.length ? rts[rts.length - 1] : A.at, lines: lines, nokey: A.nokey || undefined, err: A.err };
}

/* ── 버스 ── */
var NB_SEOUL_ = { lat: [37.413, 37.716], lon: [126.764, 127.184] };
var NB_GG_ = { lat: [36.89, 38.3], lon: [126.35, 127.86] };
function nbIn_(b, lat, lon) { return lat >= b.lat[0] && lat <= b.lat[1] && lon >= b.lon[0] && lon <= b.lon[1]; }
var NB_SEOUL_TP_ = { 1: '공항', 2: '마을', 3: '간선', 4: '지선', 5: '순환', 6: '광역', 7: '인천', 8: '경기', 0: '공용' };
var NB_GG_TP_ = { 11: '직행', 12: '좌석', 13: '일반', 14: '광역', 15: '일반', 16: '순환', 21: '직행', 22: '좌석', 23: '일반', 30: '마을', 41: '고속', 42: '좌석', 43: '일반', 51: '공항', 52: '공항', 53: '공항' };
/* 서울 도착 안내문 '3분12초후[2번째 전]' → 분·정거장 */
function nbSeoulMsg_(m, sec) {
  m = String(m || ''); var left = +((m.match(/\[(\d+)번째 전\]/) || [])[1] || 0), min = m.match(/(\d+)분/);
  if (/곧 도착/.test(m)) return { min: 1, left: left || 0 };
  if (/운행종료|출발대기|회차|정보없음/.test(m)) return { off: m.replace(/\[.*$/, '').trim() };
  return { min: min ? +min[1] + (/초/.test(m) && +min[1] === 0 ? 1 : 0) : (sec ? Math.max(1, Math.round(sec / 60)) : 1), left: left };
}
function nbStopsSeoul_(lat, lon, r) {
  var b = nbBody_(nbFetch_([nbQ_('http://ws.bus.go.kr/api/rest/stationinfo/getStationByPos?serviceKey=' + nbKey_(), { tmX: lon, tmY: lat, radius: Math.min(r, 1000), resultType: 'json' })], 300)[0]);
  if (b.err) return b;
  return { list: b.list.map(function (s) { return { src: 'seoul', id: String(s.arsId), sid: String(s.stationId), name: s.stationNm, ars: String(s.arsId), dist: Math.round(+s.dist || nbDist_(lat, lon, +s.gpsY, +s.gpsX)), lat: +s.gpsY, lon: +s.gpsX }; }) };
}
function nbArrSeoul_(stops) {
  var R = nbFetch_(stops.map(function (s) { return nbQ_('http://ws.bus.go.kr/api/rest/stationinfo/getStationByUid?serviceKey=' + nbKey_(), { arsId: s.ars, resultType: 'json' }); }), 20);
  stops.forEach(function (s, i) {
    s.at = (R[i] || {}).t || ''; var b = nbBody_(R[i]); if (b.err) { s.err = b.err; s.arr = []; return; }
    if (b.list[0] && b.list[0].nxtStn) s.dir = b.list[0].nxtStn + ' 방면';
    s.arr = b.list.map(function (a) {
      var p1 = nbSeoulMsg_(a.arrmsg1, +a.traTime1), p2 = nbSeoulMsg_(a.arrmsg2, +a.traTime2);
      var o = { no: a.rtNm, type: NB_SEOUL_TP_[a.routeType] || '', rid: String(a.busRouteId), ord: +a.staOrd || 0, to: a.adirection || '', low: a.busType1 === '1', last: a.isLast1 === '1' };
      if (p1.off) return Object.assign(o, { off: p1.off, pos: [] });
      o.min = p1.min; o.left = p1.left; o.pos = [{ left: p1.left, min: p1.min }];
      if (!p2.off) { o.next = p2.min; o.pos.push({ left: p2.left, min: p2.min }); }
      return o;
    });
  });
}
function nbStopsGG_(lat, lon, r) {
  var b = nbBody_(nbFetch_([nbQ_('https://apis.data.go.kr/6410000/busstationservice/v2/getBusStationAroundListv2?serviceKey=' + nbKey_(), { x: lon, y: lat, format: 'json' })], 300)[0], 'busStationAroundList');
  if (b.err) return b;
  return { list: b.list.map(function (s) { return { src: 'gg', id: String(s.stationId), name: s.stationName, ars: String(s.mobileNo || '').trim(), dist: +s.distance || nbDist_(lat, lon, +s.y, +s.x), region: s.regionName, lat: +s.y, lon: +s.x }; })
    .filter(function (s) { return s.dist <= r; }) };
}
var NB_CROWD_ = { 1: '', 2: '', 3: '혼잡', 4: '매우 혼잡' };
function nbArrGG_(stops) {
  var R = nbFetch_(stops.map(function (s) { return nbQ_('https://apis.data.go.kr/6410000/busarrivalservice/v2/getBusArrivalListv2?serviceKey=' + nbKey_(), { stationId: s.id, format: 'json' }); }), 20);
  stops.forEach(function (s, i) {
    s.at = (R[i] || {}).t || ''; var b = nbBody_(R[i], 'busArrivalList'); if (b.err) { s.err = b.err; s.arr = []; return; }
    s.arr = b.list.map(function (a) {
      var o = { no: String(a.routeName), type: NB_GG_TP_[a.routeTypeCd] || '일반', rid: String(a.routeId), ord: +a.staOrder || 0, to: a.routeDestName || '', low: +a.lowPlate1 === 1, crowd: NB_CROWD_[a.crowded1] || '', seat: a.remainSeatCnt1 > 0 ? +a.remainSeatCnt1 : undefined };
      if (a.predictTime1 === '' || a.predictTime1 == null) return Object.assign(o, { off: '도착 정보 없음', pos: [] });
      o.min = +a.predictTime1; o.left = +a.locationNo1; o.pos = [{ left: o.left, min: o.min }];
      if (a.predictTime2 !== '' && a.predictTime2 != null) { o.next = +a.predictTime2; o.pos.push({ left: +a.locationNo2, min: o.next }); }
      return o;
    });
    if (!s.dir) { var d = s.arr.filter(function (a) { return a.to; })[0]; if (d && s.arr.every(function (a) { return a.to === d.to; })) s.dir = d.to + ' 방면'; }
  });
}
function nbStopsTago_(lat, lon, r) {
  var b = nbBody_(nbFetch_([nbQ_('https://apis.data.go.kr/1613000/BusSttnInfoInqireService/getCrdntPrxmtSttnList?serviceKey=' + nbKey_(), { gpsLati: lat, gpsLong: lon, numOfRows: 30, pageNo: 1, _type: 'json' })], 300)[0]);
  if (b.err) return b;
  return { list: b.list.map(function (s) { return { src: 'tago', id: String(s.nodeid), city: String(s.citycode), name: s.nodenm, ars: String(s.nodeno || ''), dist: nbDist_(lat, lon, +s.gpslati, +s.gpslong), lat: +s.gpslati, lon: +s.gpslong }; }).filter(function (s) { return s.dist <= r; }) };
}
function nbArrTago_(stops) {
  var R = nbFetch_(stops.map(function (s) { return nbQ_('https://apis.data.go.kr/1613000/ArvlInfoInqireService/getSttnAcctoArvlPrearngeInfoList?serviceKey=' + nbKey_(), { cityCode: s.city, nodeId: s.id, numOfRows: 80, pageNo: 1, _type: 'json' }); }), 20);
  stops.forEach(function (s, i) {
    s.at = (R[i] || {}).t || ''; var b = nbBody_(R[i]); if (b.err) { s.err = b.err; s.arr = []; return; }
    var by = {}; b.list.forEach(function (a) { (by[a.routeid] = by[a.routeid] || []).push(a); });
    s.arr = Object.keys(by).map(function (rid) {
      var L = by[rid].sort(function (p, q) { return +p.arrtime - +q.arrtime; }), a = L[0];
      var o = { no: String(a.routeno), type: String(a.routetp || '').replace(/버스$/, ''), rid: rid, low: /저상/.test(a.vehicletp || ''), min: Math.max(1, Math.round(+a.arrtime / 60)), left: +a.arrprevstationcnt || 0 };
      o.pos = L.slice(0, 2).map(function (x) { return { left: +x.arrprevstationcnt || 0, min: Math.max(1, Math.round(+x.arrtime / 60)) }; });
      if (L[1]) o.next = o.pos[1].min;
      return o;
    });
  });
}
function nbBus_(lat, lon, r) {
  var order = nbIn_(NB_SEOUL_, lat, lon) ? ['seoul', 'gg', 'tago'] : nbIn_(NB_GG_, lat, lon) ? ['gg', 'tago', 'seoul'] : ['tago'];
  var F = { seoul: [nbStopsSeoul_, nbArrSeoul_], gg: [nbStopsGG_, nbArrGG_], tago: [nbStopsTago_, nbArrTago_] }, errs = [];
  for (var i = 0; i < order.length; i++) {
    var S = F[order[i]][0](lat, lon, r);
    if (S.err) { errs.push({ seoul: '서울 정류소정보', gg: '경기도 정류소 조회', tago: 'TAGO 버스정류소정보' }[order[i]] + ' — ' + S.err); continue; }
    if (!S.list.length) continue;
    var stops = S.list.sort(function (a, b) { return a.dist - b.dist; }).slice(0, 6);
    F[order[i]][1](stops);
    stops.forEach(function (s) { s.arr.sort(function (p, q) { return (p.off ? 1 : 0) - (q.off ? 1 : 0) || (p.min || 999) - (q.min || 999); }); });
    return { src: order[i], stops: stops };
  }
  return { stops: [], err: errs.join(' · ') };
}
/* 버스 노선: 정류장 목록 + 지금 버스 자리 (내 정류장 앞 12개 · 뒤 4개만) */
function nbRoute_(q) {
  var src = q.src, rid = String(q.rid || ''), k = nbKey_(), st, bus;
  if (src === 'seoul') {
    var R = nbFetch_([nbQ_('http://ws.bus.go.kr/api/rest/busRouteInfo/getStaionByRoute?serviceKey=' + k, { busRouteId: rid, resultType: 'json' }),
      nbQ_('http://ws.bus.go.kr/api/rest/buspos/getBusPosByRtid?serviceKey=' + k, { busRouteId: rid, resultType: 'json' })], 0);
    var a = nbBody_(R[0]), b = nbBody_(R[1]); if (a.err) return { err: '노선 정류장: ' + a.err };
    st = a.list.map(function (x) { return { nm: x.stationNm, id: String(x.arsId), seq: +x.seq }; });
    bus = (b.list || []).map(function (x) { return { seq: +x.sectOrd, plate: x.plainNo, low: x.busType === '1', stop: x.stopFlag === '1' }; });
    if (b.err) var berr = '버스 위치: ' + b.err;
  } else if (src === 'gg') {
    var R2 = nbFetch_([nbQ_('https://apis.data.go.kr/6410000/busrouteservice/v2/getBusRouteStationListv2?serviceKey=' + k, { routeId: rid, format: 'json' }),
      nbQ_('https://apis.data.go.kr/6410000/buslocationservice/v2/getBusLocationListv2?serviceKey=' + k, { routeId: rid, format: 'json' })], 0);
    var a2 = nbBody_(R2[0], 'busRouteStationList'), b2 = nbBody_(R2[1], 'busLocationList'); if (a2.err) return { err: '노선 정류장: ' + a2.err };
    st = a2.list.map(function (x) { return { nm: x.stationName, id: String(x.stationId), seq: +x.stationSeq }; });
    bus = (b2.list || []).map(function (x) { return { seq: +x.stationSeq, plate: x.plateNo, low: +x.lowPlate === 1, crowd: NB_CROWD_[x.crowded] || '' }; });
    if (b2.err) berr = '버스 위치: ' + b2.err;
  } else {
    var R3 = nbFetch_([nbQ_('https://apis.data.go.kr/1613000/BusRouteInfoInqireService/getRouteAcctoThrghSttnList?serviceKey=' + k, { cityCode: q.city, routeId: rid, numOfRows: 400, pageNo: 1, _type: 'json' }),
      nbQ_('https://apis.data.go.kr/1613000/BusLcInfoInqireService/getRouteAcctoBusLcList?serviceKey=' + k, { cityCode: q.city, routeId: rid, numOfRows: 100, pageNo: 1, _type: 'json' })], 0);
    var a3 = nbBody_(R3[0]), b3 = nbBody_(R3[1]); if (a3.err) return { err: '노선 정류장: ' + a3.err };
    st = a3.list.map(function (x) { return { nm: x.nodenm, id: String(x.nodeid), seq: +x.nodeord }; });
    bus = (b3.list || []).map(function (x) { return { seq: +x.nodeord, plate: x.vehicleno }; });
    if (b3.err) berr = '버스 위치: ' + b3.err;
  }
  st.sort(function (a, b) { return a.seq - b.seq; });
  var stop = String(q.stop || ''), mi = -1;
  if (q.ord) mi = st.findIndex(function (s) { return s.seq === +q.ord; });
  if (mi < 0 || (stop && st[mi].id !== stop && nbNm_(st[mi].nm) !== nbNm_(q.name))) mi = st.findIndex(function (s) { return s.id === stop; });
  if (mi < 0) mi = st.findIndex(function (s) { return s.nm === q.name; });
  var from = 0, to = st.length, cut = st;   // 전 구간 (서이사님: 위아래로 밀면 먼 정류장도)
  return { from: st[0] ? st[0].nm : '', to: st.length ? st[Math.floor(st.length / 2)].nm : '', more: [from > 0, to < st.length], me: mi - from,
    stops: cut.map(function (s) { return s.nm; }),
    buses: bus.map(function (b) { var i = st.findIndex(function (s) { return s.seq === b.seq; }); return i < from || i >= to ? null : { at: i - from, plate: b.plate, low: b.low, crowd: b.crowd }; }).filter(Boolean),
    err: berr };
}
/* ── 주변 주차장 (전국주차장정보표준데이터: 위치로 찾는 기능이 없어 6시간마다 전부 받아 2km 칸으로 나눠 캐시) ── */
var NB_PK_CELL_ = 50;   // 1/50도 ≈ 2km
function nbPkKey_(lat, lon) { return 'pk:' + Math.floor(lat * NB_PK_CELL_) + ':' + Math.floor(lon * NB_PK_CELL_); }
/* NAS(nas/run.cjs)가 매주 받아 data 브랜치에 올린 자료. 0.2도 칸 파일만 골라 읽는다. 없거나 21일 넘게 묵었으면 null → 아래 nbParkBuild 로 직접 받는다
   (직접 받을 때는 캐시가 1,000칸까지만 담아서 전국 칸이 다 남지 않는다) */
var NB_PK_NAS_ = 'https://raw.githubusercontent.com/friese8807/local-trip/data/parking/';
function nbPkMeta_() {
  var c = CacheService.getScriptCache(), h = c.get('pk:nas'), m = null;
  if (h) return JSON.parse(h);
  try { var j = nbFetch_([NB_PK_NAS_ + 'meta.json'], 0)[0].j; if (j && j.tiles && Date.now() - new Date(j.at).getTime() < 21 * 864e5) m = j; } catch (e) {}
  try { c.put('pk:nas', JSON.stringify(m), 1800); } catch (e) {}
  return m;
}
function nbPkNasList_(lat, lon) {
  var m = nbPkMeta_(); if (!m) return null;
  var a = Math.floor(lat * NB_PK_CELL_), b = Math.floor(lon * NB_PK_CELL_), want = {};
  for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) want[Math.floor((a + i) / 10) + '_' + Math.floor((b + j) / 10)] = 1;
  var urls = Object.keys(want).filter(function (k) { return m.tiles.indexOf(k) >= 0; }).map(function (k) { return NB_PK_NAS_ + 't/' + k + '.json?v=' + encodeURIComponent(m.at); }), all = [];
  if (!urls.length) return all;
  var R = nbFetch_(urls, 21600);
  if (R.some(function (o) { return !o || !Array.isArray(o.j); })) return null;
  R.forEach(function (o) { all = all.concat(o.j); });
  return all.filter(function (x) { return Math.abs(Math.floor(x[1] * NB_PK_CELL_) - a) <= 1 && Math.abs(Math.floor(x[2] * NB_PK_CELL_) - b) <= 1; });
}
function nbParkBuild() {   // 트리거로도 돈다 (6시간마다)
  if (nbPkMeta_()) return { nas: true };
  return nbParkFetch_();
}
function nbParkFetch_() {
  var k = nbKey_(), base = 'http://api.data.go.kr/openapi/tn_pubr_prkplce_info_api?serviceKey=' + k;
  var first = nbFetch_([nbQ_(base, { pageNo: 1, numOfRows: 1000, type: 'json' })], 0)[0], b = nbBody_(first); if (b.err) return { err: b.err };
  var total = +(((first.j.response || first.j).body || {}).totalCount || 0), pages = Math.min(40, Math.ceil(total / 1000)), rows = b.list.slice();
  for (var p = 2; p <= pages; p += 8) {
    var urls = []; for (var q = p; q < Math.min(pages + 1, p + 8); q++) urls.push(nbQ_(base, { pageNo: q, numOfRows: 1000, type: 'json' }));
    nbFetch_(urls, 0).forEach(function (o) { rows = rows.concat(nbBody_(o).list || []); });
  }
  var cells = {};
  rows.forEach(function (x) { var la = +x.latitude, lo = +x.longitude; if (!(la > 33 && la < 39 && lo > 124 && lo < 132)) return;
    (cells[nbPkKey_(la, lo)] = cells[nbPkKey_(la, lo)] || []).push([x.prkplceNm, +la.toFixed(5), +lo.toFixed(5), x.prkplceSe, x.parkingchrgeInfo, +x.basicTime || 0, +x.basicCharge || 0, +x.addUnitTime || 0, +x.addUnitCharge || 0,
      x.weekdayOperOpenHhmm, x.weekdayOperColseHhmm, x.satOperOperOpenHhmm, x.satOperCloseHhmm, x.holidayOperOpenHhmm, x.holidayCloseOpenHhmm, +x.prkcmprt || 0, x.rdnmadr || x.lnmadr || '', x.phoneNumber || '']); });
  var c = CacheService.getScriptCache(), keys = Object.keys(cells), batch = {};
  keys.forEach(function (kk, i) { batch[kk] = JSON.stringify(cells[kk]); if (Object.keys(batch).length >= 200 || i === keys.length - 1) { try { c.putAll(batch, 21600); } catch (e) {} batch = {}; } });
  c.put('pk:built', String(rows.length), 21600);
  var P = PropertiesService.getScriptProperties();
  if (!P.getProperty('NB_PK_TRIGGER')) { try { ScriptApp.newTrigger('nbParkBuild').timeBased().everyHours(6).create(); P.setProperty('NB_PK_TRIGGER', '1'); } catch (e) {} }
  return { rows: rows.length, cells: keys.length };
}
function nbPark_(lat, lon, r) {
  var c = CacheService.getScriptCache(), all = nbPkNasList_(lat, lon);
  if (!all) {
  if (!c.get('pk:built')) { var L = LockService.getScriptLock(); if (L.tryLock(1000)) { try { if (!c.get('pk:built')) nbParkFetch_(); } finally { L.releaseLock(); } } else return { building: true, list: [] }; }
  var a = Math.floor(lat * NB_PK_CELL_), b = Math.floor(lon * NB_PK_CELL_), keys = [];
  for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) keys.push('pk:' + (a + i) + ':' + (b + j));
  var got = c.getAll(keys); all = [];
  keys.forEach(function (kk) { if (got[kk]) all = all.concat(JSON.parse(got[kk])); });
  }
  var wd = +kstFmt_(new Date(), 'u');   // 1 월 … 7 일
  return { list: all.map(function (x) { return { name: x[0], dist: nbDist_(lat, lon, x[1], x[2]), se: x[3], fee: x[4], bt: x[5], bc: x[6], at: x[7], ac: x[8],
      open: wd === 7 ? [x[13], x[14]] : wd === 6 ? [x[11], x[12]] : [x[9], x[10]], cap: x[15], addr: x[16], tel: x[17], lat: x[1], lon: x[2] }; })
    .filter(function (x) { return x.dist <= Math.max(r, 1000); }).sort(function (p, q) { return p.dist - q.dist; }).slice(0, 6) };
}

/* ── 따릉이 (서울 열린데이터 bikeList, 키 SEOUL_BIKE_KEY) — 받은 목록을 2km 칸으로 1분 캐시 ── */
function nbBike_(lat, lon, r) {
  var key = PropertiesService.getScriptProperties().getProperty('SEOUL_BIKE_KEY'); if (!key || !nbIn_(NB_SEOUL_, lat, lon)) return null;
  var c = CacheService.getScriptCache(), a = Math.floor(lat * NB_PK_CELL_), b = Math.floor(lon * NB_PK_CELL_), keys = [];
  for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) keys.push('bk:' + (a + i) + ':' + (b + j));
  var got = c.getAll(keys.concat(['bk:at'])), all = [];
  if (!got['bk:at']) {
    var base = 'http://openapi.seoul.go.kr:8088/' + encodeURIComponent(key) + '/json/bikeList/';
    var R = nbFetch_([1, 1001, 2001, 3001].map(function (s) { return base + s + '/' + (s + 999) + '/'; }), 0), rows = [], err = '';
    R.forEach(function (o) { if (!o || o.err) { err = o ? o.err : '응답 없음'; return; } var x = o.j.rentBikeStatus; if (x && x.row) rows = rows.concat(x.row); else if (o.j.CODE || (o.j.RESULT || {}).CODE) err = (o.j.MESSAGE || (o.j.RESULT || {}).MESSAGE || ''); });
    if (!rows.length) return { err: err || '따릉이 자료가 없어요', list: [] };
    var cells = {}; rows.forEach(function (x) { var la = +x.stationLatitude, lo = +x.stationLongitude, kk = 'bk:' + Math.floor(la * NB_PK_CELL_) + ':' + Math.floor(lo * NB_PK_CELL_);
      (cells[kk] = cells[kk] || []).push([String(x.stationName).replace(/^\d+\.\s*/, ''), la, lo, +x.parkingBikeTotCnt || 0, +x.rackTotCnt || 0]); });
    var put = { 'bk:at': '1' }; Object.keys(cells).forEach(function (kk) { put[kk] = JSON.stringify(cells[kk]); }); try { c.putAll(put, 60); } catch (e) {}
    got = put;
  }
  keys.forEach(function (kk) { if (got[kk]) all = all.concat(JSON.parse(got[kk])); });
  return { list: all.map(function (x) { return { name: x[0], dist: nbDist_(lat, lon, x[1], x[2]), bikes: x[3], racks: x[4], lat: x[1], lon: x[2] }; })
    .filter(function (x) { return x.dist <= r; }).sort(function (p, q) { return p.dist - q.dist; }).slice(0, 5) };
}

/* ── 역 갈아타는 길 (국토교통부_철도역 환승 이동경로 정보, odcloud 15130556 — 엘리베이터로 가는 길만) ──
 *  cond[역명::LIKE] 로만 찾아짐(EQ 는 0건). 경로 번호가 없어 환승이동순서가 1로 돌아가는 곳에서 나눔. 첫 줄 = 출발 노선·방향, 마지막 줄 = 도착 */
var NB_XFER_URL_ = 'https://api.odcloud.kr/api/15130556/v1/uddi:26d9d0f2-a4fb-489c-b4b7-dfc6e50ecf76';
function nbXfer_(st) {
  var nm = nbNm_(st); if (!nm) return { list: [] };
  var c = CacheService.getScriptCache(), ck = 'xf:' + nm, h = c.get(ck); if (h) return JSON.parse(h);
  var o = nbFetch_([NB_XFER_URL_ + '?serviceKey=' + nbKey_() + '&page=1&perPage=300&returnType=JSON&' + encodeURIComponent('cond[역명::LIKE]') + '=' + encodeURIComponent(nm)], 0)[0];
  if (!o || o.err) return { err: nbErrKo_(o ? o.err : '응답 없음'), list: [] };
  if (!o.j.data) return { err: nbErrKo_(o.j.msg || o.j.message || '알 수 없는 응답'), list: [] };
  var rows = o.j.data.filter(function (x) { return nbNm_(x['역명']) === nm; }), paths = [], cur = null;
  rows.forEach(function (x) {
    var n = +x['환승이동순서'];
    if (!cur || n <= 1 || n <= cur.last) { cur = { line: String(x['선명'] || ''), steps: [], last: 0 }; paths.push(cur); }
    cur.steps.push({ t: String(x['환승이동내용'] || ''), d: String(x['이동내용상세'] || '') }); cur.last = n;
  });
  var out = { list: paths.map(function (p) { return { line: p.line, from: p.steps[0].t, to: p.steps[p.steps.length - 1].t, steps: p.steps }; }) };
  try { c.put(ck, JSON.stringify(out), 21600); } catch (e) {}
  return out;
}
/* 역 이름 검색용 목록: [이름, 지역, 노선…] (FAST_DATA_ 의 역 전부) */
function nbStList_() {
  var S = FAST_DATA_.S, LN = FAST_DATA_.L, seen = {}, out = [];
  Object.keys(S).forEach(function (k) { var nm = k.split('|').pop(), reg = k.indexOf('|') > 0 ? k.split('|')[0] : '수도권'; if (seen[reg + nm]) return; seen[reg + nm] = 1;
    out.push([nm, reg].concat(S[k].slice(2).map(function (i) { return nbLineName_(LN[i]); }))); });
  return out;
}
/* ── 목적지 길 안내 (서울특별시_대중교통환승경로 조회 서비스, data.go.kr 15000414 — ws.bus.go.kr/api/rest/pathinfo, 같은 공공데이터 키) ──
 *  place {q}: 역(FAST_DATA_) + 서울시 장소 검색(getLocationInfo) → [{name, lat, lon, kind}]
 *  path {lat, lon, x, y, name}: 지하철+버스 경로(getPathInfoByBusNSub) 3개, 경로마다 첫 탈것의 실시간 도착 */
var NB_PATH_ = 'http://ws.bus.go.kr/api/rest/pathinfo/';
function nbPlace_(q) {
  q = String(q || '').trim(); if (!q) return { list: [] };
  var nm = nbNm_(q), out = [], S = FAST_DATA_.S;
  Object.keys(S).forEach(function (k) { var n = k.split('|').pop(); if (n.indexOf(nm) >= 0 && out.length < 6) out.push({ name: n + '역', lat: S[k][0], lon: S[k][1], kind: 'st', reg: k.indexOf('|') > 0 ? k.split('|')[0] : '수도권' }); });
  var b = nbBody_(nbFetch_([nbQ_(NB_PATH_ + 'getLocationInfo?serviceKey=' + nbKey_(), { stSrch: q, resultType: 'json' })], 3600)[0]);
  if (!b.err) b.list.slice(0, 15).forEach(function (x) { var la = +x.gpsY, lo = +x.gpsX; if (/\(가상\)/.test(x.poiNm)) return;   // '서울역(가상)' 같은 가상 지점은 뺌 (목적지가 엉뚱하게 잡혔음)
    if (la && lo && !out.some(function (o) { return o.name === x.poiNm; })) out.push({ name: String(x.poiNm), lat: la, lon: lo, kind: 'poi', addr: String(x.addr || '') }); });
  return { list: out, err: b.err && !out.length ? b.err : undefined };
}
var NB_SUBNM_ = /호선|선$|철도|GTX|경전철|신분당|분당|중앙|경춘|경강|서해|우이|신림|김포|에버라인|의정부/;
function nbPath_(q) {
  var d = Math.round(nbDist_(+q.lat, +q.lon, +q.y, +q.x));
  if (d < 600) return { here: true, dist: d, paths: [] };   // 바로 근처: 서울시 길 찾기는 출발·도착이 가까우면 'XML Parsing Error' 를 돌려줌 (기흥역에서 기흥역)
  var b = nbBody_(nbFetch_([nbQ_(NB_PATH_ + 'getPathInfoByBusNSub?serviceKey=' + nbKey_(), { startX: q.lon, startY: q.lat, endX: q.x, endY: q.y, resultType: 'json' })], 60)[0]);
  if (b.err) return { err: /XML Parsing|결과가 없|NODATA/i.test(b.err) ? '서울시 길 찾기에 이 구간 경로가 없어요' : b.err, dist: d, paths: [] };
  var paths = b.list.slice(0, 3).map(function (it) {
    var legs = nbArr_(it.pathList).map(function (l) {
      var no = String(l.routeNm || ''), sub = NB_SUBNM_.test(no) && !/^\d+$/.test(no);
      return { kind: sub ? 'sub' : 'bus', no: no, rid: String(l.routeId || ''), from: String(l.fname || ''), to: String(l.tname || ''), fid: String(l.fid || ''),
        fx: +l.fx, fy: +l.fy, tx: +l.tx, ty: +l.ty };
    });
    return { time: +it.time || 0, dist: +it.distance || 0, legs: legs };
  });
  paths.forEach(function (p) { var l = p.legs[0]; if (!l) return; try { p.live = l.kind === 'sub' ? nbLiveSub_(l) : nbLiveBus_(l); } catch (e) {} });
  paths.forEach(function (p) { p.legs.forEach(function (l) { try { var g = nbLegPts_(l); if (g) { l.pts = g; if (!(l.fy > 0)) { l.fy = g[0][0]; l.fx = g[0][1]; } if (!(l.ty > 0)) { l.ty = g[g.length - 1][0]; l.tx = g[g.length - 1][1]; } } } catch (e) {} }); });   // 지도 선: 노선을 따라 (지하철 구간은 좌표 없이 와서 역 좌표로 채움)
  paths.forEach(function (p) {   // 거리: 서울시 값이 실제보다 훨씬 작게 올 때가 있음(기흥 → 신논현 '2.8km') → 지도 선 길이로 다시 셈
    var prev = [+q.lat, +q.lon], g = 0, add = function (a) { if (a && a[0] > 0) { g += nbDist_(prev[0], prev[1], a[0], a[1]); prev = a; } };
    p.legs.forEach(function (l) { add([l.fy, l.fx]); (l.pts || []).forEach(add); add([l.ty, l.tx]); });
    add([+q.y, +q.x]);
    if (g > 0 && p.dist < g * 0.7) p.dist = Math.round(g);
  });
  return { paths: paths, at: kstFmt_(new Date(), 'HH:mm:ss') };
}
/* 길 안내 지도 선 (서이사님: '지하철 라인, 도로 라인에 따라'): 지하철 = 노선 순서표(NB_LINES_)의 역 좌표를 차례로,
 *  서울 버스 = 노선 도로 모양(busRouteInfo/getRoutePath)에서 타는 곳~내리는 곳만. 못 찾으면 null(앱은 곧은 선) */
function nbLegPts_(l) {
  if (l.kind === 'sub') {
    var a = nbNm_(l.from), b = nbNm_(l.to), S = FAST_DATA_.S, best = null;
    NB_LINES_.forEach(function (L) {
      var i = L.st.indexOf(a), j = L.st.indexOf(b); if (i < 0 || j < 0) return;
      var seg = i <= j ? L.st.slice(i, j + 1) : L.st.slice(j, i + 1).reverse();
      if (L.loop) { var n = L.st.length, k = Math.abs(j - i); if (n - k < k) { seg = []; var dn = j > i ? -1 : 1; for (var x = i; ; x = (x + dn + n) % n) { seg.push(L.st[x]); if (x === j) break; } } }
      var mine = l.no.indexOf(L.n.replace(/선$/, '')) >= 0 || L.n.indexOf(l.no.replace(/선$/, '')) >= 0;
      if (!best || (mine && !best.mine) || (mine === best.mine && seg.length < best.seg.length)) best = { seg: seg, mine: mine };
    });
    if (!best) return null;
    var pts = best.seg.map(function (n) { var v = S[n]; return v ? [v[0], v[1]] : null; }).filter(Boolean);
    return pts.length >= 2 ? pts : null;
  }
  if (!(l.fy > 0) || !(l.ty > 0)) return null;
  var cut = function (P) {   // 노선 모양에서 타는 곳~내리는 곳만
    var near = function (la, lo, from) { var bi = -1, bd = 1e9; for (var i = from; i < P.length; i++) { var d = nbDist_(la, lo, P[i][0], P[i][1]); if (d < bd) { bd = d; bi = i; } } return bd < 400 ? bi : -1; };
    var fi = near(l.fy, l.fx, 0); if (fi < 0) return null; var ti = near(l.ty, l.tx, fi + 1); if (ti < 0) return null;
    var seg = P.slice(fi, ti + 1), step = Math.ceil(seg.length / 200), out = seg.filter(function (q, i) { return i % step === 0 || i === seg.length - 1; });
    return out.length >= 2 ? out.map(function (q) { return [Math.round(q[0] * 1e5) / 1e5, Math.round(q[1] * 1e5) / 1e5]; }) : null;
  };
  var pts = (function (P) { return P.length ? cut(P) : null; })(l.rid ? (function () {
    var r = nbBody_(nbFetch_([nbQ_('http://ws.bus.go.kr/api/rest/busRouteInfo/getRoutePath?serviceKey=' + nbKey_(), { busRouteId: l.rid, resultType: 'json' })], 21600)[0]);
    return r.err ? [] : r.list.map(function (x) { return [+x.gpsY, +x.gpsX]; }).filter(function (q) { return q[0] > 30; });
  })() : []);
  if (pts) return pts;
  // 경기 버스(5001·5003A 등)는 서울시 노선 모양이 없음 → 경기도 노선 모양(번호로 노선 찾기)
  var k = nbKey_(), kw = String(l.no || '').replace(/\(.*?\)/g, '').replace(/[가-힣]+$/, '').replace(/번$/, '').trim(), ids = l.rid ? [String(l.rid)] : [];
  if (kw) { var R = nbBody_(nbFetch_([nbQ_('https://apis.data.go.kr/6410000/busrouteservice/v2/getBusRouteListv2?serviceKey=' + k, { keyword: kw, format: 'json' })], 21600)[0], 'busRouteList');
    (R.list || []).filter(function (x) { return String(x.routeName).replace(/\(.*?\)/g, '') === kw; }).forEach(function (x) { if (ids.indexOf(String(x.routeId)) < 0) ids.push(String(x.routeId)); }); }
  ids = ids.slice(0, 5); if (!ids.length) return null;
  var L = nbFetch_(ids.map(function (id) { return nbQ_('https://apis.data.go.kr/6410000/busrouteservice/v2/getBusRouteLineListv2?serviceKey=' + k, { routeId: id, format: 'json' }); }), 21600);
  for (var i = 0; i < L.length; i++) {
    var b = nbBody_(L[i], 'busRouteLineList'); if (b.err || !b.list.length) continue;
    var g = cut(b.list.map(function (x) { return [+x.y, +x.x]; }).filter(function (q) { return q[0] > 30; })); if (g) return g;
  }
  return null;
}
/* 첫 지하철: 탈 역 실시간 도착 중 그 노선·가는 쪽(내릴 역 방향) 열차 */
function nbLiveSub_(l) {
  var st = nbNm_(l.from), to = nbNm_(l.to), A = nbSeoulArr_(st);
  var L = NB_LINES_.filter(function (L) { return L.st.indexOf(st) >= 0 && L.st.indexOf(to) >= 0 && (l.no.indexOf(L.n.replace(/선$/, '')) >= 0 || L.n.indexOf(l.no.replace(/선$/, '')) >= 0); })[0]
    || NB_LINES_.filter(function (L) { return L.st.indexOf(st) >= 0 && L.st.indexOf(to) >= 0; })[0];
  if (!L) return { list: A.list.slice(0, 2).map(nbTrain_), at: A.at };
  var bi = L.st.indexOf(st), ti = L.st.indexOf(to), dn = ti > bi ? 1 : -1;
  var mine = A.list.filter(function (a) { if (a.sid && a.sid !== L.sid) return false; var t = L.st.indexOf(nbNm_(a.line.split(/\s*-\s*/)[0].replace(/행$/, '').replace(/\s*\(.*$/, '')));
    return L.loop ? (a.updn === (dn > 0 ? '내선' : '외선')) : t >= 0 ? (t - bi) * dn >= (ti - bi) * dn : true; });
  return { list: mine.slice(0, 2).map(nbTrain_), at: A.at, line: L.n };
}
/* 첫 버스: 탈 정류장(좌표로 찾음)의 그 노선 도착 */
function nbLiveBus_(l) {
  var S = nbStopsSeoul_(l.fy, l.fx, 120); if (S.err || !S.list.length) return null;
  var st = S.list.filter(function (x) { return nbNm_(x.name) === nbNm_(l.from); })[0] || S.list.sort(function (a, b) { return a.dist - b.dist; })[0];
  var one = [st]; nbArrSeoul_(one);
  var a = (one[0].arr || []).filter(function (x) { return x.no === l.no || x.rid === l.rid; })[0];
  return a ? { bus: { no: a.no, type: a.type, min: a.min, left: a.left, next: a.next, off: a.off, low: a.low }, stop: st.name, ars: st.ars, at: one[0].at } : { stop: st.name, none: true };
}
/* 즐겨찾기: 지금 근처가 아니어도 고른 역·정류장을 모두 (서이사님: '즐겨찾기 하면 다 나와야') — 앱이 근처에 없는 것만 보냄
 *  items: [{k:'st', n, reg} | {k:'bs', src, id, ars, city, name, lat, lon, dir}], lat/lon: 지금 위치(거리 표시) */
function nbFavs_(q) {
  var me = +q.lat && +q.lon ? [+q.lat, +q.lon] : null, sub = [], bus = [], errs = [];
  var dist = function (la, lo) { return me && la ? Math.round(nbDist_(me[0], me[1], la, lo)) : null; };
  (q.items || []).slice(0, 12).forEach(function (it) {
    if (it.k !== 'st') return;
    var nm = nbNm_(it.n), S = FAST_DATA_.S, LN = FAST_DATA_.L;
    var key = it.reg && it.reg !== '수도권' && S[it.reg + '|' + nm] ? it.reg + '|' + nm : S[nm] ? nm : Object.keys(S).filter(function (k) { return k.split('|').pop() === nm; })[0];
    if (!key) { errs.push("'" + it.n + "' 역을 찾지 못했어요"); return; }
    var v = S[key];
    try { sub.push(nbStation1_({ name: nm, region: key.indexOf('|') > 0 ? key.split('|')[0] : '수도권', dist: dist(v[0], v[1]), lat: v[0], lon: v[1], lines: v.slice(2).map(function (i) { return nbLineName_(LN[i]); }) })); }
    catch (e) { errs.push(it.n + ': ' + e.message); }
  });
  var F = { seoul: nbArrSeoul_, gg: nbArrGG_, tago: nbArrTago_ }, by = {};
  (q.items || []).slice(0, 12).forEach(function (it) {
    if (it.k !== 'bs' || !F[it.src] || !it.id) return;
    (by[it.src] = by[it.src] || []).push({ src: it.src, id: String(it.id), sid: it.sid, name: String(it.name || it.id), ars: String(it.ars || ''), city: it.city, lat: +it.lat || undefined, lon: +it.lon || undefined, dir: it.dir || undefined, dist: dist(+it.lat, +it.lon) });
  });
  Object.keys(by).forEach(function (src) {
    try { F[src](by[src]); } catch (e) { errs.push('버스: ' + e.message); return; }
    by[src].forEach(function (s) { s.arr.sort(function (p, q) { return (p.off ? 1 : 0) - (q.off ? 1 : 0) || (p.min || 999) - (q.min || 999); }); bus.push(s); });
  });
  return { at: kstFmt_(new Date(), 'HH:mm:ss'), subway: sub, bus: bus, err: errs.join(' · ') || undefined };
}
function near_(q) {
  var lat = +q.lat, lon = +q.lon, r = Math.max(200, Math.min(+q.r || 700, 1500));
  if (q.st) {   // 위젯 매개변수로 고정한 역: 그 역 좌표 기준 (수도권 먼저, 없으면 다른 지역 같은 이름)
    var nm = nbNm_(q.st), S = FAST_DATA_.S, key = q.reg && q.reg !== '수도권' && S[q.reg + '|' + nm] ? q.reg + '|' + nm : S[nm] ? nm : Object.keys(S).filter(function (k) { return k.split('|').pop() === nm; })[0];   // 검색에서 고른 지역 먼저 (부산 '시청' 등)
    if (!key) return { err: "'" + q.st + "' 역을 찾지 못했어요" };
    lat = S[key][0]; lon = S[key][1];
  }
  if (!(lat > 33 && lat < 39 && lon > 124 && lon < 132)) return { err: '우리나라 안의 위치가 아니에요' };
  var sub = [], bus = { stops: [] }, errs = [];
  try { sub = nbSubway_(lat, lon, r); } catch (e) { errs.push('지하철: ' + e.message); }
  try { bus = nbBus_(lat, lon, r); if (bus.err) errs.push('버스: ' + bus.err); } catch (e) { errs.push('버스: ' + e.message); }
  var park = null, bike = null;
  if (!q.w) {   // 위젯(w)은 시간 안에 끝나야 해서 지하철·버스만
    try { park = nbPark_(lat, lon, r); } catch (e) { errs.push('주차장: ' + e.message); }
    try { bike = nbBike_(lat, lon, r); } catch (e) { errs.push('따릉이: ' + e.message); }
  }
  var top = sub[0] ? sub[0].name + '역 근처' : bus.stops[0] ? bus.stops[0].name + ' 근처' : '';
  var kk = PropertiesService.getScriptProperties().getProperty('KAKAO_JS_KEY');   // 카카오맵 JavaScript 키(도메인 제한 키라 앱에 줘도 됨) — 저장소에는 넣지 않음
  return { at: kstFmt_(new Date(), 'HH:mm:ss'), me: { lat: lat, lon: lon }, kakao: kk || undefined, place: top, src: bus.src, subway: sub, bus: bus.stops, park: park || undefined, bike: bike || undefined, err: errs.join(' · ') || undefined };
}
/* 공공데이터 API 점검: 지역마다 정류소 → 도착 → 노선 → 버스 위치를 실제로 한 번씩 불러 보고, 활용신청이 빠진 것을 이름으로 알려 준다 */
function nbDiag_() {
  var out = [], add = function (n, ok, msg) { out.push({ name: n, ok: ok, msg: String(msg).slice(0, 90) }); };
  var P = PropertiesService.getScriptProperties();
  var s = nbSeoulArr_('마곡나루'); add('서울 지하철 실시간', !s.nokey && !s.err, s.nokey ? 'SEOUL_SUBWAY_KEY 없음' : s.err || '열차 ' + s.list.length + '대');
  if (!P.getProperty('DATA_GO_KR_KEY')) { add('공공데이터 키', false, 'DATA_GO_KR_KEY 없음'); return out; }
  var F = { seoul: [nbStopsSeoul_, nbArrSeoul_], gg: [nbStopsGG_, nbArrGG_], tago: [nbStopsTago_, nbArrTago_] };
  [['서울 버스', 'seoul', 37.5668, 126.8273], ['경기 버스', 'gg', 37.2752, 127.1159], ['TAGO 버스(부산)', 'tago', 35.1151, 129.0422]].forEach(function (z) {
    var S = F[z[1]][0](z[2], z[3], 500); add(z[0] + ' · 정류소', !S.err, S.err || S.list.length + '곳'); if (S.err || !S.list.length) return;
    var st = S.list.slice(0, 2); F[z[1]][1](st); var t = st.filter(function (x) { return x.arr && x.arr.length; })[0] || st[0];
    add(z[0] + ' · 도착정보', !t.err, t.err || t.arr.length + '개 노선'); var a = (t.arr || [])[0]; if (!a) return;
    var R = nbRoute_({ src: z[1], rid: a.rid, city: t.city, stop: t.id, ord: a.ord, name: t.name });
    add(z[0] + ' · 노선', !!R.stops, R.stops ? R.stops.length + '개 정류장' : R.err);
    if (R.stops) add(z[0] + ' · 버스위치', !R.err, R.err || R.buses.length + '대');
  });
  var tt = ttApi_('GetKwrdFndSubwaySttnList', { subwayStationName: '서면' }); add('TAGO 지하철 시간표', !!(tt && tt.length), tt ? tt.length + '곳' + (tt.length ? ' (' + tt.map(function (a) { return a.subwayRouteName; }).join(', ') + ')' : '') : '응답 없음');
  nbProbe_().forEach(function (x) { out.push(x); });
  return out;
}
/* 새로 신청한 API 를 한 번씩 불러 실제 응답 칸 이름을 본다 (기능을 만들기 전 확인용 — 결과 화면을 Claude 에게 보내면 됨) */
function nbProbe_() {
  var k = nbKey_(), P = PropertiesService.getScriptProperties(), d = kstFmt_(new Date(), 'yyyyMMdd');
  var T = [
    ['길 안내 · 장소 검색', nbQ_('http://ws.bus.go.kr/api/rest/pathinfo/getLocationInfo?serviceKey=' + k, { stSrch: '서울역', resultType: 'json' })],
    ['길 안내 · 마곡나루→서울역', nbQ_('http://ws.bus.go.kr/api/rest/pathinfo/getPathInfoByBusNSub?serviceKey=' + k, { startX: 126.8273, startY: 37.5668, endX: 126.9707, endY: 37.5547, resultType: 'json' })],
    ['주차장 표준데이터', nbQ_('http://api.data.go.kr/openapi/tn_pubr_prkplce_info_api?serviceKey=' + k, { pageNo: 1, numOfRows: 2, type: 'json' })],
  ];
  var bike = P.getProperty('SEOUL_BIKE_KEY');
  if (bike) T.push(['따릉이 대여소', 'http://openapi.seoul.go.kr:8088/' + encodeURIComponent(bike) + '/json/bikeList/1/2/']);
  var R = nbFetch_(T.map(function (t) { return t[1]; }), 0);
  var out = T.map(function (t, i) {
    var o = R[i]; if (!o || o.err) return { name: '확인 · ' + t[0], ok: false, msg: nbErrKo_(o ? o.err : '응답 없음') };
    var j = o.j, sr = j.OpenAPI_ServiceResponse; if (sr) return { name: '확인 · ' + t[0], ok: false, msg: nbErrKo_((sr.cmmMsgHeader || sr).returnAuthMsg || '인증 오류') };
    var s = JSON.stringify(j), code = (s.match(/"(?:resultCode|CODE)"\s*:\s*"?([\w-]+)/) || [])[1] || '', msg = (s.match(/"(?:resultMsg|MESSAGE)"\s*:\s*"([^"]*)/) || [])[1] || '';
    var item = (s.match(/"(?:pathList|item|row|itemList)"\s*:\s*\[?\s*(\{[^{}]*\})/) || [])[1] || '';   // 서울 길 안내는 itemList·pathList
    var keys = item ? Object.keys(JSON.parse(item)).join(',') : '';
    return { name: '확인 · ' + t[0], ok: !!item, msg: (code ? code + ' ' : '') + msg + (keys ? ' · 칸: ' + keys : ' · ' + s.slice(0, 120)) };
  });
  if (!bike) out.push({ name: '확인 · 따릉이 대여소', ok: false, msg: '스크립트 속성 SEOUL_BIKE_KEY 없음' });
  return out;
}

/* FAST_DATA 시작 — scripts/build_fast.py 가 만든다. 손으로 고치지 않기.
 *  L: 노선(지역|노선), S: 역 이름(부산·대구는 "부산|서면") → [위도, 경도, 노선번호…], F: [노선, 역, 종착역, 갈아탈 노선, 갈아탄 뒤 첫 역, 칸-문] */
var FAST_DATA_ = {"L":["수도권|신분당선","수도권|용인에버라인","수도권|공항철도","수도권|8호선","수도권|4호선","대구|1호선","대구|2호선","대구|3호선","부산|1호선","부산|2호선","부산|3호선","부산|4호선","부산|부산김해경전철","수도권|1호선","수도권|2호선","수도권|3호선","수도권|5호선","수도권|6호선","수도권|7호선","수도권|9호선","수도권|우이신설","수도권|의정부경전철","수도권|자기부상","수도권|인천1호선","수도권|인천2호선","수도권|수인분당","수도권|경의중앙","수도권|경춘","수도권|경강","대구|대경선","부산|동해"],"S":{"신사":[37.5161,127.0198,0,15],"논현":[37.5111,127.0214,0,18],"신논현":[37.5046,127.0245,0,19],"강남":[37.4974,127.0279,0,14],"양재":[37.4845,127.0341,0,15],"양재시민의숲":[37.471,127.0384,0],"청계산입구":[37.4487,127.0543,0],"판교":[37.3957,127.1112,0,28],"정자":[37.3682,127.1084,0,25],"미금":[37.3512,127.1089,0,25],"동천":[37.3387,127.1028,0],"수지구청":[37.323,127.0956,0],"성복":[37.314,127.0808,0],"상현":[37.2987,127.0696,0],"광교중앙":[37.2877,127.0526,0],"광교":[37.3017,127.0449,0],"기흥":[37.2755,127.117,1,25],"강남대":[37.2702,127.1261,1],"지석":[37.2697,127.1363,1],"어정":[37.275,127.1437,1],"동백":[37.2691,127.1527,1],"초당":[37.2608,127.1595,1],"삼가":[37.2421,127.1682,1],"시청·용인대":[37.2394,127.1789,1],"명지대":[37.2381,127.1903,1],"김량장":[37.2373,127.1986,1],"용인중앙시장":[37.2379,127.2091,1],"고진":[37.2446,127.2142,1],"보평":[37.259,127.2185,1],"둔전":[37.2672,127.2136,1],"전대·에버랜드":[37.2854,127.2195,1],"서울":[37.553,126.9698,2,13,4,26],"공덕":[37.5427,126.9516,2,16,17,26],"홍대입구":[37.5577,126.9265,2,14,26],"디지털미디어시티":[37.5774,126.898,2,17,26],"마곡나루":[37.5658,126.8276,2,19],"김포공항":[37.5621,126.8015,2,16,19],"계양":[37.5718,126.7363,2,23],"검암":[37.5692,126.6735,2,24],"청라국제도시":[37.5565,126.6247,2],"영종":[37.5121,126.5242,2],"운서":[37.4928,126.4937,2],"공항화물청사":[37.459,126.4774,2],"인천공항1터미널":[37.4476,126.4523,2],"인천공항2터미널":[37.4687,126.4334,2],"동구릉":[37.6106,127.1351,3],"구리":[37.6026,127.1407,3,26],"장자호수공원":[37.5872,127.1379,3],"진접":[37.7205,127.2032,4],"오남":[37.7054,127.1916,4],"별내별가람":[37.6678,127.1162,4],"별내":[37.6425,127.1273,3,27],"다산":[37.6244,127.1498,3],"대구|설화명곡":[35.7986,128.4894,5],"대구|화원":[35.8043,128.5004,5],"대구|대곡":[35.8096,128.5126,5],"대구|진천":[35.8138,128.5224,5],"대구|월배":[35.8161,128.5301,5],"대구|상인":[35.8189,128.5376,5],"대구|월촌":[35.8237,128.5455,5],"대구|송현":[35.8311,128.5518,5],"대구|서부정류장":[35.8373,128.5571,5],"대구|대명":[35.8393,128.5653,5],"대구|안지랑":[35.8392,128.574,5],"대구|현충로":[35.8407,128.5808,5],"대구|영대병원":[35.8443,128.5882,5],"대구|교대":[35.8511,128.5906,5],"대구|명덕":[35.8574,128.5909,5,7],"대구|반월당":[35.8639,128.5933,5,6],"대구|중앙로":[35.8709,128.5939,5],"대구|대구":[35.8764,128.5969,5,29],"대구|칠성시장":[35.8762,128.6049,5],"대구|신천":[35.8745,128.6172,5],"대구|동대구":[35.8776,128.6272,5,29],"대구|동구청":[35.8845,128.6323,5],"대구|아양교":[35.8872,128.6396,5],"대구|동촌":[35.886,128.6505,5],"대구|해안":[35.8838,128.6591,5],"대구|방촌":[35.8799,128.6698,5],"대구|용계":[35.8763,128.6814,5],"대구|율하":[35.8698,128.6928,5],"대구|신기":[35.8668,128.7017,5],"대구|반야월":[35.8659,128.7137,5],"대구|각산":[35.8679,128.7238,5],"대구|안심":[35.8712,128.7338,5],"대구|대구한의대병원":[35.8717,128.7508,5],"대구|부호":[35.9003,128.8031,5],"대구|하양":[35.9094,128.8175,5],"대구|문양":[35.8641,128.437,6],"대구|다사":[35.865,128.4583,6],"대구|대실":[35.8573,128.4656,6],"대구|강창":[35.8531,128.479,6],"대구|계명대":[35.8515,128.492,6],"대구|성서산업단지":[35.8518,128.5072,6],"대구|이곡":[35.8506,128.5158,6],"대구|용산":[35.8491,128.5288,6],"대구|죽전":[35.8504,128.5371,6],"대구|감삼":[35.8543,128.5479,6],"대구|두류":[35.8572,128.5555,6],"대구|내당":[35.8602,128.5646,6],"대구|반고개":[35.8623,128.5728,6],"대구|청라언덕":[35.865,128.5823,6,7],"대구|경대병원":[35.8631,128.6032,6],"대구|대구은행":[35.8599,128.614,6],"대구|범어":[35.8591,128.6257,6],"대구|수성구청":[35.8587,128.636,6],"대구|만촌":[35.8588,128.645,6],"대구|담티":[35.8548,128.6542,6],"대구|연호":[35.8465,128.6719,6],"대구|수성알파시티":[35.8427,128.68,6],"대구|고산":[35.843,128.6934,6],"대구|신매":[35.8408,128.705,6],"대구|사월":[35.8371,128.7152,6],"대구|정평":[35.8341,128.7287,6],"대구|임당":[35.8341,128.7411,6],"대구|영남대":[35.8364,128.753,6],"대구|칠곡경대병원":[35.9584,128.5599,7],"대구|학정":[35.9516,128.5592,7],"대구|팔거":[35.944,128.5583,7],"대구|동천":[35.9377,128.5567,7],"대구|칠곡운암":[35.9315,128.5545,7],"대구|구암":[35.9257,128.5503,7],"대구|태전":[35.9196,128.5474,7],"대구|매천":[35.9126,128.5434,7],"대구|매천시장":[35.9044,128.5458,7],"대구|팔달":[35.8978,128.5468,7],"대구|공단":[35.892,128.5536,7],"대구|만평":[35.8899,128.561,7],"대구|팔달시장":[35.8888,128.5679,7],"대구|원대":[35.8879,128.5744,7],"대구|북구청":[35.8838,128.5814,7],"대구|달성공원":[35.8757,128.5821,7],"대구|서문시장":[35.8697,128.5822,7],"대구|남산":[35.8567,128.5835,7],"대구|건들바위":[35.8554,128.5997,7],"대구|대봉교":[35.855,128.6064,7],"대구|수성시장":[35.8543,128.616,7],"대구|수성구민운동장":[35.8524,128.6251,7],"대구|어린이세상":[35.8452,128.6245,7],"대구|황금":[35.8391,128.6239,7],"대구|수성못":[35.8314,128.6232,7],"대구|지산":[35.8252,128.632,7],"대구|범물":[35.8208,128.6401,7],"대구|용지":[35.8183,128.6465,7],"부산|다대포해수욕장":[35.0482,128.9659,8],"부산|다대포항":[35.0573,128.9712,8],"부산|낫개":[35.0652,128.9797,8],"부산|신장림":[35.0742,128.9765,8],"부산|장림":[35.0816,128.9773,8],"부산|동매":[35.0898,128.974,8],"부산|신평":[35.0956,128.9606,8],"부산|하단":[35.1061,128.9667,8],"부산|당리":[35.1033,128.9742,8],"부산|사하":[35.0997,128.9833,8],"부산|괴정":[35.1,128.9925,8],"부산|대티":[35.1031,128.9997,8],"부산|서대신":[35.1108,129.0119,8],"부산|동대신":[35.1106,129.0176,8],"부산|토성":[35.1008,129.0197,8],"부산|자갈치":[35.0975,129.0269,8],"부산|남포":[35.0978,129.0347,8],"부산|중앙":[35.1039,129.0364,8],"부산|부산":[35.1153,129.0397,8],"부산|초량":[35.1211,129.043,8],"부산|부산진":[35.1278,129.0478,8],"부산|좌천":[35.1342,129.0542,8,30],"부산|범일":[35.1414,129.0594,8],"부산|범내골":[35.1472,129.0592,8],"부산|서면":[35.1578,129.0592,8,9],"부산|부전":[35.1625,129.0628,8,30],"부산|양정":[35.173,129.0712,8],"부산|시청":[35.1797,129.0767,8],"부산|연산":[35.1861,129.0817,8,10],"부산|교대":[35.1958,129.08,8,30],"부산|동래":[35.2056,129.0785,8,11,30],"부산|명륜":[35.2122,129.0794,8],"부산|온천장":[35.2206,129.0867,8],"부산|부산대":[35.23,129.0894,8],"부산|장전":[35.2381,129.0881,8],"부산|구서":[35.2474,129.0913,8],"부산|두실":[35.2569,129.0914,8],"부산|남산":[35.2653,129.0925,8],"부산|범어사":[35.2733,129.0927,8],"부산|노포":[35.2836,129.095,8],"부산|장산":[35.17,129.1769,9],"부산|중동":[35.1667,129.1689,9],"부산|해운대":[35.1635,129.1586,9],"부산|동백":[35.1615,129.1479,9],"부산|벡스코":[35.1691,129.1384,9,30],"부산|센텀시티":[35.1689,129.1318,9],"부산|민락":[35.1672,129.1219,9],"부산|수영":[35.1658,129.1148,9,10],"부산|광안":[35.1579,129.1132,9],"부산|금련산":[35.1499,129.111,9],"부산|남천":[35.1422,129.108,9],"부산|경성대·부경대":[35.1376,129.1005,9],"부산|대연":[35.1351,129.0922,9],"부산|못골":[35.1347,129.0844,9],"부산|지게골":[35.1356,129.0744,9],"부산|문현":[35.1391,129.0674,9],"부산|국제금융센터·부산은행":[35.1458,129.0667,9],"부산|전포":[35.1531,129.0653,9],"부산|부암":[35.1574,129.0502,9],"부산|가야":[35.1559,129.0428,9],"부산|동의대":[35.1541,129.0325,9],"부산|개금":[35.1532,129.0206,9],"부산|냉정":[35.1512,129.0123,9],"부산|주례":[35.1505,129.0031,9],"부산|감전":[35.1555,128.9911,9],"부산|사상":[35.1622,128.9847,9,12],"부산|덕포":[35.1738,128.9839,9],"부산|모덕":[35.1804,128.9856,9],"부산|모라":[35.1897,128.9886,9],"부산|구남":[35.1968,128.9949,9],"부산|구명":[35.2025,128.9993,9],"부산|덕천":[35.2101,129.0053,9,10],"부산|수정":[35.2234,129.0092,9],"부산|화명":[35.2358,129.0139,9],"부산|율리":[35.2467,129.0129,9],"부산|동원":[35.2586,129.0124,9],"부산|금곡":[35.2673,129.0169,9],"부산|호포":[35.281,129.0175,9],"부산|증산":[35.3083,129.0103,9],"부산|부산대양산캠퍼스":[35.317,129.0138,9],"부산|남양산":[35.3253,129.0194,9],"부산|양산":[35.3385,129.0264,9],"부산|망미":[35.1715,129.1082,10],"부산|배산":[35.1735,129.0955,10],"부산|물만골":[35.1768,129.0857,10],"부산|거제":[35.1886,129.0739,10,30],"부산|종합운동장":[35.1912,129.0675,10],"부산|사직":[35.199,129.065,10],"부산|미남":[35.2055,129.0681,10,11],"부산|만덕":[35.213,129.0365,10],"부산|남산정":[35.2133,129.0239,10],"부산|숙등":[35.212,129.0128,10],"부산|구포":[35.2064,128.9963,10],"부산|강서구청":[35.2112,128.9818,10],"부산|체육공원":[35.2126,128.9689,10],"부산|대저":[35.2134,128.9607,10,12],"부산|수안":[35.2018,129.0838,11],"부산|낙민":[35.2002,129.0908,11],"부산|충렬사":[35.1999,129.0976,11],"부산|명장":[35.205,129.1016,11],"부산|서동":[35.2133,129.1077,11],"부산|금사":[35.2158,129.1152,11],"부산|반여농산물시장":[35.2178,129.124,11],"부산|석대":[35.2182,129.1372,11],"부산|영산대":[35.2258,129.1462,11],"부산|윗반송":[35.2325,129.154,11],"부산|고촌":[35.236,129.1605,11],"부산|안평":[35.2373,129.1718,11],"부산|괘법르네시떼":[35.1633,128.9777,12],"부산|서부산유통지구":[35.1664,128.9549,12],"부산|공항":[35.1719,128.9486,12],"부산|덕두":[35.182,128.9542,12],"부산|등구":[35.1961,128.9636,12],"부산|평강":[35.2141,128.9508,12],"부산|대사":[35.2177,128.9384,12],"부산|불암":[35.2222,128.9279,12],"부산|지내":[35.2275,128.9237,12],"부산|김해대학":[35.229,128.9156,12],"부산|인제대":[35.2281,128.9017,12],"부산|김해시청":[35.2271,128.8904,12],"부산|부원":[35.2265,128.8839,12],"부산|봉황":[35.2273,128.8743,12],"부산|수로왕릉":[35.2328,128.8721,12],"부산|박물관":[35.2401,128.8719,12],"부산|연지공원":[35.2497,128.8693,12],"부산|장신대":[35.2596,128.8671,12],"부산|가야대":[35.2667,128.8651,12],"청량리":[37.5801,127.0451,13,26],"제기동":[37.5781,127.0349,13],"신설동":[37.5761,127.0247,13,14,20],"동묘앞":[37.5733,127.0165,13,17],"동대문":[37.5716,127.0107,13,4],"종로5가":[37.571,127.0019,13],"종로3가":[37.5704,126.9921,13,15,16],"종각":[37.5702,126.9831,13],"시청":[37.5652,126.9772,13,14],"을지로입구":[37.566,126.9826,14],"을지로3가":[37.5663,126.9909,14,15],"을지로4가":[37.5666,126.9976,14,16],"동대문역사문화공원":[37.5656,127.0091,14,4,16],"신당":[37.5657,127.0194,14,17],"상왕십리":[37.5644,127.0293,14],"왕십리":[37.5613,127.0371,14,16,13,25],"한양대":[37.5558,127.0437,14],"뚝섬":[37.5472,127.0474,14],"성수":[37.5446,127.056,14],"건대입구":[37.5404,127.0692,14,18],"구의":[37.5372,127.0862,14],"강변":[37.5352,127.0947,14],"잠실나루":[37.5207,127.1038,14],"잠실":[37.5133,127.1001,14,3],"잠실새내":[37.5117,127.0862,14],"종합운동장":[37.5111,127.0738,14,19],"삼성":[37.5088,127.0632,14],"선릉":[37.5043,127.0482,14,25],"역삼":[37.5007,127.0364,14],"교대":[37.494,127.0144,14,15],"서초":[37.4919,127.0077,14],"방배":[37.4815,126.9976,14],"사당":[37.4765,126.9816,14,4],"낙성대":[37.4771,126.9636,14],"서울대입구":[37.4812,126.9527,14],"봉천":[37.4824,126.9417,14],"신림":[37.4842,126.9296,14],"신대방":[37.4876,126.9135,14],"구로디지털단지":[37.4853,126.9015,14],"대림":[37.4933,126.895,14,18],"신도림":[37.5088,126.8912,14,13],"문래":[37.518,126.8948,14],"영등포구청":[37.5258,126.8966,14,16],"당산":[37.5348,126.9026,14,19],"합정":[37.55,126.9146,14,17],"신촌":[37.5552,126.9369,14,26],"이대":[37.5567,126.9459,14],"아현":[37.5574,126.9561,14],"충정로":[37.5597,126.9645,14,16],"지축":[37.6482,126.9138,15],"구파발":[37.6366,126.9188,15],"연신내":[37.6193,126.921,15,17],"불광":[37.6102,126.9302,15,17],"녹번":[37.6009,126.9358,15],"홍제":[37.5889,126.9441,15],"무악재":[37.5827,126.9501,15],"독립문":[37.5745,126.9579,15],"경복궁":[37.5758,126.9736,15],"안국":[37.5766,126.9855,15],"충무로":[37.5614,126.9942,15,4],"동대입구":[37.5591,127.0053,15],"약수":[37.5546,127.0109,15,17],"금호":[37.5483,127.0158,15],"옥수":[37.5417,127.0173,15,13],"압구정":[37.5262,127.0285,15],"잠원":[37.513,127.0116,15],"고속터미널":[37.505,127.0049,15,18,19],"남부터미널":[37.4849,127.0163,15],"매봉":[37.4871,127.0469,15],"도곡":[37.4911,127.0557,15,25],"대치":[37.4946,127.0634,15],"학여울":[37.4968,127.0709,15],"대청":[37.4936,127.0795,15],"일원":[37.4839,127.0842,15],"수서":[37.4875,127.1019,15,25],"가락시장":[37.4923,127.1177,15,3],"경찰병원":[37.4958,127.1242,15],"오금":[37.5023,127.1283,15,16],"불암산":[37.6701,127.079,4],"상계":[37.6606,127.0732,4],"노원":[37.6563,127.0632,4,18],"창동":[37.6533,127.0483,4,13],"쌍문":[37.6483,127.0344,4],"수유":[37.6377,127.0254,4],"미아":[37.6264,127.0262,4],"미아사거리":[37.6133,127.0301,4],"길음":[37.6034,127.0251,4],"성신여대입구":[37.5929,127.0169,4,20],"한성대입구":[37.5884,127.006,4],"혜화":[37.5821,127.0019,4],"명동":[37.561,126.9863,4],"회현":[37.5587,126.9783,4],"숙대입구":[37.5448,126.9721,4],"삼각지":[37.5345,126.973,4,17],"신용산":[37.5291,126.9679,4],"이촌":[37.5292,126.968,4,13],"동작":[37.5036,126.9802,4,19],"총신대입구":[37.4875,126.9823,4,18],"남태령":[37.4643,126.9891,4],"방화":[37.5777,126.8128,16],"개화산":[37.5725,126.8068,16],"송정":[37.5612,126.8121,16],"마곡":[37.5587,126.8377,16],"발산":[37.5587,126.8376,16],"우장산":[37.5489,126.8363,16],"화곡":[37.5416,126.8404,16],"까치산":[37.5322,126.8465,16],"신정":[37.525,126.8562,16],"목동":[37.5261,126.8643,16],"오목교":[37.5246,126.875,16],"양평":[37.5256,126.8862,16,26],"영등포시장":[37.5228,126.9051,16],"신길":[37.5176,126.9149,16,13],"여의도":[37.5217,126.9243,16,19],"여의나루":[37.527,126.9328,16],"마포":[37.5397,126.946,16],"애오개":[37.5536,126.9567,16],"서대문":[37.5658,126.9666,16],"광화문":[37.5716,126.9766,16],"청구":[37.5602,127.0138,16,17],"신금호":[37.5545,127.0204,16],"행당":[37.5573,127.0295,16],"마장":[37.5661,127.0429,16],"답십리":[37.5668,127.0527,16],"장한평":[37.5614,127.0646,16],"군자":[37.5571,127.0796,16,18],"아차산":[37.552,127.0896,16],"광나루":[37.5453,127.1035,16],"천호":[37.5386,127.1235,16,3],"강동":[37.5358,127.1325,16],"길동":[37.538,127.1401,16],"굽은다리":[37.5454,127.1428,16],"명일":[37.5513,127.144,16],"고덕":[37.555,127.1542,16],"상일동":[37.5567,127.1664,16],"강일":[37.5575,127.176,16],"미사":[37.5631,127.193,16],"하남풍산":[37.5522,127.2039,16],"하남시청":[37.5417,127.2069,16],"하남검단산":[37.5397,127.2234,16],"응암":[37.5986,126.9156,17],"역촌":[37.6061,126.9228,17],"독바위":[37.6184,126.933,17],"구산":[37.6112,126.9173,17],"새절":[37.5911,126.9136,17],"증산":[37.584,126.9098,17],"월드컵경기장":[37.5694,126.8991,17],"마포구청":[37.5635,126.9034,17],"망원":[37.556,126.9101,17],"상수":[37.5477,126.9229,17],"광흥창":[37.5475,126.932,17],"대흥":[37.5477,126.9422,17],"효창공원앞":[37.5393,126.9613,17,26],"녹사평":[37.5347,126.9866,17],"이태원":[37.5345,126.9944,17],"한강진":[37.5396,127.0017,17],"버티고개":[37.5479,127.0069,17],"창신":[37.5798,127.0152,17],"보문":[37.5854,127.0197,17,20],"안암":[37.5863,127.029,17],"고려대":[37.5903,127.0363,17],"월곡":[37.6019,127.0415,17],"상월곡":[37.6064,127.0485,17],"돌곶이":[37.6105,127.0564,17],"석계":[37.6149,127.0659,17,13],"태릉입구":[37.6173,127.0747,17,18],"화랑대":[37.6199,127.0841,17],"봉화산":[37.6174,127.0912,17],"신내":[37.6126,127.1043,17,27],"장암":[37.7002,127.0531,18],"도봉산":[37.6891,127.0465,18,13],"수락산":[37.6778,127.0553,18],"마들":[37.665,127.0577,18],"중계":[37.6451,127.0641,18],"하계":[37.6364,127.068,18],"공릉":[37.6256,127.073,18],"먹골":[37.6106,127.0777,18],"중화":[37.6026,127.0793,18],"상봉":[37.5957,127.0857,18,26,27],"면목":[37.5887,127.0875,18],"사가정":[37.5809,127.0885,18],"용마산":[37.5738,127.0868,18],"중곡":[37.5659,127.0843,18],"어린이대공원":[37.548,127.0747,18],"자양":[37.5316,127.0667,18],"청담":[37.5191,127.0519,18],"강남구청":[37.5172,127.0412,18,25],"학동":[37.5143,127.0317,18],"반포":[37.5082,127.0117,18],"내방":[37.4876,126.9935,18],"이수":[37.4853,126.9818,18],"남성":[37.4847,126.9711,18],"숭실대입구":[37.4963,126.9536,18],"상도":[37.5028,126.9479,18],"장승배기":[37.5048,126.939,18],"신대방삼거리":[37.4997,126.9282,18],"보라매":[37.4999,126.9201,18],"신풍":[37.5001,126.9098,18],"남구로":[37.4862,126.8874,18],"가산디지털단지":[37.4804,126.8827,18,13],"철산":[37.4762,126.8682,18],"광명사거리":[37.4793,126.8549,18],"천왕":[37.4867,126.8387,18],"온수":[37.4921,126.8233,18,13],"암사역사공원":[37.5572,127.1376,3],"암사":[37.5501,127.1275,3],"강동구청":[37.5303,127.1205,3],"몽촌토성":[37.5177,127.1127,3],"석촌":[37.5054,127.107,3,19],"송파":[37.4998,127.1121,3],"문정":[37.4859,127.1225,3],"장지":[37.4786,127.1262,3],"복정":[37.471,127.1267,3,25],"남위례":[37.4628,127.139,3],"산성":[37.4569,127.1499,3],"남한산성입구":[37.4516,127.1598,3],"단대오거리":[37.4451,127.1567,3],"신흥":[37.441,127.1476,3],"수진":[37.4376,127.1409,3],"모란":[37.434,127.1299,3,25],"용답":[37.5621,127.0509,14],"신답":[37.5698,127.047,14],"용두":[37.574,127.0381,14],"도림천":[37.5146,126.8826,14],"양천구청":[37.5123,126.8656,14],"신정네거리":[37.5202,126.8528,14],"둔촌동":[37.5278,127.1362,16],"올림픽공원":[37.5162,127.131,16,19],"방이":[37.5088,127.1261,16],"개롱":[37.4981,127.1348,16],"거여":[37.4932,127.144,16],"마천":[37.495,127.1528,16],"언주":[37.5073,127.0339,19],"선정릉":[37.5103,127.0438,19,25],"삼성중앙":[37.513,127.0533,19],"봉은사":[37.5142,127.0602,19],"삼전":[37.5045,127.0872,19],"석촌고분":[37.5024,127.0966,19],"송파나루":[37.5106,127.1125,19],"한성백제":[37.5164,127.1162,19],"둔촌오륜":[37.5193,127.1386,19],"중앙보훈병원":[37.5288,127.1485,19],"개화":[37.5786,126.7978,19],"공항시장":[37.5637,126.8107,19],"신방화":[37.5675,126.8167,19],"양천향교":[37.5683,126.8414,19],"가양":[37.5611,126.8551,19],"증미":[37.5579,126.8611,19],"등촌":[37.5511,126.8647,19],"염창":[37.5469,126.8747,19],"신목동":[37.5442,126.8831,19],"선유도":[37.5378,126.8939,19],"국회의사당":[37.5281,126.9179,19],"샛강":[37.5173,126.9284,19],"노량진":[37.5137,126.9409,19,13],"노들":[37.5127,126.9531,19],"흑석":[37.5089,126.9636,19],"구반포":[37.5014,126.9872,19],"신반포":[37.5035,126.996,19],"사평":[37.5042,127.0152,19],"북한산우이":[37.6628,127.0127,20],"솔밭공원":[37.6561,127.0133,20],"4.19민주묘지":[37.6495,127.0137,20],"가오리":[37.6416,127.0168,20],"화계":[37.6343,127.0175,20],"삼양":[37.6271,127.0182,20],"삼양사거리":[37.6214,127.0205,20],"솔샘":[37.6204,127.0136,20],"북한산보국문":[37.6123,127.0082,20],"정릉":[37.6028,127.0135,20],"발곡":[37.727,127.0529,21],"회룡":[37.7251,127.0468,21,13],"범골":[37.7287,127.0437,21],"경전철의정부":[37.7373,127.0433,21],"의정부시청":[37.7392,127.0349,21],"흥선":[37.7432,127.0372,21],"의정부중앙":[37.7437,127.0496,21],"동오":[37.7452,127.057,21],"새말":[37.7489,127.0639,21],"경기도청북부청사":[37.7507,127.0715,21],"효자":[37.754,127.0773,21],"곤제":[37.7505,127.0839,21],"어룡":[37.7427,127.0852,21],"송산":[37.7372,127.0873,21],"탑석":[37.7336,127.0889,21],"인천국제공항":[37.4472,126.4525,22],"장기주차장":[37.4438,126.4557,22],"합동청사":[37.4405,126.4587,22],"파라다이스시티":[37.4372,126.4599,22],"워터파크":[37.4292,126.4342,22],"용유":[37.4248,126.4236,22],"검단호수공원":[37.6025,126.6881,23],"신검단중앙":[37.6026,126.6986,23],"아라":[37.5922,126.7133,23],"귤현":[37.5664,126.7425,23],"박촌":[37.5535,126.7449,23],"임학":[37.5451,126.7386,23],"계산":[37.5432,126.7284,23],"경인교대입구":[37.5383,126.7226,23],"작전":[37.5303,126.7225,23],"갈산":[37.5171,126.7216,23],"부평구청":[37.5088,126.7205,23,18],"부평시장":[37.4985,126.7223,23],"부평":[37.4905,126.7234,23,13],"동수":[37.4854,126.7185,23],"부평삼거리":[37.4783,126.7105,23],"간석오거리":[37.4669,126.7079,23],"인천시청":[37.4576,126.7022,23,24],"예술회관":[37.4493,126.701,23],"인천터미널":[37.4419,126.6997,23],"문학경기장":[37.435,126.6984,23],"선학":[37.427,126.6989,23],"신연수":[37.418,126.6939,23],"원인재":[37.4124,126.6879,23,25],"동춘":[37.4047,126.6808,23],"동막":[37.3982,126.6736,23],"캠퍼스타운":[37.3882,126.662,23],"테크노파크":[37.3823,126.6564,23],"지식정보단지":[37.378,126.6454,23],"인천대입구":[37.3862,126.6394,23],"센트럴파크":[37.3928,126.635,23],"국제업무지구":[37.4004,126.6301,23],"송도달빛축제공원":[37.4069,126.6261,23],"검단오류":[37.595,126.628,24],"왕길":[37.595,126.6423,24],"검단사거리":[37.6017,126.6565,24],"마전":[37.5978,126.6672,24],"완정":[37.5929,126.673,24],"독정":[37.5849,126.676,24],"검바위":[37.5611,126.6775,24],"아시아드경기장":[37.5514,126.6771,24],"서구청":[37.5438,126.6768,24],"가정":[37.5248,126.6754,24],"가정중앙시장":[37.5175,126.6768,24],"석남":[37.5072,126.6763,24,18],"서부여성회관":[37.5003,126.6759,24],"인천가좌":[37.49,126.6753,24],"가재울":[37.4842,126.6839,24],"주안국가산단":[37.4736,126.6811,24],"주안":[37.4652,126.679,24,13],"시민공원":[37.4583,126.681,24],"석바위시장":[37.4577,126.6924,24],"석천사거리":[37.4569,126.7104,24],"모래내시장":[37.4558,126.7196,24],"만수":[37.455,126.7318,24],"남동구청":[37.4482,126.7366,24],"인천대공원":[37.4485,126.7531,24],"운연":[37.4395,126.7596,24],"까치울":[37.5062,126.811,18],"부천종합운동장":[37.5054,126.7973,18],"춘의":[37.5037,126.7871,18],"신중동":[37.5031,126.7762,18],"부천시청":[37.5046,126.7636,18],"상동":[37.5058,126.7531,18],"삼산체육관":[37.5064,126.7421,18],"굴포천":[37.507,126.7315,18],"산곡":[37.5085,126.7035,18],"남영":[37.5406,126.9712,13],"용산":[37.5299,126.9648,13],"대방":[37.5134,126.9264,13],"영등포":[37.5158,126.9074,13],"서빙고":[37.5196,126.9884,13],"한남":[37.5294,127.009,13],"응봉":[37.5504,127.0348,13],"회기":[37.5896,127.0579,13,26],"외대앞":[37.5962,127.0636,13],"신이문":[37.6018,127.0673,13],"광운대":[37.6236,127.0618,13,26,27],"월계":[37.6331,127.0588,13],"녹천":[37.6446,127.0514,13],"한티":[37.4962,127.0529,25],"구룡":[37.487,127.0595,25],"개포동":[37.4891,127.066,25],"대모산입구":[37.4913,127.0727,25],"중랑":[37.5949,127.0762,26,27],"망우":[37.5993,127.0923,26,27],"양원":[36.9637,129.0913,26],"도농":[37.6088,127.1611,26],"양정":[37.6043,127.1946,26],"덕소":[37.5869,127.2088,26],"도심":[37.5796,127.2228,26],"팔당":[37.5473,127.2439,26],"운길산":[37.5547,127.3101,26],"양수":[37.546,127.3289,26],"신원":[37.5259,127.3727,26],"국수":[37.5162,127.3994,26],"아신":[37.514,127.4432,26],"오빈":[37.5061,127.4741,26],"원덕":[37.4686,127.5475,26],"용문":[37.4821,127.5943,26],"지평":[37.4765,127.6297,26],"서강대":[37.5521,126.9354,26],"가좌":[37.5686,126.9148,26],"수색":[37.5809,126.8957,26],"한국항공대":[37.6031,126.8683,26],"강매":[37.6124,126.8445,26],"행신":[37.6121,126.8341,26],"능곡":[37.6187,126.8209,26],"곡산":[37.6457,126.8019,26],"백마":[37.6583,126.7944,26],"풍산":[37.6722,126.7864,26],"일산":[37.6822,126.7695,26],"탄현":[37.6941,126.7611,26],"야당":[37.7127,126.7615,26],"운정":[37.7254,126.7671,26],"금릉":[37.7513,126.7654,26],"금촌":[37.7661,126.7745,26],"월롱":[37.7962,126.7926,26],"파주":[37.8154,126.7924,26],"문산":[37.8546,126.7875,26],"임진강":[37.8884,126.7468,26],"운천":[37.88,126.7697,26],"갈매":[37.6341,127.1148,27],"퇴계원":[37.6483,127.1439,27],"사릉":[37.6511,127.1768,27],"금곡":[37.6374,127.2079,27],"평내호평":[37.6532,127.2445,27],"천마산":[37.659,127.2857,27],"마석":[37.6523,127.3117,27],"대성리":[37.6839,127.3792,27],"청평":[37.7355,127.4265,27],"상천":[37.7703,127.4542,27],"가평":[37.8145,127.5107,27],"굴봉산":[37.8321,127.5577,27],"백양리":[37.8309,127.5891,27],"강촌":[37.8057,127.6341,27],"김유정":[37.8185,127.7143,27],"남춘천":[37.8641,127.7238,27],"춘천":[37.8844,127.7166,27],"봉명":[36.8016,127.1363,13],"쌍용":[36.7937,127.1214,13],"아산":[36.7922,127.1044,13],"탕정":[36.7883,127.0844,13],"배방":[36.7775,127.0528,13],"온양온천":[36.7804,127.0037,13],"신창":[36.7692,126.9501,13],"선바위":[37.4519,127.0022,4],"경마공원":[37.444,127.0079,4],"대공원":[37.4357,127.0065,4],"과천":[37.4328,126.9964,4],"정부과천청사":[37.4264,126.9898,4],"인덕원":[37.4019,126.9767,4],"평촌":[37.3943,126.9639,4],"범계":[37.3898,126.9508,4],"이매":[37.3947,127.127,28,25],"삼동":[37.4087,127.2034,28],"경기광주":[37.399,127.2532,28],"초월":[37.3734,127.3,28],"곤지암":[37.3505,127.3462,28],"신둔도예촌":[37.3155,127.4053,28],"이천":[37.2642,127.4421,28],"부발":[37.2604,127.4903,28],"세종대왕릉":[37.2936,127.5708,28],"여주":[37.2829,127.6286,28],"성남":[37.3947,127.1195,28],"구로":[37.5032,126.882,13],"금천구청":[37.4558,126.8943,13],"석수":[37.4352,126.9022,13],"관악":[37.4196,126.9085,13],"안양":[37.4019,126.9226,13],"명학":[37.3844,126.9356,13],"금정":[37.372,126.9434,13,4],"군포":[37.3537,126.9485,13],"의왕":[37.3206,126.9481,13],"성균관대":[37.3003,126.9709,13],"화서":[37.284,126.9896,13],"수원":[37.2662,126.9998,13,25],"독산":[37.466,126.8895,13],"세류":[37.2441,127.0138,13],"병점":[37.2068,127.0333,13],"세마":[37.1873,127.0433,13],"오산대":[37.1694,127.0631,13],"오산":[37.1455,127.0667,13],"진위":[37.1098,127.0623,13],"송탄":[37.0754,127.0544,13],"서정리":[37.0565,127.0528,13],"평택지제":[37.0188,127.0703,13],"평택":[36.9906,127.0855,13],"성환":[36.9158,127.127,13],"직산":[36.8709,127.1438,13],"두정":[36.8338,127.1489,13],"천안":[36.8102,127.1464,13],"당정":[37.3434,126.9484,13],"서동탄":[37.1957,127.0519,13],"광명":[37.416,126.8845,13],"산본":[37.358,126.933,4],"대야미":[37.3283,126.9172,4],"반월":[37.3122,126.9037,4],"상록수":[37.3028,126.8665,4],"한대앞":[37.31,126.8535,25,4],"중앙":[37.3161,126.8385,25,4],"고잔":[37.3168,126.8231,25,4],"초지":[37.3206,126.8062,25,4],"안산":[37.327,126.7887,25,4],"능길":[37.3375,126.7673,25,4],"정왕":[37.3518,126.7428,25,4],"오이도":[37.3618,126.7384,25,4],"수리산":[37.3503,126.9255,4],"개봉":[37.4947,126.8585,13],"오류동":[37.4944,126.8446,13],"역곡":[37.4851,126.8116,13],"부천":[37.4841,126.7828,13],"송내":[37.4876,126.753,13],"백운":[37.4833,126.7072,13],"동암":[37.4708,126.703,13],"제물포":[37.4668,126.6572,13],"동인천":[37.4754,126.6326,13],"인천":[37.4764,126.6169,13,25],"구일":[37.496,126.8692,13],"부개":[37.4885,126.7405,13],"간석":[37.4647,126.6934,13],"도원":[37.4686,126.6428,13],"중동":[37.4867,126.7645,13],"도화":[37.4662,126.6685,13],"서울숲":[37.5436,127.0447,25],"압구정로데오":[37.5274,127.0406,25],"가천대":[37.4488,127.1267,25],"태평":[37.4398,127.1277,25],"야탑":[37.4113,127.1287,25],"서현":[37.3849,127.1232,25],"수내":[37.3784,127.1142,25],"오리":[37.3398,127.109,25],"보정":[37.3127,127.1082,25],"죽전":[37.3246,127.1074,25],"구성":[37.299,127.1057,25],"신갈":[37.2861,127.1113,25],"상갈":[37.2618,127.1087,25],"청명":[37.2595,127.0789,25],"영통":[37.2515,127.0713,25],"망포":[37.2458,127.0574,25],"매탄권선":[37.2525,127.0408,25],"수원시청":[37.2619,127.0307,25],"매교":[37.2655,127.0157,25],"고색":[37.2498,126.9806,25],"오목천":[37.243,126.9636,25],"어천":[37.2501,126.9088,25],"야목":[37.2612,126.884,25],"사리":[37.2908,126.8572,25],"달월":[37.38,126.7454,25],"월곶":[37.3919,126.7427,25],"소래포구":[37.401,126.7335,25],"인천논현":[37.4006,126.7225,25],"호구포":[37.4016,126.7087,25],"남동인더스파크":[37.4077,126.6956,25],"연수":[37.4178,126.679,25],"송도":[37.4297,126.6545,25],"인하대":[37.4482,126.6498,25],"숭의":[37.4609,126.638,25],"신포":[37.4684,126.6245,25],"방학":[37.6675,127.0443,13],"도봉":[37.6794,127.0455,13],"망월사":[37.7105,127.0474,13],"의정부":[37.7387,127.0459,13],"가능":[37.7484,127.0443,13],"녹양":[37.7594,127.0423,13],"양주":[37.7743,127.0447,13],"덕계":[37.8188,127.0567,13],"덕정":[37.8432,127.0615,13],"지행":[37.8924,127.0557,13],"동두천중앙":[37.9018,127.0565,13],"보산":[37.9143,127.0571,13],"동두천":[37.9276,127.0548,13],"소요산":[37.9486,127.061,13],"청산":[37.9951,127.0741,13],"전곡":[38.024,127.0719,13],"연천":[38.1005,127.0737,13],"원흥":[37.6507,126.8732,15],"삼송":[37.6531,126.8956,15],"원당":[37.6531,126.8429,15],"화정":[37.6347,126.8325,15],"대곡":[37.6316,126.8102,26,15],"백석":[37.643,126.7881,15],"마두":[37.6522,126.7776,15],"정발산":[37.6597,126.7733,15],"주엽":[37.6701,126.7612,15],"대화":[37.6759,126.7478,15],"소사":[37.4828,126.7957,13],"대구|구미":[36.1283,128.3311,29],"대구|사곡":[36.0985,128.3564,29],"대구|북삼":[36.056,128.3453,29],"대구|왜관":[35.9918,128.4004,29],"대구|서대구":[35.8817,128.5401,29],"대구|경산":[35.8192,128.7276,29],"부산|거제해맞이":[35.1812,129.069,30],"부산|안락":[35.196,129.1011,30],"부산|재송":[35.188,129.1201,30],"부산|센텀":[35.1793,129.1245,30],"부산|신해운대":[35.1818,129.1767,30],"부산|송정":[35.1878,129.2021,30],"부산|오시리아":[35.1963,129.2083,30],"부산|기장":[35.2446,129.2189,30],"부산|일광":[35.2676,129.233,30],"부산|부산원동":[35.1938,129.1137,30],"부산|월내":[35.3282,129.2766,30],"부산|서생":[35.3461,129.293,30],"부산|남창":[35.4197,129.2822,30],"부산|망양":[35.4565,129.2879,30],"부산|덕하":[35.494,129.3031,30],"부산|개운포":[35.5079,129.3211,30],"부산|태화강":[35.5387,129.3533,30]},"F":[[2,"검암","인천공항1터미널",24,"검바위","6-4"],[2,"검암","서울",24,"검바위","2-2"],[2,"검암","인천공항1터미널",24,"독정","6-4"],[2,"검암","서울",24,"독정","2-2"],[2,"계양","서울",23,"계양","5-4"],[2,"계양","인천공항1터미널",23,"계양","2-1"],[2,"공덕","인천공항1터미널",16,"마포","1-4"],[2,"공덕","서울",16,"마포","6-1"],[2,"공덕","인천공항1터미널",16,"애오개","1-4"],[2,"공덕","서울",16,"애오개","6-1"],[2,"공덕","서울",17,"대흥","6-1"],[2,"공덕","인천공항1터미널",17,"대흥","1-4"],[2,"공덕","서울",17,"효창공원앞","6-1"],[2,"공덕","인천공항1터미널",17,"효창공원앞","1-4"],[2,"공덕","서울",26,"서강대","5-3"],[2,"공덕","인천공항1터미널",26,"서강대","1-4"],[2,"공덕","인천공항1터미널",26,"효창공원앞","1-1"],[2,"김포공항","인천공항1터미널",16,"개화산","3-4"],[2,"김포공항","서울",16,"개화산","3-4"],[2,"김포공항","서울",16,"송정","6-4"],[2,"김포공항","인천공항1터미널",16,"송정","6-4"],[2,"김포공항","인천공항1터미널",19,"","4-1"],[2,"김포공항","서울",19,"","5-2"],[2,"디지털미디어시티","인천공항1터미널",17,"월드컵경기장","6-4"],[2,"디지털미디어시티","서울",17,"월드컵경기장","2-3"],[2,"디지털미디어시티","서울",17,"증산","2-3"],[2,"디지털미디어시티","인천공항1터미널",17,"증산","6-4"],[2,"디지털미디어시티","인천공항1터미널",26,"가좌","2-2"],[2,"디지털미디어시티","서울",26,"가좌","5-3"],[2,"디지털미디어시티","서울",26,"수색","6-4"],[2,"디지털미디어시티","인천공항1터미널",26,"수색","2-2"],[2,"서울","서울",13,"남영","3-2"],[2,"서울","서울",13,"","3-2"],[2,"서울","서울",4,"숙대입구","3-2"],[2,"서울","서울",4,"회현","3-2"],[2,"서울","서울",26,"신촌","5-1"],[2,"홍대입구","서울",14,"신촌","5-3"],[2,"홍대입구","인천공항1터미널",14,"신촌","2-2"],[2,"홍대입구","서울",14,"합정","5-3"],[2,"홍대입구","인천공항1터미널",14,"합정","2-2"],[2,"홍대입구","서울",26,"가좌","5-3"],[2,"홍대입구","인천공항1터미널",26,"가좌","2-2"],[2,"홍대입구","인천공항1터미널",26,"서강대","1-4"],[2,"홍대입구","서울",26,"서강대","5-3"],[12,"부산|대저","부산|사상",10,"부산|체육공원","2-1"],[12,"부산|대저","부산|사상",10,"부산|체육공원","1-2"],[12,"부산|대저","부산|사상",10,"부산|체육공원","1-1"],[12,"부산|대저","부산|가야대",10,"부산|체육공원","2-2"],[12,"부산|대저","부산|가야대",10,"부산|체육공원","2-1"],[12,"부산|대저","부산|가야대",10,"부산|체육공원","1-2"],[12,"부산|대저","부산|가야대",10,"부산|체육공원","1-1"],[12,"부산|대저","부산|사상",10,"부산|체육공원","2-2"],[12,"부산|사상","부산|사상",9,"부산|감전","2-2"],[12,"부산|사상","부산|사상",9,"부산|감전","2-1"],[12,"부산|사상","부산|사상",9,"부산|감전","1-1"],[12,"부산|사상","부산|사상",9,"부산|감전","1-2"],[12,"부산|사상","부산|사상",9,"부산|덕포","2-1"],[12,"부산|사상","부산|사상",9,"부산|덕포","1-2"],[12,"부산|사상","부산|사상",9,"부산|덕포","1-1"],[12,"부산|사상","부산|사상",9,"부산|덕포","2-2"],[8,"부산|교대","부산|노포",30,"부산|거제","8-2"],[8,"부산|교대","부산|다대포해수욕장",30,"부산|거제","6-2"],[8,"부산|교대","부산|노포",30,"부산|동래","8-2"],[8,"부산|교대","부산|다대포해수욕장",30,"부산|동래","6-2"],[8,"부산|동래","부산|노포",11,"부산|미남","4-1"],[8,"부산|동래","부산|신평",11,"부산|미남","5-3"],[8,"부산|동래","부산|노포",11,"부산|수안","4-1"],[8,"부산|동래","부산|신평",11,"부산|수안","5-3"],[8,"부산|서면","부산|노포",9,"부산|부암","6-1"],[8,"부산|서면","부산|신평",9,"부산|부암","7-1"],[8,"부산|서면","부산|노포",9,"부산|전포","6-1"],[8,"부산|서면","부산|신평",9,"부산|전포","7-1"],[8,"부산|연산","부산|신평",10,"","5-1"],[8,"부산|연산","부산|노포",10,"","4-1"],[8,"부산|연산","부산|신평",10,"부산|물만골","5-1"],[8,"부산|연산","부산|노포",10,"부산|물만골","4-1"],[9,"부산|덕천","부산|양산",10,"부산|구포","6-4"],[9,"부산|덕천","부산|장산",10,"부산|구포","1-1"],[9,"부산|덕천","부산|장산",10,"부산|숙등","1-1"],[9,"부산|덕천","부산|양산",10,"부산|숙등","6-4"],[9,"부산|벡스코","부산|장산",30,"부산|센텀","1-1"],[9,"부산|벡스코","부산|양산",30,"부산|센텀","1-1"],[9,"부산|벡스코","부산|장산",30,"부산|신해운대","1-1"],[9,"부산|벡스코","부산|양산",30,"부산|신해운대","1-1"],[9,"부산|사상","부산|양산",12,"부산|괘법르네시떼","3-3"],[9,"부산|사상","부산|장산",12,"부산|괘법르네시떼","3-3"],[9,"부산|서면","부산|양산",8,"부산|범내골","5-4"],[9,"부산|서면","부산|장산",8,"부산|범내골","5-4"],[9,"부산|서면","부산|양산",8,"부산|부전","6-4"],[9,"부산|서면","부산|장산",8,"부산|부전","6-4"],[9,"부산|수영","부산|장산",10,"부산|망미","5-3"],[9,"부산|수영","부산|양산",10,"부산|망미","4-1"],[10,"부산|거제","부산|수영",30,"부산|거제해맞이","1-2"],[10,"부산|거제","부산|대저",30,"부산|거제해맞이","4-3"],[10,"부산|거제","부산|수영",30,"부산|교대","1-2"],[10,"부산|거제","부산|대저",30,"부산|교대","4-3"],[10,"부산|대저","부산|대저",12,"부산|등구","2-4"],[10,"부산|대저","부산|대저",12,"부산|평강","2-4"],[10,"부산|덕천","부산|수영",9,"부산|구명","1-1"],[10,"부산|덕천","부산|대저",9,"부산|구명","1-1"],[10,"부산|덕천","부산|수영",9,"부산|수정","2-4"],[10,"부산|덕천","부산|대저",9,"부산|수정","2-4"],[10,"부산|미남","부산|수영",11,"부산|동래","3-1"],[10,"부산|미남","부산|대저",11,"부산|동래","2-4"],[10,"부산|수영","부산|수영",9,"부산|광안","4-2"],[10,"부산|수영","부산|수영",9,"부산|광안","4-3"],[10,"부산|수영","부산|수영",9,"부산|광안","4-4"],[10,"부산|수영","부산|대저",9,"부산|광안","1-1"],[10,"부산|수영","부산|대저",9,"부산|광안","1-2"],[10,"부산|수영","부산|대저",9,"부산|광안","1-3"],[10,"부산|수영","부산|대저",9,"부산|광안","1-4"],[10,"부산|수영","부산|대저",9,"부산|광안","2-1"],[10,"부산|수영","부산|대저",9,"부산|광안","2-2"],[10,"부산|수영","부산|대저",9,"부산|광안","2-3"],[10,"부산|수영","부산|대저",9,"부산|광안","2-4"],[10,"부산|수영","부산|대저",9,"부산|광안","3-1"],[10,"부산|수영","부산|대저",9,"부산|광안","3-2"],[10,"부산|수영","부산|대저",9,"부산|광안","3-3"],[10,"부산|수영","부산|대저",9,"부산|광안","3-4"],[10,"부산|수영","부산|대저",9,"부산|광안","4-1"],[10,"부산|수영","부산|대저",9,"부산|광안","4-2"],[10,"부산|수영","부산|대저",9,"부산|광안","4-3"],[10,"부산|수영","부산|대저",9,"부산|광안","4-4"],[10,"부산|수영","부산|수영",9,"부산|광안","4-1"],[10,"부산|수영","부산|수영",9,"부산|광안","3-4"],[10,"부산|수영","부산|수영",9,"부산|광안","3-3"],[10,"부산|수영","부산|수영",9,"부산|광안","3-2"],[10,"부산|수영","부산|수영",9,"부산|광안","3-1"],[10,"부산|수영","부산|수영",9,"부산|광안","2-4"],[10,"부산|수영","부산|수영",9,"부산|광안","2-3"],[10,"부산|수영","부산|수영",9,"부산|광안","2-2"],[10,"부산|수영","부산|수영",9,"부산|광안","2-1"],[10,"부산|수영","부산|수영",9,"부산|광안","1-4"],[10,"부산|수영","부산|수영",9,"부산|광안","1-3"],[10,"부산|수영","부산|수영",9,"부산|광안","1-1"],[10,"부산|수영","부산|수영",9,"부산|광안","1-2"],[10,"부산|수영","부산|수영",9,"부산|민락","4-1"],[10,"부산|수영","부산|수영",9,"부산|민락","4-2"],[10,"부산|수영","부산|수영",9,"부산|민락","4-3"],[10,"부산|수영","부산|수영",9,"부산|민락","4-4"],[10,"부산|수영","부산|대저",9,"부산|민락","1-1"],[10,"부산|수영","부산|대저",9,"부산|민락","1-2"],[10,"부산|수영","부산|대저",9,"부산|민락","1-3"],[10,"부산|수영","부산|대저",9,"부산|민락","1-4"],[10,"부산|수영","부산|대저",9,"부산|민락","2-1"],[10,"부산|수영","부산|대저",9,"부산|민락","2-2"],[10,"부산|수영","부산|대저",9,"부산|민락","2-3"],[10,"부산|수영","부산|대저",9,"부산|민락","2-4"],[10,"부산|수영","부산|대저",9,"부산|민락","3-1"],[10,"부산|수영","부산|대저",9,"부산|민락","3-2"],[10,"부산|수영","부산|대저",9,"부산|민락","3-3"],[10,"부산|수영","부산|대저",9,"부산|민락","3-4"],[10,"부산|수영","부산|대저",9,"부산|민락","4-1"],[10,"부산|수영","부산|대저",9,"부산|민락","4-2"],[10,"부산|수영","부산|대저",9,"부산|민락","4-3"],[10,"부산|수영","부산|대저",9,"부산|민락","4-4"],[10,"부산|수영","부산|수영",9,"부산|민락","1-1"],[10,"부산|수영","부산|수영",9,"부산|민락","1-2"],[10,"부산|수영","부산|수영",9,"부산|민락","1-3"],[10,"부산|수영","부산|수영",9,"부산|민락","1-4"],[10,"부산|수영","부산|수영",9,"부산|민락","2-1"],[10,"부산|수영","부산|수영",9,"부산|민락","2-2"],[10,"부산|수영","부산|수영",9,"부산|민락","2-3"],[10,"부산|수영","부산|수영",9,"부산|민락","2-4"],[10,"부산|수영","부산|수영",9,"부산|민락","3-1"],[10,"부산|수영","부산|수영",9,"부산|민락","3-2"],[10,"부산|수영","부산|수영",9,"부산|민락","3-3"],[10,"부산|수영","부산|수영",9,"부산|민락","3-4"],[10,"부산|연산","부산|대저",8,"부산|교대","1-1"],[10,"부산|연산","부산|수영",8,"부산|교대","4-4"],[10,"부산|연산","부산|대저",8,"부산|시청","4-4"],[10,"부산|연산","부산|수영",8,"부산|시청","2-1"],[11,"부산|동래","부산|안평",8,"부산|교대","1-1"],[11,"부산|동래","부산|미남",8,"부산|교대","6-2"],[11,"부산|동래","부산|안평",8,"부산|명륜","1-1"],[11,"부산|동래","부산|미남",8,"부산|명륜","6-2"],[11,"부산|미남","부산|미남",10,"부산|만덕","5-1"],[11,"부산|미남","부산|안평",10,"부산|만덕","6-4"],[11,"부산|미남","부산|안평",10,"부산|만덕","6-3"],[11,"부산|미남","부산|안평",10,"부산|만덕","6-2"],[11,"부산|미남","부산|안평",10,"부산|만덕","6-1"],[11,"부산|미남","부산|안평",10,"부산|만덕","5-4"],[11,"부산|미남","부산|안평",10,"부산|만덕","5-3"],[11,"부산|미남","부산|안평",10,"부산|만덕","5-2"],[11,"부산|미남","부산|안평",10,"부산|만덕","5-1"],[11,"부산|미남","부산|안평",10,"부산|만덕","4-4"],[11,"부산|미남","부산|안평",10,"부산|만덕","4-3"],[11,"부산|미남","부산|안평",10,"부산|만덕","4-2"],[11,"부산|미남","부산|안평",10,"부산|만덕","4-1"],[11,"부산|미남","부산|안평",10,"부산|만덕","3-4"],[11,"부산|미남","부산|안평",10,"부산|만덕","3-3"],[11,"부산|미남","부산|안평",10,"부산|만덕","3-2"],[11,"부산|미남","부산|안평",10,"부산|만덕","3-1"],[11,"부산|미남","부산|안평",10,"부산|만덕","2-4"],[11,"부산|미남","부산|안평",10,"부산|만덕","2-3"],[11,"부산|미남","부산|안평",10,"부산|만덕","2-2"],[11,"부산|미남","부산|안평",10,"부산|만덕","2-1"],[11,"부산|미남","부산|안평",10,"부산|만덕","1-4"],[11,"부산|미남","부산|안평",10,"부산|만덕","1-3"],[11,"부산|미남","부산|안평",10,"부산|만덕","1-2"],[11,"부산|미남","부산|안평",10,"부산|만덕","1-1"],[11,"부산|미남","부산|안평",10,"부산|사직","1-3"],[11,"부산|미남","부산|안평",10,"부산|사직","2-3"],[11,"부산|미남","부산|안평",10,"부산|사직","2-1"],[11,"부산|미남","부산|안평",10,"부산|사직","2-2"],[11,"부산|미남","부산|미남",10,"부산|사직","5-1"],[11,"부산|미남","부산|안평",10,"부산|사직","1-1"],[11,"부산|미남","부산|안평",10,"부산|사직","1-2"],[11,"부산|미남","부산|안평",10,"부산|사직","6-4"],[11,"부산|미남","부산|안평",10,"부산|사직","6-3"],[11,"부산|미남","부산|안평",10,"부산|사직","6-2"],[11,"부산|미남","부산|안평",10,"부산|사직","6-1"],[11,"부산|미남","부산|안평",10,"부산|사직","5-4"],[11,"부산|미남","부산|안평",10,"부산|사직","5-3"],[11,"부산|미남","부산|안평",10,"부산|사직","5-2"],[11,"부산|미남","부산|안평",10,"부산|사직","5-1"],[11,"부산|미남","부산|안평",10,"부산|사직","4-4"],[11,"부산|미남","부산|안평",10,"부산|사직","4-3"],[11,"부산|미남","부산|안평",10,"부산|사직","4-2"],[11,"부산|미남","부산|안평",10,"부산|사직","4-1"],[11,"부산|미남","부산|안평",10,"부산|사직","3-4"],[11,"부산|미남","부산|안평",10,"부산|사직","3-3"],[11,"부산|미남","부산|안평",10,"부산|사직","3-2"],[11,"부산|미남","부산|안평",10,"부산|사직","3-1"],[11,"부산|미남","부산|안평",10,"부산|사직","2-4"],[11,"부산|미남","부산|안평",10,"부산|사직","1-4"],[5,"대구|명덕","대구|안심",7,"대구|건들바위","6-4"],[5,"대구|명덕","대구|대곡",7,"대구|건들바위","1-1"],[5,"대구|명덕","대구|안심",7,"대구|남산","6-4"],[5,"대구|명덕","대구|대곡",7,"대구|남산","1-1"],[5,"대구|반월당","대구|안심",6,"대구|경대병원","6-4"],[5,"대구|반월당","대구|대곡",6,"대구|경대병원","1-1"],[5,"대구|반월당","대구|안심",6,"대구|청라언덕","6-4"],[5,"대구|반월당","대구|대곡",6,"대구|청라언덕","1-1"],[6,"대구|반월당","대구|영남대",5,"대구|명덕","6-4"],[6,"대구|반월당","대구|문양",5,"대구|명덕","2-4"],[6,"대구|반월당","대구|문양",5,"대구|중앙로","6-4"],[6,"대구|반월당","대구|영남대",5,"대구|중앙로","2-4"],[6,"대구|청라언덕","대구|영남대",7,"대구|남산","6-4"],[6,"대구|청라언덕","대구|문양",7,"대구|남산","2-4"],[6,"대구|청라언덕","대구|문양",7,"대구|서문시장","2-4"],[6,"대구|청라언덕","대구|영남대",7,"대구|서문시장","6-4"],[7,"대구|명덕","대구|칠곡경대병원",5,"대구|교대","1-1"],[7,"대구|명덕","대구|칠곡경대병원",5,"대구|교대","3-2"],[7,"대구|명덕","대구|용지",5,"대구|반월당","1-1"],[7,"대구|명덕","대구|용지",5,"대구|반월당","3-2"],[7,"대구|청라언덕","대구|칠곡경대병원",6,"대구|반고개","1-1"],[7,"대구|청라언덕","대구|칠곡경대병원",6,"대구|반고개","3-2"],[7,"대구|청라언덕","대구|용지",6,"대구|반월당","3-2"],[7,"대구|청라언덕","대구|용지",6,"대구|반월당","1-1"],[0,"강남","강남",14,"교대","1-1"],[0,"강남","강남",14,"역삼","1-1"],[0,"양재","정자",15,"남부터미널","6-4"],[0,"양재","강남",15,"남부터미널","1-1"],[0,"양재","강남",15,"도곡","1-1"],[0,"양재","정자",15,"도곡","6-4"],[0,"정자","강남",25,"미금","2-4"],[0,"정자","광교",25,"미금","5-1"],[0,"정자","광교",25,"수내","5-1"],[0,"정자","강남",25,"수내","2-4"],[0,"판교","강남",28,"이매","4-3"],[0,"판교","광교",28,"이매","3-1"],[18,"부평구청","부평구청",23,"갈산","5-1"],[18,"부평구청","부평구청",23,"부평시장","2-1"],[23,"계양","계양",2,"검암","3-3"],[23,"계양","계양",2,"김포공항","3-3"],[23,"부평","계양",13,"백운","5-1"],[23,"부평","국제업무지구",13,"백운","4-4"],[23,"부평","계양",13,"부개","5-1"],[23,"부평","국제업무지구",13,"부개","4-4"],[23,"부평구청","계양",18,"","8-4"],[23,"부평구청","국제업무지구",18,"","1-1"],[23,"원인재","국제업무지구",25,"남동인더스파크","7-2"],[23,"원인재","계양",25,"남동인더스파크","2-3"],[23,"원인재","국제업무지구",25,"연수","7-2"],[23,"원인재","계양",25,"연수","2-3"],[23,"인천시청","국제업무지구",24,"석바위시장","1-1"],[23,"인천시청","계양",24,"석바위시장","8-4"],[23,"인천시청","계양",24,"석천사거리","8-4"],[23,"인천시청","국제업무지구",24,"석천사거리","1-1"],[24,"검암","운연",2,"계양","2-2"],[24,"검암","검단오류",2,"계양","6-4"],[24,"검암","운연",2,"청라국제도시","2-2"],[24,"검암","검단오류",2,"청라국제도시","6-4"],[24,"인천시청","검단오류",23,"간석오거리","2-3"],[24,"인천시청","운연",23,"간석오거리","1-1"],[24,"인천시청","운연",23,"예술회관","1-1"],[24,"인천시청","검단오류",23,"예술회관","2-3"],[24,"주안","검단오류",13,"간석","2-3"],[24,"주안","운연",13,"간석","1-1"],[24,"주안","검단오류",13,"도화","2-3"],[24,"주안","운연",13,"도화","1-1"],[13,"가산디지털단지","신창",18,"남구로","1-2"],[13,"가산디지털단지","소요산",18,"남구로","10-3"],[13,"가산디지털단지","신창",18,"철산","1-2"],[13,"가산디지털단지","소요산",18,"철산","10-3"],[13,"광운대","소요산",27,"상봉","7-2"],[13,"광운대","신창",27,"상봉","7-2"],[13,"금정","소요산",4,"","9-2"],[13,"금정","신창",4,"","9-2"],[13,"노량진","소요산",19,"","1-1"],[13,"노량진","인천",19,"","10-4"],[13,"도봉산","인천",18,"수락산","9-3"],[13,"도봉산","소요산",18,"수락산","2-1"],[13,"도봉산","인천",18,"장암","9-3"],[13,"도봉산","소요산",18,"장암","2-1"],[13,"부평","신창",23,"동수","5-4"],[13,"부평","소요산",23,"동수","5-4"],[13,"부평","신창",23,"부평시장","5-4"],[13,"부평","소요산",23,"부평시장","5-4"],[13,"석계","소요산",17,"돌곶이","10-4"],[13,"석계","인천",17,"돌곶이","1-1"],[13,"석계","소요산",17,"태릉입구","10-4"],[13,"석계","인천",17,"태릉입구","1-1"],[13,"수원","신창",25,"매교","1-4"],[13,"수원","",25,"매교","5-2"],[13,"신길","소요산",16,"여의도","9-1"],[13,"신길","인천",16,"여의도","2-4"],[13,"신길","소요산",16,"영등포시장","9-1"],[13,"신길","인천",16,"영등포시장","2-4"],[13,"신도림","신창",14,"대림","6-2"],[13,"신도림","소요산",14,"대림","5-1"],[13,"신도림","소요산",14,"도림천","5-1"],[13,"신도림","신창",14,"도림천","6-2"],[13,"신도림","신창",14,"문래","6-2"],[13,"신도림","소요산",14,"문래","5-1"],[13,"온수","소요산",18,"","10-4"],[13,"온수","인천",18,"","1-1"],[13,"온수","인천",18,"천왕","1-1"],[13,"온수","소요산",18,"천왕","10-4"],[13,"용산","소요산",26,"이촌","10-2"],[13,"용산","신창",26,"이촌","1-1"],[13,"용산","신창",26,"효창공원앞","1-1"],[13,"용산","소요산",26,"효창공원앞","10-2"],[13,"주안","소요산",24,"시민공원","9-4"],[13,"주안","인천",24,"시민공원","1-4"],[13,"주안","인천",24,"주안국가산단","1-4"],[13,"주안","소요산",24,"주안국가산단","9-4"],[13,"창동","소요산",4,"노원","1-4"],[13,"창동","인천",4,"노원","10-3"],[13,"창동","인천",4,"쌍문","10-3"],[13,"창동","소요산",4,"쌍문","1-4"],[13,"회기","소요산",26,"중랑","7-2"],[13,"회기","인천",26,"중랑","4-3"],[13,"회기","인천",26,"청량리","4-3"],[13,"회기","소요산",26,"청량리","7-2"],[13,"회룡","신창",21,"발곡","9-3"],[13,"회룡","소요산",21,"발곡","2-2"],[13,"회룡","신창",21,"범골","2-2"],[13,"회룡","소요산",21,"범골","2-2"],[15,"대곡","대화",26,"곡산","7-4"],[15,"대곡","",26,"곡산","7-4"],[15,"대곡","",26,"능곡","7-4"],[15,"대곡","대화",26,"능곡","7-4"],[4,"금정","",13,"군포","2-3"],[4,"금정","오이도",13,"명학","7-1"],[4,"오이도","오이도",25,"월곶","8-4"],[25,"강남구청","왕십리",18,"청담","3-1"],[25,"강남구청","수원",18,"청담","5-3"],[25,"강남구청","수원",18,"학동","5-3"],[25,"강남구청","왕십리",18,"학동","3-1"],[25,"기흥","왕십리",1,"강남대","1-3"],[25,"기흥","수원",1,"강남대","1-3"],[25,"도곡","수원",15,"대치","4-3"],[25,"도곡","왕십리",15,"대치","6-4"],[25,"도곡","수원",15,"매봉","6-2"],[25,"도곡","왕십리",15,"매봉","5-1"],[25,"모란","왕십리",3,"수진","1-1"],[25,"모란","수원",3,"수진","6-4"],[25,"복정","수원",3,"산성","3-3"],[25,"복정","왕십리",3,"산성","6-2"],[25,"복정","수원",3,"장지","3-3"],[25,"복정","왕십리",3,"장지","6-2"],[25,"선릉","수원",14,"삼성","1-2"],[25,"선릉","왕십리",14,"삼성","6-3"],[25,"선릉","왕십리",14,"역삼","5-1"],[25,"선릉","수원",14,"역삼","2-4"],[25,"선정릉","왕십리",19,"삼성중앙","6-4"],[25,"선정릉","수원",19,"삼성중앙","2-4"],[25,"선정릉","왕십리",19,"언주","6-4"],[25,"선정릉","수원",19,"언주","2-4"],[25,"수서","왕십리",15,"가락시장","6-4"],[25,"수서","수원",15,"가락시장","1-1"],[25,"수서","왕십리",15,"일원","6-4"],[25,"수서","수원",15,"일원","1-1"],[25,"수원","수원",13,"세류","5-2"],[25,"수원","수원",13,"화서","5-2"],[25,"오이도","오이도",4,"","5-4"],[25,"왕십리","왕십리",14,"상왕십리","1-1"],[25,"왕십리","왕십리",14,"한양대","1-1"],[25,"왕십리","왕십리",16,"마장","1-1"],[25,"왕십리","왕십리",16,"행당","1-1"],[25,"왕십리","왕십리",26,"응봉","3-4"],[25,"왕십리","왕십리",26,"청량리","3-4"],[25,"원인재","오이도",23,"동춘","2-2"],[25,"원인재","인천",23,"동춘","2-2"],[25,"원인재","인천",23,"신연수","2-2"],[25,"원인재","오이도",23,"신연수","2-2"],[25,"이매","수원",28,"삼동","1-1"],[25,"이매","왕십리",28,"삼동","6-4"],[25,"이매","수원",28,"판교","1-1"],[25,"이매","왕십리",28,"판교","6-4"],[25,"정자","수원",0,"동천","1-2"],[25,"정자","수원",0,"동천","6-4"],[25,"정자","왕십리",0,"","6-4"],[25,"정자","왕십리",0,"","1-2"],[27,"광운대","광운대",13,"석계","3-3"],[27,"광운대","광운대",13,"월계","3-3"],[27,"망우","",26,"상봉","3-4"],[27,"망우","춘천",26,"양원","6-1"],[27,"망우","",26,"양원","3-4"],[27,"상봉","춘천",18,"면목","1-1"],[27,"상봉","광운대",18,"면목","4-2"],[27,"상봉","춘천",18,"중화","1-1"],[27,"상봉","광운대",18,"중화","4-2"],[27,"상봉","광운대",26,"중랑","5-1"],[27,"상봉","춘천",26,"중랑","7-4"],[27,"청량리","청량리",13,"제기동","3-3"],[27,"청량리","청량리",13,"","3-3"],[26,"공덕","용산",16,"마포","8-4"],[26,"공덕","문산",16,"마포","6-4"],[26,"공덕","문산",16,"애오개","6-4"],[26,"공덕","용산",16,"애오개","8-4"],[26,"공덕","용산",17,"대흥","8-4"],[26,"공덕","문산",17,"대흥","2-3"],[26,"공덕","용산",17,"효창공원앞","8-3"],[26,"공덕","문산",17,"효창공원앞","2-3"],[26,"대곡","용산",15,"","5-3"],[26,"대곡","문산",15,"","4-2"],[26,"디지털미디어시티","용산",17,"월드컵경기장","1-1"],[26,"디지털미디어시티","문산",17,"월드컵경기장","8-4"],[26,"디지털미디어시티","문산",17,"증산","8-4"],[26,"디지털미디어시티","용산",17,"증산","1-1"],[26,"디지털미디어시티","문산",2,"김포공항","8-4"],[26,"디지털미디어시티","용산",2,"김포공항","8-4"],[26,"망우","문산",27,"상봉","6-2"],[26,"망우","용산",27,"상봉","3-3"],[26,"망우","문산",27,"신내","6-2"],[26,"망우","용산",27,"신내","5-1"],[26,"상봉","용산",18,"면목","4-2"],[26,"상봉","문산",18,"면목","6-2"],[26,"상봉","문산",18,"중화","6-2"],[26,"상봉","용산",18,"중화","4-2"],[26,"상봉","문산",27,"광운대","6-2"],[26,"상봉","용산",27,"광운대","3-3"],[26,"상봉","용산",27,"망우","5-1"],[26,"상봉","문산",27,"망우","6-2"],[26,"서강대","서울",13,"남영","1-1"],[26,"서강대","서울",13,"","1-1"],[26,"서강대","서울",4,"숙대입구","1-1"],[26,"서강대","서울",4,"회현","1-1"],[26,"서강대","서울",2,"홍대입구","1-1"],[26,"옥수","용산",15,"금호","4-4"],[26,"옥수","문산",15,"금호","2-4"],[26,"옥수","용산",15,"압구정","4-4"],[26,"옥수","문산",15,"압구정","2-4"],[26,"왕십리","문산",14,"상왕십리","5-1"],[26,"왕십리","용산",14,"상왕십리","6-4"],[26,"왕십리","문산",14,"한양대","2-4"],[26,"왕십리","용산",14,"한양대","6-4"],[26,"왕십리","문산",16,"마장","6-4"],[26,"왕십리","용산",16,"마장","1-3"],[26,"왕십리","문산",16,"행당","6-4"],[26,"왕십리","용산",16,"행당","1-3"],[26,"왕십리","용산",25,"서울숲","5-4"],[26,"왕십리","문산",25,"서울숲","4-1"],[26,"용산","용산",13,"남영","1-2"],[26,"용산","문산",13,"남영","8-4"],[26,"용산","용산",13,"노량진","1-2"],[26,"용산","문산",13,"노량진","8-4"],[26,"이촌","문산",4,"동작","4-2"],[26,"이촌","용산",4,"동작","5-2"],[26,"이촌","문산",4,"신용산","4-2"],[26,"이촌","용산",4,"신용산","5-2"],[26,"청량리","용산",13,"회기","3-3"],[26,"청량리","문산",13,"회기","6-2"],[26,"청량리","문산",13,"","6-4"],[26,"청량리","용산",13,"","3-3"],[26,"홍대입구","용산",14,"신촌","8-4"],[26,"홍대입구","문산",14,"신촌","5-1"],[26,"홍대입구","문산",14,"합정","5-1"],[26,"홍대입구","용산",14,"합정","8-4"],[26,"홍대입구","문산",2,"김포공항","1-1"],[26,"홍대입구","용산",2,"김포공항","8-4"],[26,"회기","문산",13,"외대앞","6-2"],[26,"회기","용산",13,"외대앞","3-3"],[26,"회기","용산",13,"","3-3"],[26,"회기","문산",13,"","6-4"],[26,"효창공원앞","문산",17,"공덕","1-1"],[26,"효창공원앞","용산",17,"공덕","2-3"],[26,"효창공원앞","문산",17,"삼각지","8-3"],[26,"효창공원앞","용산",17,"삼각지","2-3"],[28,"이매","판교",25,"서현","4-4"],[28,"이매","여주",25,"서현","1-1"],[28,"이매","판교",25,"야탑","2-3"],[28,"이매","여주",25,"야탑","3-2"],[28,"판교","여주",0,"정자","2-3"],[28,"판교","여주",0,"청계산입구","3-2"],[30,"부산|거제","부산|부전",10,"부산|연산","2-2"],[30,"부산|거제","부산|일광",10,"부산|연산","2-2"],[30,"부산|거제","부산|일광",10,"부산|종합운동장","2-2"],[30,"부산|거제","부산|부전",10,"부산|종합운동장","2-2"],[30,"부산|교대","부산|일광",8,"부산|동래","1-1"],[30,"부산|교대","부산|부전",8,"부산|동래","4-4"],[30,"부산|교대","부산|부전",8,"부산|연산","4-4"],[30,"부산|교대","부산|일광",8,"부산|연산","1-1"],[30,"부산|벡스코","부산|일광",9,"부산|동백","2-4"],[30,"부산|벡스코","부산|부전",9,"부산|동백","3-2"],[30,"부산|벡스코","부산|일광",9,"부산|센텀시티","2-4"],[30,"부산|벡스코","부산|부전",9,"부산|센텀시티","3-2"],[13,"동대문","",4,"동대문역사문화공원","9-3"],[13,"동대문","",4,"동대문역사문화공원","1-3"],[13,"동대문","",4,"혜화","1-3"],[13,"동대문","",4,"혜화","9-3"],[13,"동묘앞","",17,"신당","7-1"],[13,"동묘앞","",17,"신당","2-3"],[13,"동묘앞","",17,"창신","7-1"],[13,"동묘앞","",17,"창신","2-3"],[13,"서울","",4,"숙대입구","1-2"],[13,"서울","",4,"숙대입구","10-4"],[13,"서울","",4,"회현","1-2"],[13,"서울","",4,"회현","10-4"],[13,"서울","",2,"공덕","1-2"],[13,"서울","",2,"공덕","10-4"],[13,"서울","",26,"신촌","10-4"],[13,"서울","",26,"신촌","1-2"],[13,"시청","",14,"을지로입구","1-1"],[13,"시청","",14,"을지로입구","10-4"],[13,"시청","",14,"충정로","10-4"],[13,"시청","",14,"충정로","1-1"],[13,"신설동","",14,"용두","9-4"],[13,"신설동","",14,"용두","2-1"],[13,"신설동","",20,"보문","10-1"],[13,"신설동","",20,"보문","2-1"],[13,"종로3가","",15,"안국","6-1"],[13,"종로3가","",15,"을지로3가","6-1"],[13,"종로3가","",16,"광화문","6-1"],[13,"종로3가","",16,"을지로4가","6-1"],[13,"청량리","",26,"왕십리","1-1"],[13,"청량리","",26,"왕십리","10-4"],[13,"청량리","",26,"회기","1-1"],[13,"청량리","",26,"회기","10-4"],[14,"강남","선릉",0,"양재","5-2"],[14,"강남","교대",0,"양재","6-3"],[14,"건대입구","시청",18,"자양","8-3"],[14,"건대입구","충정로",18,"자양","3-2"],[14,"건대입구","충정로",18,"어린이대공원","3-2"],[14,"건대입구","시청",18,"어린이대공원","7-3"],[14,"교대","강남",15,"고속터미널","10-4"],[14,"교대","사당",15,"고속터미널","1-1"],[14,"교대","사당",15,"남부터미널","1-1"],[14,"교대","강남",15,"남부터미널","10-4"],[14,"까치산","까치산",16,"신정","1-1"],[14,"까치산","까치산",16,"화곡","1-1"],[14,"당산","합정",19,"국회의사당","3-4"],[14,"당산","영등포구청",19,"국회의사당","7-1"],[14,"당산","합정",19,"선유도","3-4"],[14,"당산","영등포구청",19,"선유도","7-1"],[14,"대림","신도림",18,"남구로","7-4"],[14,"대림","사당",18,"남구로","4-1"],[14,"대림","사당",18,"신풍","4-1"],[14,"대림","신도림",18,"신풍","7-4"],[14,"동대문역사문화공원","을지로4가",4,"동대문","2-4"],[14,"동대문역사문화공원","신당",4,"동대문","9-1"],[14,"동대문역사문화공원","신당",4,"충무로","9-1"],[14,"동대문역사문화공원","을지로4가",4,"충무로","2-4"],[14,"동대문역사문화공원","신당",16,"을지로4가","6-3"],[14,"동대문역사문화공원","을지로4가",16,"을지로4가","5-2"],[14,"동대문역사문화공원","을지로4가",16,"청구","5-2"],[14,"동대문역사문화공원","신당",16,"청구","6-3"],[14,"사당","교대",4,"남태령","5-3"],[14,"사당","대림",4,"남태령","6-1"],[14,"사당","대림",4,"총신대입구","6-1"],[14,"사당","교대",4,"총신대입구","5-3"],[14,"선릉","잠실",25,"선정릉","6-3"],[14,"선릉","강남",25,"선정릉","5-2"],[14,"선릉","잠실",25,"한티","5-2"],[14,"선릉","강남",25,"한티","6-2"],[14,"시청","충정로",13,"서울","10-4"],[14,"시청","을지로3가",13,"서울","1-1"],[14,"시청","충정로",13,"종각","10-4"],[14,"시청","을지로3가",13,"종각","1-1"],[14,"신당","동대문역사문화공원",17,"동묘앞","1-1"],[14,"신당","왕십리",17,"동묘앞","10-4"],[14,"신당","동대문역사문화공원",17,"청구","1-1"],[14,"신당","왕십리",17,"청구","10-4"],[14,"신도림","영등포구청",13,"구로","2-3"],[14,"신도림","신도림",13,"구로","4-1"],[14,"신도림","대림",13,"구로","7-3"],[14,"신도림","신도림",13,"영등포","4-1"],[14,"신도림","대림",13,"영등포","7-3"],[14,"신도림","영등포구청",13,"영등포","2-3"],[14,"신도림","신도림",14,"대림","4-1"],[14,"신도림","신도림",14,"문래","4-1"],[14,"신도림","영등포구청",14,"","6-2"],[14,"신도림","대림",14,"","5-3"],[14,"신설동","신설동",13,"동묘앞","1-1"],[14,"신설동","신설동",13,"제기동","1-1"],[14,"신설동","신설동",20,"보문","1-1"],[14,"영등포구청","신도림",16,"양평","2-3"],[14,"영등포구청","당산",16,"양평","7-4"],[14,"영등포구청","당산",16,"영등포시장","7-4"],[14,"영등포구청","신도림",16,"영등포시장","2-3"],[14,"왕십리","충정로",16,"마장","6-1"],[14,"왕십리","시청",16,"마장","6-1"],[14,"왕십리","충정로",16,"행당","6-1"],[14,"왕십리","시청",16,"행당","6-1"],[14,"왕십리","충정로",25,"압구정로데오","3-1"],[14,"왕십리","시청",25,"압구정로데오","8-2"],[14,"왕십리","시청",26,"응봉","8-2"],[14,"왕십리","충정로",26,"응봉","3-1"],[14,"왕십리","시청",26,"청량리","8-2"],[14,"왕십리","충정로",26,"청량리","3-1"],[14,"을지로3가","시청",15,"종로3가","10-4"],[14,"을지로3가","을지로4가",15,"종로3가","1-1"],[14,"을지로3가","을지로4가",15,"충무로","1-1"],[14,"을지로3가","시청",15,"충무로","10-4"],[14,"을지로4가","시청",16,"동대문역사문화공원","7-2"],[14,"을지로4가","을지로4가",16,"동대문역사문화공원","4-3"],[14,"을지로4가","시청",16,"종로3가","7-2"],[14,"을지로4가","을지로4가",16,"종로3가","4-3"],[14,"잠실","선릉",3,"몽촌토성","10-4"],[14,"잠실","건대입구",3,"몽촌토성","1-1"],[14,"잠실","선릉",3,"석촌","10-4"],[14,"잠실","건대입구",3,"석촌","1-1"],[14,"종합운동장","선릉",19,"","9-1"],[14,"종합운동장","건대입구",19,"","3-1"],[14,"충정로","홍대입구",16,"서대문","4-2"],[14,"충정로","시청",16,"서대문","7-3"],[14,"충정로","시청",16,"애오개","7-3"],[14,"충정로","홍대입구",16,"애오개","4-2"],[14,"합정","홍대입구",17,"망원","9-2"],[14,"합정","당산",17,"망원","2-2"],[14,"합정","홍대입구",17,"상수","9-2"],[14,"합정","당산",17,"상수","2-2"],[14,"홍대입구","합정",2,"공덕","8-2"],[14,"홍대입구","충정로",2,"공덕","3-3"],[14,"홍대입구","합정",2,"디지털미디어시티","8-2"],[14,"홍대입구","충정로",2,"디지털미디어시티","3-3"],[14,"홍대입구","충정로",26,"가좌","3-3"],[14,"홍대입구","합정",26,"가좌","8-2"],[14,"홍대입구","합정",26,"서강대","8-2"],[14,"홍대입구","충정로",26,"서강대","3-3"],[15,"가락시장","오금",3,"문정","2-1"],[15,"가락시장","",3,"문정","9-4"],[15,"가락시장","오금",3,"송파","2-1"],[15,"가락시장","",3,"송파","9-4"],[15,"고속터미널","수서",18,"내방","2-3"],[15,"고속터미널","",18,"내방","9-2"],[15,"고속터미널","",18,"반포","9-2"],[15,"고속터미널","수서",18,"반포","2-3"],[15,"고속터미널","",19,"","2-3"],[15,"고속터미널","수서",19,"","9-2"],[15,"교대","",14,"강남","9-3"],[15,"교대","수서",14,"강남","2-1"],[15,"교대","수서",14,"서초","8-4"],[15,"교대","",14,"서초","3-2"],[15,"도곡","수서",25,"구룡","5-4"],[15,"도곡","",25,"구룡","6-3"],[15,"도곡","수서",25,"한티","5-4"],[15,"도곡","",25,"한티","6-3"],[15,"불광","수서",17,"독바위","10-4"],[15,"불광","",17,"독바위","1-1"],[15,"불광","수서",17,"역촌","10-4"],[15,"불광","",17,"역촌","1-1"],[15,"수서","수서",25,"대모산입구","8-4"],[15,"수서","",25,"대모산입구","3-1"],[15,"수서","",25,"복정","3-1"],[15,"수서","수서",25,"복정","8-4"],[15,"약수","",17,"버티고개","4-3"],[15,"약수","수서",17,"버티고개","7-1"],[15,"약수","수서",17,"청구","7-1"],[15,"약수","",17,"청구","4-3"],[15,"양재","오금",0,"강남","6-1"],[15,"양재","",0,"강남","5-4"],[15,"양재","",0,"양재시민의숲","5-4"],[15,"양재","수서",0,"양재시민의숲","6-1"],[15,"연신내","",17,"구산","5-1"],[15,"연신내","수서",17,"구산","6-3"],[15,"연신내","",17,"독바위","5-1"],[15,"연신내","수서",17,"독바위","6-3"],[15,"오금","오금",16,"개롱","9-4"],[15,"오금","오금",16,"방이","9-4"],[15,"옥수","",26,"응봉","9-4"],[15,"옥수","수서",26,"응봉","1-4"],[15,"옥수","",26,"한남","9-4"],[15,"옥수","수서",26,"한남","1-4"],[15,"을지로3가","수서",14,"을지로4가","4-4"],[15,"을지로3가","",14,"을지로4가","7-1"],[15,"을지로3가","수서",14,"을지로입구","7-2"],[15,"을지로3가","",14,"을지로입구","4-2"],[15,"종로3가","수서",13,"종각","1-1"],[15,"종로3가","",13,"종각","10-4"],[15,"종로3가","",13,"종로5가","9-1"],[15,"종로3가","수서",13,"종로5가","2-3"],[15,"종로3가","",16,"광화문","2-3"],[15,"종로3가","수서",16,"광화문","9-2"],[15,"종로3가","",16,"을지로4가","2-3"],[15,"종로3가","수서",16,"을지로4가","9-2"],[15,"충무로","",4,"동대문역사문화공원","4-4"],[15,"충무로","수서",4,"동대문역사문화공원","8-1"],[15,"충무로","",4,"명동","3-3"],[15,"충무로","수서",4,"명동","8-4"],[4,"노원","불암산",18,"마들","10-4"],[4,"노원","",18,"마들","1-1"],[4,"노원","불암산",18,"중계","10-4"],[4,"노원","",18,"중계","1-1"],[4,"동대문","불암산",13,"동묘앞","5-3"],[4,"동대문","",13,"동묘앞","6-1"],[4,"동대문","",13,"종로5가","6-1"],[4,"동대문","불암산",13,"종로5가","5-3"],[4,"동대문역사문화공원","불암산",14,"신당","1-1"],[4,"동대문역사문화공원","",14,"신당","10-4"],[4,"동대문역사문화공원","",14,"을지로입구","10-4"],[4,"동대문역사문화공원","불암산",14,"을지로입구","1-1"],[4,"동대문역사문화공원","불암산",16,"을지로4가","9-1"],[4,"동대문역사문화공원","",16,"을지로4가","2-3"],[4,"동대문역사문화공원","",16,"청구","2-3"],[4,"동대문역사문화공원","불암산",16,"청구","9-1"],[4,"동작","불암산",19,"","8-4"],[4,"동작","",19,"","2-4"],[4,"사당","",14,"낙성대","7-3"],[4,"사당","불암산",14,"낙성대","4-2"],[4,"사당","",14,"방배","1-1"],[4,"사당","불암산",14,"방배","10-4"],[4,"삼각지","불암산",17,"녹사평","1-1"],[4,"삼각지","",17,"녹사평","10-4"],[4,"삼각지","",17,"효창공원앞","10-4"],[4,"삼각지","불암산",17,"효창공원앞","1-1"],[4,"서울","",13,"남영","10-4"],[4,"서울","불암산",13,"남영","1-1"],[4,"서울","불암산",13,"시청","1-1"],[4,"서울","",13,"시청","10-4"],[4,"서울","",2,"공덕","10-4"],[4,"서울","불암산",2,"공덕","1-1"],[4,"서울","",26,"서울","10-4"],[4,"서울","불암산",26,"서울","1-1"],[4,"서울","불암산",26,"신촌","1-1"],[4,"서울","",26,"신촌","10-4"],[4,"성신여대입구","불암산",20,"보문","5-4"],[4,"성신여대입구","남태령",20,"보문","5-2"],[4,"성신여대입구","남태령",20,"정릉","5-2"],[4,"성신여대입구","불암산",20,"정릉","5-4"],[4,"이촌","불암산",26,"서빙고","4-2"],[4,"이촌","",26,"서빙고","7-2"],[4,"이촌","불암산",26,"용산","4-2"],[4,"이촌","",26,"용산","7-2"],[4,"창동","",13,"녹천","8-1"],[4,"창동","불암산",13,"녹천","3-4"],[4,"창동","불암산",13,"방학","3-4"],[4,"창동","",13,"방학","8-1"],[4,"총신대입구","불암산",18,"남성","10-4"],[4,"총신대입구","",18,"남성","1-1"],[4,"총신대입구","불암산",18,"내방","10-4"],[4,"총신대입구","",18,"내방","1-1"],[4,"충무로","",15,"동대입구","7-1"],[4,"충무로","불암산",15,"동대입구","5-1"],[4,"충무로","불암산",15,"을지로3가","5-1"],[4,"충무로","",15,"을지로3가","7-1"],[16,"공덕","방화",17,"대흥","1-1"],[16,"공덕","강동",17,"대흥","8-4"],[16,"공덕","방화",17,"효창공원앞","1-1"],[16,"공덕","강동",17,"효창공원앞","8-4"],[16,"공덕","강동",2,"서울","8-4"],[16,"공덕","방화",2,"서울","1-1"],[16,"공덕","강동",2,"홍대입구","8-4"],[16,"공덕","방화",2,"홍대입구","1-1"],[16,"공덕","강동",26,"서강대","8-4"],[16,"공덕","방화",26,"서강대","1-1"],[16,"군자","강동",18,"어린이대공원","8-4"],[16,"군자","방화",18,"어린이대공원","1-1"],[16,"군자","강동",18,"중곡","1-1"],[16,"군자","방화",18,"중곡","8-4"],[16,"김포공항","방화",19,"","7-2"],[16,"김포공항","강동",19,"","2-1"],[16,"김포공항","강동",2,"계양","2-1"],[16,"김포공항","방화",2,"계양","7-2"],[16,"김포공항","강동",2,"디지털미디어시티","2-1"],[16,"김포공항","방화",2,"디지털미디어시티","7-2"],[16,"까치산","방화",14,"","1-1"],[16,"까치산","강동",14,"","7-4"],[16,"동대문역사문화공원","강동",14,"신당","1-1"],[16,"동대문역사문화공원","방화",14,"신당","8-4"],[16,"동대문역사문화공원","강동",14,"을지로4가","1-1"],[16,"동대문역사문화공원","방화",14,"을지로4가","8-4"],[16,"동대문역사문화공원","강동",4,"동대문","1-1"],[16,"동대문역사문화공원","방화",4,"동대문","8-4"],[16,"동대문역사문화공원","방화",4,"충무로","8-4"],[16,"동대문역사문화공원","강동",4,"충무로","1-1"],[16,"신길","방화",13,"대방","7-3"],[16,"신길","강동",13,"대방","2-1"],[16,"신길","방화",13,"영등포","7-3"],[16,"신길","강동",13,"영등포","2-1"],[16,"여의도","강동",19,"","4-1"],[16,"여의도","방화",19,"","5-4"],[16,"영등포구청","강동",14,"당산","2-3"],[16,"영등포구청","방화",14,"당산","7-2"],[16,"영등포구청","방화",14,"문래","7-2"],[16,"영등포구청","강동",14,"문래","2-3"],[16,"오금","마천",15,"경찰병원","1-3"],[16,"오금","방화",15,"경찰병원","8-2"],[16,"왕십리","강동",14,"상왕십리","7-2"],[16,"왕십리","방화",14,"상왕십리","2-3"],[16,"왕십리","강동",14,"한양대","7-2"],[16,"왕십리","방화",14,"한양대","2-3"],[16,"왕십리","방화",25,"서울숲","2-3"],[16,"왕십리","강동",25,"서울숲","7-2"],[16,"왕십리","강동",26,"응봉","7-2"],[16,"왕십리","방화",26,"응봉","2-3"],[16,"왕십리","방화",26,"청량리","2-3"],[16,"왕십리","강동",26,"청량리","7-2"],[16,"을지로4가","방화",14,"동대문역사문화공원","8-1"],[16,"을지로4가","강동",14,"동대문역사문화공원","1-1"],[16,"을지로4가","방화",14,"을지로3가","8-4"],[16,"을지로4가","강동",14,"을지로3가","1-4"],[16,"종로3가","방화",13,"종각","8-4"],[16,"종로3가","강동",13,"종각","1-1"],[16,"종로3가","강동",13,"종로5가","1-1"],[16,"종로3가","방화",13,"종로5가","8-4"],[16,"종로3가","방화",15,"안국","8-4"],[16,"종로3가","강동",15,"안국","1-1"],[16,"종로3가","방화",15,"을지로3가","8-4"],[16,"종로3가","강동",15,"을지로3가","1-1"],[16,"천호","상일동",3,"강동구청","8-2"],[16,"천호","방화",3,"강동구청","1-2"],[16,"천호","방화",3,"암사","1-3"],[16,"천호","마천",3,"암사","8-1"],[16,"청구","강동",17,"신당","6-4"],[16,"청구","방화",17,"신당","5-1"],[16,"청구","강동",17,"약수","6-4"],[16,"청구","방화",17,"약수","5-1"],[16,"충정로","강동",14,"시청","5-3"],[16,"충정로","방화",14,"시청","4-1"],[16,"충정로","방화",14,"아현","4-1"],[16,"충정로","강동",14,"아현","5-3"],[17,"공덕","봉화산",16,"마포","8-4"],[17,"공덕","응암",16,"마포","1-1"],[17,"공덕","응암",16,"애오개","1-1"],[17,"공덕","봉화산",16,"애오개","8-4"],[17,"공덕","봉화산",2,"서울","8-4"],[17,"공덕","응암",2,"서울","1-1"],[17,"공덕","봉화산",2,"홍대입구","8-4"],[17,"공덕","응암",2,"홍대입구","1-1"],[17,"공덕","응암",26,"서강대","1-1"],[17,"공덕","봉화산",26,"서강대","5-3"],[17,"공덕","응암",26,"효창공원앞","6-4"],[17,"공덕","봉화산",26,"효창공원앞","3-1"],[17,"동묘앞","봉화산",13,"동대문","2-2"],[17,"동묘앞","응암",13,"동대문","7-3"],[17,"동묘앞","응암",13,"신설동","7-3"],[17,"동묘앞","봉화산",13,"신설동","2-2"],[17,"디지털미디어시티","봉화산",2,"김포공항","1-1"],[17,"디지털미디어시티","불광",2,"김포공항","8-4"],[17,"디지털미디어시티","봉화산",2,"홍대입구","1-1"],[17,"디지털미디어시티","불광",2,"홍대입구","8-4"],[17,"디지털미디어시티","봉화산",26,"가좌","7-2"],[17,"디지털미디어시티","응암",26,"가좌","2-2"],[17,"디지털미디어시티","응암",26,"수색","2-2"],[17,"디지털미디어시티","봉화산",26,"수색","7-2"],[17,"보문","응암",20,"성신여대입구","3-4"],[17,"보문","응암",20,"성신여대입구","5-4"],[17,"보문","봉화산",20,"신설동","5-4"],[17,"보문","봉화산",20,"신설동","3-4"],[17,"불광","봉화산",15,"녹번","7-2"],[17,"불광","봉화산",15,"연신내","7-2"],[17,"불광","",15,"","7-2"],[17,"삼각지","봉화산",4,"숙대입구","3-1"],[17,"삼각지","응암",4,"숙대입구","6-4"],[17,"삼각지","봉화산",4,"신용산","6-4"],[17,"삼각지","응암",4,"신용산","3-1"],[17,"석계","응암",13,"광운대","4-3"],[17,"석계","봉화산",13,"광운대","5-2"],[17,"석계","응암",13,"신이문","4-3"],[17,"석계","봉화산",13,"신이문","5-2"],[17,"신당","응암",14,"동대문역사문화공원","1-1"],[17,"신당","봉화산",14,"동대문역사문화공원","8-4"],[17,"신당","응암",14,"상왕십리","1-1"],[17,"신당","봉화산",14,"상왕십리","8-2"],[17,"약수","봉화산",15,"금호","1-1"],[17,"약수","응암",15,"금호","8-4"],[17,"약수","응암",15,"동대입구","8-4"],[17,"약수","봉화산",15,"동대입구","1-1"],[17,"연신내","불광",15,"구파발","6-2"],[17,"연신내","디지털미디어시티",15,"구파발","6-2"],[17,"연신내","디지털미디어시티",15,"불광","6-2"],[17,"연신내","불광",15,"불광","6-2"],[17,"청구","봉화산",16,"동대문역사문화공원","6-2"],[17,"청구","응암",16,"동대문역사문화공원","6-1"],[17,"청구","응암",16,"신금호","6-1"],[17,"청구","봉화산",16,"신금호","6-2"],[17,"태릉입구","응암",18,"공릉","8-4"],[17,"태릉입구","봉화산",18,"공릉","1-1"],[17,"태릉입구","봉화산",18,"먹골","1-1"],[17,"태릉입구","응암",18,"먹골","8-4"],[17,"합정","응암",14,"당산","5-3"],[17,"합정","봉화산",14,"당산","6-2"],[17,"합정","봉화산",14,"홍대입구","6-2"],[17,"합정","응암",14,"홍대입구","5-3"],[17,"효창공원앞","봉화산",26,"공덕","8-4"],[17,"효창공원앞","응암",26,"공덕","1-1"],[17,"효창공원앞","응암",26,"용산","6-4"],[17,"효창공원앞","봉화산",26,"용산","3-1"],[18,"가산디지털단지","온수",13,"구로","5-2"],[18,"가산디지털단지","장암",13,"구로","4-3"],[18,"가산디지털단지","장암",13,"독산","4-3"],[18,"가산디지털단지","온수",13,"독산","5-2"],[18,"강남구청","",25,"선정릉","4-3"],[18,"강남구청","장암",25,"선정릉","4-3"],[18,"강남구청","장암",25,"압구정로데오","4-3"],[18,"강남구청","",25,"압구정로데오","4-3"],[18,"건대입구","온수",14,"구의","1-1"],[18,"건대입구","장암",14,"구의","8-4"],[18,"건대입구","온수",14,"성수","1-1"],[18,"건대입구","장암",14,"성수","8-4"],[18,"고속터미널","장암",15,"교대","2-3"],[18,"고속터미널","온수",15,"교대","7-1"],[18,"고속터미널","장암",15,"잠원","2-3"],[18,"고속터미널","온수",15,"잠원","7-1"],[18,"고속터미널","장암",19,"","2-3"],[18,"고속터미널","온수",19,"","7-1"],[18,"군자","장암",16,"아차산","5-1"],[18,"군자","온수",16,"아차산","5-2"],[18,"군자","온수",16,"장한평","5-2"],[18,"군자","장암",16,"장한평","5-1"],[18,"노원","장암",4,"상계","1-1"],[18,"노원","온수",4,"상계","8-4"],[18,"노원","장암",4,"창동","1-1"],[18,"노원","온수",4,"창동","8-4"],[18,"대림","온수",14,"구로디지털단지","8-4"],[18,"대림","장암",14,"신도림","1-1"],[18,"도봉산","장암",13,"도봉","1-1"],[18,"도봉산","온수",13,"도봉","8-4"],[18,"도봉산","장암",13,"망월사","1-1"],[18,"도봉산","온수",13,"망월사","8-4"],[18,"상봉","온수",27,"광운대","3-4"],[18,"상봉","장암",27,"광운대","3-4"],[18,"상봉","장암",27,"망우","3-4"],[18,"상봉","온수",27,"망우","3-4"],[18,"상봉","장암",26,"망우","5-4"],[18,"상봉","온수",26,"망우","3-4"],[18,"상봉","장암",26,"중랑","5-4"],[18,"상봉","온수",26,"중랑","3-4"],[18,"온수","장암",13,"역곡","1-1"],[18,"온수","",13,"역곡","8-4"],[18,"온수","",13,"오류동","8-4"],[18,"온수","장암",13,"오류동","1-1"],[18,"총신대입구","온수",4,"동작","8-4"],[18,"총신대입구","장암",4,"동작","2-2"],[18,"총신대입구","장암",4,"사당","2-2"],[18,"총신대입구","온수",4,"사당","8-4"],[18,"태릉입구","온수",17,"석계","1-1"],[18,"태릉입구","장암",17,"석계","8-3"],[18,"태릉입구","온수",17,"화랑대","1-1"],[18,"태릉입구","장암",17,"화랑대","8-3"],[3,"가락시장","암사",15,"경찰병원","6-4"],[3,"가락시장","모란",15,"경찰병원","1-1"],[3,"가락시장","모란",15,"수서","1-1"],[3,"가락시장","암사",15,"수서","6-4"],[3,"모란","모란",25,"야탑","1-1"],[3,"모란","모란",25,"태평","1-1"],[3,"복정","모란",25,"가천대","3-2"],[3,"복정","암사",25,"가천대","4-2"],[3,"복정","모란",25,"수서","3-2"],[3,"복정","암사",25,"수서","4-2"],[3,"잠실","모란",14,"잠실나루","1-1"],[3,"잠실","암사",14,"잠실나루","6-4"],[3,"잠실","암사",14,"잠실새내","6-4"],[3,"잠실","모란",14,"잠실새내","1-1"],[3,"천호","암사",16,"강동","2-2"],[3,"천호","모란",16,"강동","5-2"],[3,"천호","모란",16,"광나루","6-1"],[3,"천호","암사",16,"광나루","1-3"],[19,"고속터미널","종합운동장",15,"","1-4"],[19,"고속터미널","개화",15,"","4-1"],[19,"고속터미널","개화",18,"","4-1"],[19,"고속터미널","종합운동장",18,"","1-4"],[19,"김포공항","개화",16,"","2-4"],[19,"김포공항","종합운동장",16,"","4-4"],[19,"노량진","종합운동장",13,"","4-2"],[19,"노량진","개화",13,"","4-1"],[19,"당산","중앙보훈병원",14,"영등포구청","4-4"],[19,"당산","개화",14,"영등포구청","1-1"],[19,"당산","중앙보훈병원",14,"합정","4-4"],[19,"당산","개화",14,"합정","1-1"],[19,"동작","종합운동장",4,"","1-1"],[19,"동작","개화",4,"","4-4"],[19,"선정릉","종합운동장",25,"","2-1"],[19,"선정릉","개화",25,"","3-4"],[19,"여의도","종합운동장",16,"","3-3"],[19,"여의도","개화",16,"","3-3"],[19,"종합운동장","종합운동장",14,"","3-4"],[20,"보문","신설동",17,"안암","1-1"],[20,"보문","북한산우이",17,"안암","2-2"],[20,"보문","신설동",17,"창신","1-1"],[20,"보문","북한산우이",17,"창신","2-2"],[20,"성신여대입구","북한산우이",4,"길음","1-2"],[20,"성신여대입구","신설동",4,"길음","2-2"],[20,"성신여대입구","북한산우이",4,"한성대입구","1-2"],[20,"성신여대입구","신설동",4,"한성대입구","2-2"],[20,"신설동","신설동",13,"동묘앞","1-2"],[20,"신설동","신설동",13,"제기동","2-1"],[20,"신설동","신설동",14,"용두","2-1"],[21,"회룡","발곡",13,"망월사","2-1"],[21,"회룡","탑석",13,"망월사","1-1"],[21,"회룡","탑석",13,"의정부","1-1"],[21,"회룡","발곡",13,"의정부","2-1"]]};
/* FAST_DATA 끝 */
