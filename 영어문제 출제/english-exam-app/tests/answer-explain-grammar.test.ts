import { describe, expect, it } from "vitest";
import { fixStatedAnswer, statedAnswer, swapLabelsInText } from "@/lib/answer-balance";
import { parsePassage } from "@/lib/passage-parser";

describe("해설 정답 번호 맞추기", () => {
  it("선지를 맞바꾸면 해설 속 두 번호도 맞바뀐다", () => {
    expect(swapLabelsInText("정답 ③. ⑤는 지문과 반대.", 2, 4)).toBe("정답 ⑤. ③는 지문과 반대.");
  });
  it("해설의 정답 번호를 찾는다", () => {
    expect(statedAnswer("정답은 ② 입니다")).toBe(1);
    expect(statedAnswer("정답: ④")).toBe(3);
    expect(statedAnswer("③ 이 정답이다")).toBe(2);
    expect(statedAnswer("근거는 둘째 문장")).toBe(-1);
  });
  it("정답을 바꿔 저장하면 '정답 ○'만 새 번호로", () => {
    expect(fixStatedAnswer("정답 ③. ①은 범위 과장.", 0)).toBe("정답 ①. ①은 범위 과장.");
    expect(fixStatedAnswer("정답 ③", 2)).toBe("정답 ③");
    expect(fixStatedAnswer("근거만 있음", 1)).toBe("근거만 있음");
  });
});

describe("어법 밑줄", () => {
  const underlines = (p: string) => {
    const r = parsePassage(p, "naesin_grammar_correct");
    if (r.type !== "grammar") throw new Error(r.type);
    return r;
  };
  it("밑줄 사이 공백이 사라지지 않는다", () => {
    const r = underlines("It ①is what ②are");
    const flat = r.parts.map((x) => x.underlined ?? x.text).join("");
    expect(flat).toBe("It is what are");
  });
  it("하이픈·아포스트로피 단어는 통째로", () => {
    const r = underlines("a ①well-known man and ②it's fine ③x ④y ⑤z");
    expect(r.parts.filter((x) => x.underlined).map((x) => x.underlined)).toEqual(["well-known", "it's", "x", "y", "z"]);
  });
  it("대괄호 구는 통째로 밑줄, 대괄호는 안 보인다", () => {
    const r = underlines("it ②[had been] done.");
    expect(r.parts.find((x) => x.underlined)?.underlined).toBe("had been");
    expect(r.parts.map((x) => x.underlined ?? x.text).join("")).toBe("it had been done.");
  });
});
