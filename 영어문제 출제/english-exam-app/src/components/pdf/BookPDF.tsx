"use client";

/**
 * 책 한 권(제본) PDF: 표지 → 목차 → Prologue → Theme 1~N → Epilogue → 정답.
 * 단원 = 시험지 1개. 시험지 제목으로 Prologue / Theme N / Epilogue 를 정한다.
 *
 * 제본: PDF 1쪽(표지, 단면)이 오른쪽 쪽, 2쪽 목차가 왼쪽 쪽. 짝수 쪽은 왼쪽, 홀수 쪽은 오른쪽. 단원 간지·소단원 간지·정답은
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
import { Document, Page, Text, View, StyleSheet, Svg, Defs, LinearGradient, Stop, Rect, type DocumentProps } from "@react-pdf/renderer";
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
  SubjectBadge,
  isLeftPage,
  BOOK_PAD_TOP,
  BOOK_PAD_X,
  type BandTheme,
} from "./BookChrome";
import { ConceptBlocks, sectionIndex } from "./TextbookPDF";
import { CoverArt } from "./CoverArt";

export const DEFAULT_COVER_COPY = "보이지 않던 글의 구조가\n보이기 시작한다";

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
  tag: string; // 예: Theme 3 / Prologue, 단원 번호가 없으면 빈 글자(실전 혼합)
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
      // 문항 번호 괄호 "(43~45번)"만 지운다 — "장문(2)" 같은 이름 속 괄호는 남김
      .replace(/\s*\([^)]*번[^)]*\)/g, "")
      .trim() || title;
  const tag = kind === "prologue" ? "Prologue" : kind === "epilogue" ? "Epilogue" : no !== null ? `Theme ${no}` : "";
  return { kind, no, name, tag, heading: tag ? `${tag}. ${name}` : name };
}

// 주간지 파일 이름 — 같은 단원의 1·2·3회가 겹치지 않게 회차가 든 제목 전체를 쓴다
export function weeklyFileName(series: string, title: string, mode: "student" | "teacher"): string {
  const name = unitLabel(title).heading.replace(/[\\/:*?"<>|]+/g, " ");
  return `${series || "교재"}_주간지_${name}_${mode === "teacher" ? "선생님용" : "학생용"}.pdf`;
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
      k = sectionIndex(it, sections);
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

// 고1·고2 학평("2025년 3월 고1 전국연합학력평가 18번")은 학년도 범위와 상관없는 기출 — LOG IN은 책/주간지를 시험지 출처로 나눈다
const G12_MOCK = /\d{4}년\s*\d{1,2}월\s*고[12]\s/;

// keepUndated: 학년도가 없는 문항(예: Prologue 연습문항)을 남길지
export function filterByYear<T extends { question: { source?: string | null } }>(items: T[], r: YearRange, keepUndated: boolean): T[] {
  return items.filter((it) => {
    const y = sourceYear(it.question.source);
    if (!y) return keepUndated || G12_MOCK.test(it.question.source ?? "");
    const [a, b] = y.march ? r.march : r.mock;
    return y.year >= a && y.year <= b;
  });
}

// 문항 출처에 적힌 학년도의 처음~끝(평가원 쪽·3월 쪽 따로). 이 범위로 거르면 아무것도 빠지지 않는다.
// 학년도가 하나도 없으면 null, 한쪽만 있으면 다른 쪽은 그 범위를 따라간다
export function yearSpan(items: { question: { source?: string | null } }[]): YearRange | null {
  const mock: number[] = [];
  const march: number[] = [];
  for (const it of items) {
    const y = sourceYear(it.question.source);
    if (y) (y.march ? march : mock).push(y.year);
  }
  const span = (a: number[]): [number, number] | null => (a.length ? [Math.min(...a), Math.max(...a)] : null);
  const m = span(mock);
  const r = span(march);
  if (!m && !r) return null;
  return { mock: m ?? r!, march: r ?? m! };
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
  coverNote?: string; // (쓰지 않음) 예전 표지의 기출 범위 한 줄 — 출처는 문항에만 적는다(사용자 요청 2026-12-08)
  coverCopy?: string; // 표지 문구(줄바꿈은 \n)
  subject?: string; // 과목 배지 글자(기본 E)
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

// 시리즈별 표지 설정 — 아래 흰 면의 소개 두 줄, 기본 띠 색, 표지 그러데이션 끝 색
// 색 흐름: LOG IN 민트 → Arcane 하늘 → Authentic 보라(몽환) → Destiny 밤하늘
// ink = 흰 종이 위 문양 선 색, deep = 표지 글자 색(없으면 accentOf(band))
export interface CoverPreset { title: string; desc: string; band: string; to?: string; ink: string; deep?: string }
export function coverPreset(series: string): CoverPreset {
  const key = series.trim().toLowerCase().replace(/[\s-]/g, "");
  if (key.startsWith("core"))
    return { title: "평가원 6·9월 모의평가 분석", desc: "출제 경향부터 문항별 핵심 근거, 수능 대비 포인트까지", band: "#7D8CA3", to: "#46536A", ink: "#5B6B85", deep: "#46536A" };
  if (key.startsWith("login"))
    return { title: "기초 영어 독해 · 문장 구조부터", desc: "문장의 뼈대를 읽는 법부터 고1·고2 기출 적용까지 한 권으로", band: "#6FCFB4", to: "#86CFE6", ink: "#35AE93" };
  if (key.startsWith("auth"))
    return { title: "수능 영어 독해 · 고난도 유형 완성", desc: "함축·빈칸·순서·삽입, 고난도 기출을 근거로 끝까지 푸는 법", band: "#A898E8", to: "#6B58C4", ink: "#7F6CD6", deep: "#5B47B8" };
  if (key.startsWith("dest"))
    return { title: "수능 영어 독해 · 실전 완성", desc: "모든 유형을 하나로 잇는 실전 모의고사로 마무리하는 한 권", band: "#4B3F98", to: "#1A2150", ink: "#3A3288", deep: "#2E2878" };
  return { title: "수능 영어 독해 · 유형별 기출 완성", desc: "글 읽기의 틀부터 유형별 풀이, 실전 적용까지 한 권으로", band: "#8DD3EE", ink: "#3BA7D3" };
}

// ── 표지 테두리 ──
// 넓은 색면은 컬러 인쇄에서 번져서, 색면 자리를 그러데이션 테두리로만 두른다(사용자 확정 2026-12-30). 문양은 테두리에 닿지 않게 안쪽에 넣는다.
// 스프링 제본: 구멍이 뚫리는 안쪽은 20mm, 바깥쪽은 10mm 띄운다.
const PAGE_W = 595.28;
const FRAME_TOP = 28;
const FRAME_LINE = 4;
const FRAME_BIND = 57;
const FRAME_OUT = 28;
const FRAME_PAD = 28; // 테두리 바깥선 → 글자
const FRAME_W = PAGE_W - FRAME_BIND - FRAME_OUT;
const COVER_FRAME_H = 632;
const COVER_ART = 322;

// 표지에 쓰는 색. 띠 색을 직접 고른 교재는 그 색에서 뽑는다
function coverColors(th: BandTheme): { from: string; to: string; ink: string; deep: string } {
  const p = coverPreset(th.series);
  if (p.band.toLowerCase() !== th.band.trim().toLowerCase()) return { from: th.band, to: th.accent, ink: th.accent, deep: th.accent };
  return { from: p.band, to: p.to ?? p.ink, ink: p.ink, deep: p.deep ?? th.accent };
}

// 구멍이 왼쪽(오른쪽 쪽)인지 오른쪽(왼쪽 쪽)인지에 따라 테두리와 글자의 좌우 자리
const frameSides = (bindLeft: boolean) => {
  const [l, r] = bindLeft ? [FRAME_BIND, FRAME_OUT] : [FRAME_OUT, FRAME_BIND];
  return { frameLeft: l, frameRight: r, left: l + FRAME_PAD, right: r + FRAME_PAD };
};

// react-pdf는 선(stroke)에 그러데이션을 못 쓴다 → 색 사각형 위에 흰 사각형을 얹어 테두리를 만든다
function CoverFrame({ th, height, bindLeft }: { th: BandTheme; height: number; bindLeft: boolean }) {
  const { from, to } = coverColors(th);
  const w = FRAME_W;
  return (
    <Svg style={{ position: "absolute", top: FRAME_TOP, left: frameSides(bindLeft).frameLeft }} width={w} height={height}>
      <Defs>
        <LinearGradient id="coverFrame" x1="0" y1="0" x2="0.35" y2="1">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={height} rx={14} ry={14} fill="url(#coverFrame)" />
      <Rect x={FRAME_LINE} y={FRAME_LINE} width={w - FRAME_LINE * 2} height={height - FRAME_LINE * 2} rx={10} ry={10} fill="#FFFFFF" />
    </Svg>
  );
}

// 표지(단면 인쇄, 표지만): 테두리 안에 문양 + 교재 이름 / 아래에 소개 두 줄과 학생용·선생님용. 목차는 다음 쪽(왼쪽)
function Cover({ th, season, teacher, copy }: { th: BandTheme; season: string; teacher: boolean; copy: string }) {
  const { ink, deep } = coverColors(th);
  const cth = { ...th, accent: deep };
  const { left, right } = frameSides(true);
  return (
    <Page size="A4" style={s.bare}>
      <CoverFrame th={th} height={COVER_FRAME_H} bindLeft />
      <View style={{ position: "absolute", top: 108, right: FRAME_OUT + 20 }}>
        <CoverArt series={th.series} size={COVER_ART} ink={ink} />
      </View>
      <View style={{ position: "absolute", top: 54, left, right, flexDirection: "row", alignItems: "center" }}>
        <LogoBadge th={cth} size={46} />
        <T style={{ marginLeft: 12, fontSize: 13, fontWeight: 700, letterSpacing: 2, color: deep }}>{th.brand}</T>
        <View style={{ marginLeft: "auto", borderWidth: 1.2, borderColor: deep, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 4 }}>
          <T style={{ fontSize: 9.5, letterSpacing: 3, color: deep, fontWeight: 700 }}>{season}</T>
        </View>
      </View>
      <View style={{ position: "absolute", left, right, bottom: 214 }}>
        {copy.split("\n").map((line, i) => (
          <T key={i} style={{ fontSize: 21, fontWeight: 700, color: "#2A2A2A", lineHeight: 1.45 }}>{line}</T>
        ))}
        <T style={{ marginTop: 16, fontSize: 10, letterSpacing: 6, color: deep }}>ENGLISH READING</T>
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <T style={{ fontSize: 76, fontWeight: 700, color: deep, lineHeight: 1.1 }}>{th.series}</T>
          <View style={{ marginTop: 14, marginLeft: 8 }}>
            <SubjectBadge letter={th.subject ?? "E"} size={34} bg={deep} fg="#FFFFFF" />
          </View>
        </View>
        <View style={{ width: 80, height: 5, backgroundColor: ink, marginTop: 18 }} />
      </View>
      <View style={{ position: "absolute", left, right, top: 686 }}>
        <T style={{ fontSize: 14, fontWeight: 700, color: "#1A1A1A" }}>{coverPreset(th.series).title}</T>
        <T style={{ marginTop: 6, fontSize: 10, color: "#6A6A6A", lineHeight: 1.6 }}>{coverPreset(th.series).desc}</T>
      </View>
      <View style={{ position: "absolute", bottom: 40, left, right, flexDirection: "row", alignItems: "center" }}>
        {/* 선생님용은 한눈에 구분되게 채운 알약, 학생용은 선만 */}
        <View style={{ borderWidth: 1.2, borderColor: deep, backgroundColor: teacher ? deep : "#FFFFFF", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 3 }}>
          <T style={{ fontSize: 9.5, color: teacher ? "#FFFFFF" : deep, fontWeight: 700 }}>{teacher ? "선생님용 · 정답과 해설" : "학생용"}</T>
        </View>
        <T style={{ marginLeft: "auto", fontSize: 9, color: "#8A8A8A", letterSpacing: 2 }}>{th.brand}</T>
      </View>
    </Page>
  );
}

