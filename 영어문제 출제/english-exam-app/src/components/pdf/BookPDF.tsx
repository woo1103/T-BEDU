"use client";

/**
 * 책 한 권(제본) PDF: 표지 → 목차 → Prologue → Theme 1~N → Epilogue → 정답.
 * 단원 = 시험지 1개. 시험지 제목으로 Prologue / Theme N / Epilogue 를 정한다.
 *
 * 제본: PDF 1쪽(표지)이 오른쪽 쪽. 짝수 쪽은 왼쪽, 홀수 쪽은 오른쪽. 단원 간지·소단원 간지·정답은
 * 오른쪽 쪽에서 시작하고, 모자라면 빈 쪽을 넣는다. 그래서 넘치는 쪽(개념 글)은 먼저 따로 그려 쪽 수를 잰다.
 *
 * 시험지 안내사항 글의 표시(줄 맨 앞):
 *   @소단원 3-1 주제·제목·요지 | 20,22,23,24   간지(오른쪽 쪽) → 필기 공백 쪽 → 문제
 *   @문항 4-2 Paraphrasing 적용 | *            간지 없이 바로 문제(머리 제목 상자에 소제목)
 *   @공백 1. 통념과 필자                       제목만 있고 아래는 비운 쪽 1장(선생님 설명 필기)
 *   @필기 2                                    필기 공백 쪽 2장
 *   | 뒤 번호는 출처의 "N번". * 는 번호로 못 고른 나머지 문항 전부. 그 밖의 줄은 개념 글로 찍는다.
 */

import { cloneElement, type ReactElement, type ReactNode } from "react";
import { Document, Page, Text, View, StyleSheet, type DocumentProps } from "@react-pdf/renderer";
import type { ComponentProps } from "react";
import {
  mockExamPages,
  mockAnswerPage,
  type BookTheme,
  type MockExamItem,
  type MockExamOptions,
} from "./MockExamPDF";
import {
  BandStrip,
  BandHeader,
  BandHeaderFlow,
  BandFooter,
  LogoBadge,
  isLeftPage,
  BOOK_PAD_TOP,
  BOOK_PAD_X,
  type BandTheme,
} from "./BookChrome";
import { ConceptBlocks, itemNumber } from "./TextbookPDF";

const NO_HYPHEN_BREAK = { hyphenationPenalty: 10000 } as object;
function T(props: ComponentProps<typeof Text>) {
  return <Text {...NO_HYPHEN_BREAK} {...props} />;
}

// ── 단원 이름 ──
export type UnitKind = "prologue" | "theme" | "epilogue";
export interface UnitLabel {
  kind: UnitKind;
  no: number | null; // Theme 번호
  name: string; // 예: 대의파악·함축
  tag: string; // 예: Theme 3 / Prologue
  heading: string; // 예: Theme 3. 대의파악·함축
}

export function unitLabel(title: string): UnitLabel {
  const kind: UnitKind = /prologue/i.test(title) ? "prologue" : /epilogue/i.test(title) ? "epilogue" : "theme";
  const m = title.match(/(\d+)\s*단원/) ?? title.match(/theme\s*(\d+)/i);
  const no = kind === "theme" && m ? parseInt(m[1], 10) : null;
  const name =
    title
      .replace(/시즌\s*\d+/, "")
      .replace(/\d+\s*단원/, "")
      .replace(/theme\s*\d+\.?/i, "")
      .replace(/prologue\.?|epilogue\.?/i, "")
      .replace(/\([^)]*\)/g, "")
      .trim() || title;
  const tag = kind === "prologue" ? "Prologue" : kind === "epilogue" ? "Epilogue" : `Theme ${no ?? ""}`.trim();
  return { kind, no, name, tag, heading: `${tag}. ${name}` };
}

// Prologue → Theme(번호순) → Epilogue
export function sortUnits<U extends { title: string }>(units: U[]): U[] {
  const rank = (u: U) => {
    const l = unitLabel(u.title);
    return l.kind === "prologue" ? -1 : l.kind === "epilogue" ? 1e6 : l.no ?? 1e5;
  };
  return [...units].sort((a, b) => rank(a) - rank(b));
}

