import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { pathKeys } from '@/shared/lib';

interface SymbolLinkProps {
  /** 이동할 종목코드 — 종목 탐색을 이 코드로 검색한 상태로 연다. */
  code: string;
  children: ReactNode;
  /** 행 전체가 클릭 가능한 표에서, 행 선택과 겹치지 않게 클릭 전파를 막는다. */
  stopRowClick?: boolean;
}

/**
 * 종목 라벨 → 종목 탐색 바로가기 (도메인 무관 편의 컴포넌트).
 *
 * 화면 어디서든 종목명/코드 라벨을 감싸면, 클릭 시 종목 탐색(`/market/symbols?q=<code>`)으로
 * 이동해 그 코드로 검색된 상태를 보여준다. 표시 마크업(`grid__name`/`grid__code` 등)은 그대로
 * 두고 클릭만 얹는다. 행 클릭으로 선택을 처리하는 표(관심종목·순위)에서는 `stopRowClick` 로
 * 전파를 막아 "라벨=이동, 나머지 행=선택"을 둘 다 살린다.
 */
export const SymbolLink = ({ code, children, stopRowClick }: SymbolLinkProps) => (
  <Link
    className="symbol-link"
    to={`${pathKeys.market.symbols}?q=${encodeURIComponent(code)}`}
    title="종목 탐색에서 보기"
    onClick={stopRowClick ? (event) => event.stopPropagation() : undefined}
  >
    {children}
  </Link>
);
