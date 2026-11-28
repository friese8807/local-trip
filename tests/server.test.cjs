/* 서버(Code.gs) 테스트 — node --test tests/   (또는 npm test)
 * 실제로 있었던 문제를 다시 생기지 않게 막는다. 고칠 때마다 한 줄씩 더한다. */
const test = require('node:test'), assert = require('node:assert/strict');
const gas = require('./fake-gas.cjs');

test('출장 중이면 그 출장을 먼저 보여 준다 (돌아오는 기차표가 없어도 휴가&출장 기간으로)', () => {
  const d = gas({ now: '2026-11-28T03:00' }).load_();
  assert.equal(d.trip.from, '2026-11-27');
  assert.equal(d.trip.to, '2026-11-29');
  assert.equal(d.trip.dest.city, '부산');
});

test('기차표 제목 두 모양을 다 읽는다', () => {
  const s = gas();
  const a = s.parseTrain_({ title: 'KTX-산천 313 (동탄 → 부산) @ 3호차 3C', desc: '', start: new Date(), end: new Date() });
  assert.equal(a.line, 'KTX-산천 313'); assert.equal(a.from, '동탄'); assert.equal(a.to, '부산'); assert.equal(a.car, '3'); assert.equal(a.seat, '3C');
  // 괄호 없는 제목 + 좌석은 설명에서
  const b = s.parseTrain_({ title: 'KTX 018 부산 → 서울', desc: 'KTX 018, 5호차 (일반실) 10B (순방향)', start: new Date(), end: new Date() });
  assert.equal(b.line, 'KTX 018'); assert.equal(b.from, '부산'); assert.equal(b.to, '서울'); assert.equal(b.car, '5'); assert.equal(b.seat, '10B');
  assert.match(b.tags.join(' '), /순방향/);
});

test('12/3 출장: 기흥 출발, 회의 2건, 같은 날 출장자', () => {
  const d = gas({ now: '2026-12-01T21:00' }).load_();
  const t = d.trip;
  assert.equal(t.from, '2026-12-03'); assert.equal(t.to, '2026-12-05');
  assert.equal(t.origin, '기흥');
  const day = t.days['2026-12-03'];
  assert.ok(day.some(x => x.m === 'ktx' && x.line === 'KTX-산천 313' && x.seat === '3C'));
  assert.equal(day.filter(x => x.k === 'meet').length, 2);
  assert.ok((t.mates.same || []).some(m => m.n === '홍길동'));
});

test('서울역에서 타는 출장은 출발지가 마곡', () => {
  const d = gas({ now: '2026-12-09T21:00' }).load_();
  assert.equal(d.trip.from, '2026-12-10');
  assert.equal(d.trip.origin, '마곡');
});

test('회의 참석자: 설명의 참석인원 줄을 읽는다', () => {
  const s = gas();
  assert.deepEqual(s.attendees_({ desc: '장소 : 별관\n참석인원 : 서의성 이사, 홍길동 과장' }), ['서의성 이사', '홍길동 과장']);
});

test('위젯 자료: 다음 기차 한 장 (산천은 순방향)', () => {
  const w = gas({ now: '2026-12-03T07:55' }).widget_();
  assert.equal(w.train.line, 'KTX-산천 313');
  assert.equal(w.train.s, '08:22');
  assert.equal(w.train.dir, '순방향');
  assert.ok(w.after.some(x => x.k === 'meet'));
});

test('토큰이 틀리면 자료를 주지 않는다', () => {
  const r = gas().handle_({ action: 'load', token: 'wrong' });
  assert.equal(r.ok, false);
});

/* ── 지하철 구간·빠른환승 칸 ── */
const sub = (g, title, desc = '', s = '10:00', e = '11:00') => g.parseSubway_({ title, desc, start: new Date(`2026-12-03T${s}:00+09:00`), end: new Date(`2026-12-03T${e}:00+09:00`) });
const row = l => `${l.s} ${l.from}→${l.to} ${l.line} ${(l.tags || []).join(',')}`;

test('지하철 제목 여러 모양: 역 붙은 이름·쉼표, 설명의 자세한 줄(실제 도착·노선·방면·환승 도보)', () => {
  const g = gas({ now: '2026-12-03T07:00' });
  const a = sub(g, '[지하철] 기흥역(10:07, 2-1) → 구성역(10:18, 2-2, 7-2)→ 동탄역(10:25)',
    '수인분당선 기흥 10:07 → 구성 10:11 (왕십리행, 빠른환승 2-1)\nGTX-A 구성 10:18 → 동탄 10:25 (동탄행, 빠른하차 2-2, 7-2)\n환승 도보 5분, 18분 소요');
  assert.deepEqual(a.map(row), ['10:07 기흥→구성 수인분당선 빠른환승 2-1', '10:18 구성→동탄 GTX-A 빠른하차 2-2, 7-2']);
  assert.equal(a[0].e, '10:11'); assert.equal(a[1].walk, 5); assert.equal(a[1].m, 'gtx');
  const b = sub(g, '지하철 이동 (동탄 -> 기흥)', '', '23:12', '23:39');
  assert.deepEqual(b.map(x => `${x.s}-${x.e} ${x.from}→${x.to}`), ['23:12-23:39 동탄→기흥']);
});

test('중간 역 시각이 없으면 내 칸 정보의 걸리는 시간·환승 도보로 채움 (양천향교 → 마곡나루 → 서울역)', () => {
  const g = gas({ now: '2026-12-03T07:00' });
  const a = sub(g, '[지하철] 양천향교(9:08 6-2) → 마곡나루(5-1) → 서울역(9:35)', '', '09:08', '09:35');
  assert.deepEqual(a.map(row), ['09:08 양천향교→마곡나루 9호선 빠른환승 6-2', '09:16 마곡나루→서울 공항철도 빠른하차 5-1']);
  assert.equal(a[0].e, '09:10');
});

test('공식 빠른환승 자료: 가는 방향에 맞는 칸, 부산은 부산 역으로', () => {
  const g = gas({ now: '2026-12-03T07:00' });
  assert.equal(sub(g, '[지하철] 고속터미널(10:00) → 교대(10:03) → 강남(10:06)')[0].tags[0], '빠른환승 2-1');
  assert.equal(sub(g, '[지하철] 강남(10:00) → 교대(10:03) → 고속터미널(10:06)')[0].tags[0], '빠른환승 1-1');
  const p = sub(g, '[지하철] 남포(10:00) → 서면(10:10) → 전포(10:13)');
  assert.deepEqual(p.map(x => x.line), ['부산 1호선', '부산 2호선']); assert.equal(p[0].tags[0], '빠른환승 6-1');
  assert.deepEqual(sub(g, '[지하철] 서울역(10:00) → 공덕(10:05) → 마포(10:08)')[0].tags, []);   // 자료에 없는 방향은 비워 둠
});

test('캘린더에 새로 적은 칸이 내 칸 정보를 덮어씀 (load 의 fast)', () => {
  const E = gas.event, cals = require('./fixtures.cjs')(E);
  cals['업무할일'].push(E('[지하철] 양천향교(8:00 4-3) → 마곡나루(8:05 6-1) → 서울역(8:25)', '2026-11-20', '08:00', '08:25'));
  const d = gas({ now: '2026-12-03T07:00', cals }).load_();
  assert.equal(d.fast['양천향교>마곡나루'].tag, '빠른환승 4-3');
  assert.equal(d.fast['마곡나루>서울'].tag, '빠른하차 6-1');
  assert.equal(d.fast['구성>동탄'].tag, '빠른하차 2-2, 7-2');   // 기본값은 그대로
});