// ── 단원 안 구성 ──
export interface BookSectionSpec {
  label: string;
  title: string;
  nums: number[];
  catchAll: boolean;
}
export type UnitBlock =
  | { kind: "concept"; text: string }
  | { kind: "note"; pages: number }
  | { kind: "blank"; title: string }
  | ({ kind: "divider"; concept: string } & BookSectionSpec)
  | ({ kind: "questions" } & BookSectionSpec);

function sectionSpec(rest: string): BookSectionSpec {
  const [head, numsText = ""] = rest.split("|");
  const [label, ...words] = head.trim().split(/\s+/);
  const catchAll = /\*|전체|나머지/.test(numsText);
  const nums = numsText.split(/[,\s]+/).map((x) => parseInt(x, 10)).filter((n) => !isNaN(n));
  return { label: label ?? "", title: words.join(" "), nums, catchAll };
}

export function parseUnit(src: string): UnitBlock[] {
  const out: UnitBlock[] = [];
  let buf: string[] = [];
  let divider: Extract<UnitBlock, { kind: "divider" }> | null = null; // 간지에 붙일 글을 모으는 중
  const flush = () => {
    const text = buf.join("\n").trim();
    buf = [];
    if (!text) return;
    if (divider) divider.concept = divider.concept ? `${divider.concept}\n\n${text}` : text;
    else out.push({ kind: "concept", text });
  };
  for (const raw of src.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    let m: RegExpMatchArray | null;
    if ((m = line.match(/^@소단원\s+(.*)$/))) {
      flush();
      divider = { kind: "divider", concept: "", ...sectionSpec(m[1]) };
      out.push(divider);
    } else if ((m = line.match(/^@문항\s+(.*)$/))) {
      flush();
      divider = null;
      out.push({ kind: "questions", ...sectionSpec(m[1]) });
    } else if ((m = line.match(/^@공백\s+(.*)$/))) {
      flush();
      divider = null;
      out.push({ kind: "blank", title: m[1].trim() });
    } else if ((m = line.match(/^@필기\s*(\d*)/))) {
      flush();
      divider = null;
      out.push({ kind: "note", pages: Math.min(Math.max(parseInt(m[1] || "1", 10), 1), 10) });
    } else {
      buf.push(raw);
    }
  }
  flush();
  return out;
}

type Sectioned = Extract<UnitBlock, { kind: "divider" | "questions" }>;

// 문항을 구성의 문제 자리로 나눈다. 번호가 안 맞으면 * 자리, 없으면 마지막 자리. 세트는 첫 문항을 따른다
export function assignItems(items: MockExamItem[], sections: Sectioned[]): MockExamItem[][] {
  const out: MockExamItem[][] = sections.map(() => []);
  if (!sections.length) return out;
  const catchIdx = sections.findIndex((s) => s.catchAll);
  const rest = catchIdx >= 0 ? catchIdx : sections.length - 1;
  const setHome = new Map<string, number>();
  for (const it of [...items].sort((a, b) => a.orderNum - b.orderNum)) {
    const setId = it.question.setId;
    let k = setId && setHome.has(setId) ? setHome.get(setId)! : -1;
    if (k < 0) {
      const n = itemNumber(it);
      k = n == null ? -1 : sections.findIndex((s) => s.nums.includes(n));
      if (k < 0) k = rest;
      if (setId) setHome.set(setId, k);
    }
    out[k].push(it);
  }
  return out;
}

