"use client";

import dynamic from "next/dynamic";
import Link from "next/link";

// PDF 엔진은 브라우저에서만 불러온다
const BookBuilder = dynamic(() => import("@/components/pdf/BookBuilder"), {
  ssr: false,
  loading: () => <p className="text-gray-500 text-sm">불러오는 중…</p>,
});

export default function BookPage() {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Link href="/exams" className="text-sm text-gray-500 hover:text-gray-800">← 시험지</Link>
        <h1 className="text-lg font-bold">책 한 권 만들기</h1>
      </div>
      <BookBuilder />
    </div>
  );
}
