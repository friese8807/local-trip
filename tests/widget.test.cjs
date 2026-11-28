/* 아이폰 위젯(widget-core.js) 테스트 — 가짜 Scriptable 로 그려서 화면에 나오는 글자만 확인한다.
 * 실제 모양은 아이폰 Scriptable 앱에서 스크립트를 눌러 미리보기로 본다. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const gas = require('./fake-gas.cjs');
const CORE = fs.readFileSync(path.join(__dirname, '..', 'widget-core.js'), 'utf8');

async function draw(family, data) {
  const out = [];
  class St { constructor(n) { this.n = n; } addText(s) { out.push(String(s)); return { rightAlignText() {} }; } addStack() { return new St(this.n + 1); }
    addSpacer() {} layoutHorizontally() {} layoutVertically() {} centerAlignContent() {} setPadding() {} }
  class ListWidget extends St { constructor() { super(0); } async presentMedium() {} async presentSmall() {} async presentLarge() {} }
  const sb = {
    ListWidget, Color: Object.assign(function () {}, { white: () => 0 }), Font: new Proxy({}, { get: () => () => 0 }),
    LinearGradient: function () {}, Point: function () {},
    FileManager: { local: () => ({ cacheDirectory: () => '/tmp', joinPath: (a, b) => a + '/' + b, writeString() {}, fileExists: () => false }) },
    Request: function () { this.loadJSON = async () => ({ ok: true, data }); },
    config: { widgetFamily: family }, args: {}, Script: { setWidget() {}, complete() {} },
  };
  const mod = { exports: null };
  new Function(...Object.keys(sb), 'module', CORE)(...Object.values(sb), mod);
  await mod.exports({ srv: 'x', tok: 'y' });
  return out.join(' | ');
}

test('중간 위젯: 다음 기차 시각·구간·좌석·콘센트·방향', async () => {
  const s = await draw('medium', gas({ now: '2026-12-03T07:55' }).widget_());
  for (const w of ['08:22', '동탄', '10:52', '부산', 'KTX-산천 313', '3호차 3C 🔌', '순방향']) assert.ok(s.includes(w), `${w} 없음: ${s}`);
});

test('잠금 화면 한 줄', async () => {
  const s = await draw('accessoryInline', gas({ now: '2026-12-03T07:55' }).widget_());
  assert.match(s, /🚄 08:22 동탄→부산/);
});

test('출장이 없으면 그렇게 말한다', async () => {
  const s = await draw('small', { at: '09:00', today: '2027-03-01', day: '3/1(월)' });
  assert.match(s, /다가오는 출장 없음/);
});