// 띠 색과 같은 색조로, 글자에 쓸 만큼 진하고 선명한 색(채도 올리고 밝기 38%)
export function accentOf(hex: string): string {
  const m = hex.trim().match(/^#?([0-9a-f]{6})$/i);
  if (!m) return "#1F6FA3";
  const n = parseInt(m[1], 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => c / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  const sat = d ? Math.min(0.75, Math.max(0.55, d / (1 - Math.abs(max + min - 1)))) : 0;
  const l = 0.38;
  const c = (1 - Math.abs(2 * l - 1)) * sat;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return "#" + [r1, g1, b1].map((v) => Math.round((v + l - c / 2) * 255).toString(16).padStart(2, "0")).join("");
}

// ── 수록 학년도(책 / 주간지 나누기) ──
// 출처 "2025학년도 6월 평가원 모의평가 29번" / "2024학년도 3월 고3 교육청 학력평가 20번"
export interface YearRange {
  mock: [number, number]; // 평가원(6·9월 모평, 수능) 학년도
  march: [number, number]; // 3월 학평 학년도(교육청은 시행연도 = 학년도 표기)
}
// 사용자 확정(2026-12-08): 책 = 평가원 2025~2027 + 3월 2024~2026, 주간지(숙제) = 평가원 2023~2024 + 3월 2022~2023
export const BOOK_RANGE: YearRange = { mock: [2025, 2027], march: [2024, 2026] };
export const WEEKLY_RANGE: YearRange = { mock: [2023, 2024], march: [2022, 2023] };

export function sourceYear(source: string | null | undefined): { year: number; march: boolean } | null {
  const m = (source ?? "").match(/(\d{4})\s*학년도/);
  if (!m) return null;
  return { year: parseInt(m[1], 10), march: /3월/.test(source ?? "") };
}

// keepUndated: 학년도가 없는 문항(예: Prologue 연습문항)을 남길지
export function filterByYear<T extends { question: { source?: string | null } }>(items: T[], r: YearRange, keepUndated: boolean): T[] {
  return items.filter((it) => {
    const y = sourceYear(it.question.source);
    if (!y) return keepUndated;
    const [a, b] = y.march ? r.march : r.mock;
    return y.year >= a && y.year <= b;
  });
}

export function rangeNote(r: YearRange): string {
  const span = ([a, b]: [number, number]) => (a === b ? `${a}` : `${a}~${b}`);
  return `평가원 ${span(r.mock)}학년도 + 3월 고3 학평 ${span(r.march)}학년도`;
}

// ── 입력 ──
export interface BookUnitInput {
  title: string;
  concept?: string | null;
  items: MockExamItem[];
}
export interface BookInput {
  units: BookUnitInput[];
  mode: "student" | "teacher";
  series: string; // 교재 이름
  season: string; // 예: SEASON 1
  brand?: string;
  band?: string; // 띠 색
  notePages?: number; // 소단원 간지 다음 필기 공백 쪽 수
  grade?: string;
  coverNote?: string; // 표지에 넣을 기출 범위 한 줄(예: 평가원 2023~2027학년도 + 3월 학평)
}
export type BookDoc = ReactElement<DocumentProps>;
export type CountPages = (doc: BookDoc) => Promise<number>;

const s = StyleSheet.create({
  page: { fontFamily: "NotoSerifKR", paddingTop: BOOK_PAD_TOP, paddingBottom: 56, paddingHorizontal: BOOK_PAD_X, fontSize: 10.5, color: "#1A1A1A" },
  bare: { fontFamily: "NotoSerifKR" },
});

// ── 쪽 부품 ──
function BlankPage() {
  return <Page size="A4" style={s.bare} />;
}

// 표지: 띠 색 큰 면 + 장식 원 + 교재 이름 / 아래 흰 면에 단원 목록 + 기출 범위 + 학생용·선생님용
function Cover({
  th,
  season,
  teacher,
  units,
  note,
}: {
  th: BandTheme;
  season: string;
  teacher: boolean;
  units: UnitLabel[];
  note: string;
}) {
  const circle = (size: number, top: number, left: number, opacity: number) => (
    <View style={{ position: "absolute", top, left, width: size, height: size, borderRadius: size / 2, backgroundColor: "#FFFFFF", opacity }} />
  );
  const half = Math.ceil(units.length / 2);
  return (
    <Page size="A4" style={s.bare}>
      <View style={{ height: 500, backgroundColor: th.band, paddingHorizontal: 54, paddingTop: 50, overflow: "hidden" }}>
        {circle(420, -140, 300, 0.16)}
        {circle(220, 300, 380, 0.12)}
        {circle(90, 210, 300, 0.18)}
        {circle(36, 120, 470, 0.35)}
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <LogoBadge th={th} size={46} />
          <T style={{ marginLeft: 12, fontSize: 13, fontWeight: 700, letterSpacing: 2, color: "#FFFFFF" }}>{th.brand}</T>
          <View style={{ marginLeft: "auto", borderWidth: 1.2, borderColor: "#FFFFFF", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 }}>
            <T style={{ fontSize: 9.5, letterSpacing: 3, color: "#FFFFFF", fontWeight: 700 }}>{season}</T>
          </View>
        </View>
        <T style={{ marginTop: 120, fontSize: 10, letterSpacing: 6, color: "#FFFFFF" }}>ENGLISH READING · 수능 영어 독해</T>
        <T style={{ fontSize: 72, fontWeight: 700, color: "#FFFFFF", lineHeight: 1.15, marginTop: 4 }}>{th.series}</T>
        <View style={{ width: 80, height: 5, backgroundColor: "#FFFFFF", marginTop: 14 }} />
        <T style={{ marginTop: 16, fontSize: 13, color: "#FFFFFF", fontWeight: 700, lineHeight: 1.5 }}>유형별 기출로 완성하는 글 읽기</T>
        {note ? <T style={{ marginTop: 4, fontSize: 9.5, color: "#FFFFFF", lineHeight: 1.5 }}>{note}</T> : null}
      </View>
      <View style={{ paddingHorizontal: 54, paddingTop: 30 }}>
        <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10 }}>
          <T style={{ fontSize: 9, letterSpacing: 4, color: th.accent, fontWeight: 700 }}>CONTENTS</T>
          <View style={{ flex: 1, height: 0.8, backgroundColor: "#D8D8D8", marginLeft: 10 }} />
        </View>
        <View style={{ flexDirection: "row" }}>
          {[units.slice(0, half), units.slice(half)].map((col, ci) => (
            <View key={ci} style={{ flex: 1, paddingRight: ci === 0 ? 14 : 0 }}>
              {col.map((u, i) => (
                <View key={i} style={{ flexDirection: "row", alignItems: "center", paddingVertical: 4.5, borderBottomWidth: 0.5, borderBottomColor: "#EAEAEA" }}>
                  <T style={{ width: 66, fontSize: 9.5, fontWeight: 700, color: th.accent }}>{u.tag}</T>
                  <T style={{ flex: 1, fontSize: 10 }}>{u.name}</T>
                </View>
              ))}
            </View>
          ))}
        </View>
      </View>
      <View style={{ position: "absolute", bottom: 40, left: 54, right: 54, flexDirection: "row", alignItems: "center" }}>
        <View style={{ backgroundColor: teacher ? th.accent : th.band, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 4 }}>
          <T style={{ fontSize: 9.5, color: "#FFFFFF", fontWeight: 700 }}>{teacher ? "선생님용 · 정답과 해설" : "학생용"}</T>
        </View>
        <T style={{ marginLeft: "auto", fontSize: 9, color: "#8A8A8A", letterSpacing: 2 }}>{th.brand}</T>
      </View>
    </Page>
  );
}

