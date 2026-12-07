"use client";

/**
 * 교재 양식 PDF: 단원 표지 → 개념 설명 쪽(시험지 "안내사항" 글) → 문제(모의고사 2단 양식, 문항마다 출처)
 * → 학생용은 빠른 정답, 선생님용은 정답 + 해설.
 * 개념 설명 글은 간단한 마크다운을 읽는다: # 제목, ## 소제목, - 글머리, 1. 번호, | 표 |, **굵게**.
 */

import type { ComponentProps, ReactNode } from "react";
import { Document, Page, Text, View, StyleSheet } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import { mockExamPages, mockAnswerPage, type MockExamItem, type MockExamOptions } from "./MockExamPDF";

const NO_HYPHEN_BREAK = { hyphenationPenalty: 10000 } as object;
function T(props: ComponentProps<typeof Text>) {
  return <Text {...NO_HYPHEN_BREAK} {...props} />;
}

export interface TextbookPDFProps {
  title: string; // 단원 이름(시험지 제목)
  subtitle?: string | null; // 표지 아래 한 줄(시험지 설명)
  concept?: string | null; // 개념 설명 글(시험지 안내사항)
  items: MockExamItem[];
  options: MockExamOptions;
  mode: "student" | "teacher";
  brand?: string;
  color?: string;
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

// **굵게** 구간만 살리고 나머지 마크다운 기호(*기울임*, `코드`)는 지운다
function Rich({ text, style }: { text: string; style: Style | Style[] }) {
  const parts = text.split(/\*\*/);
  return (
    <T style={style}>
      {parts.map((p, i) => (
        <T key={i} style={i % 2 === 1 ? { fontWeight: 700 } : {}}>
          {p.replace(/(^|[^*])\*([^*]+)\*/g, "$1$2").replace(/`/g, "")}
        </T>
      ))}
    </T>
  );
}

const s = StyleSheet.create({
  page: { fontFamily: "NotoSerifKR", paddingTop: 56, paddingBottom: 56, paddingHorizontal: 56, fontSize: 10.5, lineHeight: 1.6 },
  cover: { fontFamily: "NotoSerifKR", padding: 0 },
  band: { height: 300, paddingHorizontal: 56, paddingTop: 70 },
  logo: { width: 64, height: 64, borderRadius: 32, borderWidth: 2.5, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center" },
  logoText: { color: "#FFFFFF", fontSize: 17, fontWeight: 700 },
  brand: { color: "#FFFFFF", fontSize: 13, fontWeight: 700, marginTop: 14, letterSpacing: 2 },
  coverBody: { paddingHorizontal: 56, paddingTop: 48 },
  coverTitle: { fontSize: 26, fontWeight: 700, lineHeight: 1.35 },
  coverSub: { fontSize: 12, color: "#555555", marginTop: 14, lineHeight: 1.5 },
  coverMeta: { fontSize: 11, color: "#333333", marginTop: 40 },
  coverFoot: { position: "absolute", bottom: 48, left: 56, right: 56, fontSize: 9, color: "#888888" },
  h1: { fontSize: 18, fontWeight: 700, marginBottom: 12 },
  h2: { fontSize: 13.5, fontWeight: 700, marginTop: 14, marginBottom: 6, paddingBottom: 3, borderBottomWidth: 1 },
  p: { marginBottom: 6, textAlign: "justify" },
  li: { flexDirection: "row", marginBottom: 3, paddingLeft: 6 },
  liMark: { width: 16 },
  liText: { flex: 1 },
  table: { borderWidth: 0.8, borderColor: "#999999", marginVertical: 8 },
  tr: { flexDirection: "row", borderBottomWidth: 0.6, borderColor: "#BBBBBB" },
  td: { flex: 1, padding: 4, fontSize: 9, lineHeight: 1.45, borderRightWidth: 0.6, borderColor: "#BBBBBB" },
  pageNo: { position: "absolute", bottom: 28, left: 0, right: 0, textAlign: "center", fontSize: 9, color: "#777777" },
});

function ConceptPages({ text, color }: { text: string; color: string }) {
  const blocks = parseConcept(text);
  return (
    <Page size="A4" style={s.page} wrap>
      {blocks.map((b, i) => {
        switch (b.kind) {
          case "h1":
            return <Rich key={i} text={b.text} style={[s.h1, { color }]} />;
          case "h2":
            return (
              <View key={i} minPresenceAhead={90}>
                <Rich text={b.text} style={[s.h2, { color, borderColor: color }]} />
              </View>
            );
          case "p":
            return <Rich key={i} text={b.text} style={s.p} />;
          case "bullet":
          case "number":
            return (
              <View key={i} style={s.li} wrap={false}>
                <T style={s.liMark}>{b.kind === "bullet" ? "•" : `${b.no}.`}</T>
                <Rich text={b.text} style={s.liText} />
              </View>
            );
          case "table":
            return (
              <View key={i} style={s.table}>
                {b.rows.map((r, ri) => (
                  <View key={ri} style={[s.tr, ri === 0 ? { backgroundColor: "#F1F4F2" } : {}]} wrap={false}>
                    {r.map((c, ci) => (
                      <Rich key={ci} text={c} style={[s.td, ri === 0 ? { fontWeight: 700 } : {}]} />
                    ))}
                  </View>
                ))}
              </View>
            );
        }
      })}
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
}: TextbookPDFProps) {
  const offset = options.includeListening ? 17 : 0;
  const pages: ReactNode[] = mockExamPages({ items, options, mode: "student" });
  return (
    <Document title={title}>
      <Page size="A4" style={s.cover}>
        <View style={[s.band, { backgroundColor: color }]}>
          <View style={s.logo}>
            <T style={s.logoText}>{"T&B"}</T>
          </View>
          <T style={s.brand}>{brand}</T>
        </View>
        <View style={s.coverBody}>
          <T style={[s.coverTitle, { color }]}>{title}</T>
          {subtitle ? <T style={s.coverSub}>{subtitle}</T> : null}
          <T style={s.coverMeta}>
            {items.length}문항{mode === "teacher" ? " · 선생님용(정답·해설)" : ""}
          </T>
        </View>
        <T style={s.coverFoot}>{brand}</T>
      </Page>
      {concept?.trim() ? <ConceptPages text={concept} color={color} /> : null}
      {pages}
      {mockAnswerPage({
        items,
        offset,
        withExplanations: mode === "teacher",
        title: mode === "teacher" ? "정답과 해설" : "빠른 정답",
      })}
    </Document>
  );
}
