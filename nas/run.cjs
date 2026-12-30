/* 전국 주차장 자료 받기 (NAS 용, 추가 설치 없음)
 *  - 전국주차장정보표준데이터를 매주 월요일 새벽 2시(한국 시각)에 전부 받아 local-trip 저장소의 data 브랜치 parking/ 에 올린다
 *      meta.json        받은 시각·곳 수·지역 칸 목록
 *      t/<위>_<경>.json  0.2도 칸별 목록 → 지방 출장·내 주변 앱 서버(Code.gs nbPark_)
 *      all.json         전국 목록       → 산도장 서버(Code.gs syncParking)
 *  - 실패하면 다음 날 새벽 2시에 다시. 앱은 자료가 21일 넘게 묵으면 예전처럼 직접 받는다
 *  - GH_TOKEN 이 없으면 data/ 폴더에만 저장한다.   한 번만: node run.cjs --once */
const fs = require('fs'), path = require('path');
const env = (k, d = '') => (process.env[k] || '').trim() || d;
const KEY = env('DATA_GO_KR_KEY'), TOKEN = env('GH_TOKEN'), REPO = env('GH_REPO', 'friese8807/local-trip'), BRANCH = env('GH_BRANCH', 'data');
const DATA = env('DATA_DIR', path.join(__dirname, 'data')), STATE = path.join(DATA, 'state.json');
const API = env('PARK_API', 'https://api.data.go.kr/openapi/tn_pubr_prkplce_info_api'), GH = env('GH_API', 'https://api.github.com');
const WAIT = +env('RETRY_MS', '5000'), ROWS = 1000;
const KEEP = ['prkplceNm', 'prkplceSe', 'latitude', 'longitude', 'prkcmprt', 'parkingchrgeInfo', 'basicTime', 'basicCharge', 'dayCmmtkt', 'weekdayOperOpenHhmm', 'weekdayOperColseHhmm', 'phoneNumber', 'rdnmadr', 'lnmadr'];

const kst = (t = Date.now()) => new Date(t + 9 * 3600e3).toISOString();   // 한국 시각 문자열 (끝의 Z 는 무시)
const log = (...a) => console.log(kst().slice(0, 19).replace('T', ' '), ...a);
const readJson = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const hide = s => String(s).split(KEY || '\0').join('***').replace(/serviceKey=[^&\s"]+/gi, 'serviceKey=***');

async function page(n) {
  const url = `${API}?serviceKey=${KEY.includes('%') ? KEY : encodeURIComponent(KEY)}&pageNo=${n}&numOfRows=${ROWS}&type=json`;
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(60e3) }), t = await r.text();
      let j; try { j = JSON.parse(t); } catch { throw new Error(`HTTP ${r.status}: ${t.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160)}`); }
      const e = j.OpenAPI_ServiceResponse; if (e) throw new Error('인증 오류: ' + JSON.stringify(e.cmmMsgHeader || e));
      const h = (j.response || j).header || {}, b = (j.response || j).body;
      if (h.resultCode != null && !/^0+$/.test(String(h.resultCode))) throw new Error(`${h.resultCode} ${h.resultMsg || ''}`);
      if (!b) throw new Error('알 수 없는 응답: ' + t.slice(0, 160));
      const it = b.items && (b.items.item || b.items);
      return { total: +b.totalCount || 0, items: Array.isArray(it) ? it : it ? [it] : [] };
    } catch (e) { if (i >= 3) throw new Error(`주차장 자료 ${n}쪽: ${hide(e.cause ? e.message + ' ' + (e.cause.code || e.cause.message) : e.message)}`); await sleep(WAIT * i); }
  }
}
async function fetchAll() {
  const first = await page(1), total = first.total, rows = first.items;
  for (let n = 2; n <= Math.ceil(total / ROWS); n++) rows.push(...(await page(n)).items);
  if (!total || rows.length < total * 0.99) throw new Error(`전체 ${total}곳 중 ${rows.length}곳만 받아서 멈췄어요`);
  return rows;
}

/* 칸 나누기와 줄 모양은 Code.gs 의 nbParkBuild 와 같아야 한다 (tests/nas-parking.test.cjs 가 확인) */
function build(rows, now) {
  const tiles = {}, all = []; let n = 0;
  for (const x of rows) {
    const la = +x.latitude, lo = +x.longitude; if (!(la > 32 && la < 39.5 && lo > 124 && lo < 132)) continue;
    all.push(Object.fromEntries(KEEP.map(k => [k, x[k] == null ? '' : x[k]]))); n++;
    if (!(la > 33 && la < 39)) continue;
    const k = Math.floor(Math.floor(la * 50) / 10) + '_' + Math.floor(Math.floor(lo * 50) / 10);
    (tiles[k] = tiles[k] || []).push([x.prkplceNm, +la.toFixed(5), +lo.toFixed(5), x.prkplceSe, x.parkingchrgeInfo, +x.basicTime || 0, +x.basicCharge || 0, +x.addUnitTime || 0, +x.addUnitCharge || 0,
      x.weekdayOperOpenHhmm, x.weekdayOperColseHhmm, x.satOperOperOpenHhmm, x.satOperCloseHhmm, x.holidayOperOpenHhmm, x.holidayCloseOpenHhmm, +x.prkcmprt || 0, x.rdnmadr || x.lnmadr || '', x.phoneNumber || '']);
  }
  const files = { 'parking/meta.json': JSON.stringify({ at: now, n, tiles: Object.keys(tiles).sort() }), 'parking/all.json': JSON.stringify(all) };
  for (const k of Object.keys(tiles)) files[`parking/t/${k}.json`] = JSON.stringify(tiles[k]);
  return { n, files };
}