export interface TocRow {
  level: 0 | 1;
  tag?: string;
  title: string;
  page: number;
}

function Toc({ th, rows, pageNo }: { th: BandTheme; rows: TocRow[]; pageNo: number }) {
  return (
    <Page size="A4" style={s.page}>
      <BandStrip color={th.band} />
      <BandHeader th={{ ...th, heading: "CONTENTS", sub: undefined }} pageNo={pageNo} first />
      <View style={{ marginTop: 18 }}>
        {rows.map((r, i) => (
          <View
            key={i}
            style={{
              flexDirection: "row",
              alignItems: "flex-end",
              marginTop: r.level === 0 ? 14 : 5,
              paddingLeft: r.level === 0 ? 0 : 92,
            }}
            wrap={false}
          >
            {r.level === 0 ? <T style={{ width: 92, fontSize: 12, fontWeight: 700, color: th.accent }}>{r.tag ?? ""}</T> : null}
            <T style={{ fontSize: r.level === 0 ? 12.5 : 10, fontWeight: r.level === 0 ? 700 : 400, color: r.level === 0 ? "#1A1A1A" : "#555555" }}>
              {r.title}
            </T>
            <View style={{ flex: 1, borderBottomWidth: 0.8, borderBottomColor: "#C8C8C8", borderStyle: "dotted", marginHorizontal: 6, marginBottom: 4 }} />
            <T style={{ fontSize: r.level === 0 ? 12 : 10, fontWeight: r.level === 0 ? 700 : 400, color: r.level === 0 ? th.accent : "#555555" }}>
              {r.page}
            </T>
          </View>
        ))}
      </View>
      <BandFooter th={th} pageNo={pageNo} />
    </Page>
  );
}

