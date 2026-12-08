"use client";

/**
 * 표지 선화(흰 선). 시리즈 이름에 맞는 문양을 고른다 — 이름의 뜻은 어디에도 적지 않는다(사용자 요청: 티 나지 않게).
 *   Arcane    → 비밀의 문양: 겹친 원·눈금·육각별·가운데 열쇠 구멍
 *   Authentic → 인장: 물결 테두리 + 지문 같은 겹 곡선
 *   Destiny   → 별자리와 궤도: 기운 타원 궤도 + 이어진 별 + 나침반 별
 * 그 밖의 이름은 Arcane 문양을 쓴다.
 */

import { Svg, Circle, Line, Path, Polygon, G, Ellipse } from "@react-pdf/renderer";

const W = "#FFFFFF";
const rad = (deg: number) => (deg * Math.PI) / 180;
const pt = (cx: number, cy: number, r: number, deg: number) => [cx + r * Math.cos(rad(deg)), cy + r * Math.sin(rad(deg))] as const;
const poly = (cx: number, cy: number, r: number, n: number, start: number) =>
  Array.from({ length: n }, (_, i) => pt(cx, cy, r, start + (360 / n) * i).map((v) => v.toFixed(1)).join(",")).join(" ");
// 네 갈래 반짝이 별
const sparkle = (x: number, y: number, r: number) =>
  [[x, y - r], [x + r * 0.22, y - r * 0.22], [x + r, y], [x + r * 0.22, y + r * 0.22], [x, y + r], [x - r * 0.22, y + r * 0.22], [x - r, y], [x - r * 0.22, y - r * 0.22]]
    .map((p) => p.map((v) => v.toFixed(1)).join(","))
    .join(" ");

function Arcane() {
  const c = 200;
  return (
    <G>
      <Circle cx={c} cy={c} r={192} stroke={W} strokeWidth={1.4} strokeOpacity={0.55} fill="none" />
      <Circle cx={c} cy={c} r={178} stroke={W} strokeWidth={0.6} strokeOpacity={0.45} fill="none" />
      {Array.from({ length: 72 }, (_, i) => {
        const long = i % 6 === 0;
        const [x1, y1] = pt(c, c, long ? 170 : 178, i * 5);
        const [x2, y2] = pt(c, c, 192, i * 5);
        return <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={W} strokeWidth={long ? 1 : 0.5} strokeOpacity={0.5} />;
      })}
      <Polygon points={poly(c, c, 165, 3, -90)} stroke={W} strokeWidth={1} strokeOpacity={0.5} fill="none" />
      <Polygon points={poly(c, c, 165, 3, 90)} stroke={W} strokeWidth={1} strokeOpacity={0.5} fill="none" />
      {Array.from({ length: 6 }, (_, i) => {
        const [x, y] = pt(c, c, 165, -90 + i * 60);
        return <Circle key={i} cx={x} cy={y} r={9} stroke={W} strokeWidth={0.9} strokeOpacity={0.6} fill={W} fillOpacity={0.12} />;
      })}
      <Circle cx={c} cy={c} r={96} stroke={W} strokeWidth={1} strokeOpacity={0.55} fill="none" />
      <Polygon points={poly(c, c, 96, 4, 0)} stroke={W} strokeWidth={0.7} strokeOpacity={0.4} fill="none" />
      <Polygon points={poly(c, c, 96, 4, 45)} stroke={W} strokeWidth={0.7} strokeOpacity={0.4} fill="none" />
      <Circle cx={c} cy={c} r={44} stroke={W} strokeWidth={0.8} strokeOpacity={0.5} fill={W} fillOpacity={0.08} />
      {/* 열쇠 구멍 */}
      <Circle cx={c} cy={c - 8} r={10} fill={W} fillOpacity={0.75} />
      <Polygon points={`${c - 5},${c - 2} ${c + 5},${c - 2} ${c + 9},${c + 22} ${c - 9},${c + 22}`} fill={W} fillOpacity={0.75} />
      {[[40, 60, 7], [356, 80, 5], [388, 300, 6], [200, 2, 6]].map(([x, y, r], i) => (
        <Polygon key={`s${i}`} points={sparkle(x, y, r)} fill={W} fillOpacity={0.7} />
      ))}
    </G>
  );
}

