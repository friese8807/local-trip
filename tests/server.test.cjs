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

test('12/3 출장: 기흥 출발, 내 회의만(내가 없는 본부 일정은 빼고), 같은 날 출장자', () => {
  const d = gas({ now: '2026-12-01T21:00' }).load_();
  const t = d.trip;
  assert.equal(t.from, '2026-12-03'); assert.equal(t.to, '2026-12-05');
  assert.equal(t.origin, '기흥');
  const day = t.days['2026-12-03'];
  assert.ok(day.some(x => x.m === 'ktx' && x.line === 'KTX-산천 313' && x.seat === '3C'));
  assert.equal(day.filter(x => x.k === 'meet').length, 1);   // 공통 캘린더 '최종보고회 @ 국립해양조사원(부산)'은 참석자에 내가 없어 뺌 (서이사님: 내가 없는 일정은 넣지 마)
  assert.ok(!day.some(x => /최종보고회/.test(x.title || '')));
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
  assert.equal(a[0].e, '10:11'); assert.equal(a[1].walk, 10);   // 구성은 캘린더에 5분이라 적혀 있어도 10분(서이사님 12/9, XFER_) assert.equal(a[1].m, 'gtx');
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

test('같은 곳 사람들: 휴가&출장 줄의 기간으로(일정은 하루짜리여도), 기관 이름도 지역으로, 휴가자 빼고, 내 동행·회의 참석자까지', () => {
  const E = gas.event, cals = require('./fixtures.cjs')(E);
  cals['해양사업본부(휴가&출장)'].push(E('[출장] 가나다, 서의성, 라마바', '2026-12-03', '00:00', '00:00', { all: 1, endD: '2026-12-04', desc:
    '해양사업본부/(차장) 가나다 : 해양수산부(별관)(12/3~12/3)_[해빅SI] 교육_캘린더 일정\n' +
    '해양SI 1팀/(이사) 서의성 : 해양수산부(부산)(12/3~12/5)_[해빅SI] 감리 최종보고 (동행: 사아자, 라마바 부장)\n' +
    'SD1그룹/(부장) 라마바 : 해양수산부(별관)(12/3~12/5)_[해빅SI] 감리 최종보고 (서의성 이사 신청서 동행)\n' +
    '해양조사팀/(과장) 차카타 : 세종청사(12/3~12/4)_다른 일\n' +
    '해양조사팀/(부장) 파하가 : 연차' }));
  cals['해양사업본부(SI팀)'].push(E('[해빅SI] 배포', '2026-12-03', '00:00', '00:00', { all: 1, endD: '2026-12-06', desc: '참석자: 서의성, 프리랜서(가가가, 나나나)' }));
  const L = gas({ now: '2026-12-04T09:00', cals }).load_().trip.mates.same, by = n => L.find(m => m.n === n);
  assert.ok(by('라마바').with && by('라마바').to === '2026-12-05', '신청서 동행 + 기간');
  assert.ok(by('사아자').with, '내 줄의 (동행: …) 에만 있는 사람');
  assert.equal(by('가나다').to, '2026-12-03');
  assert.ok(!by('차카타'), '다른 지역은 빼기'); assert.ok(!by('파하가'), '휴가자는 빼기');
  assert.ok(by('가가가') && by('나나나'), '괄호 안 참석자도');
});

test('설명의 "※ 대안" 줄은 탈 구간이 아니라 꼬리표, "환승 도보 N분" 은 앞 갈아타기 걷는 시간', () => {
  const g = gas({ now: '2026-12-03T07:00' });
  const a = sub(g, '[지하철] 기흥(7:30경 2-1) → 구성(7:43 2-2, 7-2) → 동탄(7:50)',
    '수인분당선 기흥 07:30경 → 구성 07:34경 (왕십리·청량리행, 빠른환승 2-1)\nGTX-A 구성 07:43 → 동탄 07:50 (동탄행, 빠른하차 2-2, 7-2)\n환승 도보 5분, 3,450원\n' +
    '→ 08:22 KTX-산천 313 동탄 → 부산 3호차 3C (여유 32분)\n※ 기흥 출발 정확한 분은 미확인 — 구성 07:43 GTX에 맞추려면 기흥 07:33 이전 열차 탑승\n※ 대안: GTX 구성 08:00 → 동탄 08:07 (여유 15분)', '07:30', '07:50');
  assert.deepEqual(a.map(x => `${x.s}-${x.e} ${x.from}→${x.to}`), ['07:30-07:34 기흥→구성', '07:43-07:50 구성→동탄']);
  assert.equal(a[1].walk, 10);   // 구성 갈아타기는 10분(XFER_)
  assert.deepEqual(a[1].tags, ['빠른하차 2-2, 7-2', '대안 08:00']);
});

test('출장지에서 열린 팀 일정의 "인원 : …" 도 같은 곳 사람 (내 일정이 아니어도, 출장 신청이 아직 없어도)', () => {
  const E = gas.event, cals = require('./fixtures.cjs')(E);
  cals['해양사업본부(SI팀)'].push(E('[이안류] 준공검수', '2026-12-03', '00:00', '00:00', { all: 1, endD: '2026-12-04', desc: '장소: 국립해양조사원 예보과\n인원: 가나다 부장' }));
  cals['해양사업본부(SI팀)'].push(E('[다른곳] 점검', '2026-12-04', '10:00', '11:00', { desc: '장소: 세종청사\n인원: 라마바 과장' }));
  cals['해양사업본부(휴가&출장)'].push(E('[휴가] 가나다', '2026-10-02', '00:00', '00:00', { all: 1, desc: '해양SI 2팀/(부장) 가나다 : 연차' }));   // 우리 직원 명단에 들어가게
  const L = gas({ now: '2026-12-03T09:00', cals }).load_().trip.mates.same;
  const p = L.find(m => m.n === '가나다');
  assert.ok(p && p.src === '일정' && p.from === '2026-12-03', JSON.stringify(L));
  assert.ok(!L.find(m => m.n === '라마바'), '다른 지역 일정 사람은 빼기');
});

test('같은 곳 사람: 회의 참석자 중 우리 직원(휴가&출장 캘린더에 나온 적 있는 사람)이 아니면 뺌 (12/3 메타지아·이에스)', () => {
  const E = gas.event, cals = require('./fixtures.cjs')(E);
  cals['업무할일'].push(E('[해빅SI] 감리 결과 보고 @ 해양수산부', '2026-12-03', '13:30', '14:30', { desc: '참석자: 홍길동 과장, 외부회사(가외인, 나외인), 다외인' }));
  const L = gas({ now: '2026-12-03T09:00', cals }).load_().trip.mates.same.map(m => m.n);
  assert.ok(L.includes('홍길동'), JSON.stringify(L));
  ['외부회사', '가외인', '나외인', '다외인'].forEach(n => assert.ok(!L.includes(n), n + ' 는 빼야 함'));
});

test('출장 신청은 하루여도 출장지 종일 일정(여러 날)의 참석자면 그 기간까지', () => {
  const E = gas.event, cals = require('./fixtures.cjs')(E);
  cals['해양사업본부(휴가&출장)'].push(E('[출장] 가나다', '2026-12-03', '00:00', '00:00', { all: 1, endD: '2026-12-04', desc: '해양사업본부/(대리) 가나다 : 해양수산부(별관)(12/3~12/3)_교육' }));
  cals['해양사업본부(SI팀)'].push(E('[해빅SI] 배포', '2026-12-03', '00:00', '00:00', { all: 1, endD: '2026-12-06', desc: '참석자: 서의성, 가나다' }));
  const p = gas({ now: '2026-12-03T09:00', cals }).load_().trip.mates.same.find(m => m.n === '가나다');
  assert.equal(p.from, '2026-12-03'); assert.equal(p.to, '2026-12-05'); assert.equal(p.src, '출장');
});

test('본부 캘린더 일정: 내가 참석(제목·설명에 내 이름·초대)일 때만 — 내가 만들었어도 참석이 아니면 뺌', () => {
  const E = gas.event, cals = require('./fixtures.cjs')(E);
  cals['해양사업본부(공통)'].push(E('26년 사업 준공계 제출', '2026-12-10', '15:30', '16:30', { loc: '국립해양조사원(부산)', desc: '인원: 가나다 과장' }));
  cals['해양사업본부(휴가&출장)'].push(E('[휴가] 가나다', '2026-10-02', '00:00', '00:00', { all: 1, desc: '해양SI 2팀/(과장) 가나다 : 연차' }));   // 우리 직원
  cals['해양사업본부(SI팀)'].push(E('[무인도서] 최종보고회', '2026-12-10', '14:00', '16:00', { loc: '해양수산부 본관, 부산광역시 동구', creator: 'me@example.com' }));   // 내가 만들었지만 참석자 없음
  cals['해양사업본부(SI팀)'].push(E('[해빅SI] 감리 착수회의', '2026-12-10', '10:00', '11:00', { desc: '참석: 서의성' }));
  const t = gas({ now: '2026-12-01T09:00', cals }).load_().trips.find(x => x.from === '2026-12-10');
  const titles = t.days['2026-12-10'].filter(x => x.k === 'meet').map(x => x.title);
  assert.deepEqual(titles, ['[해빅SI] 감리 착수회의']);
  assert.ok(t.mates.same.some(m => m.n === '가나다'), '그 일정의 사람은 같은 곳 사람들로');
});

test('"※ 대안" 이 여럿이면 모두 꼬리표로, 칸 정보로 배우지 않음 (꼬리표가 두 번 붙던 것)', () => {
  const E = gas.event, cals = require('./fixtures.cjs')(E);
  cals['업무할일'].push(E('[지하철] 기흥(10:05) → 수원(10:26)', '2026-12-03', '06:05', '06:26', { desc: '수인분당선 기흥 06:05 → 수원 06:26 (인천행)\n※ 대안: 기흥 05:49 → 수원 06:10 (인천행) / 기흥 06:17 → 수원 06:38 (인천행)' }));
  const d = gas({ now: '2026-12-01T09:00', cals }).load_();
  const l = d.trips.find(x => x.from === '2026-12-03').days['2026-12-03'].find(x => x.from === '기흥' && x.to === '수원');
  assert.deepEqual(l.tags, ['대안 05:49', '대안 06:17']);
  assert.ok(!d.fast['기흥>수원'].tag);
});

test('사람이 적은 여러 기차표 제목 모양 (->, 하이픈, [기차], 괄호 뒤 좌석, 호차 뒤 괄호)', () => {
  const s = gas(), p = t => s.parseTrain_({ title: t, desc: '', loc: '', start: new Date(), end: new Date() });
  const cases = [['KTX-산천 360 (부산 -> 동탄)', '부산', '동탄', ''], ['KTX 025 서울 - 부산', '서울', '부산', ''], ['KTX 027 서울-부산', '서울', '부산', ''],
    ['[기차] 광명 → 부산 (KTX 021, 14호차 11C)', '광명', '부산', '14-11C'], ['KTX 4021 (동탄 → 부산) 10호차 4C', '동탄', '부산', '10-4C'], ['KTX (부산 → 동탄) @ 11호차 (일반실) 3C', '부산', '동탄', '11-3C']];
  for (const [t, f, to, seat] of cases) { const r = p(t); assert.ok(r, t); assert.equal(r.from, f, t); assert.equal(r.to, to, t); if (seat) assert.equal(r.car + '-' + r.seat, seat, t); }
});

test('당일치기: 돌아오는 기차가 있으면 그날로 끝, [출장] 종일 일정의 남은 날은 따로 출장 (10/29 사례)', () => {
  const E = gas.event, cals = { 업무할일: [
    E('[출장] 부산', '2026-10-29', '00:00', '00:00', { all: 1, endD: '2026-10-31' }),
    E('지하철 이동 (기흥 → 동탄)', '2026-10-29', '07:12', '07:30'),
    E('KTX-산천 309 (동탄 → 부산) @ 4호차 12A', '2026-10-29', '07:44', '09:57'),
    E('KTX-산천 360 (부산 -> 동탄)', '2026-10-29', '20:49', '23:01'),
    E('지하철 이동 (동탄 -> 기흥)', '2026-10-29', '23:12', '23:39'),
    E('[해빅SI] 월간공정보고 @ 해양수산부(부산)', '2026-10-30', '10:00', '11:30'),
    E('KTX 027 서울-부산', '2026-11-04', '10:28', '13:14'), E('KTX 080 부산 → 서울', '2026-11-04', '21:41', '23:59')] };
  const T = gas({ now: '2026-10-28T09:00', cals }).load_().trips;
  const a = T.find(t => t.from === '2026-10-29'), b = T.find(t => t.from === '2026-10-30'), c = T.find(t => t.from === '2026-11-04');
  assert.equal(a.to, '2026-10-29'); assert.equal(a.days['2026-10-29'].filter(x => x.m === 'ktx').length, 2);
  assert.ok(b && b.to === '2026-10-30'); assert.ok(c && c.to === '2026-11-04');
});

test('위젯 자료: 출장 찾기를 캐시해도(5분) 결과가 같다 — 위젯이 시간 안에 끝나게', () => {
  const g = gas({ now: '2026-12-03T07:55', cacheOn: true });
  const a = g.widget_(true), b = g.widget_();   // 두 번째는 캐시된 출장으로
  assert.deepEqual(b.list, a.list); assert.deepEqual(b.focus, a.focus); assert.deepEqual(b.train, a.train);
});

test('지하철 시간표(TAGO): 어림 시각(경)은 앞 기차 도착 뒤 탈 수 있는 열차로 맞추고, 앞뒤 열차를 붙인다 (11/29 동탄 GTX-A)', () => {
  const E = gas.event, cals = { 업무할일: [
    E('[출장] 부산', '2026-11-27', '00:00', '00:00', { all: 1, endD: '2026-11-30' }),
    E('KTX-산천 123 (수원 → 부산) @ 14호차 12C', '2026-11-27', '10:47', '13:30'),
    E('KTX-산천 328 (부산 → 동탄) @ 6호차 1D', '2026-11-29', '12:39', '14:50'),
    E('[지하철] 동탄(15:00경) → 구성(15:07)', '2026-11-29', '15:00', '15:07')] };
  const tt = { 동탄: { id: 'G1', route: 'GTX-A', U: [['145000', '수서'], ['151000', '수서'], ['153000', '운정중앙'], ['155000', '수서']], D: [['150500', '동탄']] } };
  const t = gas({ now: '2026-11-29T14:00', cals, tt }).load_().trip;
  const g = t.days['2026-11-29'].find(x => x.from === '동탄' && x.to === '구성');
  assert.equal(g.s, '15:10');   // 14:50 도착 + 7분 걷기 뒤 첫 열차 (15:00경 → 15:10)
  assert.deepEqual(g.tt.map(x => x.t), ['14:50', '15:10', '15:30', '15:50']);
  assert.ok(!g.ttOff);
});

test('추천 동선 시간표(sugTT): 기차만 있는 출장 — 첫날 기흥→구성·구성→동탄, 마지막 날 동탄→구성·구성→기흥 열차 시각', () => {
  const E = gas.event, cals = { 업무할일: [
    E('KTX-산천 313 (동탄 → 부산) @ 3호차 3C', '2026-12-03', '08:22', '10:52'),
    E('KTX-산천 370 (부산 → 동탄) @ 5호차 8C', '2026-12-05', '08:00', '10:22')] };
  const tt = {
    기흥: { id: 'K1', route: '수인분당선', U: [['072600', '왕십리'], ['073400', '청량리']], D: [['073000', '인천']] },
    구성: { id: 'K2', route: '수인분당선', U: [['104700', '청량리']], D: [['104300', '인천'], ['105100', '고색']] },
    동탄: { id: 'G1', route: 'GTX-A', U: [['103300', '수서'], ['105300', '수서']], D: [] } };
  const d = gas({ now: '2026-12-03T06:00', cals, tt }).load_().sugTT;
  assert.deepEqual(d['2026-12-03']['기흥>구성'], ['07:26', '07:34']);   // 인천행은 반대쪽
  assert.deepEqual(d['2026-12-05']['동탄>구성'], ['10:33', '10:53']);
  assert.deepEqual(d['2026-12-05']['구성>기흥'], ['10:43', '10:51']);
  assert.ok(!d['2026-12-04']);
});

test('실시간 도착(시발역 동탄): 동탄행(여기서 끝나는 열차)·이미 떠난 열차는 빼고 탈 열차만', () => {
  const arrivals = { 동탄: [
    { trainLineNm: '수서행 - 구성방면', updnLine: '상행', arvlMsg2: '동탄 출발', arvlMsg3: '동탄', arvlCd: '2', ordkey: '00000수서0', subwayId: '1032' },
    { trainLineNm: '동탄행 - 동탄방면', updnLine: '하행', arvlMsg2: '동탄 출발', arvlMsg3: '동탄', arvlCd: '2', ordkey: '00000동탄0', subwayId: '1032' },
    { trainLineNm: '동탄행 - 동탄방면', updnLine: '하행', arvlMsg2: '전역 출발', arvlMsg3: '구성', arvlCd: '3', ordkey: '01001동탄0', subwayId: '1032' },
    { trainLineNm: '수서행 - 구성방면', updnLine: '상행', arvlMsg2: '동탄 도착', arvlMsg3: '동탄', arvlCd: '1', ordkey: '00000수서0', subwayId: '1032' }] };
  const d = gas({ now: '2026-11-29T15:15', arrivals }).handle_({ action: 'arrival', token: 'tok', station: '동탄', toward: '구성' });
  const L = (d.data || d).list;
  assert.equal(L.length, 1); assert.equal(L[0].msg, '동탄 도착');
});

test('역 상세(station): 지나는 노선, 실시간 도착, 시간표 다음 열차 양방향', () => {
  const tt = { 구성: { id: 'S1', route: '수인분당선', U: [['153400', '왕십리'], ['154100', '청량리']], D: [['153100', '고색'], ['153800', '인천']] } };
  const arrivals = { 구성: [{ trainLineNm: '고색행 - 신갈방면', updnLine: '하행', arvlMsg2: '[4]번째 전역 (미금)', arvlMsg3: '미금', ordkey: '01004고색0', arvlCd: '99', subwayId: '1075' }] };
  const r = gas({ now: '2026-11-29T15:29', tt, arrivals }).handle_({ action: 'station', token: 'tok', station: '구성', line: '수인분당선' });
  const d = r.data || r;
  assert.deepEqual(d.lines, ['수인분당선', 'GTX-A']);
  assert.equal(d.arr.length, 1);
  assert.deepEqual(d.tt[0].map(t => t[0]), ['15:34', '15:41']); assert.deepEqual(d.tt[1].map(t => t[0]), ['15:31', '15:38']);
});

test('업무 캘린더 일정만: 차량운행 같은 개인 캘린더의 종일 일정은 내가 만들었어도 출장에 넣지 않음', () => {
  const E = gas.event, cals = { 업무할일: [E('KTX 123 수원 → 부산', '2026-06-18', '08:46', '11:33'), E('KTX 126 부산 → 수원', '2026-06-18', '17:50', '20:34')],
    차량운행: [E('[운행] 올포랜드 (130)', '2026-06-18', '00:00', '00:00', { all: 1, endD: '2026-06-19', creator: 'me@example.com' })] };
  const t = gas({ now: '2026-06-18T07:00', cals }).load_().trip;
  assert.ok(!(t.allday['2026-06-18'] || []).length);
});

test('[해빅SI] 일정은 참석자에 내가 없어도 넣음 (MY_TAGS)', () => {
  const E = gas.event, cals = require('./fixtures.cjs')(E);
  cals['해양사업본부(SI팀)'].push(E('[해빅SI] 최종보고회', '2026-12-10', '14:00', '16:00', { loc: '해양수산부 본관' }));
  cals['해양사업본부(SI팀)'].push(E('[K-OCEAN] 업무회의 @ 국립해양조사원(부산)', '2026-12-10', '10:00', '11:00', { desc: '출장자 : 가나다' }));
  const t = gas({ now: '2026-12-01T09:00', cals }).load_().trips.find(x => x.from === '2026-12-10');
  assert.deepEqual(t.days['2026-12-10'].filter(x => x.k === 'meet').map(x => x.title), ['[해빅SI] 최종보고회']);
});

test('여러 도시 출장(부산 → 여수): 날짜별 도시·버스표 읽기 (10/15~17 사례)', () => {
  const E = gas.event, cals = { 업무할일: [
    E('[출장] 부산', '2026-10-15', '00:00', '00:00', { all: 1, endD: '2026-10-16' }),
    E('KTX 123 (수원 → 부산) @ 8호차 3B', '2026-10-15', '10:47', '13:35'),
    E('[출장] 여수', '2026-10-16', '00:00', '00:00', { all: 1, endD: '2026-10-18' }),
    E('서부산(사상) → 여수 고속버스', '2026-10-16', '07:30', '10:20', { desc: '고속회사: 금호고속, 등급: 프리미엄, 좌석: 일반1 (13번)' }),
    E('KTX산천 664 (여수EXPO → 수서) @ 15호차 6A', '2026-10-17', '09:44', '12:35')], 서의성: [E('[사업] 사업회의', '2026-10-16', '14:00', '16:00')] };
  const t = gas({ now: '2026-10-16T08:00', cals }).load_().trip;
  assert.deepEqual(t.cities, ['부산', '여수']);
  assert.equal(t.dayCity['2026-10-16'], '여수'); assert.equal(t.to, '2026-10-17');
  const bus = t.days['2026-10-16'].find(x => x.m === 'bus');
  assert.equal(bus.from, '서부산'); assert.equal(bus.to, '여수'); assert.deepEqual(bus.tags, ['13번 좌석']);
  assert.equal(bus.ft, '서부산(사상)'); assert.equal(bus.co, '금호고속'); assert.equal(bus.grade, '프리미엄'); assert.equal(bus.seat, '13');
  assert.equal(t.days['2026-10-16'].find(x => x.k === 'meet').place, '여수');
});

test('비행기 출장(김포 → 제주 당일): 비행기표를 읽어 출장을 만들고 회의를 넣음 (9/9 제주 사례)', () => {
  const E = gas.event, cals = { 업무할일: [
    E('[출장] 제주', '2026-09-09', '00:00', '00:00', { all: 1, endD: '2026-09-10' }),
    E('✈️ 김포→제주 에어부산 BX8013 (가는 편) @ 51F', '2026-09-09', '07:10', '08:30', { loc: '김포국제공항 (GMP)', desc: '출발: 김포(GMP) 9/9(수) 07:10\n도착: 제주(CJU) 9/9(수) 08:30\n좌석: 1석 (할인석)\n예약번호: ABC123' }),
    E('✈️ 제주→김포 티웨이항공 TW732 (오는 편) @ 22A', '2026-09-09', '19:55', '21:10')],
    서의성: [E('[사업] 업무분장회의 @ 가나소프트(제주)', '2026-09-09', '13:30', '15:00')] };
  const t = gas({ now: '2026-09-09T06:00', cals }).load_().trip;
  assert.equal(t.dest.city, '제주'); assert.equal(t.from, '2026-09-09'); assert.equal(t.to, '2026-09-09');
  const f = t.days['2026-09-09'].filter(x => x.m === 'air');
  assert.equal(f.length, 2); assert.equal(f[0].from, '김포'); assert.equal(f[0].to, '제주'); assert.equal(f[0].line, '에어부산 BX8013'); assert.equal(f[0].seat, '51F');
  assert.equal(f[0].fc, 'GMP'); assert.equal(f[0].tc, 'CJU'); assert.equal(f[0].rsv, 'ABC123'); assert.equal(f[0].cls, '할인석');
  assert.ok(t.days['2026-09-09'].some(x => x.k === 'meet'));
});

test('서울 출장(KOEM @ 송파·가산): 서울 기관·지역 이름도 출장으로 (7/14 사례)', () => {
  const E = gas.event, cals = { 업무할일: [
    E('[출장] KOEM @ 송파', '2026-07-14', '00:00', '00:00', { all: 1, endD: '2026-07-15' }),
    E('[출장] 한국어촌어항공단 @ 가산', '2026-07-24', '00:00', '00:00', { all: 1, endD: '2026-07-25' })] };
  const h = gas({ now: '2026-07-30T09:00', cals }).load_().history;
  const k = h.find(t => t.from === '2026-07-14'), g = h.find(t => t.from === '2026-07-24');
  assert.equal(k.cities[0], '서울'); assert.equal(k.place, '송파'); assert.equal(g.cities[0], '서울');
});

test('회의 출장: [출장] 표시 없어도 내가 참석하는 \'@ 다른 곳\' 회의 날은 출장, 사무실·온라인·식사·불참은 빼기 (7/3 KOEM 사례)', () => {
  const E = gas.event, cals = { 업무할일: [], '해양사업본부(SI팀)': [
    E('[해빅SI] 해양환경공단 인터뷰 @ KOEM(송파)', '2026-07-03', '13:30', '16:00', { desc: '참석자 : 서의성, 김가나' }),
    E('[해빅SI] 요구사항정의 상세 @ KOEM(송파)', '2026-07-21', '14:00', '17:00', { desc: '참석자 : 김가나, 이다라' }),
    E('[해빅SI] KOEM 회의 @ 마곡사옥(705호)', '2026-07-22', '15:30', '18:00', { desc: '참석자: 서의성, 김가나' }),
    E('[사업] 제안리뷰 @ 가나소프트(안양)', '2026-07-23', '14:00', '18:00', { desc: '참석자: 서의성' }),
    E('[저녁] 서의성, 김가나 @ 치킨집', '2026-07-24', '18:00', '20:00'),
    E('[사업] 착수회의 @ 올포랜드 7층', '2026-07-27', '10:00', '11:00', { desc: '참석자: 서의성' }),
    E('[사업] 화상회의 @ 다라연구원', '2026-07-29', '10:00', '11:00', { desc: '참석자: 서의성' })] };
  const h = gas({ now: '2026-07-30T09:00', cals }).load_().history;
  const k = h.find(t => t.from === '2026-07-03');
  assert.ok(k); assert.equal(k.cities[0], '서울');
  assert.ok(!h.some(t => ['2026-07-21', '2026-07-22', '2026-07-24', '2026-07-27', '2026-07-29'].includes(t.from)));
  const a = h.find(t => t.from === '2026-07-23'); assert.ok(a); assert.equal(a.cities[0], '안양');
});

test('출장 자료 보관: 두 번째 load 는 보관한 것을 그대로(압축·조각), fresh 면 새로, 캘린더에 넣으면 지움', () => {
  const g = gas({ now: '2026-12-03T07:40', cacheOn: true });
  const a = g.loadC_(false);
  const b = g.ldGet_();
  assert.ok(b, '보관됨');
  assert.deepStrictEqual(b, JSON.parse(JSON.stringify(a)));
  assert.deepStrictEqual(g.loadC_(false), b);
  assert.ok(g.loadC_(true).trip);
  g.ldDrop_(); assert.strictEqual(g.ldGet_(), null);
  const r = g.handle_({ action: 'load', token: 'tok' }); assert.ok(r.ok && r.data.trip);
});

test('갈아타기 시간: 구성 10분, 동탄 GTX-A → KTX 3분 (서이사님 12/9 — 8:46 기흥 출발도 9:23 동탄 기차에 됨)', () => {
  const g = gas({ now: '2026-12-03T06:00' });
  const a = sub(g, '[지하철] 기흥(8:46경) → 구성 → 동탄', '', '08:46', '09:05');
  assert.equal(a[1].from, '구성'); assert.equal(a[1].walk, 10);
  assert.equal(a[1].s, '09:00');   // 기흥 8:46 → 구성 8:50 + 갈아타기 10분
});

test('출장 자료 보관: 오래된 자료는 트리거가 살아 있으면 먼저 주고(stale) 새 계산을 맡긴다, 트리거가 나이로 미리 계산', () => {
  const g = gas({ now: '2026-12-03T07:40', cacheOn: true });
  g.trainAlerts();                                   // 트리거: 보관한 게 없으니 계산해 둠
  const a = g.ldGet_(); assert.ok(a && a.trip, '트리거가 미리 계산');
  assert.ok(!g.loadC_(false).stale, '방금 계산한 건 그대로');
  g.tick(30);                                        // 30분 뒤(트리거는 살아 있음 — ld:beat)
  const b = g.loadC_(false); assert.equal(b.stale, true, '우선 보관한 걸 줌');
  g.trainAlerts();                                   // 앱이 부탁(ld:want) → 다음 트리거가 새로 계산
  assert.ok(!g.loadC_(false).stale);
  assert.ok(g.ldGet_(60e3), '방금 계산한 것');
  g.tick(5); g.trainAlerts(); assert.strictEqual(g.ldGet_(60e3), null, '5분 뒤에는 다시 계산하지 않음');
  g.tick(10); g.trainAlerts(); assert.ok(g.ldGet_(60e3), '15분쯤 지나면 다시 계산');
});
test('출장 자료 보관: 트리거가 멈췄으면(ld:beat 없음) 오래된 자료를 주지 않고 바로 새로 계산', () => {
  const g = gas({ now: '2026-12-03T07:40', cacheOn: true });
  g.loadC_(false); g.tick(30);
  const d = g.loadC_(false); assert.ok(!d.stale); assert.ok(g.ldGet_(60e3));
});

test('해외 여행(인천 → 후쿠오카 비행기): 숙소는 묵는 날 종일, 업무할일의 다른 시간·종일 일정도 그날에', () => {
  const E = gas.event, cals = { '업무할일': [
    E('✈️ 인천 → 후쿠오카 KE0787', '2026-12-16', '07:45', '09:15', { desc: '예약번호 5NGV8H / 티켓번호 1\n대한항공 KE0787 · 일반석(Q)\n인천(ICN) 제2터미널 07:45 출발 → 후쿠오카(FUK) 제1터미널 09:15 도착' }),
    E('🏨 후쿠오카 숙소 - 가짜 호텔', '2026-12-16', '16:00', '10:00', { endD: '2026-12-19' }),
    E('🗺️ 후쿠오카 12/17 (동선)', '2026-12-17', '00:00', '00:00', { all: 1, endD: '2026-12-18' }),
    E('💜 클리닉 상담', '2026-12-18', '15:00', '17:00'),
    E('✈️ 후쿠오카 → 인천 KE0792', '2026-12-19', '13:45', '15:10', { desc: '후쿠오카(FUK) 제1터미널 13:45 출발 → 인천(ICN) 제2터미널 15:10 도착' })] };
  const t = gas({ now: '2026-12-13T10:00', cals }).load_().trip;
  assert.equal(t.from, '2026-12-16'); assert.equal(t.to, '2026-12-19'); assert.deepEqual(t.cities, ['후쿠오카']);
  const f = t.days['2026-12-16'][0]; assert.equal(f.m, 'air'); assert.equal(f.fc, 'ICN'); assert.equal(f.tc, 'FUK'); assert.equal(f.rsv, '5NGV8H'); assert.equal(f.air, '대한항공');
  assert.equal(t.days['2026-12-18'][0].title, '💜 클리닉 상담');
  const hotel = d => (t.allday[d] || []).some(a => /숙소/.test(a.title));
  assert.ok(hotel('2026-12-16') && hotel('2026-12-18') && !hotel('2026-12-19'));
  assert.ok(t.allday['2026-12-17'].some(a => /동선/.test(a.title)));
});