// 단원 간지: 띠 색 큰 블록 + 단원 이름 + 소단원 목록
function UnitDivider({ th, label, sections, pageNo }: { th: BandTheme; label: UnitLabel; sections: string[]; pageNo: number }) {
  const big = label.kind === "theme" ? String(label.no ?? "").padStart(2, "0") : label.tag;
  const left = isLeftPage(pageNo);
  return (
    <Page size="A4" style={s.bare}>
      <View style={{ height: 420, backgroundColor: th.band, paddingHorizontal: 54, paddingTop: 60, alignItems: left ? "flex-start" : "flex-end" }}>
        <LogoBadge th={th} size={46} />
        <T style={{ marginTop: 90, fontSize: 11, letterSpacing: 6, color: "#FFFFFF" }}>
          {label.kind === "theme" ? "THEME" : label.kind === "prologue" ? "BEFORE YOU READ" : "PUT IT TOGETHER"}
        </T>
        <T style={{ fontSize: label.kind === "theme" ? 96 : 54, fontWeight: 700, color: "#FFFFFF", lineHeight: 1.25 }}>{big}</T>
        <T style={{ marginTop: 4, fontSize: 26, fontWeight: 700, color: "#FFFFFF" }}>{label.name}</T>
      </View>
      {sections.length ? (
        <View style={{ paddingHorizontal: 54, paddingTop: 34 }}>
          {sections.map((t, i) => (
            <View key={i} style={{ flexDirection: "row", paddingVertical: 7, borderBottomWidth: 0.6, borderBottomColor: "#D5D5D5" }}>
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: th.band, marginTop: 6, marginRight: 10 }} />
              <T style={{ fontSize: 12 }}>{t}</T>
            </View>
          ))}
        </View>
      ) : null}
      <BandFooter th={th} pageNo={pageNo} />
    </Page>
  );
}

// 소단원 간지(넘치면 다음 쪽으로). 쪽 번호는 그릴 때 받는다
function SectionDivider({ th, label, title, concept }: { th: BandTheme; label: string; title: string; concept: string }) {
  return (
    <Page size="A4" style={s.page} wrap>
      <BandStrip color={th.band} />
      <View style={{ marginTop: 120 }}>
        <T style={{ fontSize: 11, letterSpacing: 5, color: "#8A8A8A" }}>SECTION</T>
        <T style={{ fontSize: 60, fontWeight: 700, color: th.accent, lineHeight: 1.1 }}>{label}</T>
        <T style={{ fontSize: 24, fontWeight: 700, marginTop: 6 }}>{title}</T>
        <View style={{ height: 5, backgroundColor: th.band, marginTop: 16, marginBottom: 20, width: 90 }} />
      </View>
      {concept ? <ConceptBlocks text={concept} color={th.accent} /> : null}
      <BandFooter th={th} />
    </Page>
  );
}

// 필기 공백 쪽(제목이 있으면 맨 위에 제목만)
function NotePage({ th, pageNo, title }: { th: BandTheme; pageNo: number; title?: string }) {
  return (
    <Page size="A4" style={s.page}>
      <BandStrip color={th.band} />
      <BandHeader th={th} pageNo={pageNo} first={false} />
      {title ? (
        <View style={{ flexDirection: "row", alignItems: "center", marginTop: 4 }}>
          <View style={{ width: 5, height: 22, backgroundColor: th.band, marginRight: 10 }} />
          <T style={{ fontSize: 17, fontWeight: 700 }}>{title}</T>
        </View>
      ) : (
        <T style={{ fontSize: 9, letterSpacing: 4, color: "#B0B0B0", marginTop: 4, textAlign: isLeftPage(pageNo) ? "left" : "right" }}>NOTE</T>
      )}
      <BandFooter th={th} pageNo={pageNo} />
    </Page>
  );
}

