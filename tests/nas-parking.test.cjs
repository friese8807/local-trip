/* NAS 주차장 수집기(nas/run.cjs) — 가짜 공공데이터·가짜 GitHub 로 끝까지 돌리고, 앱 서버가 NAS 자료와 직접 받은 자료로 같은 목록을 내는지 본다 */
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), crypto = require('crypto');
const { execFile } = require('node:child_process');
const RUN = path.join(__dirname, '..', 'nas', 'run.cjs'), { build, weekStart } = require(RUN), CODE = fs.readFileSync(path.join(__dirname, '..', 'Code.gs'), 'utf8');
let seed = 7; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const ROWS = Array.from({ length: 2500 }, (_, i) => ({ prkplceNo: String(i), prkplceNm: '주차장' + i, prkplceSe: i % 3 ? '공영' : '민영', latitude: String(i < 1500 ? 37.4 + rnd() * 0.3 : 34 + rnd() * 4), longitude: String(i < 1500 ? 126.8 + rnd() * 0.3 : 126.5 + rnd() * 2.5),
  parkingchrgeInfo: i % 2 ? '유료' : '무료', basicTime: '30', basicCharge: '1000', addUnitTime: '10', addUnitCharge: '300', dayCmmtkt: i % 5 ? '' : '9000', dayCmmtktAdjTime: '12', weekdayOperOpenHhmm: '00:00', weekdayOperColseHhmm: '23:59', satOperOperOpenHhmm: '09:00', satOperCloseHhmm: '18:00', prkcmprt: String(i % 90), rdnmadr: i % 4 ? '도로명 ' + i : '', lnmadr: '지번 ' + i, phoneNumber: '02-000-0000' }));
ROWS.push({ prkplceNm: '좌표 없음', latitude: '', longitude: '' });

function servers({ rows = ROWS, total = rows.length, refTree = null, bad = '' } = {}) {
  const st = { blobs: {}, commits: [], ref: refTree ? 'old' : null, log: [], keys: [] };
  const srv = http.createServer((q, r) => { let b = ''; q.on('data', d => b += d); q.on('end', () => {
    const u = new URL(q.url, 'http://x'), send = (c, o) => { r.writeHead(c, { 'content-type': 'application/json' }); r.end(typeof o === 'string' ? o : JSON.stringify(o)); };
    if (u.pathname === '/park') { st.keys.push(u.searchParams.get('serviceKey')); if (bad) return send(200, bad); const p = +u.searchParams.get('pageNo'); return send(200, { response: { header: { resultCode: '00' }, body: { totalCount: String(total), items: rows.slice((p - 1) * 1000, p * 1000) } } }); }
    const p = u.pathname.replace('/repos/friese8807/local-trip/', ''), j = b ? JSON.parse(b) : null; st.log.push(q.method + ' ' + p);
    if (q.headers.authorization !== 'Bearer tok') return send(401, {});
    if (p === 'git/ref/heads/data') return st.ref ? send(200, { object: { sha: st.ref } }) : send(404, {});
    if (q.method === 'GET' && p.startsWith('git/trees/')) return send(200, { tree: refTree });
    if (p === 'git/blobs') { const sha = 'b' + Object.keys(st.blobs).length; st.blobs[sha] = Buffer.from(j.content, 'base64').toString(); return send(201, { sha }); }
    if (p === 'git/trees') { st.files = Object.fromEntries(j.tree.map(x => [x.path, x.sha ? st.blobs[x.sha] : x.content])); return send(201, { sha: 't' }); }
    if (p === 'git/commits') { st.commits.push(j); return send(201, { sha: 'c' + st.commits.length }); }
    if (/^git\/refs/.test(p)) { st.ref = j.sha; return send(200, {}); }
    send(500, {});
  }); });
  return new Promise(res => srv.listen(0, '127.0.0.1', () => res({ st, url: 'http://127.0.0.1:' + srv.address().port, close: () => srv.close() })));
}
const once = (s, dir, more = {}) => new Promise(res => execFile(process.execPath, [RUN, '--once'], { env: { PATH: process.env.PATH, DATA_DIR: dir, PARK_API: s.url + '/park', GH_API: s.url, DATA_GO_KR_KEY: 'se+cret/=', GH_TOKEN: 'tok', RETRY_MS: '1', NO_PROXY: '*', ...more } }, (e, o, x) => res({ code: e ? e.code : 0, out: o + x })));
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pk-'));

