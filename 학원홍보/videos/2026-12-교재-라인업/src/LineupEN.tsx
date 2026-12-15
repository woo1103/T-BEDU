import React from 'react';
import { AbsoluteFill, Audio, Img, Sequence, interpolate, staticFile, useCurrentFrame, Easing } from 'remotion';

// 영어 전용 · 세련된 버전
// 원칙: 표지가 주인공. 시즌 이름은 화면을 넘치는 큰 글자로 뒤에서 천천히 흐른다.
// 움직임 문법은 하나 — 아래에서 위로 닫히는 색 면 전환 + expo-out.
const KR = "'Noto Sans KR','Malgun Gothic',sans-serif";
const LAT = "Bahnschrift,'Segoe UI',sans-serif";
const INK = '#14161B';
const PAPER = '#F4F6F8';
const ease = Easing.bezier(0.16, 1, 0.3, 1);
const W = 22; // 전환 길이(프레임)

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;
const p = (f: number, a: number, b: number) => interpolate(f, [a, b], [0, 1], { ...clamp, easing: ease });

// 글자 줄이 아래에서 마스크를 뚫고 올라오는 등장
const Line: React.FC<{ f: number; at: number; children: React.ReactNode; style?: React.CSSProperties }> = ({ f, at, children, style }) => {
  const k = p(f, at, at + 24);
  return (
    <div style={{ overflow: 'hidden', ...style }}>
      <div style={{ transform: `translateY(${(1 - k) * 105}%)` }}>{children}</div>
    </div>
  );
};

// 장면: 아래에서 위로 색 면이 덮으며 들어온다
const Scene: React.FC<{ bg: string; first?: boolean; children: React.ReactNode }> = ({ bg, first, children }) => {
  const f = useCurrentFrame();
  const k = first ? 1 : p(f, 0, W);
  return (
    <AbsoluteFill style={{ background: bg, clipPath: `inset(${(1 - k) * 100}% 0 0 0)`, fontFamily: KR, overflow: 'hidden' }}>
      {children}
    </AbsoluteFill>
  );
};

const SEASONS = [
  { no: 0, name: 'LOG IN', vol: '1·2', cover: 's0-login.jpg', role: '기초를 다시 세웁니다', sub: '문장 구조부터, 고1·고2 학평까지',
    bg: '#CDEBE4', ink: '#0F3A38', soft: '#5C8A85', glow: '#9EDBD0' },
  { no: 1, name: 'Arcane', cover: 's1-arcane.jpg', role: '유형별 기출을 완성합니다', sub: '겨울방학에 시작하는 첫 시즌',
    bg: '#D3E7F4', ink: '#0E3452', soft: '#5A7F99', glow: '#A5CFEA' },
  { no: 2, name: 'Authentic', cover: 's2-authentic.jpg', role: '고난도 유형을 넘습니다', sub: '함축, 빈칸, 순서, 삽입',
    bg: '#E2DBF6', ink: '#33246F', soft: '#7A6CB0', glow: '#BFAEF0' },
  { no: 3, name: 'Destiny', cover: 's3-destiny.jpg', role: '실전으로 마무리합니다', sub: '수능 직전, 실전 모의고사와 함께',
    bg: '#181B3A', ink: '#EEF0FF', soft: '#9EA4D6', glow: '#4B4FA8' },
];

const T = { open: [0, 110], season: (i: number) => [100 + i * 120, 132] as const, mocks: [580, 170], outro: [740, 160] };
export const TOTAL_EN = 900;

// ── 오프닝 ──
const Open: React.FC = () => {
  const f = useCurrentFrame();
  return (
    <Scene bg={PAPER} first>
      <Img src={staticFile('logo.png')} style={{ position: 'absolute', left: 96, top: 110, width: 76, opacity: p(f, 0, 16) }} />
      <div style={{ position: 'absolute', left: 196, top: 128, fontFamily: LAT, fontSize: 34, color: INK, opacity: p(f, 4, 20), letterSpacing: 1 }}>T&amp;BEDU</div>
      <div style={{ position: 'absolute', left: 96, top: 700, color: INK, fontSize: 132, fontWeight: 300, lineHeight: 1.18, letterSpacing: -5 }}>
        <Line f={f} at={8}>읽는 힘은</Line>
        <Line f={f} at={18}><span style={{ fontWeight: 800 }}>순서대로</span></Line>
        <Line f={f} at={28}>쌓입니다</Line>
      </div>
      <div style={{ position: 'absolute', left: 100, top: 1220, color: '#5D6470', fontSize: 40, fontWeight: 400, lineHeight: 1.6, opacity: p(f, 44, 64) }}>
        T&amp;BEDU 고등부 영어<br />시즌별 교재 라인업
      </div>
      {/* 다음 장면을 예고하는 네 칸 */}
      <div style={{ position: 'absolute', left: 100, right: 100, bottom: 180, display: 'flex', gap: 14 }}>
        {SEASONS.map((s, i) => (
          <div key={i} style={{ flex: 1, height: 10, borderRadius: 5, background: s.glow, transform: `scaleX(${p(f, 56 + i * 6, 80 + i * 6)})`, transformOrigin: 'left' }} />
        ))}
      </div>
    </Scene>
  );
};

