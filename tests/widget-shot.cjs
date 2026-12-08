/* 아이폰 위젯 사진 — widget-core.js 를 가짜 Scriptable(HTML 로 그리는 흉내)로 크롬에서 그려 찍는다. 시안·확인용.
 *   node tests/widget-shot.cjs --now 2026-12-03T07:20 [--fam medium|large|small] [--dark] [--dv A] [--live] [--phone 393] [--cals 파일.cjs] [--out 폴더]
 *   --live : 기흥역 실시간 열차 예시(양방향·급행)를 넣음
 * 실제 아이폰과 글자 폭·줄임이 조금 다를 수 있다(SF 글꼴 대신 비슷한 글꼴). 최종 모양은 아이폰 Scriptable 미리보기로 본다. */
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require('playwright');
const gas = require('./fake-gas.cjs');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true); };
const PHONE = +arg('phone', 393);   // 화면 폭(pt): 393 = 아이폰 15·16 (서이사님 폰), 430 = Pro Max
const MW = ([[430, 364], [414, 360], [402, 345], [393, 338], [375, 329]].find(([k]) => PHONE >= k) || [0, 322])[1], MH = PHONE >= 428 ? 170 : 158;
const SIZE = { small: [MH, MH], medium: [MW, MH], large: [MW, Math.round(MH * 2.25)], accessoryRectangular: [160, 72], accessoryCircular: [72, 72], accessoryInline: [240, 22] };

const LIVE = { 기흥: [
  { trainLineNm: '왕십리행 - 신갈방면', updnLine: '상행', arvlMsg2: '[2]번째 전역 (청명)', arvlMsg3: '청명', subwayId: '1075', barvlDt: '0', ordkey: '01002왕십리0', arvlCd: '99' },
  { trainLineNm: '인천행 - 상갈방면', updnLine: '하행', arvlMsg2: '전역 출발', arvlMsg3: '신갈', subwayId: '1075', btrainSttus: '급행', barvlDt: '0', ordkey: '01001인천0', arvlCd: '3' }] };

