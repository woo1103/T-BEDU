"use client";

/**
 * 책 한 권 만들기 화면(브라우저 전용): 출처가 같은 시험지들을 Prologue → Theme → Epilogue 순서로 묶어 PDF 한 권.
 */

import { useEffect, useMemo, useState } from "react";
import { pdf } from "@react-pdf/renderer";
import { buildBook, sortUnits, unitLabel, type CountPages } from "./BookPDF";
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
  band: string;
  notePages: number;
}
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
    band: prefs.band ?? "#8DD3EE",
    notePages: prefs.notePages ?? 2,
  });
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
  const chosen = units.filter((u) => !skip.has(u.id));

  async function make(mode: "student" | "teacher") {
    setBusy(mode);
    try {
      const doc = await buildBook(
        {
          units: chosen.map((u) => ({ title: u.title, concept: u.instructions, items: u.items })),
          mode,
          series: opt.series,
          season: opt.season,
          band: opt.band,
          notePages: opt.notePages,
          grade: chosen[0]?.grade ?? "",
          // 표지의 기출 범위 한 줄: Theme 시험지 설명(예: 평가원 2023~2027학년도 + 3월 고3 학평 …)
          coverNote: chosen.find((u) => u.description && unitLabel(u.title).kind === "theme")?.description ?? "",
        },
        countPages
      );
      const blob = await pdf(doc).toBlob();
      const name = `${opt.series || "교재"}_${opt.season}${mode === "teacher" ? "_선생님용" : "_학생용"}.pdf`.replace(/\s+/g, "_");
      setPreview({ url: URL.createObjectURL(blob), name });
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

  return (
    <div className="space-y-5 max-w-3xl">
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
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
            <input type="color" value={opt.band} onChange={(e) => setOpt({ ...opt, band: e.target.value })} className="w-8 h-7 border border-gray-300 rounded" aria-label="띠 색" />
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
        <p className="text-xs text-gray-500">
          제목에 Prologue · N단원 · Epilogue 가 들어간 시험지를 그 순서로 묶습니다. 단원·소단원 간지와 정답은 오른쪽 쪽에서 시작하고,
          모자라면 빈 쪽을 넣습니다. 소단원은 시험지 안내사항에 <code>@소단원 3-1 제목 | 20,22</code>, 제목만 있는 빈 쪽은 <code>@공백 제목</code>,
          간지 없는 문제 묶음은 <code>@문항 4-2 제목 | *</code> 로 적습니다.
        </p>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
        {units.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">이 출처의 시험지가 없습니다.</p>
        ) : (
          units.map((u) => {
            const l = unitLabel(u.title);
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

      <div className="flex gap-2">
        <button onClick={() => make("student")} disabled={!!busy || !chosen.length} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
          {busy === "student" ? "만드는 중… (쪽 수를 재느라 1~2분)" : "학생용 책"}
        </button>
        <button onClick={() => make("teacher")} disabled={!!busy || !chosen.length} className="px-4 py-2 bg-orange-600 text-white rounded-lg text-sm font-medium hover:bg-orange-700 disabled:opacity-50">
          {busy === "teacher" ? "만드는 중… (쪽 수를 재느라 1~2분)" : "선생님용 책(해설)"}
        </button>
      </div>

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
