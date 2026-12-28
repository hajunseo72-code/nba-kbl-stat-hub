// NBA · KBL 스탯 허브 — 다중 사용자 실시간 커뮤니티 설정 (Firebase Firestore 무료 Spark 요금제)
// 1. https://console.firebase.google.com/ 에서 새 프로젝트 생성 (무료)
// 2. 빌드 → Authentication → 로그인 방법 → '익명(Anonymous)' 사용 설정
// 3. 빌드 → Firestore Database → 데이터베이스 만들기 (위치: asia-northeast3 서울 추천)
// 4. Firestore 규칙 탭에 동봉된 firestore.rules 내용을 붙여넣고 게시
// 5. 프로젝트 설정 → 내 앱 → 웹(</>) 추가 후 아래 firebaseConfig 값을 채우고 주석을 해제하세요.

window.HUB_FIREBASE_CONFIG = null;

/*
window.HUB_FIREBASE_CONFIG = {
  apiKey: "여기에_apiKey_입력",
  authDomain: "프로젝트ID.firebaseapp.com",
  projectId: "프로젝트ID",
  storageBucket: "프로젝트ID.firebasestorage.app",
  messagingSenderId: "숫자ID",
  appId: "1:숫자:web:해시"
};
*/

// 관리자 UID 목록 (선택사항: 게시글/댓글 관리 권한을 줄 본인 익명 UID 또는 계정 UID)
window.HUB_ADMIN_UIDS = [];
