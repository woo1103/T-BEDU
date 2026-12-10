// 시험지 정답 번호(①~⑤) 분포 계산과 고르게 섞기 계획. DB와 무관한 순수 함수.

export const LABELS = ["①", "②", "③", "④", "⑤"];

export function distribution(positions: number[], slots = 5): number[] {
  const d = new Array(slots).fill(0);
  for (const p of positions) if (p >= 0 && p < slots) d[p]++;
  return d;
}

// 쏠림 판단: 가장 많은 번호와 가장 적은 번호 차이가 3 이상이거나, 한 번호가 40%를 넘으면(5문항 이상일 때)
export function isSkewed(dist: number[]): boolean {
  const total = dist.reduce((a, b) => a + b, 0);
  if (total < 5) return false;
  const max = Math.max(...dist);
  return max - Math.min(...dist) >= 3 || max / total > 0.4;
}

/**
 * 바꿀 수 있는 문항(movable)의 정답 위치만 옮겨 분포를 고르게 한다.
 * 가장 많은 번호의 문항 하나를 가장 적은 번호로 옮기는 것을 차이가 1 이하가 될 때까지(또는 더 못 옮길 때까지) 반복.
 * 반환: 문항별 새 정답 위치(바뀌지 않은 문항은 그대로).
 */
export function planBalance(positions: number[], movable: boolean[], slots = 5): number[] {
  const next = positions.slice();
  const dist = distribution(next, slots);
  for (let guard = 0; guard < positions.length * slots; guard++) {
    const max = Math.max(...dist);
    const min = Math.min(...dist);
    if (max - min <= 1) break;
    const to = dist.indexOf(min);
    // 가장 많은 번호들 중, 옮길 수 있는 문항이 있는 번호에서 하나를 옮긴다
    let moved = false;
    for (let from = 0; from < slots && !moved; from++) {
      if (dist[from] !== max) continue;
      const i = next.findIndex((p, k) => p === from && movable[k]);
      if (i >= 0) {
        next[i] = to;
        dist[from]--;
        dist[to]++;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return next;
}

// 선지 두 개를 맞바꾼 뒤, 해설·정답 글 속 번호(①~⑤)도 같이 맞바꾼다.
// (안 하면 "정답은 ③" 해설이 바뀐 정답 ⑤와 어긋난다)
export function swapLabelsInText(text: string | null | undefined, from: number, to: number): string | null | undefined {
  if (!text || from === to) return text;
  const a = LABELS[from];
  const b = LABELS[to];
  return text.replace(/[①②③④⑤]/g, (m) => (m === a ? b : m === b ? a : m));
}

// 해설에 적힌 정답 번호("정답 ③", "정답은 ③", "정답: ③", 맨 앞 "③")를 찾는다. 없으면 -1.
export function statedAnswer(explanation: string | null | undefined): number {
  if (!explanation) return -1;
  const m = explanation.match(/정답\s*(?:은|는|:|：)?\s*(?:번호\s*)?([①②③④⑤])/) ?? explanation.match(/^\s*([①②③④⑤])\s*(?:번|이|가|\.|\s)/);
  return m ? LABELS.indexOf(m[1]) : -1;
}

// 해설의 "정답 ③" 부분만 실제 정답 번호로 고친다(해설 속 다른 번호 언급은 그대로).
export function fixStatedAnswer(explanation: string | null | undefined, correct: number): string | null | undefined {
  if (!explanation || correct < 0 || correct >= LABELS.length) return explanation;
  const stated = statedAnswer(explanation);
  if (stated < 0 || stated === correct) return explanation;
  const want = LABELS[correct];
  const head = explanation.replace(/(정답\s*(?:은|는|:|：)?\s*(?:번호\s*)?)([①②③④⑤])/, (_m, pre) => `${pre}${want}`);
  if (head !== explanation) return head;
  return explanation.replace(/^(\s*)([①②③④⑤])/, (_m, sp) => `${sp}${want}`);
}

// 정답 위치를 from → to 로 옮긴다: 두 선지의 자리를 맞바꾼다(나머지 선지 순서는 유지).
export function moveCorrect<T>(choices: T[], from: number, to: number): T[] {
  const out = choices.slice();
  [out[from], out[to]] = [out[to], out[from]];
  return out;
}
