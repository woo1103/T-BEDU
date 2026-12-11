import { describe, expect, it } from "vitest";
import { parseMockExtras } from "@/components/pdf/MockExamPDF";

describe("parseMockExtras (모의고사 양식 덧붙임)", () => {
  it("@단어 줄은 단어 테스트, @답지 아래는 해설지 뒤 쪽 글", () => {
    const r = parseMockExtras("@단어 reduce = 줄이다\n@단어 tend to = ~하는 경향이 있다\n@답지\n## 반 배치\n- 59점 이하 → LOG IN 1\n\n");
    expect(r.vocab).toEqual([
      { word: "reduce", meaning: "줄이다" },
      { word: "tend to", meaning: "~하는 경향이 있다" },
    ]);
    expect(r.appendix).toEqual(["## 반 배치", "- 59점 이하 → LOG IN 1"]);
  });
  it("덧붙임이 없으면 비어 있다(예전 출력 그대로)", () => {
    expect(parseMockExtras(null)).toEqual({ vocab: [], appendix: [] });
    expect(parseMockExtras("시험 시간 50분")).toEqual({ vocab: [], appendix: [] });
  });
});
