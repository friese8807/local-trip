# 지방 출장 원스톱 (local-trip) — Claude Code 작업 안내

서의성 이사(올포랜드 해양SI 1팀장)가 휴대폰 홈 화면에 두고 쓰는 **개인 출장 동선 웹앱**.
구글 캘린더의 기차표·지하철·회의 일정을 읽어 "집 → 역 → 기차 → 출장지 회의 → 귀가"를 한 화면에 보여 준다.

- 앱: https://friese8807.github.io/local-trip/ (GitHub Pages, `main` 에 올리면 1~2분 뒤 반영)
- 서버: Google Apps Script 웹앱 (`Code.gs`, `main` 에 올리면 Actions '서버 배포'가 새 버전으로 배포)
- 사용자는 한국어로 말하고, 화면 글은 쉬운 우리말 "~요"체. 사용자를 부를 때는 "서이사님".

## 꼭 지킬 것 (사용자가 정한 규칙)

1. **화면 모양이 바뀌는 작업은 시안 3개 이상을 먼저 보여 주고 고른 안만 넣는다.** (아이콘·위젯 모양 포함)
   시안은 `npm run shot` 으로 실제 앱을 찍어 나란히 붙여 보여 준다. 고른 뒤 남은 안의 코드·CSS는 지운다.
2. **비밀값은 채팅·저장소에 쓰지 않는다.** 구글 로그인(`.clasprc.json`)은 GitHub 비밀값 `CLASPRC_JSON` 에만,
   API 키(`SEOUL_SUBWAY_KEY` 등)·`APP_TOKEN` 은 Apps Script 스크립트 속성에만. 테스트 자료의 사람 이름은 가짜로.
3. 배포 전에 `npm test` 와 `npm run check` 가 통과해야 한다. 화면을 바꿨으면 `npm run bump` 로 버전을 올린다(안 올리면 휴대폰이 옛 화면을 붙잡음).
4. 커밋은 `main` 에 바로 (혼자 쓰는 앱). 커밋 메시지는 한국어로 "무엇이 어떻게 바뀌었는지" 한 줄 + 필요하면 줄 목록.
5. 넣었다가 사용자가 빼라고 한 것은 다시 제안하지 않는다 (예: 큰 '캘린더 등록' 버튼, '회의 추가하기' 버튼, 시간 막대 안의 글자).
6. 캘린더에 일정을 넣을 때는 기존 같은 종류 일정과 똑같은 모양으로 (아래 '캘린더 제목 형식').
7. 웹앱 공통 규칙은 `friese-mobile-webapp-kit` 스킬을 따른다(있으면 먼저 읽기). 이 저장소의 `scripts/` 는 그 스킬의 도구를 복사해 둔 것.

## 파일

| 파일 | 내용 |
|---|---|
| `index.html` | 앱 전부(한 파일: CSS → AppKit 공통 → 이 앱 코드). 아래 '앱 코드 지도' |
| `Code.gs` | 서버: 캘린더 읽기·출장 찾기·위젯 자료·캘린더 쓰기·기차 알림(푸시)·지하철 실시간 도착 |
| `sw.js` | 오프라인 캐시 + 푸시 받기. `CACHE` 이름은 `npm run bump` 가 바꿈 |
| `version.txt` | 배포 번호. 앱이 주기적으로 읽어 바뀌면 새로 열림 |
| `widget-core.js` | 아이폰 위젯 본체(Scriptable). 로더가 매번 이 파일을 받아 씀 → 여기만 고치면 모든 폰 위젯이 바뀜 |
| `widget-loader.txt` | 위젯 로더. 앱 설정의 '코드 복사'가 `__SRV__`·`__TOK__` 를 채워 복사함. **저장소에는 값 넣지 않음** |
| `manifest.webmanifest`, `icon*` | 홈 화면 앱 설정·아이콘 |
| `server-ids.env` | Apps Script 스크립트 ID·배포 ID (배포 워크플로가 씀) |
| `.github/workflows/deploy-server.yml` | `*.gs` 가 바뀌면 clasp 로 Apps Script 에 올리고 같은 웹앱 주소로 새 버전 배포 |
| `tests/` | 가짜 Apps Script(`fake-gas.cjs`)·가짜 캘린더(`fixtures.cjs`)·테스트·화면 사진 도구 |
| `scripts/` | `bump_version.py`(버전 올리기), `check_app.cjs`(아이폰 크기 밝은·어두운 화면 점검) |

## 명령

