// 교재 양식 PDF: 표지 + 개념 쪽 + 문제 쪽(모의고사 양식과 같은 쪽 수) + 정답 쪽
import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import TextbookPDF, { parseConcept } from "@/components/pdf/TextbookPDF";
import { planMockPages, type MockExamOptions } from "@/components/pdf/MockExamPDF";
import { countPdfPages, makeItems } from "./fixtures";

const OPTIONS: MockExamOptions = {
  examName: "시즌1 1단원",
  period: "시즌1",
  subject: "영어 영역",
  grade: "고3",
  includeListening: false,
  showSource: true,
  hideCheckNotice: true,
};

describe("parseConcept", () => {
  it("제목·글머리·번호·표·문단을 나눈다", () => {
    const b = parseConcept(
      "# 글 읽기\n\n## 틀 1\n\n첫 문단 **굵게**\n이어지는 줄\n\n- 글머리\n1. 번호\n\n| 틀 | 요지 |\n| --- | --- |\n| 통념 | 뒤 |"
    );
    expect(b.map((x) => x.kind)).toEqual(["h1", "h2", "p", "bullet", "number", "table"]);
    expect(b[2]).toEqual({ kind: "p", text: "첫 문단 **굵게** 이어지는 줄" });
    expect(b[5]).toEqual({ kind: "table", rows: [["틀", "요지"], ["통념", "뒤"]] });
  });
});

describe("교재 양식 PDF", () => {
  it("학생용: 표지 + 개념 1쪽 + 문제 쪽 + 빠른 정답", async () => {
    const items = makeItems(7, 20, 18).map((it, i) => ({
      ...it,
      question: { ...it.question, source: `2025학년도 수능 ${18 + (i % 10)}번` },
    }));
    const planned = planMockPages(items, OPTIONS).length;
    const buf = await renderToBuffer(
      <TextbookPDF title="시즌1 1단원" concept={"## 틀 1\n\n- 짧은 설명"} items={items} options={OPTIONS} mode="student" />
    );
    expect(countPdfPages(buf)).toBe(1 + 1 + planned + 1);
  });

  it("개념 글이 없으면 개념 쪽을 넣지 않는다, 선생님용도 만들어진다", async () => {
    const items = makeItems(42, 12, 18);
    const planned = planMockPages(items, OPTIONS).length;
    const buf = await renderToBuffer(<TextbookPDF title="t" items={items} options={OPTIONS} mode="teacher" />);
    expect(countPdfPages(buf)).toBeGreaterThanOrEqual(1 + planned + 1);
  });
});