function ConceptFlow({ th, text, firstPage }: { th: BandTheme; text: string; firstPage: number }) {
  return (
    <Page size="A4" style={s.page} wrap>
      <BandStrip color={th.band} />
      <BandHeaderFlow th={th} firstPage={firstPage} />
      <ConceptBlocks text={text} color={th.accent} />
      <BandFooter th={th} />
    </Page>
  );
}

// ── 책 만들기 ──
export async function buildBook(input: BookInput, countPages: CountPages): Promise<BookDoc> {
  const brand = input.brand ?? "T&BEDU";
  const band = input.band ?? "#8DD3EE";
  const accent = accentOf(band);
  const notePages = input.notePages ?? 2;
  const series = input.series.trim() || brand;
  const baseTh: BandTheme = { band, accent, series, brand, heading: "" };
  const measure = (page: ReactElement) => countPages(<Document>{page}</Document>);

  const units = sortUnits(input.units);
  const body: ReactNode[] = [];
  const toc: TocRow[] = [];
  const allItems: MockExamItem[] = [];
  let cur = 5; // 1 표지, 2 표지 뒤, 3 목차, 4 목차 뒤 → 5쪽(오른쪽)부터
  let no = 0;
  let key = 0;
  const push = (el: ReactNode, n: number) => {
    body.push(el);
    cur += n;
  };
  const toOdd = () => {
    if (isLeftPage(cur)) push(<BlankPage key={`blank${key++}`} />, 1);
  };

  for (const u of units) {
    const label = unitLabel(u.title);
    const th: BandTheme = { ...baseTh, heading: label.heading };
    const blocks = parseUnit(u.concept ?? "");
    let sections = blocks.filter((b): b is Sectioned => b.kind === "divider" || b.kind === "questions");
    if (!sections.length && u.items.length) {
      // 표시가 없으면: 단원 간지 → 필기 공백 → 문제
      // 단, 안내사항에 @필기·@공백을 직접 적었으면 그 구성을 그대로 쓴다
      if (notePages > 0 && !blocks.some((b) => b.kind === "note" || b.kind === "blank"))
        blocks.push({ kind: "note", pages: notePages });
      const q: Sectioned = { kind: "questions", label: "", title: "", nums: [], catchAll: true };
      blocks.push(q);
      sections = [q];
    }
    const groups = assignItems(u.items, sections);

    toOdd();
    toc.push({ level: 0, tag: label.tag, title: label.name, page: cur });
    const subTitles = blocks
      .filter((b) => b.kind === "divider" || b.kind === "blank" || (b.kind === "questions" && b.label))
      .map((b) => (b.kind === "blank" ? b.title : `${(b as Sectioned).label} ${(b as Sectioned).title}`.trim()));
    push(<UnitDivider key={`ud${key++}`} th={th} label={label} sections={subTitles} pageNo={cur} />, 1);

    for (const b of blocks) {
      if (b.kind === "concept") {
        const el = (start: number) => <ConceptFlow key={`cf${key++}`} th={th} text={b.text} firstPage={start} />;
        const n = await measure(el(cur));
        push(el(cur), n);
      } else if (b.kind === "note") {
        for (let i = 0; i < b.pages; i++) push(<NotePage key={`np${key++}`} th={th} pageNo={cur} />, 1);
      } else if (b.kind === "blank") {
        toc.push({ level: 1, title: b.title, page: cur });
        push(<NotePage key={`bt${key++}`} th={th} pageNo={cur} title={b.title} />, 1);
      } else {
        const k = sections.indexOf(b);
        const secTitle = `${b.label} ${b.title}`.trim();
        const sth: BandTheme = { ...th, sub: secTitle || undefined };
        if (b.kind === "divider") {
          toOdd();
          toc.push({ level: 1, title: secTitle, page: cur });
          const el = <SectionDivider key={`sd${key++}`} th={sth} label={b.label} title={b.title} concept={b.concept} />;
          push(el, await measure(el));
          for (let i = 0; i < notePages; i++) push(<NotePage key={`np${key++}`} th={sth} pageNo={cur} />, 1);
        } else if (secTitle) {
          toc.push({ level: 1, title: secTitle, page: cur });
        }
        const items = groups[k].map((it) => ({ ...it, orderNum: ++no }));
        if (!items.length) continue;
        // 문제는 항상 왼쪽(짝수) 쪽에서 시작해 펼친 면으로 이어지게: 오른쪽이면 필기 쪽 하나를 더 넣는다
        if (!isLeftPage(cur)) push(<NotePage key={`pad${key++}`} th={sth} pageNo={cur} />, 1);
        allItems.push(...items);
        const opts: MockExamOptions = {
          examName: u.title,
          period: "",
          subject: "영어 영역",
          grade: input.grade ?? "",
          includeListening: false,
          showSource: true,
          hideCheckNotice: true,
          theme: { color: accent, series, season: input.season, unitNo: "", unitTitle: label.name, brand, plainNumbers: true } satisfies BookTheme,
          book: { th: sth, startPage: cur },
        };
        const pages = mockExamPages({ items, options: opts, mode: "student" });
        const k0 = key++;
        // 소단원마다 쪽 key가 겹치지 않게 다시 붙인다
        pages.forEach((pg, i) => body.push(cloneElement(pg as ReactElement, { key: `q${k0}_${i}` })));
        cur += pages.length;
      }
    }
  }

  // 정답
  toOdd();
  const teacher = input.mode === "teacher";
  const answerTitle = teacher ? "정답과 해설" : "빠른 정답";
  toc.push({ level: 0, tag: "Answers", title: answerTitle, page: cur });
  const answer = mockAnswerPage({
    items: allItems,
    offset: 0,
    withExplanations: teacher,
    title: answerTitle,
    theme: { color: accent, series, season: input.season, unitNo: "", unitTitle: answerTitle, brand },
    book: { th: { ...baseTh, heading: answerTitle }, firstPage: cur },
  });

  const title = `${series} ${input.season}`.trim();
  return (
    <Document title={title}>
      <Cover th={baseTh} season={input.season} teacher={teacher} units={units.map((u) => unitLabel(u.title))} note={input.coverNote ?? ""} />
      <BlankPage />
      <Toc th={baseTh} rows={toc} pageNo={3} />
      <BlankPage />
      {body}
      {answer}
    </Document>
  );
}

