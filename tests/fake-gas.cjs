/* 가짜 Apps Script — Code.gs 를 내 컴퓨터(node)에서 돌려 보려고 만든 흉내.
 *
 *   const gas = require('./fake-gas.cjs');
 *   const s = gas({ now: '2026-11-28T03:00' });       // 한국 시각
 *   s.load_()  s.widget_()  s.parseTrain_({...})  s.handle_({ action: 'load', token: 'tok' })
 *
 * 흉내 내는 것: CalendarApp(tests/fixtures.cjs 일정) · Utilities.formatDate(한국 시각) · 스크립트 속성 · 캐시(항상 비어 있음)
 * 흉내 안 내는 것: 푸시, 트리거. 실시간 도착은 gas({ arrivals: { 기흥: [서울 API 의 realtimeArrivalList 줄…] } }) 로 넣은 것만 */
const fs = require('fs'), path = require('path');
const CODE = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');

const T = (d, t) => new Date(`${d}T${t}:00+09:00`);
const K = d => new Date(d.getTime() + 9 * 3600e3);   // 한국 시각으로 옮긴 Date (UTC 필드로 읽음)
const pad = n => String(n).padStart(2, '0');

function event(title, d, s, e, o = {}) {
  return {
    getTitle: () => title, isAllDayEvent: () => !!o.all,
    getStartTime: () => T(d, s), getEndTime: () => (o.endD ? T(o.endD, o.all ? '00:00' : e) : T(d, e)),
    getLocation: () => o.loc || '', getDescription: () => o.desc || '',
    getGuestList: () => (o.guests || []).map(g => ({ getName: () => g.name || '', getEmail: () => g.email || '' })),
    getCreators: () => [o.creator || 'someone@example.com'], getGuestByEmail: m => (o.guests || []).some(g => g.email === m) ? {} : null,
  };
}

module.exports = function gas({ now = '2026-11-28T03:00', cals, props = {}, arrivals, cacheOn = false, tt } = {}) {   // tt: { 역이름: { id, route, U: [[HHMMSS, 종점]], D: […] } } — TAGO 지하철 시간표 흉내
  const CACHE = {};   // cacheOn: CacheService 를 실제처럼(같은 gas 안에서) — 캐시된 자료로도 같은 결과인지 볼 때
  let NOW = new Date(now + ':00+09:00').getTime();
  const data = cals || require('./fixtures.cjs')(event);
  const created = [];
  const calObj = n => ({
    getName: () => n,
    getEvents: (s, e) => (data[n] || []).filter(x => x.getStartTime() >= s && x.getStartTime() < e),
    createEvent: (t, s, e) => { created.push(t); const ev = event(t, '2026-01-01', '00:00', '00:00'); (data[n] = data[n] || []).push(ev); return { addPopupReminder() {}, setLocation() {}, setDescription() {} }; },
  });
  const sandbox = {
    Utilities: {
      formatDate: (d, tz, f) => { const x = K(d); return f.replace('yyyy', x.getUTCFullYear()).replace('MM', pad(x.getUTCMonth() + 1)).replace('dd', pad(x.getUTCDate())).replace('HH', pad(x.getUTCHours())).replace('mm', pad(x.getUTCMinutes())).replace(/^u$/, String(x.getUTCDay() || 7)); },
      getUuid: () => 'abcd-efgh-ijkl-mnop',
      base64EncodeWebSafe: s => Buffer.from(s).toString('base64url'),
      newBlob: (d, type) => { const b = Buffer.isBuffer(d) ? d : Array.isArray(d) ? Buffer.from(d.map(x => x & 255)) : Buffer.from(String(d)); return { getBytes: () => [...b].map(x => x > 127 ? x - 256 : x), getDataAsString: () => b.toString('utf8'), _b: b, type }; },
      gzip: bl => { const z = require('zlib').gzipSync(bl._b); return sandbox.Utilities.newBlob(z); },
      ungzip: bl => sandbox.Utilities.newBlob(require('zlib').gunzipSync(bl._b)),
      base64Encode: a => Buffer.from(a.map(x => x & 255)).toString('base64'),
      base64Decode: s => [...Buffer.from(s, 'base64')].map(x => x > 127 ? x - 256 : x),
    },
    CalendarApp: { getAllCalendars: () => Object.keys(data).map(calObj), getCalendarsByName: n => [calObj(n)], getDefaultCalendar: () => ({ getId: () => 'me@example.com' }) },
    PropertiesService: { getScriptProperties: () => { const P = { APP_TOKEN: 'tok', ...(arrivals ? { SEOUL_SUBWAY_KEY: 'test' } : {}), ...(tt ? { DATA_GO_KR_KEY: 'test' } : {}), ...props }; return { getProperty: k => P[k] ?? null, setProperty: (k, v) => { P[k] = v; }, getKeys: () => Object.keys(P), deleteProperty: k => delete P[k] }; } },
    CacheService: { getScriptCache: () => ({ get: k => (cacheOn ? CACHE[k] ?? null : null), put: (k, v) => { CACHE[k] = v; },
      getAll: ks => Object.fromEntries(ks.filter(k => cacheOn && k in CACHE).map(k => [k, CACHE[k]])), putAll: o => { Object.assign(CACHE, o); }, remove: k => { delete CACHE[k]; } }) },
    Logger: { log: () => {} },
    UrlFetchApp: { fetch: url => {
      if (/SubwayInfo\//.test(url)) { const q = new URL(url).searchParams, wrap = item => ({ getContentText: () => JSON.stringify({ response: { body: { items: item.length ? { item } : '' } } }), getResponseCode: () => 200 });
        if (/GetKwrdFndSubwaySttnList/.test(url)) { const n = q.get('subwayStationName'), e = (tt || {})[n]; return wrap(e ? [{ subwayStationId: e.id, subwayStationName: n, subwayRouteName: e.route }] : []); }
        const e = Object.values(tt || {}).find(v => v.id === q.get('subwayStationId')); return wrap(((e || {})[q.get('upDownTypeCode')] || []).map(([t, end]) => ({ depTime: t, arrTime: t, endSubwayStationNm: end }))); }
      const st = decodeURIComponent(url.split('/').pop()); const j = { errorMessage: { code: 'INFO-000' }, realtimeArrivalList: (arrivals || {})[st] || [] };
      return { getContentText: () => JSON.stringify(j), getResponseCode: () => 200 }; } },
    ScriptApp: { getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/TEST/exec' }) },
    ContentService: {}, HtmlService: {},
  };
  // Code.gs 안의 new Date() 가 '지금' 을 쓰도록
  const RD = Date;
  const FakeDate = class extends RD { constructor(...a) { a.length ? super(...a) : super(NOW); } static now() { return NOW; } };
  const names = Object.keys(sandbox);
  const fns = new Function(...names, 'Date', CODE + '\nreturn { load_, loadC_, ldGet_, ldDrop_, trainAlerts, widget_, focus_, handle_, parseTrain_, parseSubway_, findTrips_, periods_, attendees_ };');
  const api = fns(...names.map(k => sandbox[k]), FakeDate);
  api.created = created; api.event = event; api.tick = min => { NOW += min * 60e3; };   // 시간을 n분 뒤로
  return api;
};
module.exports.event = event;
