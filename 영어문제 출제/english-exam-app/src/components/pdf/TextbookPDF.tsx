"use client";

/**
 * 교재 양식 PDF(매거진형): 표지 → 단원 개념 설명 → [소단원마다: 소단원 머리 + 개념 → 문제] → 정답(+해설).
 *
 * 개념 설명 글(시험지 "안내사항")은 간단한 마크다운을 읽는다: # 제목, ## 소제목, - 글머리, 1. 번호, | 표 |, **굵게**.
 * 줄 맨 앞의 표시로 구성을 정한다.
 *   @소단원 3-1 주제·제목·요지 | 20,22,23,24   ← 소단원 시작. | 뒤는 이 소단원에 넣을 문항 번호(출처의 "N번")
 *   @필기 2                                   ← 필기용 줄 쪽 2장
 * 표시가 하나도 없으면 개념 설명 다음에 모든 문제가 이어진다.
 */

import type { ComponentProps, ReactNode } from "react";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import {
  mockExamPages,
  mockAnswerPage,
  BookHeader,
  BookFooter,
  type BookTheme,
  type MockExamItem,
  type MockExamOptions,
} from "./MockExamPDF";

const NO_HYPHEN_BREAK = { hyphenationPenalty: 10000 } as object;
function T(props: ComponentProps<typeof Text>) {
  return <Text {...NO_HYPHEN_BREAK} {...props} />;
}

export interface TextbookPDFProps {
  title: string; // 단원 이름(시험지 제목). 예: "시즌1 3단원 대의파악 (20~24번)"
  subtitle?: string | null; // 표지 아래 한 줄(시험지 설명)
  concept?: string | null; // 개념 설명 글(시험지 안내사항)
  items: MockExamItem[];
  options: MockExamOptions;
  mode: "student" | "teacher";
  brand?: string;
  color?: string;
  series?: string; // 교재 이름(예: Arcane). 비우면 브랜드 이름
  season?: string; // 예: SEASON 1. 비우면 제목의 "시즌N"에서 만든다
}

// ── 개념 글(간단한 마크다운) → 블록 ──
export type ConceptBlock =
  | { kind: "h1" | "h2" | "p"; text: string }
  | { kind: "bullet" | "number"; text: string; no?: string }
  | { kind: "table"; rows: string[][] };

export function parseConcept(src: string): ConceptBlock[] {
  const out: ConceptBlock[] = [];
  const lines = src.replace(/\r\n?/g, "\n").split("\n");
  let para: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) { flush(); continue; }
    if (line.startsWith("|")) {
      flush();
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = lines[i].trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
        if (!cells.every((c) => /^:?-{2,}:?$/.test(c))) rows.push(cells); // 구분선 줄은 뺀다
        i++;
      }
      i--;
      out.push({ kind: "table", rows });
      continue;
    }
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^#\s+(.*)$/))) { flush(); out.push({ kind: "h1", text: m[1] }); continue; }
    if ((m = line.match(/^#{2,}\s+(.*)$/))) { flush(); out.push({ kind: "h2", text: m[1] }); continue; }
    if ((m = line.match(/^[-*•]\s+(.*)$/))) { flush(); out.push({ kind: "bullet", text: m[1] }); continue; }
    if ((m = line.match(/^(\d+)[.)]\s+(.*)$/))) { flush(); out.push({ kind: "number", no: m[1], text: m[2] }); continue; }
    para.push(line);
  }
  flush();
  return out;
}

// ── 구성 표시(@소단원, @필기) ──
export type BookPart = { kind: "concept"; text: string } | { kind: "note"; pages: number };
export interface BookSection {
  label: string; // 예: 3-1
  title: string; // 예: 주제·제목·요지
  nums: number[]; // 이 소단원에 넣을 문항 번호
  parts: BookPart[];
}
export interface BookPlan {
  intro: BookPart[];
  sections: BookSection[];
}

