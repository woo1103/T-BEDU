"use client";

/**
 * 모의고사(학력평가·모의평가) 양식 시험지 PDF.
 * 교시 박스 + "영어 영역" 머리, 홀짝 쪽 머리, n/전체 쪽수, 2단(가운데 세로선),
 * 박스 없는 양쪽 정렬 지문, 각주, 길이에 맞춘 선지 배치, [n~m] 묶음 머리, 듣기 안내 박스.
 * 레이아웃 형식만 따르며 기관 문구·저작권 표시는 넣지 않는다.
 */

import type { ComponentProps, ReactNode } from "react";
import { Document, Page, Text, View, Svg, Line, Font, StyleSheet } from "@react-pdf/renderer";
import {
  parsePassage,
  isWritingType,
  normalizeUnderlineTags,
  splitInlineUnderline,
  normalizeMarkerChoices,
  isMarkerOnlyChoices,
  splitChart,
} from "@/lib/passage-parser";
import { BLANK_TOKEN, SERIF_METRICS, countLines, packColumns, textWidth } from "@/lib/pdf-layout";
import { groupSetRuns, SET_HEAD, splitSetPassage } from "@/lib/question-sets";
import ChartPDF, { chartPdfHeight } from "@/components/pdf/ChartPDF";
import { examOfSource } from "@/lib/question-source";
import { BandStrip, BandHeader, BandHeaderFlow, BandFooter, type BandTheme } from "@/components/pdf/BookChrome";