// 뒷표지: 앞표지와 같은 테두리·문양에서 글자만 뺀 쪽. 책 뒷면이라 구멍은 오른쪽, 문양은 가운데
function BackCover({ th }: { th: BandTheme }) {
  const size = 400;
  return (
    <Page size="A4" style={s.bare}>
      <CoverFrame th={th} height={COVER_FRAME_H} bindLeft={false} />
      <View style={{ position: "absolute", top: FRAME_TOP + (COVER_FRAME_H - size) / 2, left: FRAME_OUT + (FRAME_W - size) / 2 }}>
        <CoverArt series={th.series} size={size} ink={coverColors(th).ink} />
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

// 단원 간지: 테두리 칸 + 단원 이름 + 소단원 목록
function UnitDivider({ th, label, sections, pageNo }: { th: BandTheme; label: UnitLabel; sections: string[]; pageNo: number }) {
  const big = label.kind === "theme" ? String(label.no ?? "").padStart(2, "0") : label.tag;
  const left = isLeftPage(pageNo);
  const dense = sections.length > 8;
  const { deep } = coverColors(th);
  const side = frameSides(!left);
  return (
    <Page size="A4" style={s.bare}>
      <CoverFrame th={th} height={392} bindLeft={!left} />
      <View style={{ position: "absolute", top: 60, left: side.left, right: side.right, alignItems: left ? "flex-start" : "flex-end" }}>
        <LogoBadge th={{ ...th, accent: deep }} size={46} />
        <T style={{ marginTop: 84, fontSize: 11, letterSpacing: 6, color: deep }}>
          {label.kind === "theme" ? "THEME" : label.kind === "prologue" ? "BEFORE YOU READ" : "PUT IT TOGETHER"}
        </T>
        <T style={{ fontSize: label.kind === "theme" ? 96 : 54, fontWeight: 700, color: deep, lineHeight: 1.25 }}>{big}</T>
        <T style={{ marginTop: 4, fontSize: 26, fontWeight: 700, color: "#2A2A2A", textAlign: left ? "left" : "right" }}>{label.name}</T>
      </View>
      {sections.length ? (
        <View style={{ position: "absolute", top: 454, left: side.left, right: side.right }}>
          {sections.map((t, i) => (
            // 목록이 길면(예: Prologue 12줄) 글자·줄 간격을 줄여 쪽 번호와 겹치지 않게
            <View key={i} style={{ flexDirection: "row", paddingVertical: dense ? 3.5 : 7, borderBottomWidth: 0.6, borderBottomColor: "#D5D5D5" }}>
              <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: th.band, marginTop: dense ? 5 : 6, marginRight: 10 }} />
              <T style={{ fontSize: dense ? 10.5 : 12 }}>{t}</T>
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
// Theme 안을 원리 → 문제편으로 나눈다(사용자 확정 2026-12-08)
export const PRINCIPLE = "Key Principle · 핵심 원리";
export const PRACTICE = "Practice · 기출 적용";

// 문제편 간지(오른쪽 쪽): 다음 쪽(왼쪽)부터 문제가 펼친 면으로 이어진다
function PracticeDivider({ th, pageNo, section, count }: { th: BandTheme; pageNo: number; section: string; count: number }) {
  const check = (name: string, tail: string) => (
    <View style={{ flexDirection: "row", alignItems: "flex-end", marginRight: 22 }}>
      <T style={{ fontSize: 10, color: "#666666", marginRight: 6 }}>{name}</T>
      <View style={{ width: 70, borderBottomWidth: 0.8, borderBottomColor: "#A0A0A0", height: 14 }} />
      {tail ? <T style={{ fontSize: 10, color: "#666666", marginLeft: 4 }}>{tail}</T> : null}
    </View>
  );
  return (
    <Page size="A4" style={s.page}>
      <BandStrip color={th.band} />
      <BandHeader th={th} pageNo={pageNo} first={false} />
      <View style={{ marginTop: 200, alignItems: "flex-end" }}>
        <T style={{ fontSize: 11, letterSpacing: 6, color: "#8A8A8A" }}>{th.heading}</T>
        <T style={{ fontSize: 54, fontWeight: 700, color: th.accent, lineHeight: 1.15, marginTop: 6 }}>Practice</T>
        <T style={{ fontSize: 20, fontWeight: 700, marginTop: 2 }}>기출 적용</T>
        {section ? <T style={{ fontSize: 12, color: "#555555", marginTop: 8 }}>{section}</T> : null}
        <View style={{ width: 90, height: 5, backgroundColor: th.band, marginTop: 16 }} />
        <T style={{ fontSize: 10.5, color: "#555555", marginTop: 14 }}>{`기출 ${count}문항`}</T>
      </View>
      <View style={{ position: "absolute", bottom: 90, right: BOOK_PAD_X, flexDirection: "row" }}>
        {check("푼 날짜", "")}
        {check("맞은 개수", `/ ${count}`)}
      </View>
      <BandFooter th={th} pageNo={pageNo} />
    </Page>
  );
}

function NotePage({ th, pageNo, title, label = "NOTE" }: { th: BandTheme; pageNo: number; title?: string; label?: string }) {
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
        <T style={{ fontSize: 9, letterSpacing: 4, color: "#B0B0B0", marginTop: 4, textAlign: isLeftPage(pageNo) ? "left" : "right" }}>{label}</T>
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
  const series = input.series.trim() || brand;
  const band = input.band ?? coverPreset(series).band;
  const accent = accentOf(band);
  const notePages = input.notePages ?? 2;
  const baseTh: BandTheme = { band, accent, series, brand, heading: "", subject: input.subject ?? "E" };
  const measure = (page: ReactElement) => countPages(<Document>{page}</Document>);

  const units = sortUnits(input.units);
  const body: ReactNode[] = [];
  const toc: TocRow[] = [];
  const allItems: MockExamItem[] = [];
  let cur = 3; // 1 표지(단면), 2 목차(왼쪽) → 3쪽(오른쪽)부터 단원 — 목차와 첫 단원 간지가 펼친 면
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
    // Theme은 원리(Key Principle) → 문제편(Practice). 소단원이 있으면 소단원마다 원리 → 문제편
    const isTheme = label.kind === "theme";
    const hasSections = blocks.some((b) => b.kind === "divider");
    const flat = isTheme && !hasSections; // 소단원 없는 Theme: 단원 전체가 원리 하나 + 문제편 하나
    const pth: BandTheme = flat ? { ...th, sub: PRINCIPLE } : th; // 원리 쪽 머리
    const noteLabel = isTheme ? "KEY PRINCIPLE" : "NOTE";
    const hasPrinciple = blocks.some((b) => b.kind === "concept" || b.kind === "note" || b.kind === "blank");

    toOdd();
    toc.push({ level: 0, tag: label.tag, title: label.name, page: cur });
    const subTitles = flat
      ? [...(hasPrinciple ? [PRINCIPLE] : []), PRACTICE]
      : blocks
          .filter((b) => b.kind === "divider" || b.kind === "blank" || (b.kind === "questions" && b.label))
          .map((b) => (b.kind === "blank" ? b.title : `${(b as Sectioned).label} ${(b as Sectioned).title}`.trim()))
          // 간지 목록에는 "… 연습" 묶음 줄을 빼고 제목만(목차에는 남김)
          .filter((t) => !/연습$/.test(t));
    push(<UnitDivider key={`ud${key++}`} th={th} label={label} sections={subTitles} pageNo={cur} />, 1);
    if (flat && hasPrinciple) toc.push({ level: 1, title: PRINCIPLE, page: cur });

    for (const b of blocks) {
      if (b.kind === "concept") {
        const el = (start: number) => <ConceptFlow key={`cf${key++}`} th={pth} text={b.text} firstPage={start} />;
        const n = await measure(el(cur));
        push(el(cur), n);
      } else if (b.kind === "note") {
        for (let i = 0; i < b.pages; i++) push(<NotePage key={`np${key++}`} th={pth} pageNo={cur} label={noteLabel} />, 1);
      } else if (b.kind === "blank") {
        toc.push({ level: 1, title: b.title, page: cur });
        push(<NotePage key={`bt${key++}`} th={pth} pageNo={cur} title={b.title} />, 1);
      } else {
        const k = sections.indexOf(b);
        const secTitle = `${b.label} ${b.title}`.trim();
        let sth: BandTheme = { ...th, sub: secTitle || undefined };
        if (b.kind === "divider") {
          toOdd();
          toc.push({ level: 1, title: secTitle, page: cur });
          const el = <SectionDivider key={`sd${key++}`} th={sth} label={b.label} title={b.title} concept={b.concept} />;
          push(el, await measure(el));
          for (let i = 0; i < notePages; i++) push(<NotePage key={`np${key++}`} th={sth} pageNo={cur} label={noteLabel} />, 1);
        }
        const items = groups[k].map((it) => ({ ...it, orderNum: ++no }));
        if (isTheme && items.length) {
          // 문제편 간지는 오른쪽 쪽 → 문제는 그 다음 왼쪽 쪽부터 펼친 면으로. 왼쪽이면 원리 쪽(필기)을 하나 더 넣는다
          if (isLeftPage(cur)) push(<NotePage key={`pad${key++}`} th={b.kind === "divider" ? sth : pth} pageNo={cur} label={noteLabel} />, 1);
          sth = { ...th, sub: secTitle ? `${secTitle}  ·  Practice` : PRACTICE };
          toc.push({ level: 1, title: secTitle ? `${secTitle} · Practice` : PRACTICE, page: cur });
          push(<PracticeDivider key={`pd${key++}`} th={sth} pageNo={cur} section={secTitle} count={items.length} />, 1);
        } else {
          // 문제는 항상 왼쪽(짝수) 쪽에서 시작해 펼친 면으로 이어지게: 오른쪽이면 필기 쪽 하나를 더 넣는다
          if (items.length && !isLeftPage(cur)) push(<NotePage key={`pad${key++}`} th={sth} pageNo={cur} />, 1);
          // 간지 없는 문항 묶음은 목차에 문제 시작 쪽을 적는다
          if (b.kind !== "divider" && secTitle) toc.push({ level: 1, title: secTitle, page: cur });
        }
        if (!items.length) continue;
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

  // 정답: 선생님용에만(학생에게는 답지를 주지 않는다 — 사용자 확정 2026-12-08)
  const teacher = input.mode === "teacher";
  let answer: ReactNode = null;
  if (teacher) {
    toOdd();
    const answerTitle = "정답과 해설";
    toc.push({ level: 0, tag: "Answers", title: answerTitle, page: cur });
    answer = mockAnswerPage({
      items: allItems,
      offset: 0,
      withExplanations: true,
      title: answerTitle,
      theme: { color: accent, series, season: input.season, unitNo: "", unitTitle: answerTitle, brand },
      book: { th: { ...baseTh, heading: answerTitle }, firstPage: cur },
    });
  }

  // 뒷표지는 맨 끝 짝수 쪽(책 뒷면)에 오도록, 필요하면 빈 쪽을 하나 넣는다
  let last = cur + (answer ? await measure(<>{answer}</>) : 0);
  const backPad = last % 2 === 1;
  if (backPad) last += 1;

  const title = `${series} ${input.season}`.trim();
  return (
    <Document title={title}>
      <Cover th={baseTh} season={input.season} teacher={teacher} copy={input.coverCopy ?? DEFAULT_COVER_COPY} />
      <Toc th={baseTh} rows={toc} pageNo={2} />
      {body}
      {answer}
      {backPad ? <BlankPage /> : null}
      <BackCover th={baseTh} />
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
  rangeNote?: string; // (쓰지 않음) 출처는 문항에만 적는다
  answersForStudent?: boolean; // 학생용에도 빠른 정답을 넣을지(기본: 안 넣음)
  subject?: string; // 과목 배지 글자(기본 E)
}

function WeeklyCover({ th, label, count, teacher }: { th: BandTheme; label: UnitLabel; count: number; teacher: boolean }) {
  const { deep } = coverColors(th);
  const { left, right } = frameSides(true);
  const field = (name: string) => (
    <View key={name} style={{ flex: 1, flexDirection: "row", alignItems: "flex-end", marginRight: 14 }}>
      <T style={{ fontSize: 10, color: "#555555", marginRight: 6 }}>{name}</T>
      <View style={{ flex: 1, borderBottomWidth: 0.8, borderBottomColor: "#9A9A9A", height: 16 }} />
    </View>
  );
  return (
    <Page size="A4" style={s.bare}>
      <CoverFrame th={th} height={302} bindLeft />
      <View style={{ position: "absolute", top: 54, left, right }}>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <LogoBadge th={{ ...th, accent: deep }} size={42} />
          <T style={{ marginLeft: 12, fontSize: 12, fontWeight: 700, letterSpacing: 2, color: deep }}>{`${th.brand}  ·  ${th.series}`}</T>
          <View style={{ marginLeft: 4, marginTop: -9 }}>
            <SubjectBadge letter={th.subject ?? "E"} size={15} bg={deep} fg="#FFFFFF" />
          </View>
        </View>
        <T style={{ marginTop: 74, fontSize: 10, letterSpacing: 6, color: deep }}>WEEKLY HOMEWORK</T>
        {/* 긴 제목은 끝 숫자만 다음 줄로 떨어지지 않게 줄인다 */}
        <T style={{ fontSize: label.heading.length > 17 ? 28 : 34, fontWeight: 700, color: deep, marginTop: 6 }}>{label.heading}</T>
      </View>
      <View style={{ position: "absolute", top: 370, left, right }}>
        <View style={{ flexDirection: "row" }}>{["이름", "날짜", "점수"].map(field)}</View>
        <T style={{ marginTop: 30, fontSize: 10.5, color: "#444444", lineHeight: 1.7 }}>
          {`· ${!label.tag ? "여러 유형이 섞여 있어요. 시간을 정해 두고 실전처럼 풀어 보세요." : `이번 주 수업에서 배운 ${label.name} 풀이법을 그대로 적용해 보세요.`}\n· 근거가 된 문장에 밑줄을 긋고, 틀린 문항은 왜 틀렸는지 한 줄로 적어 오세요.\n· 문항 수: ${count}문항`}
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
  const series = input.series.trim() || brand;
  const band = input.band ?? coverPreset(series).band;
  const accent = accentOf(band);
  const label = unitLabel(input.unit.title);
  const th: BandTheme = { band, accent, series, brand, heading: label.heading, subject: input.subject ?? "E" };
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
    <Document title={`${series} 주간지 ${label.heading}`}>
      <WeeklyCover th={th} label={label} count={allItems.length} teacher={teacher} />
      {body}
      {answer}
    </Document>
  );
}
