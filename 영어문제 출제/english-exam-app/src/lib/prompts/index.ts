import { getSuneungPrompt, getSuneungDifficulty } from "./suneung";
import { getNaesinPrompt } from "./naesin";
import { getGrammarPrompt } from "./grammar";
import { buildVariationBlock, PASSAGE_VARIATION_KEYS } from "../variations";

export function getSystemPrompt(
  examType: string,
  questionType: string,
  difficulty: string,
  sourcePassage?: string,
  passageMode?: string,
  priorQuestions?: { question: string; answer?: string }[],
  variations?: string[]
): string | null {
  let basePrompt: string | null = null;

  switch (examType) {
    case "suneung":
      basePrompt = getSuneungPrompt(questionType);
      if (basePrompt) {
        basePrompt += "\n" + getSuneungDifficulty(difficulty);
      }
      break;
    case "naesin":
      basePrompt = getNaesinPrompt(questionType, difficulty);
      break;
    case "grammar":
      basePrompt = getGrammarPrompt(questionType);
      if (basePrompt) {
        basePrompt += "\n" + getSuneungDifficulty(difficulty);
      }
      break;
    case "toeic":
      return null;
    default:
      return null;
  }

  // 내신 지문 학습: 원본 지문이 제공된 경우 프롬프트에 추가
  if (basePrompt && sourcePassage) {
    // 소재 변형(소재 일부만 남기기·소재 바꾸기)을 고르면 지문을 다시 써야 하므로 "원문 그대로"보다 앞선다
    const rewritesPassage = (variations ?? []).some((k) => PASSAGE_VARIATION_KEYS.includes(k));
    const mode = rewritesPassage ? "variant" : passageMode || "original";

    if (mode === "original") {
      basePrompt += `

[교과서 원본 지문 — 원문 그대로 활용]
아래 교과서 지문을 **그대로** 사용하여 문제를 출제하세요.
- 지문의 문장, 어휘, 구조를 변경하지 마세요.
- 지문 원문을 passage에 그대로 넣고, 해당 지문에서 문제를 출제하세요.
- 선지와 발문만 새로 작성하세요.

---
${sourcePassage}
---`;
    } else {
      basePrompt += `

[교과서 원본 지문 — 변형 활용 (학교 시험식)]
아래 원본 지문을 **변형한 지문**을 passage에 넣고, 그 변형 지문으로 출제하세요. 학교 시험처럼 원문을 외운 학생이 아니라 글을 읽은 학생이 맞히게 하는 것이 목적입니다.
- 공통: 원본의 주제·논지·글의 흐름은 유지한다. 어휘 수준은 원문과 비슷하게(어려운 단어로 바꾸지 않는다).
- 하 난이도: 표현 1~2곳만 동의어로 바꾼다.
- 중 난이도:
  * 동의어 교체 4~6곳 (예: dissatisfied → unsatisfied, recurring → repeating, romanticize → idealize, gloss over → overlook)
  * 문장 1~2개의 구조를 바꾼다 (능동↔수동, 절↔분사구, 어순 변경)
  * 내용일치·요약·빈칸·주제 유형이면 세부 사실 1곳(숫자·범위·주체·정도, 예: part → full cost)을 원문과 다르게 바꿔도 된다. 바꾼 사실로 정답·오답을 가르면 원문 암기만 한 학생이 함정에 빠진다.
- 상 난이도: 중 난이도 변형에 더해 아래 중 하나를 택한다.
  * 예시·비유·상황을 다른 것으로 바꿔 쓰기 (예: 고객 응대 상황 → 어려운 개념을 설명하는 상황)
  * 원문 논지에서 자연스럽게 이어지는 결론·적용 문장 1~2개를 덧붙이고, 덧붙인 부분에서 출제하기
- 어휘(낱말 쓰임)·어법 유형은 **바꾼 단어·바꾼 구조**에 밑줄 번호를 붙여 출제한다.
- 해설 끝에 반드시 "[지문 변형] 원문 A → 변형 B" 형식으로 바꾼 곳을 모두 적는다(교사가 확인할 수 있게).

[원본 지문]
---
${sourcePassage}
---`;
    }
  }

  // 동일 지문 · 동일 유형으로 이미 출제된 형제 문제가 있을 경우, 발문/포커스를 다르게
  if (basePrompt && priorQuestions && priorQuestions.length > 0) {
    const list = priorQuestions
      .map((p, i) => `(${i + 1}) 발문: ${p.question}${p.answer ? `\n    정답: ${p.answer}` : ""}`)
      .join("\n");
    basePrompt += `

[이미 출제된 같은 유형 문제 — 번호마다 완전히 다르게]
아래 ${priorQuestions.length}개 문제는 이미 출제됨. 새로 만드는 문제는 **반드시 다음을 모두 충족**해야 한다:
1. **소재(subject matter)를 완전히 다른 분야로** 바꾼다. (예: 직전이 환경이면 이번엔 심리/역사/과학/예술/경제 등 전혀 다른 소재 — 같은 소재 금지)
2. **글의 구성·전개 방식을 다르게** 한다. (예: 주장-근거형 ↔ 비교대조형 ↔ 시간순 서술 ↔ 통념반박형 ↔ 예시나열형 중 직전과 다른 전개)
3. **주제·논지**가 직전 문제들과 겹치지 않게 한다.
4. 발문의 어휘·문장 구조를 직전과 다르게 (단순 어순 변경 금지).
5. 정답 단서 문장의 위치·매력적 오답의 함정 기법도 직전과 다르게.
${sourcePassage ? "" : "※ 지문을 새로 생성하는 경우, 지문 자체의 소재·배경·전개가 직전 문제들과 명확히 달라야 한다."}

이미 출제된 문제 목록(소재가 겹치면 안 됨):
${list}`;
  }

  // 고난도 변형 갈래(선택) 주입
  if (basePrompt) {
    basePrompt += buildVariationBlock(variations);
  }

  return basePrompt;
}
