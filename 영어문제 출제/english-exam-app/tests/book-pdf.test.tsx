// 책(제본) 한 권 PDF: 단원 이름, 구성 표시, 문항 배정, 쪽 수(왼쪽·오른쪽 맞춤)
import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { accentOf, assignItems, buildBook, buildWeekly, filterByYear, yearSpan, rangeNote, sourceYear, parseUnit, sortUnits, unitLabel, weeklyFileName, BOOK_RANGE, WEEKLY_RANGE, type CountPages } from "@/components/pdf/BookPDF";
import { planMockPages, type MockExamOptions } from "@/components/pdf/MockExamPDF";
import { countPdfPages, makeItems } from "./fixtures";

const countPages: CountPages = async (doc) => countPdfPages(await renderToBuffer(doc));

describe("단원 이름", () => {
  it("Prologue / Theme N / Epilogue", () => {
    expect(unitLabel("시즌1 Prologue 글 읽기")).toMatchObject({ kind: "prologue", heading: "Prologue. 글 읽기" });
    expect(unitLabel("시즌1 3단원 대의파악·함축 (20·22·23·24·21번)")).toMatchObject({ kind: "theme", no: 3, heading: "Theme 3. 대의파악·함축" });
    expect(unitLabel("시즌1 Epilogue 적용")).toMatchObject({ kind: "epilogue", heading: "Epilogue. 적용" });
    expect(unitLabel("시즌1 2단원 장문(2) (43~45번)")).toMatchObject({ no: 2, name: "장문(2)", heading: "Theme 2. 장문(2)" });
  });

  it("단원 번호가 없으면 Theme을 붙이지 않는다(실전 혼합)", () => {
    expect(unitLabel("시즌2 실전 혼합 1")).toMatchObject({ kind: "theme", no: null, name: "실전 혼합 1", tag: "", heading: "실전 혼합 1" });
  });

  it("주간지 파일 이름은 회차까지 달라야 한다", () => {
    const f = (t: string) => weeklyFileName("Authentic", t, "student");
    expect(f("시즌2 1단원 대의파악 1 (22·23·24번)")).toBe("Authentic_주간지_Theme 1. 대의파악 1_학생용.pdf");
    expect(f("시즌2 1단원 대의파악 2 (22·23·24번)")).toBe("Authentic_주간지_Theme 1. 대의파악 2_학생용.pdf");
    expect(f("시즌2 실전 혼합 3")).toBe("Authentic_주간지_실전 혼합 3_학생용.pdf");
    expect(weeklyFileName("", "시즌2 1단원 순서/삽입 1", "teacher")).toBe("교재_주간지_Theme 1. 순서 삽입 1_선생님용.pdf");
  });

  it("Prologue → Theme 번호순 → Epilogue", () => {
    const t = (title: string) => ({ title });
    const order = sortUnits([t("시즌1 Epilogue 적용"), t("시즌1 10단원 a"), t("시즌1 2단원 b"), t("시즌1 Prologue 글 읽기")]);
    expect(order.map((u) => u.title)).toEqual(["시즌1 Prologue 글 읽기", "시즌1 2단원 b", "시즌1 10단원 a", "시즌1 Epilogue 적용"]);
  });
});