(async () => {
  const now = arg('now', '2026-12-03T07:20'), fam = arg('fam', 'medium'), dark = !!arg('dark'), dv = arg('dv', ''), out = arg('out', os.tmpdir());
  const calsFile = arg('cals');
  const cals = calsFile ? require(path.resolve(calsFile))(gas.event) : undefined;
  const data = gas({ now, cals, arrivals: arg('live') ? LIVE : undefined }).widget_();
  const core = fs.readFileSync(path.join(__dirname, '..', 'widget-core.js'), 'utf8');
  const b = await chromium.launch(), p = await b.newPage({ deviceScaleFactor: 3, viewport: { width: 420, height: 440 } });
  await p.setContent(`<!doctype html><meta charset="utf-8"><style>
    body{margin:0;padding:20px;background:${fam.startsWith('accessory') ? '#3d5068' : dark ? '#000' : '#e9ecf1'};font-family:-apple-system,"Apple SD Gothic Neo","Noto Sans CJK KR","Noto Sans KR",sans-serif}
    #w{display:inline-block;overflow:hidden;border-radius:22px;box-shadow:0 2px 10px rgba(0,0,0,.15)} .st{display:flex;min-width:0;min-height:0;box-sizing:border-box;flex:0 0 auto}
    .tx{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0;max-width:100%;flex:0 1 auto;line-height:1.2}</style><div id="w"></div>`);
  await p.evaluate(async ({ core, data, fam, dark, dv, SIZE, PHONE }) => {
    window.__DV = dv; const NOW = new Date(data.today + 'T' + data.at + ':25+09:00'); Date.now = () => NOW.getTime(); const RD = Date; window.Date = class extends RD { constructor(...a) { a.length ? super(...a) : super(NOW); } };   // 시안 스위치 (widget-core 에서 typeof __DV 로 읽음)

    const css = c => c ? c.css : 'transparent';
    function Color(hex, a = 1) { const h = hex.replace('#', ''); const n = parseInt(h.slice(0, 6), 16); this.css = `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; }
    Color.white = () => new Color('#ffffff');
    const FONT = new Proxy({}, { get: (_, k) => s => ({ size: s, w: /bold/i.test(k) ? 700 : /semibold/i.test(k) ? 600 : /medium/i.test(k) ? 500 : 400, rounded: /Rounded/.test(k) }) });
    const Size = function (w, h) { this.w = w; this.h = h; }, Point = function (x, y) { this.x = x; this.y = y; };
    function Path() { this.ops = []; this.move = p => this.ops.push(['m', p]); this.addLine = p => this.ops.push(['l', p]); this.closeSubpath = () => this.ops.push(['z']); this.addQuadCurve = (p, c) => this.ops.push(['q', p, c]); this.addRoundedRect = (r, rx) => this.ops.push(['r', r, rx]); this.addEllipse = r => this.ops.push(['e', r]); }
    function DrawContext() { const cv = document.createElement('canvas'), x = cv.getContext('2d'); let path = null;
      Object.defineProperty(this, 'size', { set: s => { cv.width = s.w * 3; cv.height = s.h * 3; x.scale(3, 3); this._s = s; } });
      this.setFillColor = c => { x.fillStyle = c.css; }; this.fillRect = r => x.fillRect(r.x, r.y, r.w, r.h);
      this.addPath = p => { path = new Path2D(); p.ops.forEach(([o, a, c]) => o === 'm' ? path.moveTo(a.x, a.y) : o === 'l' ? path.lineTo(a.x, a.y) : o === 'q' ? path.quadraticCurveTo(c.x, c.y, a.x, a.y) : o === 'r' ? path.roundRect(a.x, a.y, a.w, a.h, Math.min(c, a.h / 2, a.w / 2)) : o === 'e' ? path.ellipse(a.x + a.w / 2, a.y + a.h / 2, a.w / 2, a.h / 2, 0, 0, Math.PI * 2) : path.closePath()); };
      this.fillPath = () => x.fill(path); let fnt = { size: 10, w: 400 }, tc = '#000', al = 'left';
      this.setFont = f => { fnt = f; }; this.setTextColor = c => { tc = c.css; }; this.setTextAlignedCenter = () => { al = 'center'; }; this.setTextAlignedLeft = () => { al = 'left'; }; this.setTextAlignedRight = () => { al = 'right'; };
      this.drawTextInRect = (t, r) => { x.font = `${fnt.w} ${fnt.size}px -apple-system,"Noto Sans CJK KR",sans-serif`; x.fillStyle = tc; x.textBaseline = 'top'; x.textAlign = al; x.fillText(t, al === 'center' ? r.x + r.w / 2 : al === 'right' ? r.x + r.w : r.x, r.y); }; this.getImage = () => ({ src: cv.toDataURL(), w: this._s.w, h: this._s.h }); }
    function Rect(x, y, w, h) { Object.assign(this, { x, y, w, h }); }
    class St {
      constructor(vert) { this.el = document.createElement('div'); this.el.className = 'st'; this.vert = vert; this.dir(); this.el.style.alignItems = 'flex-start'; }
      dir() { this.el.style.flexDirection = this.vert ? 'column' : 'row'; }
      layoutHorizontally() { this.vert = false; this.dir(); } layoutVertically() { this.vert = true; this.dir(); }
      centerAlignContent() { this.el.style.alignItems = 'center'; } topAlignContent() { this.el.style.alignItems = 'flex-start'; } bottomAlignContent() { this.el.style.alignItems = 'flex-end'; }
      set size(s) { if (s.w) { this.el.style.width = s.w + 'px'; this.el.style.flex = '0 0 auto'; } if (s.h) this.el.style.height = s.h + 'px'; }
      set backgroundColor(c) { this.el.style.background = css(c); } set backgroundImage(im) { this.el.style.background = `url(${im.src}) center/100% 100%`; } set cornerRadius(r) { this.el.style.borderRadius = r + 'px'; }
      set borderWidth(n) { this.el.style.borderStyle = 'solid'; this.el.style.borderWidth = n + 'px'; } set borderColor(c) { this.el.style.borderColor = css(c); }
      setPadding(t, l, b, r) { this.el.style.padding = `${t}px ${r}px ${b}px ${l}px`; }
      addStack() { const s = new St(false); this.el.appendChild(s.el); return s; }
      addSpacer(n) { const d = document.createElement('div'); d.style.flex = n == null ? '1 1 0' : `0 0 ${n}px`; this.el.appendChild(d); }
      addText(s) { const t = document.createElement('div'); t.className = 'tx'; t.textContent = s; this.el.appendChild(t);
        const o = { el: t, set font(f) { t.style.fontSize = f.size + 'px'; t.style.fontWeight = f.w; t.dataset.fs = f.size; }, set textColor(c) { t.style.color = css(c); },
          set lineLimit(n) {}, set minimumScaleFactor(m) { t.dataset.min = m; }, rightAlignText() { t.style.textAlign = 'right'; }, centerAlignText() { t.style.textAlign = 'center'; }, leftAlignText() {} };
        return o; }
      addDate(dt) { const t = this.addText(''); const sec = Math.max(0, Math.round((dt - NOW) / 1000)), h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60, p2 = n => String(n).padStart(2, '0');
        return Object.assign(t, { applyRelativeStyle() { t.el.textContent = h ? `${h}시간 ${m}분` : `${m}분 ${s}초`; }, applyTimerStyle() { t.el.textContent = h ? `${h}:${p2(m)}:${p2(s)}` : `${m}:${p2(s)}`; } }); }
      addImage(im) { const i = document.createElement('img'); i.src = im.src; i.style.width = im.w + 'px'; i.style.height = im.h + 'px'; this.el.appendChild(i);
        return { set imageSize(s) { i.style.width = s.w + 'px'; i.style.height = s.h + 'px'; }, set tintColor(c) {} }; }
    }
    class ListWidget extends St { constructor() { super(true); const [w, h] = SIZE[fam] || SIZE.medium; Object.assign(this.el.style, { width: w + 'px', height: h + 'px', justifyContent: 'center', alignItems: 'stretch', overflow: 'hidden' });
        document.getElementById('w').appendChild(this.el); } async presentMedium() {} async presentSmall() {} async presentLarge() {} }
    const env = { ListWidget, Color, Font: FONT, Size, Point, Rect, Path, DrawContext, LinearGradient: function () {},
      Device: { isUsingDarkAppearance: () => dark, screenSize: () => ({ width: PHONE, height: 852 }) }, Request: function () { this.loadJSON = async () => ({ ok: true, data }); },
      FileManager: { local: () => ({ cacheDirectory: () => '/tmp', joinPath: (a, b) => a + '/' + b, writeString() {}, fileExists: () => false }) },
      config: { widgetFamily: fam }, args: {}, Script: { setWidget() {}, complete() {}, name: () => '지방 출장' }, Data: { fromString: s => ({ toBase64String: () => btoa(unescape(encodeURIComponent(s))) }) } };
    const mod = { exports: null };
    new Function(...Object.keys(env), 'module', core)(...Object.values(env), mod);
    await mod.exports({ srv: 'x', tok: 'y' });
    // minimumScaleFactor 흉내: 넘치면 글자를 줄임
    document.querySelectorAll('.tx').forEach(t => { const fs0 = +t.dataset.fs, mn = +(t.dataset.min || 1); let s = fs0;
      while (t.scrollWidth > t.clientWidth + .5 && s > fs0 * mn) { s -= .5; t.style.fontSize = s + 'px'; } });
  }, { core, data, fam, dark, dv, SIZE, PHONE });
  const f = path.join(out, `widget-${fam}-${now.replace(/[-:]/g, '').replace('T', '-')}${dv ? '-' + dv : ''}${dark ? '-dark' : ''}.png`);
  fs.mkdirSync(out, { recursive: true });
  await (await p.$('#w')).screenshot({ path: f, omitBackground: false });
  await b.close(); console.log(f);
})();