export function parseBook(src: string): BookPlan {
  const plan: BookPlan = { intro: [], sections: [] };
  let parts = plan.intro;
  let buf: string[] = [];
  const flush = () => {
    const text = buf.join("\n").trim();
    if (text) parts.push({ kind: "concept", text });
    buf = [];
  };
  for (const raw of src.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^@소단원\s+(.*)$/))) {
      flush();
      const [head, numsText = ""] = m[1].split("|");
      const [label, ...rest] = head.trim().split(/\s+/);
      const nums = numsText.split(/[,\s]+/).map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
      const sec: BookSection = { label, title: rest.join(" "), nums, parts: [] };
      plan.sections.push(sec);
      parts = sec.parts;
      continue;
    }
    if ((m = line.match(/^@필기\s*(\d*)/))) {
      flush();
      parts.push({ kind: "note", pages: Math.min(Math.max(parseInt(m[1] || "1", 10), 1), 10) });
      continue;
    }
    buf.push(raw);
  }
  flush();
  return plan;
}

// 문항 번호: 출처 "… 21번" 우선, 없으면 유형 "21_underline"
export function itemNumber(it: MockExamItem): number | null {
  const m = (it.question.source ?? "").match(/(\d+)\s*번\s*$/);
  if (m) return parseInt(m[1], 10);
  const n = parseInt(it.question.questionType, 10);
  return isNaN(n) ? null : n;
}

// 어느 소단원에 들어갈지: 출처 번호로 먼저 찾고, 없으면 유형 번호("36_order" → 36)로 한 번 더.
// 사관학교(순서 20·21·31·32번)·자작("순서 3번")처럼 출처 번호가 수능 번호와 다른 문항도 제자리를 찾는다. 못 찾으면 -1
export function sectionIndex(it: MockExamItem, sections: { nums: number[] }[]): number {
  const n = itemNumber(it);
  let k = n == null ? -1 : sections.findIndex((s) => s.nums.includes(n));
  if (k < 0) {
    const t = parseInt(it.question.questionType, 10);
    if (!isNaN(t)) k = sections.findIndex((s) => s.nums.includes(t));
  }
  return k;
}

// 소단원별로 문항을 나눈다(번호가 어느 소단원에도 없으면 마지막 소단원). 세트는 첫 문항을 따라간다.
export function splitItems(items: MockExamItem[], sections: BookSection[]): MockExamItem[][] {
  if (!sections.length) return [items];
  const out: MockExamItem[][] = sections.map(() => []);
  const setHome = new Map<string, number>();
  for (const it of [...items].sort((a, b) => a.orderNum - b.orderNum)) {
    const setId = it.question.setId;
    let k = setId && setHome.has(setId) ? setHome.get(setId)! : -1;
    if (k < 0) {
      k = sectionIndex(it, sections);
      if (k < 0) k = sections.length - 1;
      if (setId) setHome.set(setId, k);
    }
    out[k].push(it);
  }
  return out;
}

// 제목에서 단원 번호·이름: "시즌1 3단원 대의파악 (20~24번)" → 03, 대의파악
export function unitOfTitle(title: string): { unitNo: string; unitTitle: string; season: string } {
  const no = title.match(/(\d+)\s*단원/);
  const season = title.match(/시즌\s*(\d+)/);
  const unitTitle = title
    .replace(/시즌\s*\d+/, "")
    .replace(/\d+\s*단원/, "")
    .replace(/\([^)]*\)/g, "")
    .trim();
  return {
    unitNo: no ? no[1].padStart(2, "0") : "",
    unitTitle: unitTitle || title,
    season: season ? `SEASON ${season[1]}` : "",
  };
}