function Authentic() {
  const c = 200;
  // 물결 테두리(인장)
  const n = 40;
  let d = "";
  for (let i = 0; i <= n * 2; i++) {
    const r = i % 2 === 0 ? 188 : 176;
    const [x, y] = pt(c, c, r, (360 / (n * 2)) * i);
    d += `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)} `;
  }
  return (
    <G>
      <Path d={d + "Z"} stroke={W} strokeWidth={1.2} strokeOpacity={0.55} fill={W} fillOpacity={0.05} />
      <Circle cx={c} cy={c} r={160} stroke={W} strokeWidth={0.8} strokeOpacity={0.5} fill="none" />
      <Circle cx={c} cy={c} r={152} stroke={W} strokeWidth={0.5} strokeOpacity={0.4} fill="none" strokeDasharray="2,4" />
      {/* 지문 같은 겹 곡선: 위가 열린 타원 호 */}
      {Array.from({ length: 11 }, (_, i) => {
        const rx = 22 + i * 10;
        const ry = 30 + i * 11;
        const gap = 18 + (i % 3) * 8;
        const [x1, y1] = [c + rx * Math.cos(rad(-90 + gap)), c + 10 + ry * Math.sin(rad(-90 + gap))];
        const [x2, y2] = [c + rx * Math.cos(rad(-90 - gap)), c + 10 + ry * Math.sin(rad(-90 - gap))];
        return (
          <Path
            key={i}
            d={`M${x1.toFixed(1)},${y1.toFixed(1)} A${rx},${ry} 0 1 1 ${x2.toFixed(1)},${y2.toFixed(1)}`}
            stroke={W}
            strokeWidth={0.9}
            strokeOpacity={0.55 - i * 0.025}
            fill="none"
          />
        );
      })}
      {[[48, 48, 6], [352, 60, 5], [360, 352, 7]].map(([x, y, r], i) => (
        <Polygon key={`s${i}`} points={sparkle(x, y, r)} fill={W} fillOpacity={0.7} />
      ))}
    </G>
  );
}

function Destiny() {
  const c = 200;
  const stars: [number, number, number][] = [[70, 110, 7], [140, 70, 5], [230, 96, 8], [300, 60, 5], [330, 150, 6], [262, 230, 5], [320, 300, 7], [120, 300, 5], [80, 220, 6]];
  const path = [0, 1, 2, 3, 4, 5, 6];
  return (
    <G>
      {[0, 60, 120].map((rot) => (
        <G key={rot} transform={`rotate(${rot} ${c} ${c})`}>
          <Ellipse cx={c} cy={c} rx={188} ry={70} stroke={W} strokeWidth={0.8} strokeOpacity={0.45} fill="none" />
        </G>
      ))}
      <Circle cx={c} cy={c} r={120} stroke={W} strokeWidth={0.5} strokeOpacity={0.35} fill="none" strokeDasharray="2,5" />
      {path.slice(1).map((k, i) => (
        <Line key={i} x1={stars[path[i]][0]} y1={stars[path[i]][1]} x2={stars[k][0]} y2={stars[k][1]} stroke={W} strokeWidth={0.7} strokeOpacity={0.55} />
      ))}
      <Line x1={stars[7][0]} y1={stars[7][1]} x2={stars[8][0]} y2={stars[8][1]} stroke={W} strokeWidth={0.7} strokeOpacity={0.55} />
      <Line x1={stars[8][0]} y1={stars[8][1]} x2={stars[0][0]} y2={stars[0][1]} stroke={W} strokeWidth={0.7} strokeOpacity={0.55} />
      {stars.map(([x, y, r], i) => (
        <Polygon key={i} points={sparkle(x, y, r)} fill={W} fillOpacity={0.8} />
      ))}
      {/* 나침반 별 */}
      <Polygon points={sparkle(c, c, 34)} fill={W} fillOpacity={0.7} />
      <Circle cx={c} cy={c} r={20} stroke={W} strokeWidth={0.8} strokeOpacity={0.6} fill="none" />
    </G>
  );
}

export function CoverArt({ series, size }: { series: string; size: number }) {
  const key = series.trim().toLowerCase();
  const Art = key.startsWith("auth") ? Authentic : key.startsWith("dest") ? Destiny : Arcane;
  return (
    <Svg width={size} height={size} viewBox="-10 -10 420 420">
      <Art />
    </Svg>
  );
}
