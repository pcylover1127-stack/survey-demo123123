// 문항을 바꾸려면 이 파일만 고치세요. 설문·통계·보고서가 함께 바뀝니다.
export const QUESTIONS = [
  { id: 'q1', text: '교육 내용에 만족하시나요?', short: '교육 내용' },
  { id: 'q2', text: '강사님의 설명에 만족하시나요?', short: '강사' },
  { id: 'q3', text: '직접 정리해 보는 실습이 도움이 되었나요?', short: '실습' },
  { id: 'q4', text: '교육 일정과 장소는 편리했나요?', short: '일정·장소' },
  { id: 'q5', text: '교육 후 생활 공간이 달라졌나요?', short: '생활 변화' },
  { id: 'q6', text: '다른 분께 이 교육을 추천하고 싶으신가요?', short: '추천 의향' },
];

// 1점부터 5점까지의 글자
export const SCALE = ['전혀 아니다', '아니다', '보통이다', '그렇다', '매우 그렇다'];

export const AGES = ['40대 이하', '50대', '60대', '70대', '80대 이상'];

export const ATTENDS = ['모두 참여', '절반 이상', '절반 미만'];

// 주관식 글자 수 한도
export const MAX_TEXT = 200;