```bash
npm i && npx playwright install chromium   # 처음 한 번 (사진·점검용)
npm test                                   # 서버·위젯 테스트 (playwright 없어도 됨)
npm run check                              # 예시 모드(#demo)로 탭마다 밝은·어두운 화면 점검
npm run shot -- --now 2026-12-03T07:40 --day 2026-12-03            # 그 시각의 출장 화면 사진
npm run shot -- --now 2026-11-28T10:20 --leg "2026-11-27|1"         # 상세 시트 사진
npm run bump                               # index.html BUILD · sw.js CACHE · version.txt 함께 올림
```

사진은 운영체제 임시 폴더에 찍힌다(저장소 안에 찍지 않기 — 커밋에 섞임).
Claude Code 명령: `/deploy`(테스트→점검→버전→푸시→배포 확인), `/mockup 바꿀 화면`(시안 3개 사진).

## 배포

- 화면: `npm run bump` → 커밋 → `git push`. GitHub Pages 가 반영.
- 서버: `Code.gs` 를 바꿔 푸시하면 Actions '서버 배포'가 돌고 로그 끝에 `배포 완료 @N`. 확인: `gh run list -R friese8807/local-trip`.
- 서버가 **새 권한**(새 Google 서비스·트리거·외부 연결)을 쓰기 시작하면 사용자가 편집기에서 `setup` 을 한 번 실행해 '허용'해야 한다.
  권한이 없을 때 서버는 `code: 'auth-scope'` 와 그 안내 문구를 돌려준다.
- 편집기: https://script.google.com/d/1g9k33yI8NOzRwY4Eue6CHGLF4QMbrGIVXfyn5rUoOpavXj3tHUo7ifLy/edit

## 서버 (`Code.gs`)

요청은 `POST` 본문 `text/plain` JSON `{action, token, …}` → 응답 `{ok, data}` 또는 `{ok:false, code, message}`.

| action | 하는 일 |
|---|---|
| `ping` | 토큰 없이 살아 있는지 |
| `load` | 출장 전부: `{today, trip(지금·다음 출장), trips, history, monthly, at}` |
| `widget` | 위젯용 짧은 자료: 다음 기차 한 장 + 그다음 일정 4개 (5분 캐시) |
| `arrival` | 지하철 실시간 도착 (서울 열린데이터 `SEOUL_SUBWAY_KEY`, 15초 캐시) |
| `calendar` | '업무할일'에 일정 넣기 (같은 날 같은 제목이면 건너뜀) |
| `pushKey`·`pushSub`·`pushOff`·`pushTest`·`pushMsg` | 휴대폰 푸시 (VAPID 를 Apps Script 안에서 직접 서명) |

설정은 스크립트 속성으로 바꿀 수 있고 없으면 `DEF` 값: `TRAIN_CAL`(업무할일), `ABS_CAL`(해양사업본부(휴가&출장)), `ME`(서의성),
`SKIP_CALS`, `OWN_CALS`(출장 날 시간 일정 모두), `ATTEND_CALS`(설명·제목에 ME 가 있을 때만), `ALARM_MIN`.
트리거: `trainAlerts` 1분마다 — 오늘 기차 출발 5분 전·도착 5분 전 푸시 (같은 알림은 하루 한 번).

### 출장 찾는 법 (`findTrips_` → `periods_` → `fillTrip_`)

1. '업무할일'의 기차표 중 수도권 역(`HOME_ST`)에서 떠나는 기차 = 가는 날. 7일 안에 수도권으로 오는 첫 기차 = 오는 날.
2. **돌아오는 표가 없어도** 휴가&출장 캘린더의 내 줄 `… 서의성 : 해양수산부(별관)(11/27~11/29)_목적` 기간과
   업무할일의 종일 일정 `[출장] 부산` 으로 기간을 늘린다. 기차가 아예 없으면 기관 이름(`ORG_CITY`)으로 도시를 정해 출장을 만든다.
3. 출장 날 일정: 기차·지하철(업무할일) + 회의(`OWN_CALS` 전부, `ATTEND_CALS` 는 내 이름 있을 때, 그 밖은 출장지 이름 있을 때) + 같은 날 출장자·휴가자.
4. 출발지 `origin`: 첫날 첫 지하철의 출발역 → 없으면 첫 기차 역(동탄·수서·평택지제·수원이면 '기흥', 아니면 '마곡'). 앱 설정에서 직접 고르면 그게 먼저.
5. 회의 참석자 `att`: 설명의 `참석인원 : …` 줄 + 캘린더 초대 손님.

### 캘린더 제목 형식 (읽기·쓰기 모두 이 모양)

