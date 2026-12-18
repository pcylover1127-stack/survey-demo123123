import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import {
  addDoc,
  collection,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import QRCode from 'qrcode';
import { auth, db } from './firebase';
import { QUESTIONS, AGES } from './questions';

/* ---------- 작은 도구들 ---------- */

const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const pad = (v) => String(v).padStart(2, '0');

function fmtDate(ts) {
  if (!ts || !ts.toDate) return '';
  const d = ts.toDate();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

function todayText() {
  const d = new Date();
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`;
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch (e) {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (e2) {
      ok = false;
    }
    document.body.removeChild(ta);
    return ok;
  }
}

function safeName(s) {
  return String(s || '').replace(/[\\/:*?"<>|]/g, '_');
}

function computeStats(responses, cohort) {
  const n = responses.length;
  const perQ = QUESTIONS.map((q) => {
    const scores = responses.map((r) => Number(r[q.id])).filter((x) => x >= 1 && x <= 5);
    const dist = [1, 2, 3, 4, 5].map((s) => scores.filter((x) => x === s).length);
    return {
      ...q,
      avg: mean(scores),
      dist,
      high: pct(scores.filter((x) => x >= 4).length, scores.length),
    };
  });
  const overall = mean(perQ.map((q) => q.avg));
  const cap = Number(cohort.capacity) || 0;
  const rate = cap > 0 ? Math.round((n / cap) * 100) : null;
  const byAge = AGES.map((a) => {
    const rs = responses.filter((r) => r.age === a);
    return {
      age: a,
      count: rs.length,
      avg: mean(rs.map((r) => mean(QUESTIONS.map((q) => Number(r[q.id]))))),
    };
  }).filter((x) => x.count > 0);
  const goods = responses.map((r) => (r.good || '').trim()).filter(Boolean);
  const wishes = responses.map((r) => (r.wish || '').trim()).filter(Boolean);
  return { n, perQ, overall, rate, byAge, goods, wishes, cap };
}

function downloadCsv(cohort, responses) {
  const esc = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
  const head = [
    '응답일시',
    ...QUESTIONS.map((q) => q.short),
    '연령대',
    '참여 정도',
    '좋았던 점',
    '바라는 점',
  ];
  const rows = responses
    .slice()
    .reverse()
    .map((r) => [
      fmtDate(r.createdAt),
      ...QUESTIONS.map((q) => r[q.id]),
      r.age,
      r.attend,
      r.good,
      r.wish,
    ]);
  const text = [head, ...rows].map((row) => row.map(esc).join(',')).join('\r\n');
  const blob = new Blob(['\uFEFF' + text], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName(cohort.course)}_${safeName(cohort.round)}_응답.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/* ---------- 세로 막대그래프 ---------- */

function BarChart({ items, max }) {
  const top = max || Math.max(...items.map((i) => i.value), 1);
  return (
    <div className="bars">
      {items.map((it) => (
        <div className="bar-col" key={it.label}>
          <div className="bar-val">{it.display}</div>
          <div className="bar-track">
            <div className="bar" style={{ height: `${(it.value / top) * 100}%` }} />
          </div>
          <div className="bar-label">{it.label}</div>
        </div>
      ))}
    </div>
  );
}

/* ---------- 로그인 ---------- */

function Login() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function go(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await signInWithEmailAndPassword(auth, email.trim(), pw);
    } catch (err) {
      setError('이메일이나 비밀번호가 맞지 않아요.');
      setBusy(false);
    }
  }

  return (
    <div className="login-wrap">
      <form className="card login" onSubmit={go}>
        <h1>만족도 조사 관리</h1>
        <p>담당자만 들어올 수 있어요.</p>
        <label className="field">
          <span>담당자 이메일</span>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>비밀번호</span>
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        {error && <div className="error">{error}</div>}
        <button type="submit" className="btn big" disabled={busy}>
          로그인
        </button>
      </form>
    </div>
  );
}

/* ---------- 새 회차 만들기 ---------- */

function NewCohort({ onSaved, onCancel }) {
  const [f, setF] = useState({
    org: '',
    course: '정리수납 교육',
    round: '',
    start: '',
    end: '',
    capacity: '',
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  async function save() {
    if (!f.course.trim() || !f.round.trim() || !f.start || !f.end) {
      setError('별표(*) 칸을 모두 채워 주세요.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const ref = await addDoc(collection(db, 'cohorts'), {
        org: f.org.trim(),
        course: f.course.trim(),
        round: f.round.trim(),
        start: f.start,
        end: f.end,
        capacity: f.capacity ? Number(f.capacity) : null,
        createdAt: serverTimestamp(),
      });
      onSaved(ref.id);
    } catch (e) {
      setError('저장하지 못했어요. 다시 눌러 주세요.');
      setBusy(false);
    }
  }

  return (
    <div className="card form">
      <h2>새 회차 만들기</h2>
      <label className="field">
        <span>기관 이름</span>
        <input value={f.org} onChange={set('org')} placeholder="예: 행복나눔복지관" />
      </label>
      <label className="field">
        <span>
          과정명 <b className="req">*</b>
        </span>
        <input value={f.course} onChange={set('course')} />
      </label>
      <label className="field">
        <span>
          회차 <b className="req">*</b>
        </span>
        <input value={f.round} onChange={set('round')} placeholder="예: 2026년 3기" />
      </label>
      <div className="two">
        <label className="field">
          <span>
            시작일 <b className="req">*</b>
          </span>
          <input type="date" value={f.start} onChange={set('start')} />
        </label>
        <label className="field">
          <span>
            종료일 <b className="req">*</b>
          </span>
          <input type="date" value={f.end} onChange={set('end')} />
        </label>
      </div>
      <label className="field">
        <span>정원(명)</span>
        <input type="number" min="0" value={f.capacity} onChange={set('capacity')} />
        <small>응답률 계산에 써요</small>
      </label>
      {error && <div className="error">{error}</div>}
      <div className="row">
        <button type="button" className="btn" onClick={save} disabled={busy}>
          저장
        </button>
        <button type="button" className="btn ghost" onClick={onCancel}>
          취소
        </button>
      </div>
    </div>
  );
}

/* ---------- 탭 ① 링크·QR·카톡 ---------- */

function LinkTab({ cohort, stats }) {
  const [qr, setQr] = useState('');
  const [copied, setCopied] = useState('');
  const link = `${window.location.origin}/?c=${cohort.id}`;
  const kakao = `[${cohort.org || '우리 기관'}] ${cohort.course} 만족도 조사\n\n${cohort.round} 교육에 함께해 주셔서 감사합니다.\n더 좋은 교육을 위해 1분만 의견을 들려주세요.\n(이름·전화번호는 묻지 않아요)\n\n👉 ${link}`;

  useEffect(() => {
    QRCode.toDataURL(link, { width: 320, margin: 2 })
      .then(setQr)
      .catch(() => setQr(''));
  }, [link]);

  async function doCopy(key, text) {
    await copyText(text);
    setCopied(key);
    setTimeout(() => setCopied(''), 1500);
  }

  function saveQr() {
    const a = document.createElement('a');
    a.href = qr;
    a.download = `${safeName(cohort.course)}_${safeName(cohort.round)}_QR.png`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  return (
    <div className="link-grid">
      <div>
        <div className="card">
          <h3>설문 링크</h3>
          <div className="box mono">{link}</div>
          <button type="button" className="btn" onClick={() => doCopy('link', link)}>
            {copied === 'link' ? '복사했어요 ✔' : '링크 복사'}
          </button>
        </div>
        <div className="card">
          <h3>카톡으로 보낼 문구</h3>
          <div className="box pre">{kakao}</div>
          <button type="button" className="btn" onClick={() => doCopy('kakao', kakao)}>
            {copied === 'kakao' ? '복사했어요 ✔' : '카톡 문구 복사'}
          </button>
        </div>
      </div>
      <div className="card qr-card">
        <h3>QR코드 (교육장에 붙이기)</h3>
        {qr && <img className="qr" src={qr} alt="QR코드" />}
        <button type="button" className="btn" onClick={saveQr} disabled={!qr}>
          QR 그림 내려받기
        </button>
        <p className="count">
          지금까지 응답 {stats.n}명 · 응답률 {stats.rate === null ? '-' : `${stats.rate}%`}
        </p>
      </div>
    </div>
  );
}

/* ---------- 탭 ② 통계 ---------- */

function StatsTab({ cohort, responses, stats }) {
  return (
    <div>
      <div className="num-cards">
        <div className="card num">
          <div className="num-label">응답 수</div>
          <div className="num-val">{stats.n}명</div>
        </div>
        <div className="card num">
          <div className="num-label">응답률</div>
          <div className="num-val">{stats.rate === null ? '-' : `${stats.rate}%`}</div>
        </div>
        <div className="card num">
          <div className="num-label">전체 만족도 평균</div>
          <div className="num-val">{stats.overall.toFixed(1)}점</div>
          <div className="num-sub">5점 만점</div>
        </div>
        <div className="card num">
          <div className="num-label">{QUESTIONS[0].short} 만족(4~5점)</div>
          <div className="num-val">{stats.perQ[0].high}%</div>
        </div>
      </div>

      <div className="card">
        <h3>문항별 평균 (5점 만점)</h3>
        <BarChart
          max={5}
          items={stats.perQ.map((q) => ({
            label: q.short,
            value: q.avg,
            display: q.avg.toFixed(1),
          }))}
        />
      </div>

      <div className="mini-grid">
        {stats.perQ.map((q) => (
          <div className="card" key={q.id}>
            <h4>
              {q.short} 평균 {q.avg.toFixed(1)}
            </h4>
            <BarChart
              items={q.dist.map((c, i) => ({
                label: `${i + 1}점`,
                value: c,
                display: `${c}명`,
              }))}
            />
          </div>
        ))}
      </div>

      <div className="card">
        <h3>연령대별 평균</h3>
        <BarChart
          max={5}
          items={stats.byAge.map((a) => ({
            label: `${a.age} (${a.count}명)`,
            value: a.avg,
            display: a.avg.toFixed(1),
          }))}
        />
      </div>

      <button type="button" className="btn" onClick={() => downloadCsv(cohort, responses)}>
        엑셀(CSV) 내려받기
      </button>
    </div>
  );
}

/* ---------- 탭 ③ 주관식 ---------- */

function TextTab({ stats }) {
  return (
    <div className="text-grid">
      <div className="card">
        <h3>좋았던 점</h3>
        {stats.goods.length === 0 && <p className="muted">쓴 글이 없어요.</p>}
        {stats.goods.map((t, i) => (
          <div className="opinion" key={i}>
            {t}
          </div>
        ))}
      </div>
      <div className="card">
        <h3>바라는 점</h3>
        {stats.wishes.length === 0 && <p className="muted">쓴 글이 없어요.</p>}
        {stats.wishes.map((t, i) => (
          <div className="opinion" key={i}>
            {t}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------- 탭 ④ 결과보고서 ---------- */

function ReportTab({ cohort, stats }) {
  const [mine, setMine] = useState('');
  const [plan, setPlan] = useState('');
  const resp =
    `${stats.n}명` +
    (stats.cap > 0 ? ` (정원 ${stats.cap}명 · 응답률 ${stats.rate}%)` : '');

  return (
    <div>
      <div className="report-note no-print">
        <span>
          아래 두 칸에 의견을 쓰고 인쇄를 누른 뒤, 프린터를 PDF로 저장으로 고르면 보고서 파일이
          만들어져요.
        </span>
        <button type="button" className="btn" onClick={() => window.print()}>
          인쇄 / PDF 저장
        </button>
      </div>

      <div className="report-paper">
        <h1 className="report-title">{cohort.course} 만족도 조사 결과보고</h1>

        <table className="report-table info">
          <tbody>
            <tr>
              <th>사업명</th>
              <td>
                {cohort.course} ({cohort.round})
              </td>
            </tr>
            <tr>
              <th>기관</th>
              <td>{cohort.org || '-'}</td>
            </tr>
            <tr>
              <th>교육 기간</th>
              <td>
                {cohort.start} ~ {cohort.end}
              </td>
            </tr>
            <tr>
              <th>조사 방법</th>
              <td>온라인 설문(카카오톡 링크), 익명</td>
            </tr>
            <tr>
              <th>응답 수</th>
              <td>{resp}</td>
            </tr>
            <tr>
              <th>전체 만족도</th>
              <td>{stats.overall.toFixed(1)}점 / 5점</td>
            </tr>
          </tbody>
        </table>

        <h2 className="report-h">1. 문항별 결과</h2>
        <table className="report-table">
          <thead>
            <tr>
              <th>문항</th>
              <th>평균</th>
              <th>4~5점 비율</th>
            </tr>
          </thead>
          <tbody>
            {stats.perQ.map((q) => (
              <tr key={q.id}>
                <td>{q.short}</td>
                <td className="c">{q.avg.toFixed(1)}</td>
                <td className="c">{q.high}%</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="report-chart">
          <BarChart
            max={5}
            items={stats.perQ.map((q) => ({
              label: q.short,
              value: q.avg,
              display: q.avg.toFixed(1),
            }))}
          />
        </div>

        <h2 className="report-h">2. 이용자 의견</h2>
        <div className="report-opinions">
          <div>
            <h4>좋았던 점</h4>
            {stats.goods.slice(0, 4).map((t, i) => (
              <div className="opinion" key={i}>
                {t}
              </div>
            ))}
          </div>
          <div>
            <h4>바라는 점</h4>
            {stats.wishes.slice(0, 4).map((t, i) => (
              <div className="opinion" key={i}>
                {t}
              </div>
            ))}
          </div>
        </div>

        <h2 className="report-h">3. 담당자 의견</h2>
        <textarea
          className="textbox report-text"
          rows={4}
          placeholder="결과를 보고 느낀 점을 써 주세요."
          value={mine}
          onChange={(e) => setMine(e.target.value)}
        />

        <h2 className="report-h">4. 개선 계획</h2>
        <textarea
          className="textbox report-text"
          rows={4}
          placeholder="다음 회차에 바꿀 점을 써 주세요."
          value={plan}
          onChange={(e) => setPlan(e.target.value)}
        />

        <div className="report-foot">작성일 {todayText()} · 담당자 ____________ (인)</div>
      </div>
    </div>
  );
}

/* ---------- 로그인 뒤 화면 ---------- */

const TABS = [
  ['link', '① 링크·QR·카톡'],
  ['stats', '② 통계'],
  ['text', '③ 주관식'],
  ['report', '④ 결과보고서'],
];

function Dashboard({ user }) {
  const [cohorts, setCohorts] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState('link');
  const [responses, setResponses] = useState([]);

  useEffect(() => {
    const q = query(collection(db, 'cohorts'), orderBy('createdAt', 'desc'));
    return onSnapshot(
      q,
      (snap) => setCohorts(snap.docs.map((d) => ({ id: d.id, ...d.data() }))),
      () => setCohorts([])
    );
  }, []);

  const current = cohorts.find((c) => c.id === selectedId) || cohorts[0] || null;
  const currentId = current ? current.id : null;

  useEffect(() => {
    setResponses([]);
    if (!currentId) return undefined;
    const q = query(collection(db, 'responses'), where('cohortId', '==', currentId));
    return onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        const ms = (r) => (r.createdAt && r.createdAt.toMillis ? r.createdAt.toMillis() : Infinity);
        list.sort((a, b) => ms(b) - ms(a));
        setResponses(list);
      },
      () => setResponses([])
    );
  }, [currentId]);

  function pick(id) {
    setSelectedId(id);
    setCreating(false);
    setTab('link');
  }

  const stats = current ? computeStats(responses, current) : null;

  function body() {
    if (tab === 'link') return <LinkTab cohort={current} stats={stats} />;
    if (stats.n === 0) {
      return (
        <div className="card empty">
          아직 응답이 없어요. ① 탭에서 링크를 카톡으로 보내 보세요.
        </div>
      );
    }
    if (tab === 'stats') return <StatsTab cohort={current} responses={responses} stats={stats} />;
    if (tab === 'text') return <TextTab stats={stats} />;
    return <ReportTab key={current.id} cohort={current} stats={stats} />;
  }

  return (
    <div>
      <div className="topbar no-print">
        <div className="topbar-title">정리수납 만족도 조사 관리</div>
        <div className="topbar-user">
          <span>{user.email}</span>
          <button type="button" className="btn light" onClick={() => signOut(auth)}>
            로그아웃
          </button>
        </div>
      </div>

      <div className="admin-body">
        <div className="sidebar no-print">
          <button
            type="button"
            className="btn wide"
            onClick={() => {
              setCreating(true);
            }}
          >
            + 새 회차 만들기
          </button>
          {cohorts.map((c) => (
            <button
              type="button"
              key={c.id}
              className={'cohort-card' + (!creating && current && current.id === c.id ? ' on' : '')}
              onClick={() => pick(c.id)}
            >
              <div className="cohort-course">{c.course}</div>
              <div className="cohort-sub">
                {c.round} · {c.start}
              </div>
            </button>
          ))}
        </div>

        <div className="main">
          {creating ? (
            <NewCohort onSaved={pick} onCancel={() => setCreating(false)} />
          ) : !current ? (
            <div className="card empty">왼쪽의 [+ 새 회차 만들기]를 눌러 시작해 보세요.</div>
          ) : (
            <div>
              <div className="main-head no-print">
                <h2>
                  {current.course} {current.round} · {current.start} ~ {current.end}
                </h2>
                <div className="tabs">
                  {TABS.map(([k, label]) => (
                    <button
                      type="button"
                      key={k}
                      className={'tab' + (tab === k ? ' on' : '')}
                      onClick={() => setTab(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {body()}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function Admin() {
  const [user, setUser] = useState(undefined);

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u)), []);

  if (user === undefined) return <div className="center-msg">불러오는 중…</div>;
  if (!user) return <Login />;
  return <Dashboard user={user} />;
}