// **굵게** 구간만 살리고 나머지 마크다운 기호(*기울임*, `코드`)는 지운다
function Rich({ text, style, boldColor }: { text: string; style: Style | Style[]; boldColor?: string }) {
  const parts = text.split(/\*\*/);
  return (
    <T style={style}>
      {parts.map((p, i) => (
        <T key={i} style={i % 2 === 1 ? { fontWeight: 700, ...(boldColor ? { color: boldColor } : {}) } : {}}>
          {p.replace(/(^|[^*])\*([^*]+)\*/g, "$1$2").replace(/`/g, "")}
        </T>
      ))}
    </T>
  );
}

// 색을 흰색 쪽으로 섞는다(amount 1 = 흰색)
export function lighten(hex: string, amount: number): string {
  const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return "#F3F3F3";
  const n = parseInt(m[1], 16);
  const ch = [n >> 16, (n >> 8) & 255, n & 255].map((c) => Math.round(c + (255 - c) * amount));
  return "#" + ch.map((c) => c.toString(16).padStart(2, "0")).join("");
}

const PAD_X = 46;
const s = StyleSheet.create({
  page: { fontFamily: "NotoSerifKR", paddingTop: 36, paddingBottom: 56, paddingHorizontal: PAD_X, fontSize: 10.5, color: "#1A1A1A" }, // 줄 간격은 쪽에 주면 바닥글이 사라진다 → 글 스타일마다 pt로
  cover: { fontFamily: "NotoSerifKR", padding: 0, color: "#1A1A1A" },
  h1: { fontSize: 19, fontWeight: 700, marginTop: 4, marginBottom: 10, lineHeight: 1.3 },
  h2Box: { flexDirection: "row", alignItems: "center", marginTop: 16, marginBottom: 7 },
  h2Bar: { width: 4, height: 16, borderRadius: 1, marginRight: 8 },
  h2: { fontSize: 13.5, fontWeight: 700, lineHeight: 1.3 },
  p: { marginBottom: 6, textAlign: "justify", lineHeight: "17pt" },
  li: { flexDirection: "row", marginBottom: 3, paddingLeft: 4 },
  liMark: { width: 18, fontWeight: 700, lineHeight: "17pt" },
  liText: { flex: 1, lineHeight: "17pt" },
  table: { borderRadius: 3, marginVertical: 8, overflow: "hidden" },
  tr: { flexDirection: "row", borderBottomWidth: 0.6, borderColor: "#D6D6D6" },
  td: { flex: 1, padding: 5, fontSize: 9, lineHeight: 1.45 },
});

// 소단원 머리: 큰 번호 + 제목 + 색 띠
function SectionOpener({ sec, color, count }: { sec: BookSection; color: string; count: number }) {
  return (
    <View style={{ marginTop: 10, marginBottom: 14 }} wrap={false}>
      <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
        <T style={{ fontSize: 40, fontWeight: 700, color, lineHeight: 1 }}>{sec.label}</T>
        <View style={{ marginLeft: 12, paddingBottom: 3, flex: 1 }}>
          <T style={{ fontSize: 8, letterSpacing: 2, color: "#8A8A8A" }}>SECTION</T>
          <T style={{ fontSize: 18, fontWeight: 700 }}>{sec.title}</T>
        </View>
        <T style={{ fontSize: 9, color: "#8A8A8A", paddingBottom: 4 }}>
          {sec.nums.length ? `${sec.nums.join("·")}번 · ` : ""}
          {count}문항
        </T>
      </View>
      <View style={{ height: 5, backgroundColor: color, marginTop: 8, borderRadius: 2 }} />
    </View>
  );
}

export function ConceptBlocks({ text, color }: { text: string; color: string }) {
  const tint = lighten(color, 0.92); // 아주 옅은 포인트 색
  return (
    <>
      {parseConcept(text).map((b, i) => {
        switch (b.kind) {
          case "h1":
            return <Rich key={i} text={b.text} style={[s.h1, { color }]} />;
          case "h2":
            return (
              <View key={i} style={s.h2Box} minPresenceAhead={90}>
                <View style={[s.h2Bar, { backgroundColor: color }]} />
                <Rich text={b.text} style={s.h2} />
              </View>
            );
          case "p":
            return <Rich key={i} text={b.text} style={s.p} boldColor={color} />;
          case "bullet":
          case "number":
            return (
              <View key={i} style={s.li} wrap={false}>
                <T style={[s.liMark, { color }]}>{b.kind === "bullet" ? "•" : `${b.no}.`}</T>
                <Rich text={b.text} style={s.liText} boldColor={color} />
              </View>
            );
          case "table":
            return (
              <View key={i} style={[s.table, { borderWidth: 0.8, borderColor: color }]}>
                {b.rows.map((r, ri) => (
                  <View
                    key={ri}
                    style={[s.tr, ri === 0 ? { backgroundColor: color } : ri % 2 === 0 ? { backgroundColor: tint } : {}]}
                    wrap={false}
                  >
                    {r.map((c, ci) => (
                      <Rich
                        key={ci}
                        text={c}
                        style={[s.td, ri === 0 ? { fontWeight: 700, color: "#FFFFFF" } : ci === 0 ? { fontWeight: 700 } : {}]}
                      />
                    ))}
                  </View>
                ))}
              </View>
            );
        }
      })}
    </>
  );
}

// 필기 쪽: 머리 + 줄
function NotePage({ th, k }: { th: BookTheme; k: number }) {
  const lines = Array.from({ length: 27 });
  return (
    <Page key={`note${k}`} size="A4" style={s.page}>
      <BookHeader th={th} />
      <View style={{ flexDirection: "row", alignItems: "center", marginTop: 6, marginBottom: 4 }}>
        <T style={{ fontSize: 12, fontWeight: 700, color: th.color, letterSpacing: 3 }}>NOTE</T>
        <T style={{ fontSize: 8.5, color: "#8A8A8A", marginLeft: 8 }}>설명을 들으며 정리하세요</T>
      </View>
      {lines.map((_, i) => (
        <View key={i} style={{ height: 24, borderBottomWidth: 0.6, borderBottomColor: i % 5 === 4 ? "#BDBDBD" : "#E2E2E2" }} />
      ))}
      <BookFooter th={th} />
    </Page>
  );
}

// 개념 글 + 필기 쪽을 쪽들로 만든다. opener가 있으면 첫 개념 쪽 맨 위에 둔다(개념이 없으면 opener만 있는 쪽)
function partPages(parts: BookPart[], th: BookTheme, key: string, opener?: ReactNode): ReactNode[] {
  const out: ReactNode[] = [];
  let pendingOpener = opener;
  parts.forEach((p, i) => {
    if (p.kind === "concept") {
      out.push(
        <Page key={`${key}c${i}`} size="A4" style={s.page} wrap>
          <View fixed>
            <BookHeader th={th} />
          </View>
          {pendingOpener}
          <ConceptBlocks text={p.text} color={th.color} />
          <BookFooter th={th} />
        </Page>
      );
      pendingOpener = undefined;
    } else {
      for (let n = 0; n < p.pages; n++) out.push(<NotePage key={`${key}n${i}_${n}`} th={th} k={n} />);
    }
  });
  if (pendingOpener) {
    out.unshift(
      <Page key={`${key}o`} size="A4" style={s.page}>
        <BookHeader th={th} />
        {pendingOpener}
        <BookFooter th={th} />
      </Page>
    );
  }
  return out;
}

function Cover({
  th,
  title,
  subtitle,
  count,
  sections,
  teacher,
}: {
  th: BookTheme;
  title: string;
  subtitle?: string | null;
  count: number;
  sections: BookSection[];
  teacher: boolean;
}) {
  return (
    <Page size="A4" style={s.cover}>
      {/* 위: 브랜드 줄 */}
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 50, paddingTop: 42 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, borderWidth: 2, borderColor: th.color, alignItems: "center", justifyContent: "center" }}>
          <T style={{ color: th.color, fontSize: 9.5, fontWeight: 700 }}>{"T&B"}</T>
        </View>
        <T style={{ marginLeft: 9, fontSize: 11, fontWeight: 700, letterSpacing: 2 }}>{th.brand}</T>
        <T style={{ marginLeft: "auto", fontSize: 9, color: "#8A8A8A", letterSpacing: 2 }}>{th.season}</T>
      </View>

      {/* 교재 이름 */}
      <View style={{ paddingHorizontal: 50, marginTop: 70 }}>
        <T style={{ fontSize: 9, letterSpacing: 4, color: "#8A8A8A" }}>ENGLISH READING SERIES</T>
        <T style={{ fontSize: 58, fontWeight: 700, color: th.color, lineHeight: 1.15, marginTop: 4 }}>{th.series}</T>
        <View style={{ width: 60, height: 4, backgroundColor: th.color, marginTop: 14 }} />
      </View>

      {/* 단원 블록 */}
      <View style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 380, backgroundColor: th.color, paddingHorizontal: 50, paddingTop: 40 }}>
        <View style={{ flexDirection: "row", alignItems: "flex-end" }}>
          <View>
            <T style={{ color: "#FFFFFF", fontSize: 10, letterSpacing: 4, opacity: 0.8 }}>UNIT</T>
            <T style={{ color: "#FFFFFF", fontSize: 92, fontWeight: 700, lineHeight: 1 }}>{th.unitNo || "—"}</T>
          </View>
          <View style={{ marginLeft: 22, paddingBottom: 10, flex: 1 }}>
            <T style={{ color: "#FFFFFF", fontSize: 28, fontWeight: 700, lineHeight: 1.3 }}>{th.unitTitle}</T>
            {subtitle ? <T style={{ color: "#FFFFFF", fontSize: 10.5, marginTop: 6, opacity: 0.85, lineHeight: 1.5 }}>{subtitle}</T> : null}
          </View>
        </View>
        {sections.length ? (
          <View style={{ marginTop: 30, borderTopWidth: 0.8, borderTopColor: "#FFFFFF" }}>
            {sections.map((sec) => (
              <View key={sec.label} style={{ flexDirection: "row", paddingVertical: 7, borderBottomWidth: 0.5, borderBottomColor: "#FFFFFF" }}>
                <T style={{ color: "#FFFFFF", fontSize: 12, fontWeight: 700, width: 50 }}>{sec.label}</T>
                <T style={{ color: "#FFFFFF", fontSize: 12, flex: 1 }}>{sec.title}</T>
                <T style={{ color: "#FFFFFF", fontSize: 9.5, opacity: 0.85 }}>{sec.nums.length ? `${sec.nums.join("·")}번` : ""}</T>
              </View>
            ))}
          </View>
        ) : null}
        <View style={{ position: "absolute", left: 50, right: 50, bottom: 36, flexDirection: "row" }}>
          <T style={{ color: "#FFFFFF", fontSize: 9.5, opacity: 0.85 }}>{title}</T>
          <T style={{ color: "#FFFFFF", fontSize: 9.5, marginLeft: "auto", fontWeight: 700 }}>
            {count}문항{teacher ? "  ·  선생님용(정답·해설)" : ""}
          </T>
        </View>
      </View>
    </Page>
  );
}

export default function TextbookPDF({
  title,
  subtitle,
  concept,
  items,
  options,
  mode,
  brand = "T&BEDU",
  color = "#245B3E",
  series,
  season,
}: TextbookPDFProps) {
  const unit = unitOfTitle(title);
  const base: BookTheme = {
    color,
    brand,
    series: series?.trim() || brand,
    season: season?.trim() || unit.season,
    unitNo: unit.unitNo,
    unitTitle: unit.unitTitle,
  };
  const plan = parseBook(concept ?? "");
  const groups = splitItems(items, plan.sections);

  // 책 전체에서 문항 번호를 1부터 이어 붙인다
  let no = 0;
  const numbered = groups.map((g) => g.map((it) => ({ ...it, orderNum: ++no })));
  const allItems = numbered.flat();
  const opts: MockExamOptions = { ...options, includeListening: false };

  const pages: ReactNode[] = [];
  pages.push(...partPages(plan.intro, base, "intro"));
  if (!plan.sections.length) {
    pages.push(...mockExamPages({ items: allItems, options: { ...opts, theme: base }, mode: "student" }));
  } else {
    plan.sections.forEach((sec, k) => {
      const th: BookTheme = { ...base, unitTitle: `${sec.label}  ${sec.title}` };
      const opener = <SectionOpener sec={sec} color={color} count={numbered[k].length} />;
      pages.push(...partPages(sec.parts, th, `s${k}`, opener));
      if (numbered[k].length) {
        pages.push(...mockExamPages({ items: numbered[k], options: { ...opts, theme: th }, mode: "student" }));
      }
    });
  }

  const teacher = mode === "teacher";
  return (
    <Document title={title}>
      <Cover th={base} title={title} subtitle={subtitle} count={items.length} sections={plan.sections} teacher={teacher} />
      {pages}
      {mockAnswerPage({
        items: allItems,
        offset: 0,
        withExplanations: teacher,
        title: teacher ? "정답과 해설" : "빠른 정답",
        theme: { ...base, unitTitle: teacher ? "정답과 해설" : "빠른 정답" },
      })}
    </Document>
  );
}