- 기차: `KTX-산천 313 (동탄 → 부산) @ 3호차 3C` — 괄호 없는 `KTX 018 부산 → 서울` 도 읽음. 좌석이 제목에 없으면 설명 `KTX 018, 5호차 (일반실) 10B (순방향)` 에서.
- 지하철: `[지하철] 기흥(7:30경 2-1) → 구성(7:43 2-2, 7-2) → 동탄(7:50)` — 역(시각 빠른환승/하차 칸).
- 출장 표시: 종일 `[출장] 부산`. 휴가&출장 캘린더 설명은 한 줄에 한 사람 `팀/(직급) 이름 : 장소(MM/DD~MM/DD)_목적`.

## 앱 코드 지도 (`index.html`)

함수 이름으로 찾는다(줄 번호는 자주 바뀜).

| 부분 | 함수·상수 |
|---|---|
| 공통 | `AppKit`(viewport·탭·시트·토스트·저장·폴링), `LS = AppKit.store('local-trip')`, `SRV()`·`TOK()` |
| 자료 | `refresh()`(서버 `load`), `V()`(지금 보는 출장: 고른 것 → 다음 출장), `header()` |
| 출장 탭 | `renderPlan` → `miniCal`(그 달 출장 모두·좌우 밀기·오늘 버튼) · `tripCard2` · `viewB`(큰 숫자 3칸 → `ticket` → `dayBar` → 가는 길/현지/오는 길 묶음) · `emptyDay`(일정 없는 날도 같은 틀) |
| 날짜 | `curDay`(고른 날 → 출장 중이면 오늘 → 첫날/마지막 날), `daysOf`, `md`, `dur`, `toMin` |
| 추천 동선 | `withSug`(기차만 있으면 집→역 지하철 추천, `HOME_RT`·`HOME_WALK`, 마곡은 양천향교→마곡나루→서울역), `gaps`·`warnsOf`(빠듯한 환승) |
| 기차표 | `ticket`, `miniMap`(실제 비율 한반도 + `ST_XY` 역 좌표), `seatDir`(산천은 늘 순방향), `plugOf`(콘센트 자리) |
| 시간 막대 | `dayBar`(넓은 칸에만 기호 🚄💼🚇), `nowTick`(오늘이면 지금 시각 빨간 선, 30초마다) |
| 상세 시트 | `legSheet`(앞·지금·다음 3칸 띠 B안, 좌우 밀기, 높이 고정 `.legfix`), `liveStart`·`posStrip`(실시간 도착·열차 위치 띠) |
| 다른 시트 | `openSheet(kind)`: `form`(출장신청서 초안 — 회사 '출장(파견) 신청서' 칸과 같게), `mates`, `edit`, `month:YYYY-MM` |
| 보관함·설정 | `renderTrips`(월별 막대 → 달 상세), `renderSet`(서버 연결·출발지·알림·기차 알림·홈 화면 위젯 안내 '코드 복사') |
| 푸시 | `Push`, `pushCall` (수급 레이더에서 가져온 모듈) |
| 색 | `LINE_COLOR`·`lineColor`(지하철 노선 공식 색 — 아이콘·막대) |

## 정해진 도메인 사실 (사용자가 확인함)

- 집 → 기흥역 걸어서 10분, 마곡 숙소 → 양천향교역 걸어서 10분. 평일엔 마곡, 주말·공휴일엔 기흥에서 출발하는 게 기본.
- 마곡 출발 서울역: 양천향교 →(9호선 3분) 마곡나루 →(갈아타기 5분) →(공항철도) 서울역, 모두 약 30분 (카카오맵 기준).
- KTX-산천은 모든 좌석이 순방향, 모든 좌석에 콘센트. 구형 KTX 콘센트는 **1·3·5·7·10·12·14·15번 줄의 A·D 석**에만. (이음·청룡·SRT 모두 있음은 사용자 미확인)
- 기차 알림: 출발 5분 전·도착 5분 전.

## 남은 일

- **빠른환승 칸 정보**: 국토교통부 '철도역 빠른 환승 정보' CSV(https://www.data.go.kr/data/15151816/fileData.do)를 사용자가 받아 주면,
  필요한 역만 추려 앱에 넣고 모든 지하철 구간(추천 포함)에 "n-n 칸" 표시. 클라우드 작업 공간에서는 data.go.kr 접속이 막혀 있었음.
- 기흥역(수인분당선) 실시간 열차 위치 — 서울 열린데이터 API 에 경기 구간이 나오는지 실제 키로 확인 필요.
- 위젯 A안은 사용자가 "엄청 마음에 들진 않지만" 고른 것 — 고칠 의견이 오면 다시 시안 3개.
