import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig, Easing } from 'remotion';

const SANS = "'Noto Sans KR','Malgun Gothic',sans-serif";
const SERIF = "Georgia,'Times New Roman',serif";
const X = 10; // 장면 겹침(프레임)

// ── 장면 타이밍 (30fps) ──
const T = {
  intro: [0, 100],
  same: [90, 110],
  season: (i: number) => [190 + i * 108, 118] as const,
  mocks: [622, 150],
  outro: [762, 138],
} as const;
export const TOTAL = 900;

const SEASONS = [
  { no: '0', name: 'LOG IN 1·2', cover: 's0-login.jpg', role: '기초 다지기', sub: '노베이스도 처음부터 차근차근',
    bg: 'linear-gradient(165deg,#a8ecdc 0%,#8fd3f0 100%)', ink: '#123a44', dim: '#2f6370', pill: '#ffffffaa' },
  { no: '1', name: 'Arcane', cover: 's1-arcane.jpg', role: '유형별 기출 완성', sub: '겨울방학, 첫 시즌',
    bg: 'linear-gradient(165deg,#bfe6f8 0%,#7cc4ea 100%)', ink: '#0f3550', dim: '#2e5f7d', pill: '#ffffffaa' },
  { no: '2', name: 'Authentic', cover: 's2-authentic.jpg', role: '고난도 유형 정복', sub: '1등급을 가르는 문항까지',
    bg: 'linear-gradient(165deg,#b9a8f2 0%,#6c4fcf 100%)', ink: '#ffffff', dim: '#ece6ff', pill: '#ffffff33' },
  { no: '3', name: 'Destiny', cover: 's3-destiny.jpg', role: '실전 완성', sub: '수능 직전, 실전 모의고사로 마무리',
    bg: 'linear-gradient(165deg,#34387a 0%,#0d1233 100%)', ink: '#ffffff', dim: '#c9cdf2', pill: '#ffffff26' },
];