describe("구성 표시", () => {
  it("@공백 · @문항 · @소단원 · @필기 순서대로", () => {
    const b = parseUnit(
      ["@공백 1. 통념과 필자", "@문항 4-2. Paraphrasing 적용 | *", "@소단원 3-1 주제·제목·요지 | 20, 22", "간지에 찍을 글", "@필기 2"].join("\n")
    );
    expect(b).toEqual([
      { kind: "blank", title: "1. 통념과 필자" },
      { kind: "questions", label: "4-2.", title: "Paraphrasing 적용", nums: [], catchAll: true },
      { kind: "divider", label: "3-1", title: "주제·제목·요지", nums: [20, 22], catchAll: false, concept: "간지에 찍을 글" },
      { kind: "note", pages: 2 },
    ]);
  });

  it("번호로 나누고, 못 고른 문항은 * 자리로", () => {
    const items = makeItems(5, 3, 18).map((it, i) => ({
      ...it,
      orderNum: i + 1,
      question: { ...it.question, setId: null, source: ["2025학년도 수능 21번", "직접 작성", "2024학년도 수능 20번"][i] },
    }));
    const secs = parseUnit("@소단원 3-1 a | 20\n@문항 4-2 b | *\n@소단원 3-2 c | 21").filter(
      (x): x is Extract<typeof x, { kind: "divider" | "questions" }> => x.kind === "divider" || x.kind === "questions"
    );
    expect(assignItems(items, secs).map((g) => g.map((x) => x.orderNum))).toEqual([[3], [2], [1]]);
  });

  it("출처 번호가 어느 소단원에도 없으면 유형 번호로 찾는다(사관학교·자작)", () => {
    const base = makeItems(5, 3, 18);
    const items = base.map((it, i) => ({
      ...it,
      orderNum: i + 1,
      question: {
        ...it.question,
        setId: null,
        source: ["2021학년도 사관학교 32번", "AI 생성 (Claude) Authentic 자작 순서 3번", "2022학년도 사관학교 22번"][i],
        questionType: ["36_order", "37_order2", "38_insertion"][i],
      },
    }));
    const secs = parseUnit("@소단원 4-1 순서 | 36,37\n@소단원 4-2 삽입 | 38,39").filter(
      (x): x is Extract<typeof x, { kind: "divider" | "questions" }> => x.kind === "divider" || x.kind === "questions"
    );
    expect(assignItems(items, secs).map((g) => g.map((x) => x.orderNum))).toEqual([[1, 2], [3]]);
  });

  it("글자 색은 띠 색과 같은 계열의 진한 색", () => {
    expect(accentOf("#8DD3EE")).toMatch(/^#[0-9a-f]{6}$/);
    expect(accentOf("이상한 값")).toBe("#1F6FA3");
  });
});

describe("책 PDF", () => {
  it("표지 1쪽·목차 2쪽(왼쪽) 뒤 3쪽(오른쪽)부터 단원, 간지 → 원리 → 문제편 간지(오른쪽) → 문제(왼쪽부터) → 끝(학생용은 정답 없음)", async () => {
    const items = makeItems(11, 6, 18);
    const doc = await buildBook({ units: [{ title: "시즌1 1단원 목적·심경", items }], mode: "student", series: "Arcane", season: "SEASON 1" }, countPages);
    const buf = await renderToBuffer(doc);
    const opts: MockExamOptions = {
      examName: "",
      period: "",
      subject: "",
      grade: "",
      includeListening: false,
      showSource: true,
      hideCheckNotice: true,
      theme: { color: "#000000", series: "", season: "", unitNo: "", unitTitle: "", brand: "", plainNumbers: true },
    };
    const q = planMockPages(items, opts).length;
    // 3 간지 → 4·5 원리(필기) → 6 원리 한 쪽 더(문제편 간지를 오른쪽에 맞춤) → 7 문제편 간지 → 8쪽(왼쪽)부터 문제
    const last = 3 + 1 + 2 + 1 + 1 + q - 1; // 마지막 문제 쪽 — 학생용은 정답이 없어서 문제는 여기서 끝
    // 그 뒤 뒷표지는 짝수 쪽(책 뒷면)에: 마지막 문제 쪽이 짝수면 빈 쪽 하나를 끼운다
    const total = last % 2 === 0 ? last + 2 : last + 1;
    expect(countPdfPages(buf)).toBe(total);
    expect(total % 2).toBe(0);
  });
});

describe("수록 학년도", () => {
  const it_ = (source: string | null) => ({ question: { source } });
  const all = [
    "2023학년도 6월 평가원 모의평가 20번",
    "2024학년도 수능 21번",
    "2025학년도 9월 평가원 모의평가 22번",
    "2027학년도 수능 23번",
    "2022학년도 3월 고3 교육청 학력평가 24번",
    "2023학년도 3월 고3 교육청 학력평가 24번",
    "2024학년도 3월 고3 교육청 학력평가 24번",
    "2026학년도 3월 고3 교육청 학력평가 24번",
    "AI 생성 (Claude)",
  ].map(it_);
  it("학년도·3월 여부를 읽는다", () => {
    expect(sourceYear("2024학년도 3월 고3 교육청 학력평가 20번")).toEqual({ year: 2024, march: true });
    expect(sourceYear("2025학년도 수능 20번")).toEqual({ year: 2025, march: false });
    expect(sourceYear("AI 생성")).toBeNull();
  });
  it("책 = 평가원 2025~2027 + 3월 2024~2026, 학년도 없는 연습문항은 남김", () => {
    expect(filterByYear(all, BOOK_RANGE, true).map((x) => x.question.source)).toEqual([
      "2025학년도 9월 평가원 모의평가 22번",
      "2027학년도 수능 23번",
      "2024학년도 3월 고3 교육청 학력평가 24번",
      "2026학년도 3월 고3 교육청 학력평가 24번",
      "AI 생성 (Claude)",
    ]);
  });
  it("주간지 = 평가원 2023~2024 + 3월 2022~2023, 기출만", () => {
    expect(filterByYear(all, WEEKLY_RANGE, false).map((x) => x.question.source)).toEqual([
      "2023학년도 6월 평가원 모의평가 20번",
      "2024학년도 수능 21번",
      "2022학년도 3월 고3 교육청 학력평가 24번",
      "2023학년도 3월 고3 교육청 학력평가 24번",
    ]);
    // 고1·고2 학평(LOG IN 주간지)은 학년도 범위와 상관없이 남김, AI 연습문항은 뺌
    expect(
      filterByYear([it_("2025년 3월 고1 전국연합학력평가 18번"), it_("AI 생성 (Claude) 문장 읽기 201번")], WEEKLY_RANGE, false).map((x) => x.question.source)
    ).toEqual(["2025년 3월 고1 전국연합학력평가 18번"]);
    expect(rangeNote(WEEKLY_RANGE)).toBe("평가원 2023~2024학년도 + 3월 고3 학평 2022~2023학년도");
  });
  it("출처에 적힌 학년도 처음~끝으로 거르면 아무것도 빠지지 않는다(Authentic처럼 학년도로 나누지 않는 교재)", () => {
    const sg = ["2009학년도 수능 27번 변형", "2021학년도 사관학교 32번", "2027학년도 사관학교 11번", "AI 생성 (Claude) Authentic 자작 순서 3번"].map(it_);
    const r = yearSpan(sg)!;
    expect(r).toEqual({ mock: [2009, 2027], march: [2009, 2027] });
    expect(filterByYear(sg, r, true)).toHaveLength(4);
    expect(yearSpan(all)).toEqual({ mock: [2023, 2027], march: [2022, 2026] });
    expect(yearSpan([it_("AI 생성 (Claude)")])).toBeNull();
  });
});

describe("주간지 PDF", () => {
  it("표지 1쪽 + 문제(2쪽부터), 학생용은 정답 없음 / 선생님용은 오른쪽 쪽부터 해설", async () => {
    const items = makeItems(7, 5, 14);
    const unit = { title: "시즌1 3단원 대의파악·함축", items };
    const student = countPdfPages(await renderToBuffer(buildWeekly({ unit, mode: "student", series: "Arcane", season: "SEASON 1" })));
    const teacher = countPdfPages(await renderToBuffer(buildWeekly({ unit, mode: "teacher", series: "Arcane", season: "SEASON 1" })));
    expect(student).toBeGreaterThanOrEqual(2);
    // 문제가 끝난 뒤 정답은 홀수(오른쪽) 쪽에서 시작
    const qEnd = student; // 마지막 문제 쪽
    const answerStart = qEnd % 2 === 0 ? qEnd + 1 : qEnd + 2;
    expect(teacher).toBeGreaterThanOrEqual(answerStart);
  });
});