// 브라우저에선 /fonts URL, 테스트(Node)에선 디스크 경로
const FONT_BASE = typeof window === "undefined" ? `${process.cwd()}/public/fonts` : "/fonts";
Font.register({
  family: "NotoSerifKR",
  fonts: [
    { src: `${FONT_BASE}/NotoSerifKR-Regular.otf`, fontWeight: 400 },
    { src: `${FONT_BASE}/NotoSerifKR-Bold.otf`, fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

// 스타일 경계에서 하이픈 줄바꿈 금지 (ExamPDF와 동일한 이유)
const NO_HYPHEN_BREAK = { hyphenationPenalty: 10000 } as object;
function T(props: ComponentProps<typeof Text>) {
  return <Text {...NO_HYPHEN_BREAK} {...props} />;
}

const CIRCLE = ["①", "②", "③", "④", "⑤"];
const BLANK_TEXT = "_".repeat(18);
const RED = "#C62828";

export interface MockExamItem {
  orderNum: number;
  customPoints: number | null;
  question: {
    passage: string;
    question: string;
    choices: string;
    answer: string;
    points: number;
    questionType: string;
    explanation?: string | null;
    setId?: string | null;
    source?: string | null;
    sourceTag?: string; // 교재 양식: 발문 끝에 붙일 출처(buildBlocks가 채움)
  };
}

export interface MockExamOptions {
  examName: string; // 예: "2026학년도 10월 고1 모의고사 문제지"
  period: string; // 예: "제 3 교시"
  subject: string; // 예: "영어 영역"
  grade: string; // 예: "고1"
  includeListening: boolean; // 듣기 안내 박스 + 독해 18번부터
  showSource?: boolean; // 문항마다 출처 표기(교재 양식)
  hideCheckNotice?: boolean; // 끝의 "확인 사항" 상자 빼기(교재 양식)
  theme?: BookTheme; // 교재(매거진형) 머리·번호 색. 없으면 모의고사 양식 그대로
  book?: { th: BandTheme; startPage: number }; // 책(제본) 양식: 띠 머리 + 바깥쪽 쪽 번호. theme도 함께 준다(배치·번호 색)
}

export interface BookTheme {
  color: string; // 포인트 색
  series: string; // 교재 이름 (예: Arcane)
  season: string; // 예: SEASON 1
  unitNo: string; // 예: 03
  unitTitle: string; // 예: 대의파악
  brand: string; // 예: T&BEDU
  plainNumbers?: boolean; // 문항 번호를 "77." 로(책 양식). 기본은 두 자리 "07"
}

// 렌더 중인 교재 테마(문항 블록 render가 읽는다 — mockExamPages 안에서만 설정)
let RENDER_THEME: BookTheme | null = null;

export interface MockExamPDFProps {
  items: MockExamItem[];
  options: MockExamOptions;
  mode?: "student" | "teacher";
  showAnswers?: boolean;
  // 검사용: true면 단 페이지도 넘칠 때 쪽을 늘려(잘라내지 않고) 넘침이 쪽 수로 드러나게 한다
  revealOverflow?: boolean;
}

// ── 치수 (높이 계산과 스타일이 공유) ──
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const PAD_X = 46;
const PAD_TOP = 36;
const PAD_BOTTOM = 52; // 쪽수 박스 자리 포함
const FIRST_HEADER_H = 96;
const HEADER_H = 50;
const GUTTER = 22; // 단 사이(가운데 세로선 포함)
const COL_W = (PAGE_W - PAD_X * 2 - GUTTER) / 2;
const COLUMNS_PAD_TOP = 10;
const SAFETY = 14; // 추정 오차 여유
const headerHeight = (pageIndex: number, themed = false) => (pageIndex === 0 && !themed ? FIRST_HEADER_H : HEADER_H);
const colHeightFor = (pageIndex: number, themed = false) =>
  PAGE_H - PAD_TOP - PAD_BOTTOM - headerHeight(pageIndex, themed) - COLUMNS_PAD_TOP - SAFETY;
// 쪽 머리 아래 단 영역 전체 높이(쪽 경계 판정에 걸리지 않게 1pt 덜)
const columnsAreaHeight = (pageIndex: number, themed = false) =>
  PAGE_H - PAD_TOP - PAD_BOTTOM - headerHeight(pageIndex, themed) - 1;
const ITEM_GAP = 16;
// 긴 지문일수록 추정 오차(양쪽 정렬·굵은 정답 표시 등)가 커서 고정 여유만으론 부족 → 비례 여유 3%
const HEIGHT_PAD = 1.03;

const NUM_W = 20; // 문항 번호 칸
// 세 자리 번호(책 전체로 이어지는 100번대)는 칸을 넓혀 "165.윗글의"처럼 붙지 않게
const numW = (no: number) => (no >= 100 ? 28 : NUM_W);
const Q_FS = 10;
const Q_LH = Q_FS * 1.45;
const P_FS = 9.8;
const P_LH = P_FS * 1.55;
const P_INDENT = P_FS;
const INSET = 6; // 지문·선지 들여쓰기
const C_FS = 9.6;
const C_LH = C_FS * 1.45;
const C_GAP = 1.5;
const FN_FS = 7.5;
const FN_LH = FN_FS * 1.3;
const BOX_PAD_X = 8;
const BOX_PAD_Y = 6;
const BOX_BORDER = 0.8;
const BLANK_W = textWidth(BLANK_TEXT, P_FS, false, SERIF_METRICS);

const s = StyleSheet.create({
  page: {
    fontFamily: "NotoSerifKR",
    paddingTop: PAD_TOP,
    paddingBottom: PAD_BOTTOM,
    paddingHorizontal: PAD_X,
    color: "#111111",
  },
  // 첫 쪽 머리
  firstHeader: { height: FIRST_HEADER_H },
  examNameRow: { flexDirection: "row", alignItems: "flex-end", height: 30 },
  examName: { flex: 1, textAlign: "center", fontSize: 15 },
  bigPageNo: { fontSize: 24, width: 40, textAlign: "right" },
  titleRow: { flexDirection: "row", alignItems: "center", height: 52 },
  periodBox: {
    borderWidth: BOX_BORDER,
    borderColor: "#111111",
    borderRadius: 13,
    paddingHorizontal: 12,
    paddingVertical: 3,
  },
  periodText: { fontSize: 13 },
  bigTitle: { fontSize: 30, fontWeight: 700, textAlign: "center", flex: 1 },
  ruleThick: { borderBottomWidth: 1.6, borderBottomColor: "#111111" },
  // 이후 쪽 머리
  header: { height: HEADER_H },
  headerRow: { flexDirection: "row", alignItems: "center", height: 40 },
  headerTitle: { fontSize: 20, fontWeight: 700, textAlign: "center", flex: 1 },
  pageNo: { fontSize: 22, width: 70 },
  gradeBox: {
    width: 70,
    borderWidth: BOX_BORDER,
    borderColor: "#111111",
    borderRadius: 12,
    paddingVertical: 2,
  },
  gradeText: { fontSize: 13, fontWeight: 700, textAlign: "center" },
  // 본문 단
  columns: { flexDirection: "row", flex: 1, paddingTop: COLUMNS_PAD_TOP },
  columnsFixed: { flexDirection: "row", paddingTop: COLUMNS_PAD_TOP },
  column: { width: COL_W },
  divider: { width: GUTTER, alignItems: "center" },
  dividerLine: { width: 0.8, flex: 1, backgroundColor: "#111111" },
  // 문항
  qRow: { flexDirection: "row", marginBottom: 6 },
  qNum: { width: NUM_W, fontSize: 11, fontWeight: 700 },
  qText: { flex: 1, fontSize: Q_FS, lineHeight: 1.45 },
  sourceTag: { fontSize: Q_FS - 1.5, color: "#8A8A8A" },
  groupHead: { fontSize: 10.5, fontWeight: 700, lineHeight: 1.45, marginBottom: 6 },
  passage: {
    fontSize: P_FS,
    lineHeight: 1.55,
    textAlign: "justify",
    textIndent: 0, // 지문 첫 문단은 들여쓰지 않는다(사용자 요청 2026-12-08). 장문 세트의 둘째 문단부터만 들여씀
    paddingLeft: INSET,
    marginBottom: 6,
  },
  footnote: { fontSize: FN_FS, lineHeight: 1.3, textAlign: "right", marginBottom: 4 },
  box: {
    borderWidth: BOX_BORDER,
    borderColor: "#111111",
    paddingHorizontal: BOX_PAD_X,
    paddingVertical: BOX_PAD_Y,
    marginLeft: INSET,
    marginBottom: 6,
  },
  boxText: { fontSize: P_FS, lineHeight: 1.55, textAlign: "justify", textIndent: P_INDENT },
  // 안내문(27·28번): 줄마다 그대로, 들여쓰기·양쪽 정렬 없이
  announceText: { fontSize: P_FS, lineHeight: 1.55 },
  segRow: { flexDirection: "row", paddingLeft: INSET, marginBottom: 3 },
  segLabel: { width: 22, fontSize: P_FS, lineHeight: 1.55 },
  segText: { flex: 1, fontSize: P_FS, lineHeight: 1.55, textAlign: "justify" },
  arrow: { textAlign: "center", fontSize: 12, height: 18 },
  choicesWrap: { paddingLeft: INSET },
  choiceRow: { flexDirection: "row", marginBottom: C_GAP },
  choiceCell: { flexDirection: "row" },
  choiceLabel: { width: 14, fontSize: C_FS, lineHeight: 1.45 },
  choiceText: { flex: 1, fontSize: C_FS, lineHeight: 1.45 },
  answerArea: {
    borderWidth: BOX_BORDER,
    borderColor: "#999999",
    borderStyle: "dashed",
    height: 60,
    marginLeft: INSET,
    marginBottom: 6,
  },
  noticeBox: {
    borderWidth: BOX_BORDER,
    borderColor: "#111111",
    paddingHorizontal: BOX_PAD_X,
    paddingVertical: BOX_PAD_Y,
  },
  noticeText: { fontSize: P_FS, lineHeight: 1.5, textAlign: "justify", textIndent: P_INDENT },
  // 쪽수
  footer: { position: "absolute", bottom: 20, left: 0, right: 0, alignItems: "center" },
  slashBox: { width: 52, height: 20, borderWidth: BOX_BORDER, borderColor: "#111111", position: "relative" },
  slashNo: { position: "absolute", top: 1, left: 6, fontSize: 11, fontWeight: 700 },
  slashTotal: { position: "absolute", bottom: 0, right: 6, fontSize: 11, fontWeight: 700 },
  // 정답표
  answerTitle: { fontSize: 14, fontWeight: 700, textAlign: "center", marginVertical: 14 },
  answerGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center" },
  answerCell: { width: 56, flexDirection: "row", borderWidth: 0.6, borderColor: "#777777", margin: 2 },
  answerNum: { width: 24, fontSize: 9, textAlign: "center", backgroundColor: "#EEEEEE", paddingVertical: 3 },
  answerVal: { flex: 1, fontSize: 10, textAlign: "center", paddingVertical: 2, color: RED, fontWeight: 700 },
  // 해설
  explainTitle: { fontSize: 13, fontWeight: 700, textAlign: "center", marginTop: 18, marginBottom: 10 },
  explainItem: { marginBottom: 8 },
  explainHead: { fontSize: 10, fontWeight: 700, marginBottom: 2 },
  explainText: { fontSize: 9.5, lineHeight: 1.55, textAlign: "justify" },
});

// ── 텍스트 유틸 ──
interface Choice {
  label: string;
  text: string;
  isCorrect: boolean;
}

function parseChoices(json: string): Choice[] {
  try {
    const raw = JSON.parse(json) as Choice[];
    if (!Array.isArray(raw)) return [];
    return normalizeMarkerChoices(raw.map((c, i) => ({ label: c.label ?? CIRCLE[i] ?? "", text: c.text ?? "", isCorrect: !!c.isCorrect })));
  } catch {
    return [];
  }
}

// 지문 끝의 "* 단어: 뜻" 줄을 각주로 분리
function splitFootnotes(passage: string): { body: string; notes: string[] } {
  const lines = (passage ?? "").replace(/\s+$/, "").split("\n");
  const notes: string[] = [];
  while (lines.length > 0 && /^\s*\*+\s*\S/.test(lines[lines.length - 1])) {
    notes.unshift(lines.pop()!.trim());
  }
  return { body: lines.join("\n").replace(/\s+$/, ""), notes };
}

// "______(A)______" 처럼 라벨을 감싼 빈칸은 짧은 빈칸 "____(A)____"으로(요약문 등)
const SHORT_BLANK_MARK = "";
const SHORT_BLANK = "_".repeat(7);
function shortenLabeledBlanks(text: string): string {
  return (text ?? "").replace(/_{3,}\s*(\([A-E]\))\s*_{3,}/g, `${SHORT_BLANK_MARK}$1${SHORT_BLANK_MARK}`);
}

// 빈칸·밑줄 런 (빈칸은 이웃 일반 텍스트와 합쳐 구두점과 붙어 다니게)
function inlineRuns(text: string): { text: string; underline: boolean }[] {
  const runs: { text: string; underline: boolean }[] = [];
  for (const seg of splitInlineUnderline(normalizeUnderlineTags(shortenLabeledBlanks(text)))) {
    const piece = seg.blank ? BLANK_TEXT : seg.text.replaceAll(SHORT_BLANK_MARK, SHORT_BLANK);
    const underline = !seg.blank && seg.underline;
    const last = runs[runs.length - 1];
    if (last && !last.underline && !underline) last.text += piece;
    else runs.push({ text: piece, underline });
  }
  return runs;
}

function inlineNodes(text: string): ReactNode[] {
  return inlineRuns(text).map((r, i) =>
    r.underline ? (
      <T key={i} style={{ textDecoration: "underline" }}>
        {r.text}
      </T>
    ) : (
      r.text
    )
  );
}

function Inline({ text, style }: { text: string; style: ComponentProps<typeof View>["style"] }) {
  return <T style={style}>{inlineNodes(text)}</T>;
}

function measureText(text: string): string {
  return splitInlineUnderline(normalizeUnderlineTags(shortenLabeledBlanks(text)))
    .map((x) => (x.blank ? BLANK_TOKEN : x.text.replaceAll(SHORT_BLANK_MARK, SHORT_BLANK)))
    .join("");
}

const serifLines = (text: string, fs: number, width: number, extra: { bold?: boolean; indent?: number } = {}) =>
  countLines(measureText(text), fs, width, {
    metrics: SERIF_METRICS,
    blankWidth: BLANK_W,
    bold: extra.bold,
    firstLineIndent: extra.indent,
  });

// ── 선지 배치: 모든 선지가 들어가는 최대 개수(5·3·2·1)로 한 줄에 배치 ──
function choicesPerRow(choices: Choice[], width: number): number {
  for (const n of [5, 3, 2]) {
    const cell = width / n;
    const fits = choices.every(
      (c, i) => textWidth(`${CIRCLE[i] ?? ""} ${c.text}`, C_FS, false, SERIF_METRICS) + 14 <= cell - 4
    );
    if (fits) return n;
  }
  return 1;
}

function choicesHeight(choices: Choice[], width = COL_W - INSET): number {
  if (choices.length === 0) return 0;
  if (isMarkerOnlyChoices(choices)) return C_LH + C_GAP;
  const n = choicesPerRow(choices, width);
  if (n > 1) return Math.ceil(choices.length / n) * (C_LH + C_GAP);
  return choices.reduce(
    (h, c) => h + countLines(c.text, C_FS, width - 14, { metrics: SERIF_METRICS }) * C_LH + C_GAP,
    0
  );
}

function Choices({ choices, highlight }: { choices: Choice[]; highlight: boolean }) {
  const width = COL_W - INSET;
  const mark = (c: Choice) => (highlight && c.isCorrect ? { color: RED, fontWeight: 700 as const } : {});
  if (isMarkerOnlyChoices(choices)) {
    return (
      <View style={[s.choicesWrap, s.choiceRow, { justifyContent: "space-between", paddingRight: 20 }]}>
        {choices.map((c, i) => (
          <T key={i} style={[{ fontSize: C_FS, lineHeight: 1.45 }, mark(c)]}>
            {CIRCLE[i]}
          </T>
        ))}
      </View>
    );
  }
  const n = choicesPerRow(choices, width);
  const rows: Choice[][] = [];
  for (let i = 0; i < choices.length; i += n) rows.push(choices.slice(i, i + n));
  return (
    <View style={s.choicesWrap}>
      {rows.map((row, r) => (
        <View key={r} style={s.choiceRow}>
          {row.map((c, k) => {
            const idx = r * n + k;
            return (
              <View key={k} style={[s.choiceCell, { width: n === 1 ? width : width / n }]}>
                <T style={[s.choiceLabel, mark(c)]}>{CIRCLE[idx]}</T>
                <T style={[s.choiceText, mark(c)]}>{c.text}</T>
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
}

// ── 블록(단에 배치되는 단위) ──
interface Block {
  key: string;
  height: number;
  pageBreak?: boolean; // 새 쪽에서 시작(교재: 장문 세트는 한 쪽에 한 지문)
  joinNext?: boolean; // 다음 블록과 붙여 그린다(장문 지문의 이어지는 문단). 배치 계산은 간격을 그대로 두므로 넘치지 않는다
  render: (highlight: boolean, mode: "student" | "teacher") => ReactNode;
}

const PASSAGE_W = COL_W - INSET;
const BOX_TEXT_W = COL_W - INSET - BOX_PAD_X * 2 - BOX_BORDER * 2;

function passageHeight(text: string, width = PASSAGE_W): number {
  return serifLines(text, P_FS, width, { indent: P_INDENT }) * P_LH + 6;
}
function boxHeight(text: string): number {
  return BOX_PAD_Y * 2 + BOX_BORDER * 2 + serifLines(text, P_FS, BOX_TEXT_W, { indent: P_INDENT }) * P_LH + 6;
}
function footnotesHeight(notes: string[]): number {
  return notes.length === 0 ? 0 : notes.length * FN_LH + 4;
}

const NOTICE_TYPES = ["27_notice", "28_notice2"];

function questionBlock(
  item: MockExamItem,
  displayNo: number,
  opts: { groupHead?: string; numberOnly?: boolean; part?: "head" | "tail" }
): Block {
  const q = item.question;
  const pts = item.customPoints || q.points;
  const choices = isWritingType(q.questionType) ? [] : parseChoices(q.choices);
  const { body, notes } = splitFootnotes(q.passage);
  const parsed = parsePassage(body, q.questionType);
  // 묶음 문항은 발문을 묶음 머리에 한 번만 쓰고, 번호 옆엔 배점만
  const tag = q.sourceTag ? ` 〔${q.sourceTag}〕` : "";
  const stemMain = opts.numberOnly ? (pts === 3 ? "[3점]" : "") : q.question + (pts === 3 ? " [3점]" : "");
  const stem = stemMain + tag; // 높이 계산용(출처 포함)

  let h = 0;
  if (opts.groupHead) h += serifLines(opts.groupHead, 10.5, COL_W, { bold: true }) * 10.5 * 1.45 + 6;
  h += stem ? Math.max(serifLines(stem, Q_FS, COL_W - numW(displayNo)) * Q_LH, 11 * 1.45) + 6 : 11 * 1.45 + 6;

  let content: ReactNode = null;
  switch (parsed.type) {
    case "order":
      h += boxHeight(parsed.givenParagraph);
      for (const seg of parsed.segments) {
        h += serifLines(seg.text, P_FS, PASSAGE_W - 22) * P_LH + 3;
      }
      content = (
        <>
          <View style={s.box}>
            <Inline text={parsed.givenParagraph} style={s.boxText} />
          </View>
          {parsed.segments.map((seg, i) => (
            <View key={i} style={s.segRow}>
              <T style={s.segLabel}>{seg.label}</T>
              <Inline text={seg.text} style={s.segText} />
            </View>
          ))}
        </>
      );
      break;
    case "insertion": {
      // 지문 속 "( ① )" 괄호는 파서가 떼어 두므로 여기서 한 겹 "(①)"으로 그린다
      const bodyText = parsed.bodyParts
        .map((p) => (p.marker ? ` (${p.marker}) ` : p.text))
        .join("")
        .replace(/[ \t]{2,}/g, " ")
        .trim();
      h += boxHeight(parsed.givenSentence) + passageHeight(bodyText);
      content = (
        <>
          <View style={s.box}>
            <Inline text={parsed.givenSentence} style={s.boxText} />
          </View>
          <T style={s.passage}>{bodyText}</T>
        </>
      );
      break;
    }
    case "grammar": {
      const flat = parsed.parts.map((p) => (p.underlined ? `${p.marker ?? ""}${p.underlined}` : p.text)).join("");
      h += passageHeight(flat);
      content = (
        <T style={s.passage}>
          {parsed.parts.map((p, i) =>
            p.underlined ? (
              <T key={i}>
                {p.marker ?? ""}
                <T style={{ textDecoration: "underline" }}>{p.underlined}</T>
              </T>
            ) : (
              <T key={i}>{p.text}</T>
            )
          )}
        </T>
      );
      break;
    }
    case "summary": {
      // 기출 추출본에 남은 표 머리 "(A) (B)" 줄은 지문에서 뺀다
      const main = parsed.mainPassage.replace(/\n[ \t]*(?:\([AB]\)[ \t]*)+(?=\n|$)/g, "");
      // "… social __(B)__ ." 처럼 빈칸 뒤 띄어 쓴 마침표가 홀로 줄바꿈되지 않게
      const summary = parsed.summaryText.replace(/\s+([.,?!])\s*$/, "$1");
      h += passageHeight(main) + 18 + boxHeight(summary);
      content = (
        <>
          <Inline text={main} style={s.passage} />
          <T style={s.arrow}>↓</T>
          <View style={s.box}>
            <Inline text={summary} style={s.boxText} />
          </View>
        </>
      );
      break;
    }
    case "writing":
      if (parsed.passage) h += passageHeight(parsed.passage);
      content = parsed.passage ? <Inline text={parsed.passage} style={s.passage} /> : null;
      break;
    default: {
      if (NOTICE_TYPES.includes(q.questionType) && parsed.text) {
        h += BOX_PAD_Y * 2 + BOX_BORDER * 2 + serifLines(parsed.text, P_FS, BOX_TEXT_W) * P_LH + 6;
        content = (
          <View style={s.box}>
            <Inline text={parsed.text} style={s.announceText} />
          </View>
        );
        break;
      }
      // 25번 도표: 그래프를 지문 위에
      const { chart, text } = splitChart(parsed.text);
      h += chartPdfHeight(chart, PASSAGE_W);
      if (text) h += passageHeight(text);
      content =
        chart || text ? (
          <>
            {chart && <ChartPDF chart={chart} width={PASSAGE_W} fontFamily="NotoSerifKR" />}
            {text ? <Inline text={text} style={s.passage} /> : null}
          </>
        ) : null;
    }
  }
  h += footnotesHeight(notes);
  const headH = h;

  // 요약문은 (A) …… (B) 표 형태 선지
  const summaryRows =
    parsed.type === "summary"
      ? choices.map((c) => {
          // 기출 추출본은 "(A) x …… (B) y" 말고 "x ······ y" / "x......y" 처럼 라벨 없이 오기도 한다
          const m = c.text.match(/^\s*(?:\(A\)\s*)?(.+?)\s*(?:[…·]+|\.{2,}|[-—]{2,})\s*(?:\(B\)\s*)?(.+?)\s*$/);
          return { a: m ? m[1] : c.text, b: m ? m[2] : "", isCorrect: c.isCorrect };
        })
      : null;
  if (summaryRows) h += (summaryRows.length + 1) * (C_LH + C_GAP);
  else h += choicesHeight(choices);
  const writing = isWritingType(q.questionType);
  if (writing) h += 66;

  // part: 한 단을 넘는 문항을 지문(head)·선지(tail) 두 블록으로 나눌 때
  const showHead = opts.part !== "tail";
  const showTail = opts.part !== "head";
  return {
    key: `q${displayNo}${opts.part ?? ""}`,
    height: opts.part === "head" ? headH : opts.part === "tail" ? h - headH : h,
    render: (highlight, mode) => (
      <View>
        {showHead && opts.groupHead && (
          <Inline text={opts.groupHead} style={RENDER_THEME ? [s.groupHead, { color: RENDER_THEME.color }] : s.groupHead} />
        )}
        {showHead && (
          <View style={s.qRow}>
            <T style={[s.qNum, { width: numW(displayNo) }, RENDER_THEME ? { color: RENDER_THEME.color } : {}]}>
              {RENDER_THEME && !RENDER_THEME.plainNumbers ? String(displayNo).padStart(2, "0") : `${displayNo}.`}
            </T>
            {stem ? (
              <T style={s.qText}>
                {inlineNodes(stemMain)}
                {tag ? <T style={s.sourceTag}>{tag}</T> : null}
              </T>
            ) : null}
          </View>
        )}
        {showHead && content}
        {showHead &&
          notes.map((n, i) => (
            <T key={i} style={s.footnote}>
              {n}
            </T>
          ))}
        {!showTail ? null : summaryRows ? (
          <View style={s.choicesWrap}>
            <View style={s.choiceRow}>
              <T style={[s.choiceLabel]}> </T>
              <T style={{ width: (PASSAGE_W - 14) / 2, fontSize: C_FS, textAlign: "center" }}>(A)</T>
              <T style={{ width: (PASSAGE_W - 14) / 2, fontSize: C_FS, textAlign: "center" }}>(B)</T>
            </View>
            {summaryRows.map((r, i) => {
              const st = highlight && r.isCorrect ? { color: RED, fontWeight: 700 as const } : {};
              return (
                <View key={i} style={s.choiceRow}>
                  <T style={[s.choiceLabel, st]}>{CIRCLE[i]}</T>
                  <T style={[{ width: (PASSAGE_W - 14) / 2, fontSize: C_FS, lineHeight: 1.45, textAlign: "center" }, st]}>
                    {r.a}
                  </T>
                  <T style={[{ width: (PASSAGE_W - 14) / 2, fontSize: C_FS, lineHeight: 1.45, textAlign: "center" }, st]}>
                    {r.b}
                  </T>
                </View>
              );
            })}
          </View>
        ) : (
          <Choices choices={choices} highlight={highlight} />
        )}
        {showTail && writing && mode === "student" && <View style={s.answerArea} />}
      </View>
    ),
  };
}

// 한 단(첫 쪽 기준)을 넘는 문항은 지문·선지로 나눠 두 단에 이어 놓는다 — 쪽 전체 폭으로 나가지 않게
function fitBlocks(item: MockExamItem, displayNo: number, opts: { groupHead?: string; numberOnly?: boolean }): Block[] {
  const limit = colHeightFor(0);
  const whole = questionBlock(item, displayNo, opts);
  if (whole.height * HEIGHT_PAD <= limit) return [whole];
  const head = questionBlock(item, displayNo, { ...opts, part: "head" });
  const tail = questionBlock(item, displayNo, { ...opts, part: "tail" });
  if (head.height * HEIGHT_PAD <= limit) return [head, tail];

  // 지문만으로 한 단을 넘으면 일반 지문은 문장 단위로 잘라 이어 놓는다(유형별 구조가 있는 지문은 그대로)
  const q = item.question;
  const { chart } = splitChart(q.passage);
  if (chart || parsePassage(q.passage, q.questionType).type !== "default") return [head, tail];
  const chunks: string[] = [];
  let cur = "";
  for (const sentence of q.passage.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) ?? [q.passage]) {
    if (cur && passageHeight(cur + sentence) * HEIGHT_PAD > limit * 0.8) {
      chunks.push(cur.trim());
      cur = "";
    }
    cur += sentence;
  }
  if (cur.trim()) chunks.push(cur.trim());
  return [
    questionBlock({ ...item, question: { ...q, passage: chunks[0] } }, displayNo, { ...opts, part: "head" }),
    ...chunks.slice(1).map((c, k) => setPassageBlock(`q${displayNo}p${k}`, null, c, { cont: true })),
    tail,
  ];
}

function noticeBlock(key: string, text: string): Block {
  const h = BOX_PAD_Y * 2 + BOX_BORDER * 2 + serifLines(text, P_FS, COL_W - BOX_PAD_X * 2 - BOX_BORDER * 2, { indent: P_INDENT }) * P_FS * 1.5;
  return {
    key,
    height: h,
    render: () => (
      <View style={s.noticeBox}>
        <T style={s.noticeText}>{text}</T>
      </View>
    ),
  };
}

const LISTENING_START =
  "1번부터 17번까지는 듣고 답하는 문제입니다. 1번부터 15번까지는 한 번만 들려주고, 16번부터 17번까지는 두 번 들려줍니다. 방송을 잘 듣고 답을 하시기 바랍니다.";
const LISTENING_END = "이제 듣기 문제가 끝났습니다. 18번부터는 문제지의 지시에 따라 답을 하시기 바랍니다.";
const CHECK_NOTICE = "* 확인 사항\n답안지의 해당란에 필요한 내용을 정확히 기입(표기)했는지 확인하시오.";

// 장문 세트 지문 한 문단: 첫 문단엔 "[41~42] 다음 글을 읽고, 물음에 답하시오." 머리
// cont: 앞 조각에서 이어지는 문장들(새 문단이 아니므로 들여쓰기 없음), joinBelow: 다음 조각이 이어지므로 아래 여백 없음
function setPassageBlock(key: string, head: string | null, passage: string, o: { cont?: boolean; joinBelow?: boolean; indent?: boolean } = {}): Block {
  const { body, notes } = splitFootnotes(passage);
  const h =
    (head ? serifLines(head, 10.5, COL_W, { bold: true }) * 10.5 * 1.45 + 6 : 0) +
    passageHeight(body) +
    footnotesHeight(notes);
  return {
    key,
    height: h,
    render: () => (
      <View>
        {head && <Inline text={head} style={RENDER_THEME ? [s.groupHead, { color: RENDER_THEME.color }] : s.groupHead} />}
        <Inline
          text={body}
          style={o.indent || o.joinBelow ? [s.passage, o.indent && !o.cont ? { textIndent: P_INDENT } : {}, o.joinBelow ? { marginBottom: 0 } : {}] : s.passage}
        />
        {notes.map((n, i) => (
          <T key={i} style={s.footnote}>
            {n}
          </T>
        ))}
      </View>
    ),
  };
}

// 장문 세트 지문 → 단에 흘려 넣을 조각들.
// 문단은 빈 줄이나 줄바꿈으로 나뉜다(기출 추출본은 (A), (B)… 가 한 줄씩). "* 단어: 뜻" 각주 줄은 앞 문단에 붙이고,
// 한 단보다 긴 문단은 문장 단위로 잘라 다음 단으로 이어지게 한다 — 지문이 쪽 전체 폭으로 나가 문항이 다음 쪽으로 밀리지 않게
function setParagraphs(passage: string): { text: string; cont: boolean; joinBelow: boolean }[] {
  const lines = splitSetPassage(passage).flatMap((p) => p.split(/\n/)).map((l) => l.trim()).filter(Boolean);
  const paras: string[] = [];
  for (const l of lines) {
    if (/^\*/.test(l) && paras.length) paras[paras.length - 1] += "\n" + l;
    else paras.push(l);
  }
  // 한 단에 들어가는 문단은 쪼개지 않는다(쪼개면 같은 단 안에서 줄이 끊겨 보임). 머리 한 줄 몫만 뺀다
  const limit = colHeightFor(0) - 30;
  return paras.flatMap((para) => {
    const { body, notes } = splitFootnotes(para);
    if (passageHeight(body) * HEIGHT_PAD <= limit) return [{ text: para, cont: false, joinBelow: false }];
    const chunks: string[] = [];
    let cur = "";
    for (const sentence of body.match(/[^.!?]+[.!?]+["'”’)\]]*\s*|[^.!?]+$/g) ?? [body]) {
      if (cur && passageHeight(cur + sentence) * HEIGHT_PAD > limit) {
        chunks.push(cur.trim());
        cur = "";
      }
      cur += sentence;
    }
    if (cur.trim()) chunks.push(cur.trim());
    if (notes.length) chunks[chunks.length - 1] += "\n" + notes.join("\n");
    return chunks.map((text, i) => ({ text, cont: i > 0, joinBelow: i < chunks.length - 1 }));
  });
}

// 장문 세트는 지문 머리 + 문항들, 나머지는 연속 문항의 발문이 같으면 [n~m] 묶음 머리로 한 번만 쓴다
function buildBlocks(rawItems: MockExamItem[], offset: number, options: MockExamOptions): Block[] {
  const { includeListening } = options;
  // 교재 양식: 문항마다 출처를 발문 끝에(같은 발문 묶음은 그대로 유지)
  const items = options.showSource
    ? rawItems.map((it) => ({ ...it, question: { ...it.question, sourceTag: examOfSource(it.question.source) ? (it.question.source ?? "").trim() : undefined } }))
    : rawItems;
  const blocks: Block[] = [];
  if (includeListening) {
    blocks.push(noticeBlock("ls", LISTENING_START));
    blocks.push(noticeBlock("le", LISTENING_END));
  }
  let singles: MockExamItem[] = [];
  const flush = () => {
    stemGroupBlocks(singles, offset, blocks);
    singles = [];
  };
  // 교재(책·주간지)에서는 장문 세트를 새 쪽에서 시작하고, 세트 뒤 문항도 새 쪽에서(한 쪽에 한 지문 — 사용자 요청 2026-12-08)
  const oneSetPerPage = !!options.book;
  let breakNext = false;
  const markBreak = (from: number) => {
    if (breakNext && blocks.length > from) blocks[from] = { ...blocks[from], pageBreak: true };
    breakNext = false;
  };
  for (const run of groupSetRuns(items)) {
    if (!run.set) {
      singles.push(...run.items);
      continue;
    }
    {
      const from = blocks.length;
      flush();
      markBreak(from);
    }
    const setStart = blocks.length;
    const first = run.items[0].orderNum + offset;
    const last = run.items[run.items.length - 1].orderNum + offset;
    // 문단마다 블록 하나 → 단에 차례로 흘려 넣는다(43~45번 (A)~(D)처럼)
    const paras = setParagraphs(run.items[0].question.passage);
    paras.forEach((para, k) => {
      const b = setPassageBlock(`set${first}-${k}`, k === 0 ? `[${first}~${last}] ${SET_HEAD}` : null, para.text, { ...para, indent: k > 0 });
      blocks.push(k < paras.length - 1 ? { ...b, joinNext: true } : b);
    });
    for (const it of run.items) {
      blocks.push(...fitBlocks({ ...it, question: { ...it.question, passage: "" } }, it.orderNum + offset, {}));
    }
    if (oneSetPerPage) {
      blocks[setStart] = { ...blocks[setStart], pageBreak: true };
      breakNext = true;
    }
  }
  {
    const from = blocks.length;
    flush();
    markBreak(from);
  }
  if (!options.hideCheckNotice) blocks.push(noticeBlock("check", CHECK_NOTICE));
  return blocks;
}

function stemGroupBlocks(items: MockExamItem[], offset: number, blocks: Block[]) {
  let i = 0;
  while (i < items.length) {
    const stem = (items[i].question.question ?? "").trim();
    let j = i + 1;
    while (j < items.length && stem.length > 0 && (items[j].question.question ?? "").trim() === stem) {
      j++;
    }
    if (j - i >= 2) {
      const first = items[i].orderNum + offset;
      const last = items[j - 1].orderNum + offset;
      for (let k = i; k < j; k++) {
        blocks.push(
          ...fitBlocks(items[k], items[k].orderNum + offset, {
            groupHead: k === i ? `[${first}~${last}] ${stem}` : undefined,
            numberOnly: true,
          })
        );
      }
    } else {
      blocks.push(...fitBlocks(items[i], items[i].orderNum + offset, {}));
    }
    i = j;
  }
}

// 쪽 배치 계획(렌더링과 테스트가 같은 계산을 쓴다)
export function planMockPages(items: MockExamItem[], options: MockExamOptions) {
  const offset = options.includeListening ? 17 : 0;
  return packColumns(buildBlocks(items, offset, options), (b) => b.height * HEIGHT_PAD, {
    columnsPerPage: 2,
    columnHeight: (i: number) => colHeightFor(i, !!options.theme),
    gap: ITEM_GAP,
    breakBefore: (b) => !!b.pageBreak,
  });
}

// ── 머리·쪽수 ──
function FirstHeader({ o }: { o: MockExamOptions }) {
  return (
    <View style={s.firstHeader}>
      <View style={s.examNameRow}>
        <View style={{ width: 40 }} />
        <T style={s.examName}>{o.examName}</T>
        <T style={s.bigPageNo}>1</T>
      </View>
      <View style={s.titleRow}>
        <View style={{ width: 90 }}>
          <View style={[s.periodBox, { alignSelf: "flex-start" }]}>
            <T style={s.periodText}>{o.period}</T>
          </View>
        </View>
        <T style={s.bigTitle}>{o.subject}</T>
        <View style={{ width: 90 }} />
      </View>
      <View style={s.ruleThick} />
    </View>
  );
}

function PageHeader({ o, pageNo }: { o: MockExamOptions; pageNo: number }) {
  const odd = pageNo % 2 === 1;
  const num = <T style={[s.pageNo, { textAlign: odd ? "right" : "left" }]}>{pageNo}</T>;
  const grade = (
    <View style={s.gradeBox}>
      <T style={s.gradeText}>{o.grade || " "}</T>
    </View>
  );
  return (
    <View style={s.header}>
      <View style={s.headerRow}>
        {odd ? grade : num}
        <T style={s.headerTitle}>{o.subject}</T>
        {odd ? num : grade}
      </View>
      <View style={[s.ruleThick, { borderBottomWidth: 1.2 }]} />
    </View>
  );
}

function Footer({ pageNo, total }: { pageNo: number; total: number }) {
  return (
    <View style={s.footer} fixed>
      <View style={s.slashBox}>
        <Svg width={52} height={20} style={{ position: "absolute", top: 0, left: 0 }}>
          <Line x1="6" y1="19" x2="46" y2="1" stroke="#111111" strokeWidth={0.8} />
        </Svg>
        <T style={s.slashNo}>{pageNo}</T>
        <T style={s.slashTotal}>{total}</T>
      </View>
    </View>
  );
}

// 교재(매거진형) 쪽 머리: 단원 번호 탭 + 교재 이름·단원 이름, 홀짝 쪽 대칭
export function BookHeader({ th }: { th: BookTheme }) {
  return (
    <View style={{ height: HEADER_H }}>
      <View style={{ flexDirection: "row", alignItems: "stretch", height: 34 }}>
        <View style={{ backgroundColor: th.color, width: 44, alignItems: "center", justifyContent: "center", borderRadius: 3 }}>
          <T style={{ color: "#FFFFFF", fontSize: 17, fontWeight: 700 }}>{th.unitNo}</T>
        </View>
        <View style={{ flex: 1, paddingLeft: 10, justifyContent: "center" }}>
          <T style={{ fontSize: 7.5, color: th.color, letterSpacing: 1.5, fontWeight: 700 }}>
            {`${th.series.toUpperCase()}  ·  ${th.season}`}
          </T>
          <T style={{ fontSize: 13, fontWeight: 700, marginTop: 1 }}>{th.unitTitle}</T>
        </View>
        <View style={{ justifyContent: "flex-end", paddingBottom: 2 }}>
          <T style={{ fontSize: 8, color: "#8A8A8A", letterSpacing: 1 }}>{th.brand}</T>
        </View>
      </View>
      <View style={{ borderBottomWidth: 1.2, borderBottomColor: th.color, marginTop: 6 }} />
    </View>
  );
}

export function BookFooter({ th }: { th: BookTheme }) {
  return (
    <View style={{ position: "absolute", bottom: 20, left: PAD_X, right: PAD_X, flexDirection: "row", alignItems: "center" }} fixed>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: th.color, marginRight: 5 }} />
      <T style={{ fontSize: 8, color: "#8A8A8A", flex: 1 }}>{`${th.brand}  |  ${th.series}`}</T>
      <T style={{ fontSize: 10, fontWeight: 700, color: th.color }} render={({ pageNumber }) => String(pageNumber)} />
    </View>
  );
}

function correctLabel(json: string): string {
  const idx = parseChoices(json).findIndex((c) => c.isCorrect);
  return idx >= 0 ? CIRCLE[idx] ?? String(idx + 1) : "?";
}

// 문제 쪽들(교재 양식도 같은 쪽을 쓴다)
export function mockExamPages({
  items,
  options,
  mode = "student",
  showAnswers = false,
  revealOverflow = false,
}: MockExamPDFProps): ReactNode[] {
  const highlight = mode === "teacher" || showAnswers;
  const pages = planMockPages(items, options);
  const th = options.theme ?? null;
  RENDER_THEME = th;
  const total = pages.length;

  const column = (list: Block[]) => (
    <View style={s.column}>
      {list.map((b, k) => (
        <View key={b.key} style={{ marginBottom: k < list.length - 1 ? (b.joinNext ? 0 : ITEM_GAP) : 0 }}>
          {b.render(highlight, mode)}
        </View>
      ))}
    </View>
  );

  const out = pages.map((pg, i) => {
    const pageNo = i + 1;
    return (
      // Page에 wrap={false}를 주면 쪽 높이가 내용만큼 줄어든다(짧은 쪽은 가로로 뒤집힘) — 쪽은 항상 A4.
      // 대신 단 영역을 고정 높이 + wrap 끔으로 두어, 추정 오차가 있어도 다음 쪽으로 넘어가지 않는다(빈 쪽 방지)
      <Page key={`q${i}`} size="A4" style={s.page}>
        {options.book ? <BandStrip color={options.book.th.band} /> : null}
        {options.book ? (
          <BandHeader th={options.book.th} pageNo={options.book.startPage + i} first={i === 0} />
        ) : th ? (
          <BookHeader th={th} />
        ) : i === 0 ? (
          <FirstHeader o={options} />
        ) : (
          <PageHeader o={options} pageNo={pageNo} />
        )}
        {pg.kind === "columns" ? (
          <View
            style={revealOverflow ? s.columns : [s.columnsFixed, { height: columnsAreaHeight(i, !!options.theme) }]}
            wrap={revealOverflow}
          >
            {column(pg.columns[0] ?? [])}
            <View style={s.divider}>
              <View style={th ? [s.dividerLine, { backgroundColor: "#CFCFCF" }] : s.dividerLine} />
            </View>
            {column(pg.columns[1] ?? [])}
          </View>
        ) : (
          // 한 단을 넘는 블록: 페이지 전체 폭
          <View style={{ paddingTop: 10 }}>{pg.item.render(highlight, mode)}</View>
        )}
        {options.book ? (
          <BandFooter th={options.book.th} pageNo={options.book.startPage + i} />
        ) : th ? (
          <BookFooter th={th} />
        ) : (
          <Footer pageNo={pageNo} total={total} />
        )}
      </Page>
    );
  });
  RENDER_THEME = null;
  return out;
}

// 정답(+해설) 쪽. withExplanations=false면 빠른 정답표만
export function mockAnswerPage({
  items,
  offset,
  withExplanations,
  title = "정답",
  theme,
  book,
}: {
  items: MockExamItem[];
  offset: number;
  withExplanations: boolean;
  title?: string;
  theme?: BookTheme;
  book?: { th: BandTheme; firstPage: number }; // 책 양식: 띠 머리 + 바깥쪽 쪽 번호
}): ReactNode {
  const explained = withExplanations ? items.filter((it) => (it.question.explanation ?? "").trim()) : [];
  return (
    <Page key="answers" size="A4" style={s.page}>
      {book ? <BandStrip color={book.th.band} /> : null}
      {book ? <BandHeaderFlow th={book.th} firstPage={book.firstPage} /> : theme ? <BookHeader th={theme} /> : null}
      <T style={theme ? [s.answerTitle, { color: theme.color }] : s.answerTitle}>{title}</T>
      <View style={s.answerGrid}>
        {items
          .filter((it) => !isWritingType(it.question.questionType))
          .map((it) => (
            <View key={it.orderNum} style={s.answerCell}>
              <T style={s.answerNum}>{it.orderNum + offset}</T>
              <T style={s.answerVal}>{correctLabel(it.question.choices)}</T>
            </View>
          ))}
      </View>
      {/* 문제를 만들 때 함께 만든 해설(번호순) */}
      {explained.length > 0 && (
        <>
          <T style={s.explainTitle}>해설</T>
          {explained.map((it) => {
            const text = (it.question.explanation ?? "").trim().replace(/∼/g, "~"); // 글꼴에 없는 물결표
            return (
              // 긴 해설(지문 해석 포함)은 쪽을 넘어가도 되게
              <View key={it.orderNum} style={s.explainItem}>
                <T style={s.explainHead} minPresenceAhead={40}>
                  {it.orderNum + offset}번
                  {isWritingType(it.question.questionType) ? "" : `  정답 ${correctLabel(it.question.choices)}`}
                  {examOfSource(it.question.source) ? `  〔${it.question.source}〕` : ""}
                </T>
                <T style={s.explainText}>{text}</T>
              </View>
            );
          })}
        </>
      )}
      {book ? <BandFooter th={book.th} /> : theme ? <BookFooter th={theme} /> : null}
    </Page>
  );
}

// 시험지 안내사항(instructions)에 적은 덧붙임: "@단어 word = 뜻" 줄 → 맨 앞 단어 테스트 쪽,
// "@답지" 줄 아래 글 → 해설지 맨 뒤 쪽(반 배치표·약점 진단표 등). 둘 다 없으면 예전 그대로.
export function parseMockExtras(instructions?: string | null): { vocab: { word: string; meaning: string }[]; appendix: string[] } {
  const vocab: { word: string; meaning: string }[] = [];
  const appendix: string[] = [];
  let inAppendix = false;
  for (const raw of (instructions ?? "").split(/\r?\n/)) {
    const line = raw.trimEnd();
    if (/^@답지\s*$/.test(line.trim())) { inAppendix = true; continue; }
    if (inAppendix) { appendix.push(line); continue; }
    const m = line.match(/^@단어\s+(.+?)\s*=\s*(.+)$/);
    if (m) vocab.push({ word: m[1].trim(), meaning: m[2].trim() });
  }
  while (appendix.length && !appendix[appendix.length - 1].trim()) appendix.pop();
  return { vocab, appendix };
}

const VOCAB_ROW_H = 30;

// 맨 앞 단어 테스트(영어 보고 뜻 쓰기). 선생님용은 뜻을 빨간 글씨로
function VocabPage({ vocab, title, teacher }: { vocab: { word: string; meaning: string }[]; title: string; teacher: boolean }) {
  const half = Math.ceil(vocab.length / 2);
  const cols = [vocab.slice(0, half), vocab.slice(half)];
  return (
    <Page size="A4" style={s.page}>
      <T style={{ fontSize: 16, fontWeight: 700, textAlign: "center", marginTop: 6 }}>{title}</T>
      <T style={{ fontSize: 13, fontWeight: 700, textAlign: "center", marginTop: 4, marginBottom: 12 }}>Word Test</T>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", marginBottom: 14 }}>
        <T style={{ fontSize: 10.5 }}>이름 ________________    맞은 개수 ______ / {vocab.length}</T>
      </View>
      <T style={{ fontSize: 10, color: "#555555", marginBottom: 10 }}>다음 영어 단어의 뜻을 우리말로 쓰시오.</T>
      <View style={{ flexDirection: "row", gap: 24 }}>
        {cols.map((col, c) => (
          <View key={c} style={{ flex: 1 }}>
            {col.map((v, i) => (
              <View key={i} style={{ flexDirection: "row", alignItems: "flex-end", height: VOCAB_ROW_H, borderBottomWidth: 0.6, borderBottomColor: "#BDBDBD" }}>
                <T style={{ width: 22, fontSize: 10 }}>{c * half + i + 1}.</T>
                <T style={{ width: 110, fontSize: 11 }}>{v.word}</T>
                <T style={{ flex: 1, fontSize: 10, color: RED }}>{teacher ? v.meaning : ""}</T>
              </View>
            ))}
          </View>
        ))}
      </View>
    </Page>
  );
}

// 해설지 맨 뒤: 단어 답 + 안내사항 "@답지" 아래 글(## 제목, - 항목)
function AppendixPage({ vocab, appendix }: { vocab: { word: string; meaning: string }[]; appendix: string[] }) {
  return (
    <Page size="A4" style={s.page}>
      {vocab.length > 0 && (
        <>
          <T style={s.answerTitle}>단어 테스트 정답</T>
          <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
            {vocab.map((v, i) => (
              <T key={i} style={{ width: "50%", fontSize: 9.5, lineHeight: 1.6 }}>
                {i + 1}. {v.word} — {v.meaning}
              </T>
            ))}
          </View>
        </>
      )}
      {appendix.map((line, i) => {
        const t = line.trim();
        if (!t) return <View key={i} style={{ height: 6 }} />;
        if (t.startsWith("## ")) return <T key={i} style={{ fontSize: 12.5, fontWeight: 700, marginTop: 14, marginBottom: 6 }}>{t.slice(3)}</T>;
        if (t.startsWith("- ")) return <T key={i} style={{ fontSize: 10, lineHeight: 1.7, paddingLeft: 8 }}>• {t.slice(2)}</T>;
        return <T key={i} style={{ fontSize: 10, lineHeight: 1.7 }}>{t}</T>;
      })}
    </Page>
  );
}

export default function MockExamPDF(props: MockExamPDFProps & { instructions?: string | null }) {
  const offset = props.options.includeListening ? 17 : 0;
  const { vocab, appendix } = parseMockExtras(props.instructions);
  const teacher = props.mode === "teacher";
  return (
    <Document>
      {vocab.length > 0 && <VocabPage vocab={vocab} title={props.options.examName} teacher={teacher} />}
      {mockExamPages(props)}
      {teacher && mockAnswerPage({ items: props.items, offset, withExplanations: true })}
      {teacher && (vocab.length > 0 || appendix.length > 0) && <AppendixPage vocab={vocab} appendix={appendix} />}
    </Document>
  );
}