// ── 주간지(숙제) ──
// 단원(Theme) 하나 = 주간지 한 부. 1쪽(오른쪽) 표지 겸 확인란 → 2쪽(왼쪽)부터 문제(펼친 면) → 정답(선생님용은 해설, 학생용은 넣지 않음).
// 필기 쪽·간지는 없고, 소단원은 머리 제목에만 쓴다. 번호는 부마다 1번부터.
export interface WeeklyInput {
  unit: BookUnitInput;
  mode: "student" | "teacher";
  series: string;
  season: string;
  brand?: string;
  band?: string;
  grade?: string;
  rangeNote?: string; // 예: 평가원 2023~2024학년도 + 3월 고3 학평 2022~2023학년도
  answersForStudent?: boolean; // 학생용에도 빠른 정답을 넣을지(기본: 안 넣음)
}

function WeeklyCover({ th, label, note, count, teacher }: { th: BandTheme; label: UnitLabel; note: string; count: number; teacher: boolean }) {
  const field = (name: string) => (
    <View key={name} style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", marginRight: 14 }}>
      <T style={{ fontSize: 10, color: "#555555", marginRight: 6 }}>{name}</T>
      <View style={{ flex: 1, borderBottomWidth: 0.8, borderBottomColor: "#9A9A9A", height: 16 }} />
    </View>
  );
  return (
    <Page size="A4" style={s.bare}>
      <View style={{ height: 330, backgroundColor: th.band, paddingHorizontal: 54, paddingTop: 50, overflow: "hidden" }}>
        <View style={{ position: "absolute", top: -120, left: 330, width: 340, height: 340, borderRadius: 170, backgroundColor: "#FFFFFF", opacity: 0.15 }} />
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <LogoBadge th={th} size={42} />
          <T style={{ marginLeft: 12, fontSize: 12, fontWeight: 700, letterSpacing: 2, color: "#FFFFFF" }}>{`${th.brand}  ·  ${th.series}`}</T>
        </View>
        <T style={{ marginTop: 70, fontSize: 10, letterSpacing: 6, color: "#FFFFFF" }}>WEEKLY HOMEWORK</T>
        <T style={{ fontSize: 34, fontWeight: 700, color: "#FFFFFF", marginTop: 6 }}>{label.heading}</T>
        {note ? <T style={{ marginTop: 10, fontSize: 9.5, color: "#FFFFFF" }}>{note}</T> : null}
      </View>
      <View style={{ paddingHorizontal: 54, paddingTop: 40 }}>
        <View style={{ flexDirection: "row" }}>{["이름", "날짜", "점수"].map(field)}</View>
        <T style={{ marginTop: 30, fontSize: 10.5, color: "#444444", lineHeight: 1.7 }}>
          {`· 이번 주 수업에서 배운 ${label.name} 풀이법을 그대로 적용해 보세요.\n· 근거가 된 문장에 밑줄을 긋고, 틀린 문항은 왜 틀렸는지 한 줄로 적어 오세요.\n· 문항 수: ${count}문항`}
        </T>
        <View style={{ marginTop: 34, borderWidth: 0.8, borderColor: "#D0D0D0", borderRadius: 8, height: 150, padding: 12 }}>
          <T style={{ fontSize: 9, letterSpacing: 3, color: "#9A9A9A" }}>{teacher ? "확인 · 코멘트 (선생님용)" : "확인 · 코멘트"}</T>
        </View>
      </View>
      <BandFooter th={th} pageNo={1} />
    </Page>
  );
}