function app(files, rows = ROWS) {   // Code.gs 를 가짜 구글에서 실행. files 가 있으면 NAS 자료로, 없으면(404) 직접 받기로
  const C = {}, hits = [];
  const res = (c, t) => ({ getResponseCode: () => c, getContentText: () => t });
  const fetch = url => { hits.push(url); const m = url.match(/data\/(parking\/[^?]+)/); if (m) return files && files[m[1]] ? res(200, files[m[1]]) : res(404, '404: Not Found');
    const p = +new URL(url).searchParams.get('pageNo'); return res(200, JSON.stringify({ response: { header: { resultCode: '00' }, body: { totalCount: rows.length, items: rows.slice((p - 1) * 1000, p * 1000) } } })); };
  const box = { Utilities: { formatDate: (d, z, f) => f === 'u' ? '2' : '00:00:00', base64EncodeWebSafe: b => Buffer.from(b).toString('base64url'), computeDigest: (a, s) => [...crypto.createHash('md5').update(s).digest()], DigestAlgorithm: {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => ({ DATA_GO_KR_KEY: 'k', NB_PK_TRIGGER: '1' })[k] || null, setProperty() {} }) },
    CacheService: { getScriptCache: () => ({ get: k => C[k] ?? null, put: (k, v) => { C[k] = v; }, getAll: ks => Object.fromEntries(ks.filter(k => k in C).map(k => [k, C[k]])), putAll: o => { Object.assign(C, o); } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) }, UrlFetchApp: { fetch, fetchAll: q => q.map(x => fetch(x.url)) }, CalendarApp: {}, Logger: { log() {} }, ScriptApp: {}, ContentService: {}, HtmlService: {} };
  const k = Object.keys(box); return { ...new Function(...k, CODE + '\nreturn { nbPark_, nbParkBuild };')(...k.map(x => box[x])), hits };
}

test('받아서 올리기: 부모 없는 커밋 하나, 파일 세 종류, 키는 그대로 전달·출력 안 함', async () => {
  const s = await servers(), d = tmp(), r = await once(s, d); s.close();
  assert.equal(r.code, 0, r.out); assert.equal(s.st.keys[0], 'se+cret/='); assert.ok(!r.out.includes('se+cret') && !r.out.includes('tok '));
  assert.deepEqual(s.st.commits[0].parents, []); assert.ok(s.st.log.includes('POST git/refs'));
  const m = JSON.parse(s.st.files['parking/meta.json']); assert.equal(m.n, 2500); assert.equal(JSON.parse(s.st.files['parking/all.json']).length, 2500);
  for (const t of m.tiles) assert.ok(s.st.files[`parking/t/${t}.json`]);
});
test('NAS 자료와 직접 받은 자료의 결과가 같다 (칸 경계 포함 300곳)', () => {
  const { files } = build(ROWS, new Date().toISOString()), A = app(files), B = app(null); let some = 0;
  for (let i = 0; i < 300; i++) { const la = i % 3 ? 37.4 + rnd() * 0.3 : 37.4 + (i % 4) * 0.1 - 1e-6, lo = 126.8 + rnd() * 0.3, a = A.nbPark_(la, lo, 1000), b = B.nbPark_(la, lo, 1000); assert.deepEqual(a.list.map(x => JSON.stringify(x)).sort(), b.list.map(x => JSON.stringify(x)).sort(), la + ',' + lo + ' ' + a.list.map(x => x.name + x.dist) + ' | ' + b.list.map(x => x.name + x.dist)); some += a.list.length; }
  assert.ok(some > 300); assert.ok(!A.hits.some(u => /api\.data\.go\.kr/.test(u)), 'NAS 자료가 있으면 공공데이터를 부르지 않는다'); assert.deepEqual(A.nbParkBuild(), { nas: true });
});
test('자료가 묵었거나 칸 파일이 깨지면 직접 받는다', () => {
  for (const f of [build(ROWS, new Date(Date.now() - 22 * 864e5).toISOString()).files, (() => { const { files } = build(ROWS, new Date().toISOString()); for (const k in files) if (/\/t\//.test(k)) files[k] = '<html>'; return files; })()]) {
    const a = app(f); assert.ok(a.nbPark_(37.55, 126.95, 1000).list.length); assert.ok(a.hits.some(u => /api\.data\.go\.kr/.test(u))); }
});
test('멈춰야 할 때: 덜 받음·크게 줄음·키 오류·다른 자료가 있는 브랜치', async () => {
  let s = await servers({ total: 4000 }), r = await once(s, tmp()); s.close(); assert.equal(r.code, 1); assert.match(r.out, /곳만 받아서/); assert.equal(s.st.commits.length, 0);
  const d = tmp(); fs.writeFileSync(path.join(d, 'state.json'), JSON.stringify({ at: 0, n: 9000 })); s = await servers(); r = await once(s, d); s.close(); assert.equal(r.code, 1); assert.match(r.out, /크게 줄어/); assert.equal(s.st.commits.length, 0);
  s = await servers({ bad: '<e><returnAuthMsg>SERVICE_KEY_IS_NOT_REGISTERED_ERROR se+cret/=</returnAuthMsg></e>' }); r = await once(s, tmp()); s.close(); assert.equal(r.code, 1); assert.match(r.out, /NOT_REGISTERED/); assert.ok(!r.out.includes('se+cret'));
  s = await servers({ refTree: [{ path: 'index.html' }] }); r = await once(s, tmp()); s.close(); assert.equal(r.code, 1); assert.equal(s.st.ref, 'old');
  s = await servers({ refTree: [{ path: 'parking' }] }); r = await once(s, tmp()); s.close(); assert.equal(r.code, 0, r.out); assert.equal(s.st.ref, 'c1');
});
test('한 주의 시작은 월요일 새벽 2시(한국)', () => {
  const k = t => new Date(t + '+09:00').getTime();
  assert.equal(weekStart(k('2026-12-30T12:00')), k('2026-12-28T02:00')); assert.equal(weekStart(k('2026-12-28T01:59')), k('2026-12-21T02:00')); assert.equal(weekStart(k('2026-12-28T02:00')), k('2026-12-28T02:00'));
});
