import { describe, expect, it } from "vitest";
import { examOfSource, isGichulSource } from "@/lib/question-source";

describe("examOfSource", () => {
  it("문항 번호를 떼고 시험 이름만 남긴다", () => {
    expect(examOfSource("2025학년도 수능 31번")).toBe("2025학년도 수능");
    expect(examOfSource("2026학년도 3월 고3 교육청 학력평가 45번")).toBe("2026학년도 3월 고3 교육청 학력평가");
    expect(examOfSource("2024 9월 평가원 모의평가 33 번")).toBe("2024 9월 평가원 모의평가");
  });
  it("시험이 아닌 출처는 빈 문자열", () => {
    expect(examOfSource(null)).toBe("");
    expect(examOfSource("")).toBe("");
    expect(examOfSource("직접 작성")).toBe("");
    expect(examOfSource("AI 생성 (Claude)")).toBe("");
    expect(examOfSource("AI 생성 (오답 복습)")).toBe("");
  });
});

describe("isGichulSource", () => {
  it("연도와 시험 종류가 있으면 기출", () => {
    expect(isGichulSource("2027학년도 6월 평가원 모의평가 29번")).toBe(true);
    expect(isGichulSource("2025 수능 31번")).toBe(true);
    expect(isGichulSource("2022학년도 3월 고3 교육청 학력평가 18번")).toBe(true);
  });
  it("교재·AI·직접 작성은 기출이 아니다", () => {
    expect(isGichulSource("AI 생성 (Claude)")).toBe(false);
    expect(isGichulSource("직접 작성")).toBe(false);
    expect(isGichulSource("올림포스 독해의 기본 3강")).toBe(false);
    expect(isGichulSource(null)).toBe(false);
  });
});
