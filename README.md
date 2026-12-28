# NBA · KBL 스탯 허브 — 실시간 자동 갱신 & 다중 사용자 커뮤니티 패키지 (v3)

이 zip 파일을 GitHub 저장소에 올리면 **서버 비용 없이 무료로** NBA 경기 중 15분마다 라이브 점수·박스스코어·순위·스탯·뉴스가, 비경기 시간대 2시간마다 30개 구단 로스터(트레이드·방출·영입)·부상자 명단·연봉 소속팀이 자동 업데이트됩니다. 추가로 **Firebase Firestore(무료 Spark 요금제)** 키만 `firebase-config.js`에 넣으면 **모든 방문자가 실시간으로 글·댓글·좋아요를 공유하는 다중 사용자 커뮤니티**가 즉시 켜집니다.

## 자동 갱신되는 항목 (`tools/update_nba.py`)
- **라이브·최종 점수 (`games.csv`, `live/games`)** — 경기 시간대(KST 08:00~17:59) **15분 간격**
- **선수·팀·쿼터 박스스코어 (`box/YYYYMM.csv`)** — 종료 직후 자동 추가
- **30개 구단 순위·전적·최근 10경기·연승/연패 (`live/standings`)** — 매 실행 재계산
- **시즌 누적 선수/팀 스탯 및 최근 5경기 선발 (`stats/players`, `stats/teams`, `stats/starters`)** — 매 실행 재계산
- **트레이드·영입·방출 로스터 (`rosters/<TEAM>` 30개 구단)** — **2시간 간격** (`--full`)
- **트레이드 선수 샐러리캡 소속팀 동기화 (`salaries.csv` → `live/salary`)** — **2시간 간격** (`--full`)
  - *참고*: 트레이드된 선수의 기존 연봉을 새 팀 캡으로 자동 이동합니다. 신규 계약/연장 금액 자체는 ESPN 무료 공개 API에 다년 계약 테이블이 없어 `salaries.csv`를 직접 수정해야 정확하게 반영됩니다.
- **부상자 명단 (`live/injuries`)** — **2시간 간격** (`--full`)
- **최신 NBA 뉴스 (`live/news`)** — **15분 간격**

## 1단계: GitHub Pages 무료 배포 (3분)
1. GitHub에서 새 **Public** 저장소(예: `nba-kbl-stat-hub`)를 만듭니다.
2. 이 zip의 압축을 푼 뒤 **`.github` 폴더를 포함한 모든 파일과 폴더**를 저장소 최상단에 올립니다.
3. **Settings → Pages → Build and deployment → Source: Deploy from a branch**, Branch: `main` / `/ (root)` 선택 후 Save 합니다.
4. **Settings → Actions → General → Workflow permissions**에서 **Read and write permissions**를 선택하고 Save 합니다.
5. **Actions → NBA · KBL Stat Hub Auto Update → Run workflow** (`full` 체크)를 실행하면 첫 전체 동기화가 완료되고 `https://<아이디>.github.io/<저장소이름>/`에서 사이트가 동작합니다.

## 2단계: 다중 사용자 실시간 커뮤니티 켜기 (Firebase 무료, 3분)
설정을 비워두면(`null`) 기본 로컬 모드로 오류 없이 동작하며, 아래 설정을 넣으면 즉시 모든 방문자가 공유하는 실시간 커뮤니티로 전환됩니다.
1. [Firebase Console](https://console.firebase.google.com/)에서 무료 프로젝트를 만듭니다.
2. **빌드 → Authentication → 로그인 방법 → 익명(Anonymous)** 을 켜고 저장합니다.
3. **빌드 → Firestore Database → 데이터베이스 만들기** (`asia-northeast3` 서울 리전 권장)를 생성합니다.
4. **Firestore → 규칙(Rules)** 탭에 동봉된 `firestore.rules` 내용을 붙여넣고 **게시**합니다. (본인 `comm/{uid}` 문서만 수정 가능하도록 보안 처리되어 있습니다.)
5. **프로젝트 설정 → 내 앱 → 웹(`</>`)** 에서 발급받은 `firebaseConfig` 값을 `firebase-config.js`의 `window.HUB_FIREBASE_CONFIG`에 붙여넣고 저장·푸시하면 끝납니다.
