/* 내 주변 실시간(near·route·nbdiag) — 가짜 공공데이터 응답으로 서버 코드를 끝까지 돌려 본다.
 *   node --test tests/nearby.test.cjs
 *   NB_DUMP=파일.json node tests/nearby.test.cjs   → near 결과를 파일로 (nearby 앱 예시 자료) */
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const test = require('node:test'), assert = require('node:assert');
const CODE = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');

/* 서울 지하철 실시간 (마곡나루: 9호선·공항철도, 기흥: 수인분당) */
const SUB = {
  마곡나루: [
    { subwayId: '1009', trainLineNm: '개화행 - 신방화방면', updnLine: '하행', arvlMsg2: '마곡나루 진입', arvlMsg3: '마곡나루', arvlCd: '0', btrainSttus: '일반' },
    { subwayId: '1009', trainLineNm: '개화행 - 신방화방면', updnLine: '하행', arvlMsg2: '[3]번째 전역 (증미)', arvlMsg3: '증미', arvlCd: '99', btrainSttus: '일반' },
    { subwayId: '1009', trainLineNm: '중앙보훈병원행 - 양천향교방면', updnLine: '상행', arvlMsg2: '전역 출발', arvlMsg3: '신방화', arvlCd: '3', btrainSttus: '일반' },
    { subwayId: '1009', trainLineNm: '중앙보훈병원행 - 양천향교방면', updnLine: '상행', arvlMsg2: '[3]번째 전역 (김포공항)', arvlMsg3: '김포공항', arvlCd: '99', btrainSttus: '급행' },
    { subwayId: '1065', trainLineNm: '서울역행 - 디지털미디어시티방면', updnLine: '상행', arvlMsg2: '4분 20초 후 (김포공항)', arvlMsg3: '김포공항', arvlCd: '99', btrainSttus: '일반' },
    { subwayId: '1065', trainLineNm: '서울역행 - 디지털미디어시티방면', updnLine: '상행', arvlMsg2: '[3]번째 전역 (검암)', arvlMsg3: '검암', arvlCd: '99', btrainSttus: '일반' },
    { subwayId: '1065', trainLineNm: '인천공항2터미널행 - 김포공항방면', updnLine: '하행', arvlMsg2: '[2]번째 전역 (홍대입구)', arvlMsg3: '홍대입구', arvlCd: '99', btrainSttus: '일반' },
    { subwayId: '1065', trainLineNm: '인천공항2터미널행 - 김포공항방면', updnLine: '하행', arvlMsg2: '[4]번째 전역 (서울)', arvlMsg3: '서울', arvlCd: '99', btrainSttus: '일반' },
  ],
  양천향교: [
    { subwayId: '1009', trainLineNm: '개화행 - 마곡나루방면', updnLine: '하행', arvlMsg2: '[2]번째 전역 (증미)', arvlMsg3: '증미', arvlCd: '99' },
    { subwayId: '1009', trainLineNm: '중앙보훈병원행 - 가양방면', updnLine: '상행', arvlMsg2: '전역 도착', arvlMsg3: '마곡나루', arvlCd: '5' },
  ],
  마곡: [
    { subwayId: '1005', trainLineNm: '방화행 - 송정방면', updnLine: '상행', arvlMsg2: '[2]번째 전역 (우장산)', arvlMsg3: '우장산', arvlCd: '99' },
    { subwayId: '1005', trainLineNm: '하남검단산행 - 발산방면', updnLine: '하행', arvlMsg2: '마곡 도착', arvlMsg3: '마곡', arvlCd: '1' },
    { subwayId: '1005', trainLineNm: '마천행 - 발산방면', updnLine: '하행', arvlMsg2: '[3]번째 전역 (개화산)', arvlMsg3: '개화산', arvlCd: '99' },
  ],
  기흥: [
    { subwayId: '1075', trainLineNm: '왕십리행 - 신갈방면', updnLine: '상행', arvlMsg2: '[2]번째 전역 (청명)', arvlMsg3: '청명', arvlCd: '99' },
    { subwayId: '1075', trainLineNm: '인천행 - 상갈방면', updnLine: '하행', arvlMsg2: '3분 후 (신갈)', arvlMsg3: '신갈', arvlCd: '99' },
  ],
};
const seoulBus = {
  byPos: [{ arsId: '16187', stationId: '115000001', stationNm: '마곡나루역', dist: '92', gpsX: '126.8275', gpsY: '37.5664' },
    { arsId: '16188', stationId: '115000002', stationNm: '마곡나루역', dist: '140', gpsX: '126.8270', gpsY: '37.5672' },
    { arsId: '16412', stationId: '115000003', stationNm: '마곡엠밸리7단지', dist: '330', gpsX: '126.8300', gpsY: '37.5650' }],
  uid: {
    16187: [{ rtNm: '6642', busRouteId: 'R6642', routeType: '4', arrmsg1: '2분10초후[1번째 전]', arrmsg2: '13분5초후[6번째 전]', staOrd: '23', nxtStn: '발산역', adirection: '양천차고지', busType1: '1' },
      { rtNm: '601', busRouteId: 'R601', routeType: '3', arrmsg1: '6분후[3번째 전]', arrmsg2: '18분후[9번째 전]', staOrd: '12', nxtStn: '발산역', adirection: '혜화동' },
      { rtNm: '강서05-1', busRouteId: 'R05', routeType: '2', arrmsg1: '9분후[4번째 전]', arrmsg2: '운행종료', staOrd: '7', nxtStn: '발산역' },
      { rtNm: '6712', busRouteId: 'R6712', routeType: '4', arrmsg1: '출발대기', arrmsg2: '출발대기', staOrd: '5', nxtStn: '발산역' }],
    16188: [{ rtNm: '6642', busRouteId: 'R6642', routeType: '4', arrmsg1: '곧 도착', arrmsg2: '16분후[7번째 전]', staOrd: '40', nxtStn: '공항시장역' }],
    16412: [{ rtNm: '6712', busRouteId: 'R6712', routeType: '4', arrmsg1: '4분후[2번째 전]', arrmsg2: '12분후[5번째 전]', staOrd: '9', nxtStn: '가양역' }],
  },
  route: { R6642: ['개화역', '방화동', '공항시장', '신방화역', '마곡역', '서울식물원', '마곡엠밸리', '마곡나루역', '양천향교역', '가양역'].map((n, i) => ({ seq: String(i + 1 + 15), stationNm: n, arsId: n === '마곡나루역' ? '16187' : '1' + i })) },
  pos: { R6642: [{ sectOrd: '22', plainNo: '서울74사1234', busType: '1' }, { sectOrd: '17', plainNo: '서울74사5678', busType: '0' }] },
};
const gg = {
  around: [{ stationId: '228000710', stationName: '기흥역', mobileNo: ' 57211', distance: '80', x: '127.1158', y: '37.2750', regionName: '용인' }],
  arrival: { 228000710: [{ routeId: '200000115', routeName: 5005, routeTypeCd: 11, predictTime1: 4, locationNo1: 2, lowPlate1: 0, crowded1: 3, remainSeatCnt1: 12, predictTime2: 21, locationNo2: 9, staOrder: 14, routeDestName: '서울역' },
    { routeId: '241', routeName: '10', routeTypeCd: 13, predictTime1: '', locationNo1: '', staOrder: 3 }] },
  route: { 200000115: Array.from({ length: 20 }, (_, i) => ({ stationSeq: i + 1, stationName: i === 13 ? '기흥역' : '정류장' + (i + 1), stationId: i === 13 ? '228000710' : 'x' + i })) },
  loc: { 200000115: [{ stationSeq: 12, plateNo: '경기70바1234', lowPlate: 0, crowded: 2 }] },
};
const tago = {
  near: [{ citycode: 21, nodeid: 'BSB1', nodenm: '서면역', nodeno: '05711', gpslati: 35.1578, gpslong: 129.0598 }],
  arr: { BSB1: [{ routeid: 'BS10', routeno: '10', routetp: '일반버스', arrprevstationcnt: 3, arrtime: 300, vehicletp: '저상버스' },
    { routeid: 'BS10', routeno: '10', routetp: '일반버스', arrprevstationcnt: 8, arrtime: 900 }] },
};

