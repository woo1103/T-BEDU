// 책(제본) 한 권 PDF: 단원 이름, 구성 표시, 문항 배정, 쪽 수(왼쪽·오른쪽 맞춤)
import { describe, expect, it } from "vitest";
import { renderToBuffer } from "@react-pdf/renderer";
import { accentOf, assignItems, buildBook, parseUnit, sortUnits, unitLabel, type CountPages } from "@/components/pdf/BookPDF";
import { planMockPages, type MockExamOptions } from "@/components/pdf/MockExamPDF";
import { countPdfPages, makeItems } from "./fixtures";

const countPages: CountPages = async (doc) => countPdfPages(await renderToBuffer(doc));

describe("단원 이름", () => {
  it("Prologue / Theme N / Epilogue", () => {
    expect(unitLabel("시즌1 Prologue 글 읽기")).toMatchObject({ kind: "prologue", heading: "Prologue. 글 읽기" });
    expect(unitLabel("시즌1 3단원 대의파악·함축 (20·22·23·24·21번)")).toMatchObject({ kind: "theme", no: 3, heading: "Theme 3. 대의파악·함축" });
    expect(unitLabel("시즌1 Epilogue 적용")).toMatchObject({ kind: "epilogue", heading: "Epilogue. 적용" });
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

  it("글자 색은 띠 색과 같은 계열의 진한 색", () => {
    expect(accentOf("#8DD3EE")).toMatch(/^#[0-9a-f]{6}$/);
    expect(accentOf("이상한 값")).toBe("#1F6FA3");
  });
});

describe("책 PDF", () => {
  it("표지·목차 뒤 5쪽(오른쪽)부터 단원, 간지 → 필기 2쪽 → 문제 → 정답은 오른쪽 쪽에서", async () => {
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
    let last = 5 + 1 + 2 + q - 1; // 마지막 문제 쪽
    if ((last + 1) % 2 === 0) last++; // 정답이 오른쪽 쪽에서 시작하도록 빈 쪽
    expect(countPdfPages(buf)).toBe(last + 1);
  });
});
