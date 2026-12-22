"use client";

/**
 * 책 한 권 만들기 화면(브라우저 전용): 출처가 같은 시험지들을 Prologue → Theme → Epilogue 순서로 묶어 PDF 한 권.
 */

import { useEffect, useMemo, useState } from "react";
import { pdf } from "@react-pdf/renderer";
import {
  buildBook,
  buildWeekly,
  filterByYear,
  yearSpan,
  DEFAULT_COVER_COPY,
  coverPreset,
  sortUnits,
  unitLabel,
  BOOK_RANGE,
  WEEKLY_RANGE,
  type CountPages,
  type YearRange,
} from "./BookPDF";
import type { MockExamItem } from "./MockExamPDF";

interface ExamFull {
  id: string;
  title: string;
  source: string | null;
  grade: string | null;
  instructions: string | null;
  description: string | null;
  items: MockExamItem[];
}

const PREFS_KEY = "book-print-prefs";
interface Prefs {
  source: string;
  series: string;
  season: string;
  band: string; // (예전 값, 안 씀) 시리즈마다 따로 → bands
  bands: Record<string, string>; // 시리즈별로 바꾼 띠 색. 없으면 시리즈 기본색
  notePages: number;
  bookRange: YearRange; // (예전 값) 모든 출처가 같이 쓰던 범위 → 이제 ranges["시즌1 교재"]로 옮겨 씀
  weeklyRange: YearRange;
  ranges: Record<string, SourceRanges>; // 출처마다 따로 기억하는 수록 학년도
  coverCopy: string;
}
interface SourceRanges {
  book?: YearRange;
  weekly?: YearRange;
}
// 학년도로 책/주간지를 나누는 출처. 기본값이 BOOK_RANGE·WEEKLY_RANGE이고, 다른 출처는 처음에 문항 전부가 들어가는 범위로 시작한다
const SPLIT_SOURCE = "시즌1 교재";
function loadPrefs(): Partial<Prefs> {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<Prefs>;
  } catch {
    return {};
  }
}

// PDF 쪽 수(react-pdf 결과에서 쪽 객체 수를 센다)
const countPages: CountPages = async (doc) => {
  const text = await (await pdf(doc).toBlob()).text();
  return (text.match(/\/Type\s*\/Page[^s]/g) || []).length;
};

