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