function mk({ subOn = true, busKey = true, unreg = [], jsonErr = false, bike = false } = {}) {
  const CACHE = {};
  const props = { APP_TOKEN: 'tok', ...(subOn ? { SEOUL_SUBWAY_KEY: 'k' } : {}), ...(busKey ? { DATA_GO_KR_KEY: 'k' } : {}), ...(bike ? { SEOUL_BIKE_KEY: 'b' } : {}) };
  const res = (o) => ({ getContentText: () => typeof o === 'string' ? o : JSON.stringify(o), getResponseCode: () => 200 });
  const xmlErr = '<OpenAPI_ServiceResponse><cmmMsgHeader><errMsg>SERVICE ERROR</errMsg><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR</returnAuthMsg></cmmMsgHeader></OpenAPI_ServiceResponse>';
  const seoul = list => ({ msgHeader: { headerCd: list.length ? '0' : '4', headerMsg: 'ok' }, msgBody: { itemList: list } });
  const ggw = (k, list) => ({ response: { msgHeader: { resultCode: list.length ? 0 : 4 }, msgBody: { [k]: list } } });
  const tg = list => ({ response: { header: { resultCode: '00' }, body: { items: list.length ? { item: list } : '' } } });
  const fetch = url => {
    const u = new URL(url), q = u.searchParams, p = u.pathname;
    if (unreg.some(x => p.includes(x))) return res(jsonErr ? { OpenAPI_ServiceResponse: { cmmMsgHeader: { errMsg: 'SERVICE ERROR', returnAuthMsg: 'SERVICE_KEY_IS_NOT_REGISTERED_ERROR', returnReasonCode: '30' } } } : xmlErr);
    if (/realtimePosition/.test(url)) return res({ realtimePositionList: [
      { subwayId: '1065', statnNm: '김포공항', statnTnm: '서울', updnLine: '0', trainSttus: '1', directAt: '0', lstcarAt: '0' },
      { subwayId: '1065', statnNm: '홍대입구', statnTnm: '인천공항2터미널', updnLine: '1', trainSttus: '2', directAt: '0', lstcarAt: '0' },
      { subwayId: '1065', statnNm: '서울', statnTnm: '인천공항2터미널', updnLine: '1', trainSttus: '0', directAt: '1', lstcarAt: '0' }] });
    if (/swopenapi/.test(url)) return res({ errorMessage: { code: 'INFO-000' }, realtimeArrivalList: SUB[decodeURIComponent(p.split('/').pop())] || [] });
    if (/getLocationInfo/.test(p)) return res(seoul([{ poiId: '1', poiNm: '해양수산부', gpsX: '129.04', gpsY: '35.11' }, { poiId: '2', poiNm: '서울역', gpsX: '126.9707', gpsY: '37.5547' }]));
    if (/getPathInfoByBusNSub/.test(p)) return res(seoul([{ distance: '13000', time: '42', pathList: [
      { fid: '1', fname: '마곡나루', fx: '126.8273', fy: '37.5668', routeId: 'A', routeNm: '공항철도', tid: '2', tname: '서울역', tx: '126.97', ty: '37.55' }] },
      { distance: '14000', time: '55', pathList: [{ fid: '115000001', fname: '마곡나루역', fx: '126.8275', fy: '37.5664', routeId: 'R601', routeNm: '601', tname: '서울역', tx: '126.97', ty: '37.55' }] }]));
    if (/getStationByPos/.test(p)) return res(seoul(seoulBus.byPos));
    if (/getStationByUid/.test(p)) return res(seoul(seoulBus.uid[q.get('arsId')] || []));
    if (/getRoutePath/.test(p) && q.get('busRouteId') === '234000877') return res(seoul([]));   // 경기 버스는 서울시 노선 모양이 없음
    if (/getBusRouteListv2/.test(p)) return res(ggw('busRouteList', q.get('keyword') === '5001' ? [{ routeId: '234000999', routeName: '5001' }, { routeId: '234000877', routeName: '5001(예약)' }] : []));
    if (/getBusRouteLineListv2/.test(p)) return res(ggw('busRouteLineList', q.get('routeId') === '234000877' ? Array.from({ length: 60 }, (_, i) => ({ lineSeq: i, y: String(37.27 + i * 0.004), x: String(127.10 - (i % 7) * 0.002) })) : []));
    if (/getRoutePath/.test(p)) return res(seoul(Array.from({ length: 50 }, (_, i) => ({ no: i, gpsY: String(37.5664 - i * 0.0003), gpsX: String(126.8275 + i * 0.003) }))));
    if (/getStaionByRoute/.test(p)) return res(seoul(seoulBus.route[q.get('busRouteId')] || []));
    if (/getBusPosByRtid/.test(p)) return res(seoul(seoulBus.pos[q.get('busRouteId')] || []));
    if (/getBusStationAroundListv2/.test(p)) return res(ggw('busStationAroundList', gg.around));
    if (/getBusArrivalListv2/.test(p)) return res(ggw('busArrivalList', gg.arrival[q.get('stationId')] || []));
    if (/getBusRouteStationListv2/.test(p)) return res(ggw('busRouteStationList', gg.route[q.get('routeId')] || []));
    if (/getBusLocationListv2/.test(p)) return res(ggw('busLocationList', gg.loc[q.get('routeId')] || []));
    if (/getCrdntPrxmtSttnList/.test(p)) return res(tg(tago.near));
    if (/getSttnAcctoArvlPrearngeInfoList/.test(p)) return res(tg(tago.arr[q.get('nodeId')] || []));
    if (/getRouteAcctoThrghSttnList/.test(p)) return res(tg([{ nodeord: 1, nodenm: '서면역', nodeid: 'BSB1' }]));
    if (/getRouteAcctoBusLcList/.test(p)) return res(tg([]));
    if (/GetKwrdFndSubwaySttnList/.test(p)) return res(tg(q.get('subwayStationName') === '부산진' ? [{ subwayStationId: 'MTRBS1114', subwayStationName: '부산진', subwayRouteName: '1호선' }] : []));   // 실제처럼 노선 이름에 '부산'이 없을 수 있음
    if (/GetSubwaySttnAcctoSchdulList/.test(p)) return res(tg(Array.from({ length: 120 }, (_, i) => ({ depTime: String(500 + Math.floor(i * 10 / 60) * 100 + (i * 10) % 60).padStart(4, '0') + '00', endSubwayStationNm: q.get('upDownTypeCode') === 'U' ? '노포' : '다대포해수욕장' }))));
    if (/SubwayInfo/.test(p)) return res(tg([]));
    if (/odcloud/.test(url)) return res({ currentCount: 9, data: [
      ...['에버라인 승강장 엘리베이터 이용', '2층 대합실로 이동', '분당선 신갈 방면 승강장 도착'].map((d, i) => ({ 선명: '에버라인', 역명: '기흥역', 환승이동순서: i + 1, 환승이동내용: i ? (i === 2 ? '분당선 신갈 방면' : '이동') : '에버라인 → 분당선 신갈 방면', 이동내용상세: d })),
      ...['분당선 승강장 엘리베이터 이용', '대합실로 이동', '에버라인 승강장 도착'].map((d, i) => ({ 선명: '분당선', 역명: '기흥역', 환승이동순서: i + 1, 환승이동내용: i === 2 ? '에버라인' : '분당선 → 에버라인', 이동내용상세: d })),
      { 선명: '에버라인', 역명: '기흥구청역', 환승이동순서: 1, 환승이동내용: '다른 역', 이동내용상세: '다른 역' }] });
    if (/GetCtyCodeList/.test(p)) return res(tg([{ citycode: 11, cityname: '서울' }, { citycode: 26, cityname: '부산' }]));
    if (/GetCtyAcctoTrainSttnList/.test(p)) return res(tg(q.get('cityCode') === '11' ? Array.from({ length: 30 }, (_, i) => ({ nodeid: 'S' + i, nodename: ['서울', '용산', '광명'][i] || '역' + i })) : Array.from({ length: 30 }, (_, i) => ({ nodeid: 'B' + i, nodename: ['부산', '동대구', '대전'][i] || '부' + i }))));
    if (/GetStrtpntAlocFndTrainInfo/.test(p)) return res(tg([{ trainno: '001', traingradename: 'KTX', depplandtime: 20261201053000, arrplandtime: 20261201081000, adultcharge: 59800 },
      { trainno: '021', traingradename: 'KTX', depplandtime: 20261201083000, arrplandtime: 20261201110500, adultcharge: 59800 }, { trainno: '101', traingradename: 'ITX-새마을', depplandtime: 20261201091000, arrplandtime: 20261201140000, adultcharge: 42600 }]));
    if (/tn_pubr_prkplce_info_api/.test(p)) return res({ response: { header: { resultCode: '00' }, body: { totalCount: 2, items: [
      { prkplceNm: '마곡나루역 공영주차장', prkplceSe: '공영', latitude: '37.5672', longitude: '126.8280', parkingchrgeInfo: '유료', basicTime: '30', basicCharge: '1000', addUnitTime: '10', addUnitCharge: '300', weekdayOperOpenHhmm: '00:00', weekdayOperColseHhmm: '23:59', prkcmprt: '120', rdnmadr: '서울 강서구 마곡동' },
      { prkplceNm: '먼 주차장', prkplceSe: '민영', latitude: '37.6', longitude: '126.9', parkingchrgeInfo: '무료' }] } } });
    if (/bikeList/.test(url)) return res(/\/1\/1000\//.test(url) ? { rentBikeStatus: { list_total_count: 2, RESULT: { CODE: 'INFO-000' }, row: [{ stationName: '102. 마곡나루역 2번출구', stationLatitude: '37.5665', stationLongitude: '126.8270', parkingBikeTotCnt: '7', rackTotCnt: '15' }, { stationName: '999. 먼 곳', stationLatitude: '37.6', stationLongitude: '127.0', parkingBikeTotCnt: '3', rackTotCnt: '10' }] } } : { CODE: 'INFO-200', MESSAGE: '해당하는 데이터가 없습니다.' });
    return res(xmlErr);
  };
  const sandbox = {
    Utilities: { formatDate: (d, tz, f) => ({ 'HH:mm:ss': '08:12:30', yyyyMMdd: '20261201', HHmm: '0812', u: '2', 'yyyy-MM-dd': '2026-12-01' })[f] ?? '08:12:30', base64EncodeWebSafe: b => Buffer.from(b).toString('base64url'), computeDigest: (a, s) => [...crypto.createHash('md5').update(s).digest()], DigestAlgorithm: { MD5: 'md5' } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    CacheService: { getScriptCache: () => ({ get: k => (/^(pk|bk):/.test(k) ? CACHE[k] ?? null : null), put: (k, v) => { CACHE[k] = v; }, getAll: ks => Object.fromEntries(ks.filter(k => CACHE[k]).map(k => [k, CACHE[k]])), putAll: o => Object.assign(CACHE, o) }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    UrlFetchApp: { fetch, fetchAll: reqs => reqs.map(r => fetch(r.url)) },
    CalendarApp: {}, Logger: { log() {} }, ScriptApp: { newTrigger: () => ({ timeBased: () => ({ everyHours: () => ({ create() {} }) }) }) }, ContentService: {}, HtmlService: {},
  };
  const names = Object.keys(sandbox);
  return new Function(...names, CODE + '\nreturn { near_, nbRoute_, nbDiag_, handle_, nbStations_, nbPark_, nbBike_, nbXfer_, nbStList_, nbPlace_, nbPath_, nbFavs_, nbLegPts_, nbTT_, nbSubLine_ };')(...names.map(k => sandbox[k]));
}

test('마곡나루 근처: 지하철 노선 띠·열차 자리·방면, 서울 버스 도착', () => {
  const s = mk(), d = s.near_({ lat: 37.5668, lon: 126.8273, r: 1000 });
  assert.equal(d.err, undefined);
  const mg = d.subway.find(x => x.name === '마곡나루'); assert.ok(mg, '마곡나루가 있어야');
  const l9 = mg.lines.find(l => l.n === '9호선'); assert.deepEqual(l9.st, ['김포공항', '공항시장', '신방화', '마곡나루', '양천향교', '가양', '증미']);
  assert.deepEqual(l9.ends, ['개화', '중앙보훈병원']);
  assert.ok(l9.tr.some(t => t.x === 0 && t.lbl === '진입'), '진입 열차는 가운데');
  assert.ok(l9.tr.some(t => t.x === -0.5 && t.goR), '전역 출발은 반 칸 앞, 오른쪽으로');
  assert.ok(l9.tr.some(t => t.exp), '급행 표시');
  assert.equal(l9.dirs[0].dir, '개화'); assert.equal(l9.dirs[0].arr[0].lbl, '진입');
  const ap = mg.lines.find(l => l.n === '공항철도'); assert.equal(ap.dirs[0].arr[0].lbl, '4분');
  assert.equal(d.src, 'seoul'); assert.equal(d.bus[0].ars, '16187'); assert.equal(d.bus[0].dir, '발산역 방면');
  const b = d.bus[0].arr[0]; assert.equal(b.no, '6642'); assert.equal(b.min, 2); assert.equal(b.left, 1); assert.equal(b.next, 13); assert.equal(b.type, '지선'); assert.ok(b.low);
  assert.ok(d.bus[0].arr[d.bus[0].arr.length - 1].off, '출발대기는 맨 아래');
  assert.equal(d.bus[1].arr[0].min, 1, '곧 도착 = 1분');
  if (process.env.NB_DUMP) fs.writeFileSync(process.env.NB_DUMP, JSON.stringify(d, null, 1));
});
test('역 이름으로 고정 (위젯 매개변수)', () => {
  const s = mk(), d = s.near_({ st: '마곡나루역' }); assert.equal(d.subway[0].name, '마곡나루');
  assert.ok(s.near_({ st: '없는역' }).err);
});
test('주차장 · 따릉이', () => {
  const s = mk({ bike: true }), d = s.near_({ lat: 37.5668, lon: 126.8273, r: 700 });
  assert.equal(d.park.list.length, 1); assert.equal(d.park.list[0].name, '마곡나루역 공영주차장'); assert.equal(d.park.list[0].bc, 1000);
  assert.equal(d.bike.list.length, 1); assert.deepEqual([d.bike.list[0].name, d.bike.list[0].bikes], ['마곡나루역 2번출구', 7]);
  assert.equal(s.near_({ lat: 37.5668, lon: 126.8273, w: 1 }).park, undefined, '위젯은 지하철·버스만');
});
test('역 갈아타는 길: 순서가 1로 돌아가면 다른 경로, 이름이 같은 역만', () => {
  const s = mk(), X = s.nbXfer_('기흥역');
  assert.equal(X.list.length, 2); assert.equal(X.list[0].steps.length, 3); assert.equal(X.list[0].from, '에버라인 → 분당선 신갈 방면'); assert.equal(X.list[1].to, '에버라인');
});
test('역 이름 목록 (검색)', () => {
  const s = mk(), L = s.nbStList_(); assert.ok(L.length > 500); const m = L.find(x => x[0] === '마곡나루' && x[1] === '수도권'); assert.ok(m && m.includes('9호선') && m.includes('공항철도'));
  assert.ok(L.some(x => x[0] === '서면' && x[1] === '부산'));
  assert.equal(s.near_({ st: '서면', reg: '부산' }).subway[0].name, '서면');
});
test('목적지 검색·길 안내: 장소, 경로, 첫 탈것 실시간', () => {
  const s = mk(), P = s.nbPlace_('서울'); assert.ok(P.list.some(x => x.kind === 'st' && x.name === '서울역')); assert.ok(P.list.some(x => x.kind === 'poi'));
  const R = s.nbPath_({ lat: 37.5668, lon: 126.8273, x: 126.9707, y: 37.5547 });
  assert.equal(R.paths.length, 2); assert.equal(R.paths[0].legs[0].kind, 'sub'); assert.equal(R.paths[1].legs[0].kind, 'bus');
  assert.equal(R.paths[0].live.list[0].lbl, '4분', '서울역 방면 공항철도'); assert.equal(R.paths[1].live.bus.no, '601');
});
test('2호선 순환: 내선·외선', () => {
  const s = mk(); const st = s.nbStations_(37.5547, 126.9707, 300).map(x => x.name); assert.ok(st.includes('서울'), '서울역 좌표');
});
test('기흥 근처: 경기 버스 (좌석·혼잡·도착 정보 없음)', () => {
  const s = mk(), d = s.near_({ lat: 37.2752, lon: 127.1159, r: 700 });
  assert.equal(d.src, 'gg'); const a = d.bus[0].arr[0];
  assert.deepEqual([a.no, a.min, a.left, a.next, a.type, a.crowd, a.seat], ['5005', 4, 2, 21, '직행', '혼잡', 12]);
  assert.ok(d.bus[0].arr[1].off); assert.equal(d.bus[0].dir, undefined);
  const g = d.subway.find(x => x.name === '기흥'); assert.equal(g.lines[0].n, '수인분당선');
  const R = s.nbRoute_({ src: 'gg', rid: '200000115', stop: '228000710', ord: 14 });
  assert.equal(R.stops[R.me], '기흥역'); assert.equal(R.buses[0].at, R.me - 2);
});
test('부산: TAGO 버스, 지하철은 시간표', () => {
  const s = mk(), d = s.near_({ lat: 35.1578, lon: 129.0598, r: 500 });
  assert.equal(d.src, 'tago'); assert.equal(d.bus[0].arr[0].min, 5); assert.equal(d.bus[0].arr[0].next, 15);
  const sm = d.subway.find(x => x.name === '서면'); assert.ok(sm && sm.lines.every(l => l.tt));
});
test('부산 지하철 시간표: 노선 이름에 부산이 없어도 역을 찾음, 못 찾으면 이유', () => {
  const s = mk(), L = s.nbTT_('부산진', '부산 1호선');
  assert.ok(!L.note); assert.equal(L.dirs.length, 2); assert.deepEqual(L.dirs.map(d => d.arr[0] && d.arr[0].term).filter(Boolean).length <= 2, true);
  assert.match(s.nbTT_('서면', '부산 1호선').note, /서면역을 찾지 못했어요/);
});
test('지하철 노선 전체: 모든 역 + 열차 자리, 나에게 오는 열차는 몇 정거장 전', () => {
  const s = mk(), R = s.nbSubLine_({ n: '공항철도', st: '마곡나루' });
  assert.equal(R.st[R.me], '마곡나루'); assert.ok(R.st.length > 10); assert.equal(R.tr.length, 3);
  const g = R.tr.find(t => R.st[t.i] === '김포공항'), h = R.tr.find(t => R.st[t.i] === '홍대입구'), x = R.tr.find(t => R.st[t.i] === '서울');
  assert.equal(g.left, 1); assert.equal(h.left, 2); assert.ok(x.exp && x.left > 2);
  assert.match(s.nbSubLine_({ n: '부산 1호선', st: '서면' }).note, /실시간/);
});
test('서울 노선 상세: 내 정류장·버스 자리', () => {
  const s = mk(), R = s.nbRoute_({ src: 'seoul', rid: 'R6642', stop: '16187', ord: 23 });
  assert.equal(R.stops[R.me], '마곡나루역'); assert.deepEqual(R.buses.map(b => R.stops[b.at]), ['마곡엠밸리', '방화동']);
});
test('활용신청 안 된 API 는 점검에 이름이 나온다', () => {
  const s = mk({ unreg: ['buspos', 'buslocationservice'] }), D = s.nbDiag_();
  const bad = D.filter(x => !x.ok).map(x => x.name);
  assert.ok(bad.includes('서울 버스 · 버스위치')); assert.ok(bad.includes('경기 버스 · 버스위치'));
  assert.ok(D.find(x => x.name === '서울 버스 · 도착정보').ok);
});
test('인증 오류 JSON(OpenAPI_ServiceResponse)도 이유를 알려 준다', () => {
  const s = mk({ unreg: ['getStationByPos', 'getBusStationAroundListv2', 'getCrdntPrxmtSttnList'], jsonErr: true }), d = s.near_({ lat: 37.5668, lon: 126.8273 });
  assert.match(d.err, /활용신청이 안 된 API/); assert.doesNotMatch(d.err, /알 수 없는/);
});
test('키가 없으면 오류 대신 안내', () => {
  const s = mk({ subOn: false, busKey: false }), d = s.near_({ lat: 37.5668, lon: 126.8273 });
  assert.ok(d.subway[0].nokey); assert.ok(Array.isArray(d.bus));
  assert.equal(s.handle_({ action: 'near', token: 'x' }).code, 'auth');
});
test('즐겨찾기: 멀리 있는 역·정류장도 모두 (기흥에 있어도 마곡나루·부산 서면·마곡 정류장)', () => {
  const s = mk(), d = s.nbFavs_({ lat: 37.2752, lon: 127.1159, items: [
    { k: 'st', n: '마곡나루' }, { k: 'st', n: '서면', reg: '부산' }, { k: 'st', n: '없는역' },
    { k: 'bs', src: 'seoul', id: '16187', ars: '16187', name: '마곡나루역', lat: 37.5664, lon: 126.8275 },
    { k: 'bs', src: 'gg', id: '228000710', name: '기흥역', lat: 37.2752, lon: 127.1159 }] });
  assert.deepEqual(d.subway.map(x => x.name), ['마곡나루', '서면']);
  assert.ok(d.subway[0].lines.length && d.subway[0].dist > 30000); assert.ok(d.subway[1].lines.every(l => l.tt));
  assert.deepEqual(d.bus.map(b => b.name), ['마곡나루역', '기흥역']);
  assert.ok(d.bus[0].arr.length && d.bus[1].arr.length); assert.equal(d.bus[1].dist, 0);
  assert.match(d.err, /없는역/);
});
test('길 안내: 바로 근처면 서울시 길 찾기를 부르지 않고 걸어서', () => {
  const s = mk(), R = s.nbPath_({ lat: 37.2752, lon: 127.1159, x: 127.1162, y: 37.2755 });
  assert.ok(R.here); assert.ok(R.dist < 100); assert.equal(R.paths.length, 0);
});
test('길 안내 지도 선: 지하철은 노선의 역을 따라, 버스는 도로 모양을 따라', () => {
  const s = mk(), R = s.nbPath_({ lat: 37.5668, lon: 126.8273, x: 126.9707, y: 37.5547 });
  const sub = R.paths[0].legs[0].pts; assert.ok(sub.length >= 4, '마곡나루→서울 공항철도 역들'); assert.deepEqual(sub[0].map(Math.round), [38, 127]);
  assert.equal(R.paths[0].dist, 13000, '서울시 거리가 맞으면 그대로');
  const bus = R.paths[1].legs[0].pts; assert.ok(bus && bus.length > 10, '601 도로 모양'); assert.ok(Math.abs(bus[0][1] - 126.8275) < 0.004);
});
test('길 안내 거리: 서울시 값이 지도 선보다 훨씬 짧으면 지도 선 길이로 (기흥 → 신논현 2.8km 사례)', () => {
  const s = mk(), R = s.nbPath_({ lat: 37.2752, lon: 127.1159, x: 126.9707, y: 37.5547 });
  assert.ok(R.paths[0].dist > 30000, String(R.paths[0].dist));
});
test('길 안내: 좌표 없이 온 지하철 구간도 역 좌표로 채움', () => {
  const s = mk(), L = { kind: 'sub', no: '9호선', from: '양천향교', to: '신논현' };
  const g = s.nbLegPts_ ? s.nbLegPts_(L) : null; assert.ok(g && g.length > 10, '9호선 양천향교→신논현 역들');
});
test('길 안내 지도 선: 경기 버스(5001(예약)용인)는 경기도 노선 모양으로', () => {
  const s = mk(), L = { kind: 'bus', no: '5001(예약)용인', rid: '234000877', fy: 37.274, fx: 127.098, ty: 37.502, tx: 127.096 };
  const g = s.nbLegPts_(L); assert.ok(g && g.length > 40, '도로 모양 점들');
});
