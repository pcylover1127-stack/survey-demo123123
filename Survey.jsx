import { useEffect, useState } from 'react';
import { addDoc, collection, doc, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './firebase';
import { QUESTIONS, SCALE, AGES, ATTENDS, MAX_TEXT } from './questions';

const cohortId = new URLSearchParams(window.location.search).get('c');

function alreadyDone() {
  try {
    return !!cohortId && localStorage.getItem('done_' + cohortId) === '1';
  } catch (e) {
    return false;
  }
}

export default function Survey() {
  const [done, setDone] = useState(alreadyDone());
  const [loading, setLoading] = useState(!!cohortId && !alreadyDone());
  const [cohort, setCohort] = useState(null);
  const [scores, setScores] = useState({});
  const [age, setAge] = useState('');
  const [attend, setAttend] = useState('');
  const [good, setGood] = useState('');
  const [wish, setWish] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!cohortId || done) return;
    getDoc(doc(db, 'cohorts', cohortId))
      .then((snap) => {
        if (snap.exists()) setCohort({ id: snap.id, ...snap.data() });
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);

  if (done) {
    return (
      <div className="survey">
        <div className="card thanks">
          <div className="thanks-icon">🙏</div>
          <h2>응답해 주셔서 감사합니다</h2>
          <p>보내 주신 의견은 더 좋은 교육을 만드는 데 소중히 쓰겠습니다.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return <div className="center-msg">불러오는 중…</div>;
  }

  if (!cohort) {
    return (
      <div className="survey">
        <div className="card thanks">
          <h2>설문을 찾을 수 없어요</h2>
          <p>받으신 링크가 맞는지 담당자에게 확인해 주세요.</p>
        </div>
      </div>
    );
  }

  async function submit() {
    if (sending) return;
    const allScored = QUESTIONS.every((q) => scores[q.id]);
    if (!allScored || !age || !attend) {
      setError('별표(*) 문항에 모두 답해 주세요.');
      return;
    }
    setError('');
    setSending(true);
    try {
      const data = { cohortId: cohort.id };
      QUESTIONS.forEach((q) => {
        data[q.id] = Number(scores[q.id]);
      });
      data.age = age;
      data.attend = attend;
      data.good = good.trim().slice(0, MAX_TEXT);
      data.wish = wish.trim().slice(0, MAX_TEXT);
      data.createdAt = serverTimestamp();
      await addDoc(collection(db, 'responses'), data);
      try {
        localStorage.setItem('done_' + cohort.id, '1');
      } catch (e) {
        // 저장이 막힌 휴대폰이어도 계속 진행
      }
      setDone(true);
    } catch (e) {
      setError('보내지 못했어요. 잠시 뒤 다시 눌러 주세요.');
      setSending(false);
    }
  }

  const n = QUESTIONS.length;

  return (
    <div className="survey">
      <div className="hero">
        <div className="hero-org">{cohort.org || '우리 기관'}</div>
        <h1>{cohort.course} 만족도 조사</h1>
        <div className="hero-meta">
          {cohort.round} · {cohort.start} ~ {cohort.end}
        </div>
      </div>

      <div className="notice">
        이름·전화번호는 묻지 않아요(익명). 응답은 교육을 좋게 만드는 데만 쓰고, 사업이 끝나면 1년 뒤
        지웁니다. 1분이면 끝나요.
      </div>

      {QUESTIONS.map((q, i) => (
        <div className="card" key={q.id}>
          <div className="q-title">
            {i + 1}. {q.text} <span className="req">*</span>
          </div>
          <div className="scale">
            {SCALE.map((label, k) => {
              const v = k + 1;
              return (
                <button
                  type="button"
                  key={v}
                  className={'scale-btn' + (scores[q.id] === v ? ' on' : '')}
                  onClick={() => setScores({ ...scores, [q.id]: v })}
                >
                  <span className="scale-num">{v}</span>
                  <span className="scale-label">{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="card">
        <div className="q-title">
          {n + 1}. 연령대를 골라 주세요. <span className="req">*</span>
        </div>
        <div className="pills">
          {AGES.map((a) => (
            <button
              type="button"
              key={a}
              className={'pill' + (age === a ? ' on' : '')}
              onClick={() => setAge(a)}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="q-title">
          {n + 2}. 교육에 얼마나 참여하셨나요? <span className="req">*</span>
        </div>
        <div className="pills">
          {ATTENDS.map((a) => (
            <button
              type="button"
              key={a}
              className={'pill' + (attend === a ? ' on' : '')}
              onClick={() => setAttend(a)}
            >
              {a}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="q-title">{n + 3}. 좋았던 점을 자유롭게 써 주세요.</div>
        <textarea
          className="textbox"
          rows={4}
          maxLength={MAX_TEXT}
          placeholder="200자까지"
          value={good}
          onChange={(e) => setGood(e.target.value)}
        />
      </div>

      <div className="card">
        <div className="q-title">{n + 4}. 바라는 점이나 아쉬웠던 점을 써 주세요.</div>
        <textarea
          className="textbox"
          rows={4}
          maxLength={MAX_TEXT}
          placeholder="200자까지"
          value={wish}
          onChange={(e) => setWish(e.target.value)}
        />
      </div>

      {error && <div className="error">{error}</div>}

      <button type="button" className="btn big" onClick={submit} disabled={sending}>
        {sending ? '보내는 중…' : '제출하기'}
      </button>
    </div>
  );
}