// ── 시즌 ──
const Season: React.FC<{ i: number }> = ({ i }) => {
  const f = useCurrentFrame();
  const d = SEASONS[i];
  const dur = T.season(i)[1];
  const up = p(f, 8, 40);
  const tilt = interpolate(f, [0, dur], [-9, 3]);
  const ticker = interpolate(f, [0, dur], [80, -380]);
  return (
    <Scene bg={d.bg}>
      {/* 빛 번짐 */}
      <div style={{ position: 'absolute', left: 140, top: 260, width: 800, height: 800, borderRadius: '50%', background: d.glow, filter: 'blur(120px)', opacity: 0.85 }} />
      {/* 흐르는 큰 이름 */}
      <div style={{ position: 'absolute', top: 470, left: 0, whiteSpace: 'nowrap', transform: `translateX(${ticker}px)`,
        fontFamily: LAT, fontWeight: 700, fontSize: 420, lineHeight: 1, letterSpacing: -14, color: d.ink, opacity: 0.09 * p(f, 4, 30) }}>
        {d.name} {d.name}
      </div>
      {/* 진행 표시 */}
      <div style={{ position: 'absolute', left: 100, right: 100, top: 120, display: 'flex', gap: 14 }}>
        {SEASONS.map((_, k) => (
          <div key={k} style={{ flex: 1, height: 6, borderRadius: 3, background: d.ink, opacity: k === i ? 0.9 : k < i ? 0.35 : 0.12 }} />
        ))}
      </div>
      <div style={{ position: 'absolute', left: 100, top: 160, fontFamily: LAT, fontSize: 36, color: d.soft, opacity: p(f, 6, 24) }}>Season {d.no}</div>
      {/* 표지 */}
      <div style={{ position: 'absolute', left: 540 - 280, top: 300, width: 560, height: 792, perspective: 1800 }}>
        <div style={{ width: '100%', height: '100%', transform: `translateY(${(1 - up) * 260}px) rotateY(${tilt}deg) rotateX(${(1 - up) * 14}deg)`, opacity: up,
          boxShadow: `0 60px 90px -30px rgba(10,14,30,.45), 0 0 0 1px rgba(255,255,255,.25)`, borderRadius: 6, overflow: 'hidden' }}>
          <Img src={staticFile(d.cover)} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
        </div>
      </div>
      {/* 바닥 그림자 */}
      <div style={{ position: 'absolute', left: 300, width: 480, top: 1130, height: 40, borderRadius: '50%', background: 'rgba(10,14,30,.25)', filter: 'blur(24px)', opacity: up }} />
      {/* 글 */}
      <div style={{ position: 'absolute', left: 100, top: 1250, color: d.ink }}>
        <Line f={f} at={22} style={{ fontFamily: LAT, fontSize: 150, fontWeight: 600, letterSpacing: -5, lineHeight: 1.05 }}>
          {d.name}{d.vol && <span style={{ fontWeight: 300, fontSize: 96, marginLeft: 22, color: d.soft }}>{d.vol}</span>}
        </Line>
        <Line f={f} at={32} style={{ fontSize: 60, fontWeight: 700, letterSpacing: -2, marginTop: 34 }}>{d.role}</Line>
        <Line f={f} at={40} style={{ fontSize: 38, fontWeight: 400, color: d.soft, marginTop: 18 }}>{d.sub}</Line>
      </div>
    </Scene>
  );
};

