# 정리수납 교육 만족도 조사 (survey-demo)

## 올리는 순서
1. 이 폴더 "안의 것"을 GitHub에 올려요.
2. Vercel에서 그 GitHub 저장소를 골라 배포해요.
3. Vercel 환경변수에 아래 6개를 넣어요 (Firebase 웹앱 설정에 있는 값).

| 이름 | 값 |
| --- | --- |
| VITE_FIREBASE_API_KEY | apiKey |
| VITE_FIREBASE_AUTH_DOMAIN | authDomain |
| VITE_FIREBASE_PROJECT_ID | projectId |
| VITE_FIREBASE_STORAGE_BUCKET | storageBucket |
| VITE_FIREBASE_MESSAGING_SENDER_ID | messagingSenderId |
| VITE_FIREBASE_APP_ID | appId |

## Firebase에서 할 일
- Firestore Database를 만들고, 보안 규칙에 안내받은 규칙을 붙여 넣어요.
- Authentication에서 "이메일/비밀번호"를 켜고, 담당자 계정을 하나 만들어요.

## 주소
- 설문: `/?c=회차번호`
- 관리: `/admin`

## 문항 바꾸기
`src/questions.js` 한 파일만 고치면 설문·통계·보고서가 함께 바뀌어요.
