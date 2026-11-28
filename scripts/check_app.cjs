#!/usr/bin/env node
/* 배포 전 최종 점검 — 아이폰 크기로 예시 모드(#demo)를 열어 탭마다 밝은·어두운 화면을 찍고 문제를 찾는다.

   node scripts/check_app.cjs 앱폴더/index.html 출력폴더 [탭1,탭2,…]
     예) node check_app.cjs ~/g2b/index.html /tmp/shots feed,search,watch,set

   찾는 것: 앱 오류(pageerror·console.error) · 화면 밖으로 삐져나간 요소(가로 넘침) · 탭바가 화면 아래로 잘림
           · 새로고침 아이콘 회전축 어긋남(꿀렁임) · 회전이 끝나고도 멈추지 않음
   만드는 것: 출력폴더/check-{light|dark}-{탭}.png
   ※ 출력폴더는 저장소 밖(스크래치)으로. 저장소 안에 찍으면 사진이 커밋 대상에 섞인다(개찰알림에서 실제로 섞였음) */
const { chromium, devices } = require('playwright');
const [file, out = '.', tabArg = ''] = process.argv.slice(2);
if (!file) { console.error('사용법: node check_app.cjs index.html 출력폴더 [탭,…]'); process.exit(1); }
const path = require('path'), url = 'file://' + path.resolve(file);
(async () => {
  const b = await chromium.launch(), problems = [];
  for (const scheme of ['light', 'dark']) {
    const c = await b.newContext({ ...devices['iPhone 14'], colorScheme: scheme }), p = await c.newPage();
    p.on('pageerror', e => problems.push(`[${scheme}] 앱 오류: ${e.message}`));
    p.on('console', m => { if (m.type() === 'error' && !/version\.txt|file:/.test(m.text())) problems.push(`[${scheme}] 콘솔 오류: ${m.text()}`); });
    await p.goto(url + '#demo'); await p.waitForTimeout(900);
    const tabs = tabArg ? tabArg.split(',') : await p.$$eval('[data-tab]', bs => bs.map(b => b.dataset.tab));
    for (const t of tabs) {
      const btn = await p.$(`[data-tab="${t}"]`); if (btn) { await btn.click(); await p.waitForTimeout(450); }
      const r = await p.evaluate(() => {
        const W = innerWidth, over = [...document.querySelectorAll('#sc *')].filter(e => { const q = e.getBoundingClientRect(); return q.width && q.right > W + 1; })
          .slice(0, 3).map(e => (e.className && String(e.className)) || e.tagName);
        const nav = document.querySelector('.ak-tabs'), nb = nav ? nav.getBoundingClientRect().bottom : 0;
        return { over, navCut: nav ? Math.round(nb - innerHeight) : 0 };
      });
      if (r.over.length) problems.push(`[${scheme}/${t}] 가로 넘침: ${r.over.join(', ')}`);
      if (r.navCut > 1) problems.push(`[${scheme}/${t}] 탭바가 화면 아래로 ${r.navCut}px 잘림 → fixViewport({gap:false}) 검토`);
      await p.screenshot({ path: `${out}/check-${scheme}-${t}.png` });
    }
    if (scheme === 'light' && await p.$('#refresh svg')) {
      await p.click('#refresh'); await p.waitForTimeout(120);
      const s = await p.evaluate(() => {
        const b = document.querySelector('#refresh').getBoundingClientRect(), i = document.querySelector('#refresh svg').getBoundingClientRect();
        return { dx: Math.abs(b.x + b.width / 2 - (i.x + i.width / 2)), dy: Math.abs(b.y + b.height / 2 - (i.y + i.height / 2)),
          btnSpins: document.querySelector('#refresh').classList.contains('ak-spin') };
      });
      if (s.btnSpins) problems.push('새로고침: 버튼째 돌고 있음 → 아이콘(svg)만 돌려야 꿀렁이지 않음');
      if (s.dx > 0.6 || s.dy > 0.6) problems.push(`새로고침: 아이콘 회전축이 ${s.dx.toFixed(1)}, ${s.dy.toFixed(1)}px 어긋남`);
      await p.waitForTimeout(3000);
      if (await p.evaluate(() => document.querySelector('#refresh svg').classList.contains('ak-spin'))) problems.push('새로고침: 응답 뒤에도 계속 돎');
    }
    await c.close();
  }
  await b.close();
  console.log(problems.length ? '문제 ' + problems.length + '건\n- ' + problems.join('\n- ') : '문제 없음 ✓ (사진: ' + out + ')');
  process.exit(problems.length ? 2 : 0);
})();
