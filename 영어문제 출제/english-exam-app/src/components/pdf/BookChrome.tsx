"use client";

/**
 * 책(제본) 양식의 쪽 머리·바닥.
 * - 쪽 맨 위 하늘색 띠, 단원 첫 쪽은 T&B 로고 + 제목 상자("Theme 3. 대의파악")
 * - 제본용: PDF 쪽 번호가 짝수면 왼쪽 쪽, 홀수면 오른쪽 쪽. 로고·쪽 번호는 바깥쪽에 둔다
 */

import type { ComponentProps } from "react";
import { Text, View } from "@react-pdf/renderer";

const NO_HYPHEN_BREAK = { hyphenationPenalty: 10000 } as object;
function T(props: ComponentProps<typeof Text>) {
  return <Text {...NO_HYPHEN_BREAK} {...props} />;
}

export const BAND_H = 24; // 쪽 맨 위 띠 높이
export const BOOK_PAD_TOP = 36; // 모의고사 양식과 같은 여백(문항 배치 계산이 이 값을 쓴다)
export const BOOK_PAD_X = 46;
export const BOOK_HEADER_H = 50;

export interface BandTheme {
  band: string; // 띠 색
  accent: string; // 글자 포인트 색
  series: string; // 교재 이름
  brand: string;
  heading: string; // 예: Theme 3. 대의파악·함축
  sub?: string; // 예: 3-1 주제·제목·요지
}

export const isLeftPage = (pageNo: number) => pageNo % 2 === 0;

// 띠만(쪽 맨 위, 여백 무시하고 가장자리까지). 쪽의 직접 자식으로 둔다
export function BandStrip({ color }: { color: string }) {
  return <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: BAND_H, backgroundColor: color }} fixed />;
}

export function LogoBadge({ th, size = 42 }: { th: BandTheme; size?: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: "#FFFFFF",
        borderWidth: 2.2,
        borderColor: th.band,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <T style={{ fontSize: size * 0.26, fontWeight: 700, color: th.accent }}>{"T&B."}</T>
    </View>
  );
}

// 머리 안쪽(높이 BOOK_HEADER_H 칸 안에 그림): 모든 쪽에 로고 + 제목 상자(사용자 요청 2026-12-08).
// first는 예전 "띠 위 작은 머리글" 쪽과 구분하던 값 — 지금은 쓰지 않는다
// 오른쪽(홀수) 쪽은 띠 안에 흰 글씨 한 줄만(사용자 요청 2026-12-08): "Theme 3. 대의파악·함축 · 3-2 함축의미"
function HeaderInner({ th, pageNo }: { th: BandTheme; pageNo: number; first?: boolean }) {
  const left = isLeftPage(pageNo);
  if (!left) {
    return (
      <View style={{ position: "absolute", top: -BOOK_PAD_TOP, left: 0, right: 0, height: BAND_H, justifyContent: "center" }}>
        <T style={{ fontSize: 10, fontWeight: 700, color: "#FFFFFF" }}>{th.sub ? `${th.heading}  ·  ${th.sub}` : th.heading}</T>
      </View>
    );
  }
  return (
    <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: BOOK_HEADER_H }}>
      <View style={{ position: "absolute", top: -6, height: 34, left: left ? 50 : 0, right: left ? 0 : 50 }}>
        <View
          style={{
            flex: 1,
            borderWidth: 0.8,
            borderColor: "#BDBDBD",
            borderRadius: 9,
            backgroundColor: "#FFFFFF",
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 14,
            justifyContent: left ? "flex-start" : "flex-end",
          }}
        >
          <T style={{ fontSize: 13, fontWeight: 700 }}>{th.heading}</T>
          {th.sub ? <T style={{ fontSize: 10, color: "#666666", marginLeft: 10 }}>{th.sub}</T> : null}
        </View>
      </View>
      <View style={{ position: "absolute", top: -26, ...(left ? { left: 0 } : { right: 0 }) }}>
        <LogoBadge th={th} />
      </View>
    </View>
  );
}

// 고정 쪽(쪽 번호를 아는 쪽)의 머리. 흐름 안에서 BOOK_HEADER_H만큼 차지한다
export function BandHeader({ th, pageNo, first }: { th: BandTheme; pageNo: number; first: boolean }) {
  return (
    <View style={{ height: BOOK_HEADER_H }}>
      <HeaderInner th={th} pageNo={pageNo} first={first} />
    </View>
  );
}

// 넘쳐서 이어지는 쪽(쪽 번호를 그릴 때 아는 쪽)의 머리
export function BandHeaderFlow({ th, firstPage }: { th: BandTheme; firstPage: number }) {
  return (
    <View style={{ height: BOOK_HEADER_H }} fixed>
      <View
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: BOOK_HEADER_H }}
        render={({ pageNumber }) => <HeaderInner th={th} pageNo={pageNumber} first={pageNumber === firstPage} />}
      />
    </View>
  );
}

function FooterInner({ th, pageNo }: { th: BandTheme; pageNo: number }) {
  const left = isLeftPage(pageNo);
  const num = <T style={{ fontSize: 11, fontWeight: 700, color: th.accent }}>{pageNo}</T>;
  const name = (
    <T style={{ fontSize: 7.5, color: "#9A9A9A", letterSpacing: 1, marginHorizontal: 8 }}>{`${th.brand}  |  ${th.series}`}</T>
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: left ? "flex-start" : "flex-end" }}>
      {left ? num : name}
      {left ? name : num}
    </View>
  );
}

// 바닥(쪽 번호 바깥쪽). pageNo를 모르면 그릴 때 쪽 번호를 받는다
export function BandFooter({ th, pageNo }: { th: BandTheme; pageNo?: number }) {
  const box = { position: "absolute" as const, bottom: 22, left: BOOK_PAD_X, right: BOOK_PAD_X };
  if (pageNo != null) {
    return (
      <View style={box} fixed>
        <FooterInner th={th} pageNo={pageNo} />
      </View>
    );
  }
  return <View style={box} fixed render={({ pageNumber }) => <FooterInner th={th} pageNo={pageNumber} />} />;
}
