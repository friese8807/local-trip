/* 아이폰 위젯(widget-core.js) 테스트 — 가짜 Scriptable 로 그려서 화면에 나오는 글자만 확인한다.
 * 실제 모양은 아이폰 Scriptable 앱에서 스크립트를 눌러 미리보기로 본다. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const gas = require('./fake-gas.cjs');
const CORE = fs.readFileSync(path.join(__dirname, '..', 'widget-core.js'), 'utf8');

async function draw(family, data, now) {   // now: 한국 시각 'YYYY-MM-DDTHH:MM' — 주면 위젯 안의 지금도 그 시각
  data = JSON.parse(JSON.stringify(data));
  const out = [];
  class St { constructor(n) { this.n = n; } addText(s) { out.push(String(s)); return { rightAlignText() {} }; } addStack() { return new St(this.n + 1); } addImage() { return {}; } addDate(dt) { const o = { applyRelativeStyle() { out.push('⏱' + Math.round((dt - T) / 60000) + '분'); }, applyTimerStyle() { out.push('⏲' + Math.round((dt - T) / 60000) + '분'); }, centerAlignText() {}, rightAlignText() {} }; return o; } bottomAlignContent() {}
    addSpacer() {} layoutHorizontally() {} layoutVertically() {} centerAlignContent() {} topAlignContent() {} setPadding() {} }
  class ListWidget extends St { constructor() { super(0); draw.last = this; } async presentMedium() {} async presentSmall() {} async presentLarge() {} }
  const sb = {
    ListWidget, Color: Object.assign(function () {}, { white: () => 0 }), Font: new Proxy({}, { get: () => () => 0 }),
    LinearGradient: function () {}, Point: function () {}, Size: function () {}, Rect: function () {},
    Path: function () { this.move = this.addLine = this.addQuadCurve = this.closeSubpath = this.addRoundedRect = this.addEllipse = () => {}; },
    DrawContext: function () { this.setFillColor = this.fillRect = this.addPath = this.fillPath = this.setFont = this.setTextColor = () => {}; this.drawTextInRect = s => out.push(String(s)); this.getImage = () => ({}); },
    Device: { isUsingDarkAppearance: () => false },
    FileManager: { local: () => ({ cacheDirectory: () => '/tmp', joinPath: (a, b) => a + '/' + b, writeString() {}, fileExists: () => false }) },
    Request: function () { this.loadJSON = async () => ({ ok: true, data }); },
    config: { widgetFamily: family }, args: {}, Script: { setWidget() {}, complete() {}, name: () => '지방 출장' }, Data: { fromString: s => ({ toBase64String: () => Buffer.from(s).toString('base64') }) },
  };
  const T = now ? new Date(now + ':00+09:00').getTime() : Date.now(), RD = Date;
  sb.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(T); } static now() { return T; } };
  const mod = { exports: null };
  new Function(...Object.keys(sb), 'module', CORE)(...Object.values(sb), mod);
  await mod.exports({ srv: 'x', tok: 'y' });
  return out.join(' | ');
}

const ARR = { 기흥: [{ trainLineNm: '왕십리행 - 신갈방면', updnLine: '상행', arvlMsg2: '[2]번째 전역 (청명)', arvlMsg3: '청명', subwayId: '1075', barvlDt: '240', ordkey: '01002왕십리0', arvlCd: '3' },
  { trainLineNm: '인천행 - 상갈방면', updnLine: '하행', arvlMsg2: '전역 출발', arvlMsg3: '신갈', subwayId: '1075', btrainSttus: '급행', barvlDt: '120', ordkey: '01001인천0', arvlCd: '3' }] };

test('중간 위젯: 기차 타기 전엔 출발까지 남은 시간·구간·좌석·콘센트·방향', async () => {
  const s = await draw('medium', gas({ now: '2026-12-03T07:55' }).widget_());
  for (const w of ['27분 뒤', '08:22', '동탄', '10:52', '부산', 'KTX-산천 313', '3호차 3C 🔌', '순방향']) assert.ok(s.includes(w), `${w} 없음: ${s}`);
});

test('지하철 타기 전: 기흥 양쪽 3역 노선 띠에 양방향 열차 (탈 쪽 청명 열차가 먼저, 반대편 신갈 열차는 옅게), 글은 서울시 안내문 줄인 것', async () => {
  const d = gas({ now: '2026-12-03T07:20', arrivals: ARR }).widget_();
  assert.equal(d.focus.k, 'sub'); assert.equal(d.focus.live.length, 2);
  const m = d.focus.live.find(a => a.mine), o = d.focus.live.find(a => !a.mine);
  assert.equal(m.at, '청명'); assert.equal(m.lbl, '2전역'); assert.equal(m.x, -1.5);   // 가는 쪽(구성)이 오른쪽 → 청명 쪽은 왼쪽, 전역 출발이라 반 칸 앞
  assert.equal(o.at, '신갈'); assert.equal(o.lbl, '전역 출발'); assert.equal(o.x, 0.5); assert.equal(o.exp, true);
  assert.deepEqual(d.focus.rt, ['영통', '청명', '상갈', '기흥', '신갈', '구성', '보정']);
  const s = await draw('medium', d);
  for (const w of ['10분 뒤', '07:30 기흥 → 구성', '빠른환승 2-1', '2전역', '전역 출발', '급', '12시']) assert.ok(s.includes(w), `${w} 없음: ${s}`);
  const l = await draw('large', d);
  for (const w of ['오늘 일정', '13:00', '감리 최종보고 회의']) assert.ok(l.includes(w), `${w} 없음: ${l}`);
  assert.match(await draw('small', d), /10분 뒤.*실시간 · 청명 2전역/);   // 큰 글씨는 캘린더 출발 시각 기준, 실시간은 아래 줄
});

test('지금 할 일: 기차 안 → 도착까지, 회의 전 → 회의, 하루 끝 → 다음 기차표', async () => {
  assert.match(await draw('medium', gas({ now: '2026-12-03T09:30' }).widget_()), /1시간 22분 \| 부산 10:52 도착까지/);
  assert.match(await draw('medium', gas({ now: '2026-12-03T12:40' }).widget_()), /20분 뒤 \| 감리 최종보고 회의/);
  const s = await draw('medium', gas({ now: '2026-12-03T17:00' }).widget_());
  assert.ok(s.includes('08:00') && s.includes('KTX-산천 370'), s);
});

test('기차·버스·비행기 탈 때 오른쪽에 그 종류 표 (A안): 이름·출발 → 도착·시각·좌석', async () => {
  const fx = require('./fixtures.cjs');
  const cals = E => { const c = fx(E);
    c['업무할일'].push(E('서부산(사상) → 여수 고속버스', '2026-12-04', '09:00', '11:40', { desc: '좌석: 일반1 (13번)\n고속회사: 가나고속\n등급: 우등' }));
    c['업무할일'].push(E('✈️ 김해→김포 에어부산 BX8013 (오는 편) @ 31F', '2026-12-05', '14:00', '15:05', { desc: '출발: 김해(PUS)\n도착: 김포(GMP)' }));
    return c; };
  const k = await draw('medium', gas({ now: '2026-12-03T10:41' }).widget_());
  for (const w of ['🚄 KTX-산천 313', '동탄', '부산', '3호차 3C', '11분']) assert.ok(k.includes(w), `${w} 없음: ${k}`);
  const bd = gas({ now: '2026-12-04T10:20', cals: cals(gas.event) }).widget_();
  assert.equal(bd.focus.k, 'ride'); assert.equal(bd.focus.m, 'bus');
  const b = await draw('medium', bd);
  for (const w of ['🚌 고속버스 · 가나고속', '서부산(사상)', '여수', '우등 13번', '고속버스 · 가나고속 타는 중']) assert.ok(b.includes(w), `${w} 없음: ${b}`);
  const ad = gas({ now: '2026-12-05T13:40', cals: cals(gas.event) }).widget_();
  assert.equal(ad.focus.m, 'air');
  const a = await draw('medium', ad);
  for (const w of ['✈︎ 에어부산 BX8013', 'PUS', 'GMP', '31F', '20분 뒤', '김해공항에서']) assert.ok(a.includes(w), `${w} 없음: ${a}`);
});

test('잠금 화면 한 줄', async () => {
  const s = await draw('accessoryInline', gas({ now: '2026-12-03T07:55' }).widget_());
  assert.match(s, /🚄 동탄역 08:22 · 27분 뒤/);
});

test('출장이 없으면 그렇게 말한다', async () => {
  const s = await draw('small', { at: '09:00', today: '2027-03-01', day: '3/1(월)' });
  assert.match(s, /다가오는 출장 없음/);
});

test('새로 고침 간격: 곧 탈 게 있으면 5분(1분으로 달라고 해 아이폰 갱신 횟수를 다 쓰지 않게), 일이 없으면 다음 일 30분 전까지, 밤은 60분', async () => {
  const mins = async now => { const d = gas({ now }).widget_(); await draw('medium', d); return Math.round((draw.last.refreshAfterDate - Date.now()) / 60000); };
  assert.equal(await mins('2026-12-03T07:40'), 5);    // GTX 3분 뒤
  assert.equal(await mins('2026-12-03T02:00'), 60);   // 밤
  const m = await mins('2026-12-03T12:00'); assert.ok(m >= 5 && m <= 30, String(m));
});

test('C안: 큰 글씨는 출발·도착 시각, 아래는 아이폰이 스스로 줄이는 남은 시간 (갱신 안 돼도 맞게)', async () => {
  const at = async now => draw('medium', gas({ now }).widget_(), now);
  const a = await at('2026-12-03T08:05');
  assert.match(a, /08:22 \| 출발 \| ⏱17분 \| 뒤/);
  const b = await at('2026-12-03T09:30');
  assert.match(b, /10:52 \| 도착 \| ⏱82분 \| 남음/);
});

test('잠금 화면도 C안: 사각형은 시각 크게 + 남은 시간, 원형은 시각 + 타이머, 한 줄은 시각', async () => {
  const d = gas({ now: '2026-12-03T08:05' }).widget_();
  assert.match(await draw('accessoryRectangular', d, '2026-12-03T08:05'), /⏱17분 \| 뒤 \| 08:22 \| 출발/);
  assert.match(await draw('accessoryCircular', d, '2026-12-03T08:05'), /08:22 \| ⏲17분/);
  assert.match(await draw('accessoryInline', d, '2026-12-03T08:05'), /08:22 출발/);
});

test('출장 없는 날(B안 출장 기록): 지난 출장 도시·며칠 전·최근 6달 횟수·다음 일정', async () => {
  const d = gas({ now: '2026-12-13T10:00' }).widget_();
  assert.equal(d.trip, undefined);
  assert.deepEqual([d.idle.last.city, d.idle.last.ago, d.idle.n, d.idle.months.length, d.idle.week[0].t], ['부산', 3, 4, 6, '사업 착수 협의']);
  const m = await draw('medium', d, '2026-12-13T10:00');
  for (const w of ['다가오는 출장 없음', '지난 출장', '부산', '3일 전 · 12/10(목) 당일', '최근 6달 4번', '다음 일정 · 12/14 10:00 사업 착수 협의']) assert.ok(m.includes(w), `${w} 없음: ${m}`);
  assert.match(await draw('small', d, '2026-12-13T10:00'), /부산 \| 3일 전 · 12\/10/);
  assert.match(await draw('large', d, '2026-12-13T10:00'), /14:? ?.*12\/14 10:00 \| 사업 착수 협의/);
  assert.match(await draw('accessoryRectangular', d, '2026-12-13T10:00'), /지난 출장 부산 \| 3일 전 · 최근 6달 4번/);
});