export function buildWeekly(input: WeeklyInput): BookDoc {
  const brand = input.brand ?? "T&BEDU";
  const band = input.band ?? "#8DD3EE";
  const accent = accentOf(band);
  const series = input.series.trim() || brand;
  const label = unitLabel(input.unit.title);
  const th: BandTheme = { band, accent, series, brand, heading: label.heading };
  const teacher = input.mode === "teacher";

  const blocks = parseUnit(input.unit.concept ?? "");
  let sections = blocks.filter((b): b is Sectioned => b.kind === "divider" || b.kind === "questions");
  if (!sections.length) sections = [{ kind: "questions", label: "", title: "", nums: [], catchAll: true }];
  const groups = assignItems(input.unit.items, sections);

  const body: ReactNode[] = [];
  const allItems: MockExamItem[] = [];
  let cur = 2; // 1쪽 표지(오른쪽) → 2쪽(왼쪽)부터 문제
  let no = 0;
  sections.forEach((sec, k) => {
    const items = groups[k].map((it) => ({ ...it, orderNum: ++no }));
    if (!items.length) return;
    allItems.push(...items);
    const secTitle = `${sec.label} ${sec.title}`.trim();
    const sth: BandTheme = { ...th, sub: secTitle || undefined };
    const opts: MockExamOptions = {
      examName: input.unit.title,
      period: "",
      subject: "영어 영역",
      grade: input.grade ?? "",
      includeListening: false,
      showSource: true,
      hideCheckNotice: true,
      theme: { color: accent, series, season: input.season, unitNo: "", unitTitle: label.name, brand, plainNumbers: true } satisfies BookTheme,
      book: { th: sth, startPage: cur },
    };
    const pages = mockExamPages({ items, options: opts, mode: "student" });
    pages.forEach((pg, i) => body.push(cloneElement(pg as ReactElement, { key: `w${k}_${i}` })));
    cur += pages.length;
  });

  const withAnswers = teacher || !!input.answersForStudent;
  let answer: ReactNode = null;
  if (withAnswers && allItems.length) {
    if (isLeftPage(cur)) {
      body.push(<BlankPage key="wpad" />);
      cur += 1;
    }
    const answerTitle = teacher ? "정답과 해설" : "빠른 정답";
    answer = mockAnswerPage({
      items: allItems,
      offset: 0,
      withExplanations: teacher,
      title: answerTitle,
      theme: { color: accent, series, season: input.season, unitNo: "", unitTitle: answerTitle, brand },
      book: { th: { ...th, heading: `${label.heading}  ·  ${answerTitle}` }, firstPage: cur },
    });
  }

  return (
    <Document title={`${series} 주간지 ${label.tag}`}>
      <WeeklyCover th={th} label={label} note={input.rangeNote ?? ""} count={allItems.length} teacher={teacher} />
      {body}
      {answer}
    </Document>
  );
}
