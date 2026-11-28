---
description: 테스트 → 화면 점검 → 버전 올리기 → 커밋·푸시 → 배포 결과 확인
---
지방 출장 앱을 배포해 줘. 순서:

1. `npm test` — 실패하면 고치고 멈춰서 알려 줘.
2. 화면(index.html·sw.js·widget-core.js)을 바꿨으면 `npm run check` — '문제 없음'이 아니면 고치고 다시.
3. 화면을 바꿨으면 `npm run bump`.
4. 바뀐 것을 한국어 한 줄로 커밋하고 `git push` (main).
5. `gh run list -R friese8807/local-trip -L 4` 로 'pages build and deployment' 와 (Code.gs 를 바꿨으면) '서버 배포' 가 성공했는지 보고,
   서버 배포 로그의 `배포 완료 @N` 을 알려 줘. 서버가 새 권한을 쓰게 됐으면 편집기에서 setup 을 다시 실행해야 한다고 알려 줘.
6. 끝나면 서이사님께 바뀐 점을 짧게 (앱을 껐다 켜면 반영).

$ARGUMENTS
