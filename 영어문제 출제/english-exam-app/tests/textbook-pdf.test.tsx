// 교재 양식 PDF: 표지 + 개념 쪽 + 문제 쪽(모의고사 양식과 같은 쪽 수) + 정답 쪽
import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import TextbookPDF, { parseConcept, parseBook, splitItems, unitOfTitle, lighten } from "@/components/pdf/TextbookPDF";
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

const TH = { color: "#245B3E", series: "T&BEDU", season: "", unitNo: "", unitTitle: "", brand: "T&BEDU" };

describe("교재 구성 표시", () => {
  it("@소단원·@필기로 단원 소개와 소단원을 나눈다", () => {
    const plan = parseBook(
      `# 틀

소개 글

@필기 2

@소단원 3-1 주제·제목·요지 | 20, 22,23,24

## 적용

@소단원 3-2 함축의미 | 21
함축 글`
    );
    expect(plan.intro).toEqual([{ kind: "concept", text: `# 틀

소개 글` }, { kind: "note", pages: 2 }]);
    expect(plan.sections.map((s) => [s.label, s.title, s.nums])).toEqual([
      ["3-1", "주제·제목·요지", [20, 22, 23, 24]],
      ["3-2", "함축의미", [21]],
    ]);
    expect(plan.sections[1].parts).toEqual([{ kind: "concept", text: "함축 글" }]);
  });

  it("표시가 없으면 소단원 없이 소개 글만", () => {
    expect(parseBook("그냥 글")).toEqual({ intro: [{ kind: "concept", text: "그냥 글" }], sections: [] });
  });

  it("출처 번호로 문항을 소단원에 나누고, 모르는 번호는 마지막 소단원", () => {
    const items = makeItems(1, 4, 18).map((it, i) => ({
      ...it,
      orderNum: i + 1,
      question: { ...it.question, setId: null, source: ["2025학년도 수능 21번", "2024학년도 수능 20번", "직접 작성", "2023학년도 수능 24번"][i] },
    }));
    const plan = parseBook(`@소단원 3-1 a | 20,24
@소단원 3-2 b | 21`);
    const groups = splitItems(items, plan.sections);
    expect(groups.map((g) => g.map((x) => x.orderNum))).toEqual([[2, 4], [1, 3]]);
  });

  it("제목에서 단원 번호·이름·시즌", () => {
    expect(unitOfTitle("시즌1 3단원 대의파악 (20~24번)")).toEqual({ unitNo: "03", unitTitle: "대의파악", season: "SEASON 1" });
    expect(unitOfTitle("모의고사")).toEqual({ unitNo: "", unitTitle: "모의고사", season: "" });
  });

  it("색을 옅게", () => {
    expect(lighten("#000000", 0.5)).toBe("#808080");
    expect(lighten("이상한 값", 0.5)).toBe("#F3F3F3");
  });
});

describe("교재 양식 PDF", () => {
  it("학생용: 표지 + 개념 1쪽 + 문제 쪽 + 빠른 정답", async () => {
    const items = makeItems(7, 20, 18).map((it, i) => ({
      ...it,
      question: { ...it.question, source: `2025학년도 수능 ${18 + (i % 10)}번` },
    }));
    const planned = planMockPages(items, { ...OPTIONS, theme: TH }).length;
    const buf = await renderToBuffer(
      <TextbookPDF title="시즌1 1단원" concept={"## 틀 1\n\n- 짧은 설명"} items={items} options={OPTIONS} mode="student" />
    );
    expect(countPdfPages(buf)).toBe(1 + 1 + planned + 1);
  });

  it("개념 글이 없으면 개념 쪽을 넣지 않는다, 선생님용도 만들어진다", async () => {
    const items = makeItems(42, 12, 18);
    const planned = planMockPages(items, { ...OPTIONS, theme: TH }).length;
    const buf = await renderToBuffer(<TextbookPDF title="t" items={items} options={OPTIONS} mode="teacher" />);
    expect(countPdfPages(buf)).toBeGreaterThanOrEqual(1 + planned + 1);
  });

  it("소단원 머리 쪽 + 필기 2쪽이 들어간다", async () => {
    const items = makeItems(3, 6, 18).map((it, i) => ({
      ...it,
      question: { ...it.question, setId: null, source: `2025학년도 수능 ${i < 4 ? 20 : 21}번` },
    }));
    const concept = `소개

@필기 2

@소단원 3-1 요지 | 20

@소단원 3-2 함축 | 21
함축 설명`;
    const buf = await renderToBuffer(<TextbookPDF title="시즌1 3단원 대의파악" concept={concept} items={items} options={OPTIONS} mode="student" />);
    const a = planMockPages(items.slice(0, 4).map((x, i) => ({ ...x, orderNum: i + 1 })), { ...OPTIONS, theme: TH }).length;
    const b = planMockPages(items.slice(4).map((x, i) => ({ ...x, orderNum: i + 5 })), { ...OPTIONS, theme: TH }).length;
    // 표지 + 소개 1 + 필기 2 + (3-1 머리 1 + 문제 a) + (3-2 머리·개념 1 + 문제 b) + 정답 1
    expect(countPdfPages(buf)).toBe(1 + 1 + 2 + 1 + a + 1 + b + 1);
  });
});