// ── 공통 도우미 ──
const rise = (f: number, start: number, dist = 40, dur = 18) => {
  const p = interpolate(f, [start, start + dur], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
  return { opacity: p, transform: `translateY(${(1 - p) * dist}px)` };
};

const Scene: React.FC<{ dur: number; first?: boolean; last?: boolean; bg: string; children: React.ReactNode }> = ({ dur, first, last, bg, children }) => {
  const f = useCurrentFrame();
  // 들어오는 장면만 위에서 서서히 나타난다(나가는 장면은 그대로 두어 화면이 탁해지지 않게)
  const o = first ? 1 : interpolate(f, [0, X], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return <AbsoluteFill style={{ background: bg, opacity: o, fontFamily: SANS, overflow: 'hidden' }}>{children}</AbsoluteFill>;
};

const Rings: React.FC<{ color: string }> = ({ color }) => {
  const f = useCurrentFrame();
  return (
    <AbsoluteFill style={{ alignItems: 'center', justifyContent: 'center' }}>
      {[720, 980, 1240].map((d, i) => (
        <div key={d} style={{ position: 'absolute', width: d, height: d, borderRadius: '50%', border: `2px ${i === 1 ? 'dashed' : 'solid'} ${color}`,
          top: 330 - d / 2 + 400, transform: `rotate(${f * (i % 2 ? -0.15 : 0.1)}deg)` }} />
      ))}
    </AbsoluteFill>
  );
};

// ── 1. 인트로 ──
const Intro: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - 4, fps, config: { damping: 14 } });
  return (
    <Scene dur={T.intro[1]} first bg="radial-gradient(circle at 50% 35%,#1f5a40 0%,#0e2a1f 70%)">
      <Rings color="rgba(255,255,255,.08)" />
      <div style={{ position: 'absolute', left: 540 - 150, top: 580, width: 300, height: 300, borderRadius: '50%', border: '4px solid rgba(233,235,232,.85)', boxShadow: '0 0 60px rgba(185,232,207,.35)', transform: `scale(${s})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Img src={staticFile('logo.png')} style={{ width: 268 }} /></div>
      <div style={{ position: 'absolute', top: 920, width: '100%', textAlign: 'center', color: '#b9e8cf', fontSize: 44, letterSpacing: 14, fontWeight: 600, ...rise(f, 18) }}>
        T&amp;BEDU 고등부
      </div>
      <div style={{ position: 'absolute', top: 1030, width: '100%', textAlign: 'center', color: '#fff', fontSize: 116, fontWeight: 800, lineHeight: 1.25, letterSpacing: -2, ...rise(f, 30, 60, 22) }}>
        수능까지,<br />한 단계씩.
      </div>
    </Scene>
  );
};

// ── 2. 영어도 수학도 같은 이름으로 ──
const Same: React.FC = () => {
  const f = useCurrentFrame();
  const chip = (label: string, color: string, d: number) => (
    <span style={{ display: 'inline-block', padding: '14px 40px', borderRadius: 999, background: color, color: '#fff', fontSize: 58, fontWeight: 800, margin: '0 12px', ...rise(f, d, 30) }}>{label}</span>
  );
  const names = ['LOG IN', 'Arcane', 'Authentic', 'Destiny'];
  const colors = ['#2a9d8f', '#3b8fc4', '#6c4fcf', '#2a2f6e'];
  return (
    <Scene dur={T.same[1]} bg="linear-gradient(180deg,#f7f5f0 0%,#ece8df 100%)">
      <div style={{ position: 'absolute', top: 330, width: '100%', textAlign: 'center' }}>
        {chip('영어', '#3b6fd8', 8)}{chip('수학', '#1f8a5b', 16)}
      </div>
      <div style={{ position: 'absolute', top: 480, width: '100%', textAlign: 'center', color: '#1d2230', fontSize: 92, fontWeight: 800, lineHeight: 1.3, letterSpacing: -2, ...rise(f, 24, 40, 20) }}>
        같은 이름의<br />시즌으로 갑니다
      </div>
      <div style={{ position: 'absolute', top: 860, width: '100%' }}>
        {names.map((n, i) => (
          <div key={n} style={{ textAlign: 'center', marginBottom: 26, ...rise(f, 44 + i * 9, 30, 16) }}>
            <span style={{ fontFamily: SANS, fontSize: 30, fontWeight: 700, color: '#8a8578', letterSpacing: 6, marginRight: 26 }}>SEASON {i}</span>
            <span style={{ fontFamily: SERIF, fontSize: 104, color: colors[i] }}>{n}</span>
          </div>
        ))}
      </div>
    </Scene>
  );
};

// ── 3. 시즌 한 권씩 ──
const Season: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const d = SEASONS[i];
  const dur = T.season(i)[1];
  const s = spring({ frame: f - 4, fps, config: { damping: 16, mass: 0.9 } });
  const drift = interpolate(f, [0, dur], [1, 1.035]);
  const light = i < 2;
  return (
    <Scene dur={dur} bg={d.bg}>
      <div style={{ position: 'absolute', right: -40, top: 1020, fontFamily: SERIF, fontSize: 900, lineHeight: 1, color: light ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.06)' }}>{d.no}</div>
      {/* 진행 레일 */}
      <div style={{ position: 'absolute', top: 150, left: 120, right: 120, display: 'flex', alignItems: 'center', ...rise(f, 2, 0, 10) }}>
        {SEASONS.map((x, k) => (
          <React.Fragment key={k}>
            <div style={{ width: k === i ? 34 : 18, height: k === i ? 34 : 18, borderRadius: '50%', flex: 'none',
              background: k <= i ? d.ink : 'transparent', border: `3px solid ${d.ink}`, opacity: k === i ? 1 : 0.5 }} />
            {k < 3 && <div style={{ flex: 1, height: 3, background: d.ink, opacity: k < i ? 0.6 : 0.2, margin: '0 10px' }} />}
          </React.Fragment>
        ))}
      </div>
      <div style={{ position: 'absolute', top: 230, width: '100%', textAlign: 'center', ...rise(f, 6, 20) }}>
        <span style={{ display: 'inline-block', padding: '10px 34px', borderRadius: 999, background: d.pill, color: d.ink, fontSize: 34, fontWeight: 800, letterSpacing: 8 }}>SEASON {d.no}</span>
      </div>
      {/* 표지 */}
      <div style={{ position: 'absolute', left: 540 - 300, top: 340, width: 600, height: 849,
        transform: `translateY(${(1 - s) * 140}px) scale(${(0.9 + s * 0.1) * drift}) rotate(${(1 - s) * -4}deg)`, opacity: Math.min(1, s * 1.4),
        boxShadow: '0 40px 80px rgba(10,20,40,.35)', borderRadius: 10, overflow: 'hidden' }}>
        <Img src={staticFile(d.cover)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      </div>
      <div style={{ position: 'absolute', top: 1300, width: '100%', textAlign: 'center', fontFamily: SERIF, fontSize: 124, color: d.ink, letterSpacing: -1, ...rise(f, 16, 40) }}>{d.name}</div>
      <div style={{ position: 'absolute', top: 1470, width: '100%', textAlign: 'center', fontSize: 58, fontWeight: 800, color: d.ink, ...rise(f, 24, 30) }}>{d.role}</div>
      <div style={{ position: 'absolute', top: 1560, width: '100%', textAlign: 'center', fontSize: 40, fontWeight: 500, color: d.dim, ...rise(f, 30, 30) }}>{d.sub}</div>
      <div style={{ position: 'absolute', top: 1720, width: '100%', textAlign: 'center', fontSize: 32, fontWeight: 700, color: d.dim, letterSpacing: 4, ...rise(f, 36, 20) }}>영어 · 수학</div>
    </Scene>
  );
};

// ── 4. 함께 가는 모의고사·분석서 ──
const Mocks: React.FC = () => {
  const f = useCurrentFrame();
  const items = [
    { name: 'Burning', desc: 'T&B 자작 하프 모의고사', color: '#FF914D' },
    { name: 'Beyond', desc: 'T&B 자작 실전 모의고사', color: '#9d6bff' },
    { name: 'Core', desc: '고3 평가원 6·9월 분석', color: '#9fb0d0', cover: 'core.jpg' },
  ];
  return (
    <Scene dur={T.mocks[1]} bg="linear-gradient(170deg,#222a3d 0%,#0d111c 100%)">
      <div style={{ position: 'absolute', top: 300, width: '100%', textAlign: 'center', color: '#9aa6c2', fontSize: 38, fontWeight: 700, letterSpacing: 8, ...rise(f, 4, 20) }}>WITH THE SEASONS</div>
      <div style={{ position: 'absolute', top: 370, width: '100%', textAlign: 'center', color: '#fff', fontSize: 86, fontWeight: 800, lineHeight: 1.3, letterSpacing: -2, ...rise(f, 10, 30) }}>
        시즌과 함께 가는<br />모의고사 · 분석서
      </div>
      {items.map((it, k) => {
        const p = interpolate(f, [26 + k * 12, 46 + k * 12], [0, 1], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic) });
        return (
          <div key={it.name} style={{ position: 'absolute', left: 100, width: 880, top: 700 + k * 330, height: 290, borderRadius: 28,
            background: 'rgba(255,255,255,.06)', border: '2px solid rgba(255,255,255,.1)', overflow: 'hidden',
            opacity: p, transform: `translateX(${(1 - p) * 160}px)` }}>
            <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 14, background: it.color }} />
            <div style={{ position: 'absolute', left: 70, top: 58, fontFamily: SERIF, fontSize: 104, color: it.color }}>{it.name}</div>
            <div style={{ position: 'absolute', left: 74, top: 196, fontSize: 40, fontWeight: 600, color: '#dfe4f0' }}>{it.desc}</div>
            {it.cover && <Img src={staticFile(it.cover)} style={{ position: 'absolute', right: 50, top: 30, height: 230, borderRadius: 6, boxShadow: '0 10px 30px rgba(0,0,0,.4)' }} />}
          </div>
        );
      })}
    </Scene>
  );
};

// ── 5. 마무리 ──
const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: f - 6, fps, config: { damping: 14 } });
  const end = interpolate(f, [T.outro[1] - 24, T.outro[1]], [1, 0], { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' });
  return (
    <Scene dur={T.outro[1]} last bg="radial-gradient(circle at 50% 40%,#1f5a40 0%,#0e2a1f 72%)">
      <AbsoluteFill style={{ opacity: end }}>
        <Rings color="rgba(255,255,255,.07)" />
        <div style={{ position: 'absolute', top: 470, width: '100%', textAlign: 'center', color: '#b9e8cf', fontSize: 46, fontWeight: 700, letterSpacing: 10, ...rise(f, 4, 20) }}>겨울방학 개강</div>
        <div style={{ position: 'absolute', top: 560, width: '100%', textAlign: 'center', color: '#fff', fontFamily: SERIF, fontSize: 230, lineHeight: 1, ...rise(f, 10, 50, 20) }}>12.21</div>
        <div style={{ position: 'absolute', top: 860, width: '100%', textAlign: 'center', color: '#fff', fontSize: 62, fontWeight: 800, lineHeight: 1.45, ...rise(f, 22, 30) }}>
          고등부 영어 · 수학
        </div>
        <div style={{ position: 'absolute', top: 1090, width: '100%', textAlign: 'center', ...rise(f, 32, 20) }}>
          <span style={{ display: 'inline-block', padding: '18px 54px', borderRadius: 999, background: '#ffffff', color: '#0e2a1f', fontSize: 46, fontWeight: 800 }}>상담 접수 중</span>
        </div>
        <div style={{ position: 'absolute', left: 540 - 104, top: 1420, width: 208, height: 208, borderRadius: '50%', border: '4px solid rgba(233,235,232,.85)', boxShadow: '0 0 50px rgba(185,232,207,.3)', transform: `scale(${s})`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><Img src={staticFile('logo.png')} style={{ width: 184 }} /></div>
        <div style={{ position: 'absolute', top: 1650, width: '100%', textAlign: 'center', color: '#d9efe3', fontFamily: SERIF, fontSize: 54, letterSpacing: 8, ...rise(f, 40, 20) }}>T&amp;BEDU</div>
      </AbsoluteFill>
    </Scene>
  );
};

export const Lineup: React.FC = () => (
  <AbsoluteFill style={{ background: '#0e2a1f' }}>
    <Audio src={staticFile('bgm.wav')} volume={0.85} />
    <Sequence from={T.intro[0]} durationInFrames={T.intro[1]}><Intro /></Sequence>
    <Sequence from={T.same[0]} durationInFrames={T.same[1]}><Same /></Sequence>
    {SEASONS.map((_, i) => (
      <Sequence key={i} from={T.season(i)[0]} durationInFrames={T.season(i)[1]}><Season i={i} /></Sequence>
    ))}
    <Sequence from={T.mocks[0]} durationInFrames={T.mocks[1]}><Mocks /></Sequence>
    <Sequence from={T.outro[0]} durationInFrames={T.outro[1]}><Outro /></Sequence>
  </AbsoluteFill>
);