async function gh(method, url, body) {
  const r = await fetch(`${GH}/repos/${REPO}/${url}`, { method, body: body && JSON.stringify(body), signal: AbortSignal.timeout(180e3),
    headers: { Authorization: 'Bearer ' + TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'parking-nas', 'X-GitHub-Api-Version': '2022-11-28' } });
  if (r.ok) return r.json();
  if (method === 'GET' && r.status === 404) return null;
  const hint = r.status === 401 ? ' — GH_TOKEN 이 틀렸거나 만료됐어요' : r.status === 403 || r.status === 404 ? ' — 토큰의 저장소 선택과 Contents 쓰기 권한을 확인해 주세요' : '';
  throw new Error(`GitHub ${method} ${url}: HTTP ${r.status}${hint}`);
}
/* data 브랜치에는 이 자료만 둔다. 매번 부모 없는 커밋 하나로 바꿔 저장소가 커지지 않게 한다 */
async function publish(files, n) {
  if (BRANCH === 'main' || BRANCH === 'master') throw new Error('GH_BRANCH 는 자료 전용 브랜치여야 해요');
  const ref = await gh('GET', `git/ref/heads/${BRANCH}`);
  if (ref) {   // 다른 자료가 있는 브랜치면 건드리지 않는다
    const top = await gh('GET', `git/trees/${ref.object.sha}`);
    if (!top || top.tree.some(x => x.path !== 'parking')) throw new Error(`${BRANCH} 브랜치에 주차장이 아닌 파일이 있어 올리지 않았어요`);
  }
  const tree = [];
  for (const p of Object.keys(files)) {
    if (files[p].length < 2e5) tree.push({ path: p, mode: '100644', type: 'blob', content: files[p] });
    else tree.push({ path: p, mode: '100644', type: 'blob', sha: (await gh('POST', 'git/blobs', { content: Buffer.from(files[p]).toString('base64'), encoding: 'base64' })).sha });
  }
  const t = await gh('POST', 'git/trees', { tree });
  const c = await gh('POST', 'git/commits', { message: `전국 주차장 자료 (${kst().slice(0, 10)}, ${n.toLocaleString()}곳)`, tree: t.sha, parents: [] });
  if (ref) await gh('PATCH', `git/refs/heads/${BRANCH}`, { sha: c.sha, force: true });
  else await gh('POST', 'git/refs', { ref: `refs/heads/${BRANCH}`, sha: c.sha });
  return c.sha;
}

async function run() {
  if (!KEY) throw new Error('nas.env 의 DATA_GO_KR_KEY 가 비어 있어요');
  fs.mkdirSync(DATA, { recursive: true });
  log('주차장 자료 받기 시작');
  const { n, files } = build(await fetchAll(), new Date().toISOString()), prev = readJson(STATE);
  if (!n) throw new Error('쓸 수 있는 주차장이 0곳이라 멈췄어요');
  if (prev && n < prev.n * 0.7 && env('FORCE') !== '1') throw new Error(`${prev.n}곳 → ${n}곳으로 크게 줄어 올리지 않았어요. 맞는 자료면 nas.env 에 FORCE=1 을 넣고 다시 실행해 주세요`);
  if (TOKEN) log(`GitHub ${BRANCH} 에 올림: ${n.toLocaleString()}곳, 파일 ${Object.keys(files).length}개, 커밋`, (await publish(files, n)).slice(0, 7));
  else {
    for (const p of Object.keys(files)) { const f = path.join(DATA, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, files[p]); }
    log(`GH_TOKEN 이 없어 폴더에만 저장했어요: ${n.toLocaleString()}곳`);
  }
  fs.writeFileSync(STATE, JSON.stringify({ at: Date.now(), n, published: !!TOKEN }));
  log('끝');
}

/* 이번 주 월요일 새벽 2시(한국) — 그 뒤에 받은 적이 있으면 이번 주는 끝 */
function weekStart(now) { const d = new Date(now + 9 * 3600e3 - 2 * 3600e3), back = (d.getUTCDay() + 6) % 7; return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - back) - 7 * 3600e3; }
const done = (now = Date.now()) => { const s = readJson(STATE); return !!s && s.at >= weekStart(now) && (s.published || !TOKEN); };

async function main() {
  if (process.argv.includes('--once')) return run().catch(e => { log('✗', hide(e.message)); process.exitCode = 1; });
  for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit(0));
  let tried = '';
  const tick = async () => { if (done()) return; tried = kst().slice(0, 10); await run().catch(e => log('✗', hide(e.message), '— 다음 새벽 2시에 다시 해 봐요')); };
  if (done()) log('이번 주 자료는 이미 받았어요. 월요일 새벽 2시에 받아요');
  await tick();
  setInterval(() => { const t = kst(); if (t.slice(11, 13) === '02' && t.slice(0, 10) !== tried) tick(); }, 10 * 60e3);
}
if (require.main === module) main(); else module.exports = { build, weekStart };