export default function BookBuilder() {
  const [prefs] = useState(loadPrefs);
  const [exams, setExams] = useState<ExamFull[]>([]);
  const [loading, setLoading] = useState(true);
  const [source, setSource] = useState(prefs.source ?? "시즌1 교재");
  const [skip, setSkip] = useState<Set<string>>(new Set());
  const [opt, setOpt] = useState({
    series: prefs.series ?? "Arcane",
    season: prefs.season ?? "SEASON 1",
    bands: prefs.bands ?? {},
    notePages: prefs.notePages ?? 2,
    ranges:
      prefs.ranges ??
      (prefs.bookRange || prefs.weeklyRange ? { [SPLIT_SOURCE]: { book: prefs.bookRange, weekly: prefs.weeklyRange } } : {}),
    coverCopy: prefs.coverCopy ?? DEFAULT_COVER_COPY,
  });
  // 띠 색은 교재 이름을 따라간다(LOG IN 민트 · Arcane 하늘 · Authentic 보라 · Destiny 밤하늘 · Core 회청). 바꾼 색은 그 교재에만 남는다
  const seriesKey = opt.series.trim().toLowerCase().replace(/[\s-]/g, "");
  const band = opt.bands[seriesKey] ?? coverPreset(opt.series).band;
  const [kind, setKind] = useState<"book" | "weekly">("book");
  const [busy, setBusy] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);

  useEffect(() => {
    fetch("/api/exams")
      .then((r) => r.json())
      .then((d: ExamFull[]) => setExams(d))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ source, ...opt }));
    } catch {
      /* 저장 못 해도 동작 */
    }
  }, [source, opt]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview.url);
    };
  }, [preview]);

  const sources = useMemo(() => [...new Set(exams.map((e) => e.source).filter((x): x is string => !!x))].sort(), [exams]);
  const units = useMemo(() => sortUnits(exams.filter((e) => e.source === source)), [exams, source]);
  // 수록 학년도는 출처마다 따로(예: Arcane=시즌1 교재는 2025~2027, Authentic 교재는 사관학교·옛 평가원까지 전부)
  const range: YearRange = useMemo(() => {
    const saved = opt.ranges[source]?.[kind];
    if (saved) return saved;
    if (source === SPLIT_SOURCE) return kind === "book" ? BOOK_RANGE : WEEKLY_RANGE;
    return yearSpan(units.flatMap((u) => u.items)) ?? BOOK_RANGE;
  }, [opt.ranges, source, kind, units]);
  // 수록 학년도로 거른 문항(책은 학년도 없는 Prologue 연습문항도 남김, 주간지는 기출만)
  const shown = useMemo(
    () =>
      units
        .map((u) => ({ ...u, items: filterByYear(u.items, range, kind === "book") }))
        .filter((u) => kind === "book" || u.items.length > 0),
    [units, range, kind]
  );
  const chosen = shown.filter((u) => !skip.has(u.id));

  function show(blob: Blob, name: string) {
    setPreview({ url: URL.createObjectURL(blob), name: name.replace(/\s+/g, "_") });
  }

  async function makeWeekly(u: (typeof shown)[number], mode: "student" | "teacher") {
    setBusy(`${u.id}-${mode}`);
    try {
      const doc = buildWeekly({
        unit: { title: u.title, concept: u.instructions, items: u.items },
        mode,
        series: opt.series,
        season: opt.season,
        band,
        grade: u.grade ?? "",
      });
      const blob = await pdf(doc).toBlob();
      show(blob, `${opt.series || "교재"}_주간지_${unitLabel(u.title).tag}${mode === "teacher" ? "_선생님용" : "_학생용"}.pdf`);
    } catch (err) {
      console.error("주간지 PDF 오류:", err);
      alert("주간지 PDF를 만드는 중 오류가 났습니다.");
    } finally {
      setBusy(null);
    }
  }

  async function make(mode: "student" | "teacher") {
    setBusy(mode);
    try {
      const doc = await buildBook(
        {
          units: chosen.map((u) => ({ title: u.title, concept: u.instructions, items: u.items })),
          mode,
          series: opt.series,
          season: opt.season,
          band,
          notePages: opt.notePages,
          grade: chosen[0]?.grade ?? "",
          coverCopy: opt.coverCopy,
        },
        countPages
      );
      const blob = await pdf(doc).toBlob();
      show(blob, `${opt.series || "교재"}_${opt.season}${mode === "teacher" ? "_선생님용" : "_학생용"}.pdf`);
    } catch (err) {
      console.error("책 PDF 오류:", err);
      alert("책 PDF를 만드는 중 오류가 났습니다.");
    } finally {
      setBusy(null);
    }
  }

  function download() {
    if (!preview) return;
    const a = document.createElement("a");
    a.href = preview.url;
    a.download = preview.name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  const input = "px-2 py-1 border border-gray-300 rounded text-sm";
  if (loading) return <p className="text-gray-500 text-sm">시험지를 불러오는 중…</p>;

  const setRange = (part: "mock" | "march", i: 0 | 1, v: number) => {
    const next: YearRange = { mock: [...range.mock], march: [...range.march] };
    next[part][i] = v;
    setOpt({ ...opt, ranges: { ...opt.ranges, [source]: { ...opt.ranges[source], [kind]: next } } });
  };
  const yearBox = (part: "mock" | "march", i: 0 | 1) => (
    <input
      type="number"
      className={`${input} w-20`}
      value={range[part][i]}
      onChange={(e) => setRange(part, i, Number(e.target.value))}
      aria-label={`${part === "mock" ? "평가원" : "3월 학평"} ${i === 0 ? "시작" : "끝"} 학년도`}
    />
  );
  const tab = (k: "book" | "weekly", text: string) => (
    <button
      onClick={() => { setKind(k); setSkip(new Set()); }}
      className={`px-4 py-2 rounded-lg text-sm font-medium ${kind === k ? "bg-sky-600 text-white" : "bg-white border border-gray-300 text-gray-700 hover:bg-gray-50"}`}
    >
      {text}
    </button>
  );

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="flex gap-2">
        {tab("book", "책 한 권")}
        {tab("weekly", "주간지(숙제)")}
      </div>
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap gap-3 items-center text-sm">
          <span className="font-medium text-gray-700">수록 학년도</span>
          <label className="flex items-center gap-1">평가원 {yearBox("mock", 0)} ~ {yearBox("mock", 1)}</label>
          <label className="flex items-center gap-1">3월 학평 {yearBox("march", 0)} ~ {yearBox("march", 1)}</label>
          {kind === "book" && (
            <label className="flex items-center gap-2 w-full">
              표지 문구
              <textarea
                className={`${input} flex-1`}
                rows={2}
                value={opt.coverCopy}
                onChange={(e) => setOpt({ ...opt, coverCopy: e.target.value })}
                aria-label="표지 문구"
              />
            </label>
          )}
        </div>
        <div className="flex flex-wrap gap-3 items-center text-sm">
          <label className="flex items-center gap-2">
            출처
            <select className={input} value={source} onChange={(e) => { setSource(e.target.value); setSkip(new Set()); }} aria-label="출처">
              {sources.map((x) => (
                <option key={x} value={x}>{x}</option>
              ))}
            </select>
          </label>
          <input className={`${input} w-32`} value={opt.series} onChange={(e) => setOpt({ ...opt, series: e.target.value })} placeholder="교재 이름" aria-label="교재 이름" />
          <input className={`${input} w-28`} value={opt.season} onChange={(e) => setOpt({ ...opt, season: e.target.value })} placeholder="SEASON 1" aria-label="시즌 표기" />
          <label className="flex items-center gap-1">
            띠 색
            <input type="color" value={band} onChange={(e) => setOpt({ ...opt, bands: { ...opt.bands, [seriesKey]: e.target.value } })} className="w-8 h-7 border border-gray-300 rounded" aria-label="띠 색" />
            {opt.bands[seriesKey] && (
              <button type="button" className="text-xs text-gray-500 underline" onClick={() => { const b = { ...opt.bands }; delete b[seriesKey]; setOpt({ ...opt, bands: b }); }}>기본색</button>
            )}
          </label>
          <label className="flex items-center gap-1">
            필기 쪽
            <select className={input} value={opt.notePages} onChange={(e) => setOpt({ ...opt, notePages: Number(e.target.value) })} aria-label="필기 쪽 수">
              {[0, 1, 2, 3, 4].map((n) => (
                <option key={n} value={n}>{n}쪽</option>
              ))}
            </select>
          </label>
        </div>
        {kind === "weekly" ? (
          <p className="text-xs text-gray-500">
            Theme 하나가 주간지 한 부입니다. 학생용에는 정답이 없습니다. 1쪽 표지(이름·날짜·점수 칸) → 2쪽(왼쪽)부터 문제, 번호는 1번부터. 선생님용 끝에는 정답과 해설이 붙습니다.
          </p>
        ) : (
        <p className="text-xs text-gray-500">
          제목에 Prologue · N단원 · Epilogue 가 들어간 시험지를 그 순서로 묶습니다. 단원·소단원·Practice 간지는 오른쪽 쪽, 문제는 왼쪽 쪽에서 시작하고(정답과 해설은 선생님용에만),
          모자라면 빈 쪽을 넣습니다. 소단원은 시험지 안내사항에 <code>@소단원 3-1 제목 | 20,22</code>, 제목만 있는 빈 쪽은 <code>@공백 제목</code>,
          간지 없는 문제 묶음은 <code>@문항 4-2 제목 | *</code> 로 적습니다.
        </p>
        )}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
        {shown.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">이 출처·학년도에 해당하는 시험지가 없습니다.</p>
        ) : (
          shown.map((u) => {
            const l = unitLabel(u.title);
            if (kind === "weekly") {
              const btn = "px-3 py-1 rounded text-xs font-medium text-white disabled:opacity-50";
              return (
                <div key={u.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                  <span className="w-24 font-semibold text-sky-700">{l.tag}</span>
                  <span className="flex-1">{l.name}</span>
                  <span className="text-gray-400">{u.items.length}문항</span>
                  <button onClick={() => makeWeekly(u, "student")} disabled={!!busy} className={`${btn} bg-blue-600 hover:bg-blue-700`}>
                    {busy === `${u.id}-student` ? "만드는 중…" : "학생용"}
                  </button>
                  <button onClick={() => makeWeekly(u, "teacher")} disabled={!!busy} className={`${btn} bg-orange-600 hover:bg-orange-700`}>
                    {busy === `${u.id}-teacher` ? "만드는 중…" : "선생님용"}
                  </button>
                </div>
              );
            }
            return (
              <label key={u.id} className="flex items-center gap-3 px-4 py-2 text-sm">
                <input
                  type="checkbox"
                  checked={!skip.has(u.id)}
                  onChange={() => setSkip((prev) => { const n = new Set(prev); if (n.has(u.id)) n.delete(u.id); else n.add(u.id); return n; })}
                />
                <span className="w-24 font-semibold text-sky-700">{l.tag}</span>
                <span className="flex-1">{l.name}</span>
                <span className="text-gray-400">{u.items.length}문항</span>
              </label>
            );
          })
        )}
      </div>

      {kind === "book" && <div className="flex gap-2">
        <button onClick={() => make("student")} disabled={!!busy || !chosen.length} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
          {busy === "student" ? "만드는 중… (쪽 수를 재느라 1~2분)" : "학생용 책"}
        </button>
        <button onClick={() => make("teacher")} disabled={!!busy || !chosen.length} className="px-4 py-2 bg-orange-600 text-white rounded-lg text-sm font-medium hover:bg-orange-700 disabled:opacity-50">
          {busy === "teacher" ? "만드는 중… (쪽 수를 재느라 1~2분)" : "선생님용 책(해설)"}
        </button>
      </div>}

      {preview && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4" onClick={() => setPreview(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl h-[90vh] flex flex-col overflow-hidden" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="PDF 미리보기">
            <div className="flex items-center gap-3 px-4 py-3 border-b border-gray-100">
              <span className="font-semibold text-gray-800 truncate">{preview.name}</span>
              <button onClick={download} className="ml-auto px-4 py-2 bg-emerald-700 text-white rounded-lg text-sm font-medium hover:bg-emerald-800">
                내려받기
              </button>
              <button onClick={() => setPreview(null)} className="px-3 py-2 text-sm text-gray-600 hover:text-gray-900">
                닫기
              </button>
            </div>
            <iframe src={preview.url} title="PDF 미리보기" className="flex-1 w-full bg-gray-100" />
          </div>
        </div>
      )}
    </div>
  );
}