// ── 함께 가는 모의고사·분석서 ──
const Mocks: React.FC = () => {
  const f = useCurrentFrame();
  const rows = [
    { name: 'Burning', desc: '시즌 중간중간 보는\n자작 하프 모의고사', color: '#FF9A5C' },
    { name: 'Beyond', desc: '학원에서 시행하는\n자작 실전 모의고사', color: '#A98BFF' },
    { name: 'Core', desc: '고3 재원생을 위한\n평가원 6월, 9월 분석', color: '#9DB4DA' },
  ];
  const coverIn = p(f, 70, 104);
  return (
    <Scene bg={INK}>
      <div style={{ position: 'absolute', left: 100, top: 230, color: '#fff', fontSize: 84, fontWeight: 300, lineHeight: 1.3, letterSpacing: -3 }}>
        <Line f={f} at={10}>시즌 사이사이,</Line>
        <Line f={f} at={18}><span style={{ fontWeight: 800 }}>실전을 함께 봅니다</span></Line>
      </div>
      {rows.map((r, k) => (
        <div key={r.name} style={{ position: 'absolute', left: 100, right: 100, top: 620 + k * 330, borderTop: `2px solid rgba(255,255,255,${0.14 * p(f, 26 + k * 10, 50 + k * 10)})` }}>
          <Line f={f} at={30 + k * 10} style={{ fontFamily: LAT, fontSize: 132, fontWeight: 600, letterSpacing: -4, color: r.color, marginTop: 34, lineHeight: 1.05 }}>{r.name}</Line>
          <div style={{ color: '#C9CED8', fontSize: 36, lineHeight: 1.5, marginTop: 14, whiteSpace: 'pre-line', opacity: p(f, 40 + k * 10, 60 + k * 10) }}>{r.desc}</div>
        </div>
      ))}
      <Img src={staticFile('core.jpg')} style={{ position: 'absolute', right: 100, top: 1300, width: 250, borderRadius: 4,
        boxShadow: '0 30px 60px -20px rgba(0,0,0,.7)', opacity: coverIn, transform: `translateY(${(1 - coverIn) * 80}px) rotate(${(1 - coverIn) * 6 + 3}deg)` }} />
    </Scene>
  );
};

// ── 마무리 ──
const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const end = interpolate(f, [T.outro[1] - 20, T.outro[1]], [1, 0], clamp);
  return (
    <Scene bg={PAPER}>
      <AbsoluteFill style={{ opacity: end }}>
        <div style={{ position: 'absolute', left: 100, top: 520, color: '#5D6470', fontSize: 44, opacity: p(f, 14, 32) }}>겨울방학 개강</div>
        <div style={{ position: 'absolute', left: 92, top: 590, color: INK, fontFamily: LAT, fontWeight: 600 }}>
          <Line f={f} at={18} style={{ fontSize: 300, letterSpacing: -14, lineHeight: 1 }}>12.21</Line>
        </div>
        <div style={{ position: 'absolute', left: 100, top: 940, color: INK, fontSize: 64, fontWeight: 300, lineHeight: 1.35, letterSpacing: -2 }}>
          <Line f={f} at={30}>고등부 영어,</Line>
          <Line f={f} at={38}><span style={{ fontWeight: 800 }}>상담 받고 있습니다</span></Line>
        </div>
        <div style={{ position: 'absolute', left: 100, right: 100, top: 1560, display: 'flex', gap: 14 }}>
          {SEASONS.map((s, i) => (
            <div key={i} style={{ flex: 1, height: 10, borderRadius: 5, background: s.glow, transform: `scaleX(${p(f, 44 + i * 5, 66 + i * 5)})`, transformOrigin: 'left' }} />
          ))}
        </div>
        <Img src={staticFile('logo.png')} style={{ position: 'absolute', left: 100, top: 1650, width: 96, opacity: p(f, 56, 74) }} />
        <div style={{ position: 'absolute', left: 222, top: 1676, fontFamily: LAT, fontSize: 44, color: INK, letterSpacing: 1, opacity: p(f, 60, 78) }}>T&amp;BEDU</div>
      </AbsoluteFill>
    </Scene>
  );
};

export const LineupEN: React.FC = () => (
  <AbsoluteFill style={{ background: PAPER }}>
    <Audio src={staticFile('bgm.wav')} volume={0.85} />
    <Sequence from={T.open[0]} durationInFrames={T.open[1]}><Open /></Sequence>
    {SEASONS.map((_, i) => (
      <Sequence key={i} from={T.season(i)[0]} durationInFrames={T.season(i)[1]}><Season i={i} /></Sequence>
    ))}
    <Sequence from={T.mocks[0]} durationInFrames={T.mocks[1]}><Mocks /></Sequence>
    <Sequence from={T.outro[0]} durationInFrames={T.outro[1]}><Outro /></Sequence>
  </AbsoluteFill>
);
