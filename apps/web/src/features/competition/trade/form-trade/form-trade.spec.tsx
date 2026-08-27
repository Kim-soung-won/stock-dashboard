import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// 서비스(HTTP)·실시간은 목킹한다. 여기서 고정하는 건 "예상금액을 상시 보여주고, 확정 하나로 체결한다"다.
vi.mock('@/entities/market/quote', () => ({
  quoteQueries: {
    all: () => ['market', 'quote'],
    detail: (code: string) => ({
      queryKey: ['market', 'quote', code],
      queryFn: () => Promise.resolve({ code, name: '삼성전자', price: 50_000 }),
      enabled: code.length > 0,
    }),
  },
  useTickStream: () => new Map(),
}));

vi.mock('@/entities/market/symbol', () => ({
  useSymbolPicker: () => ({
    query: '삼성전자',
    suggestions: [],
    isSearching: false,
    code: '005930',
    name: '삼성전자',
    onChange: vi.fn(),
    onPick: vi.fn(),
    reset: vi.fn(),
  }),
}));

const mutate = vi.fn();
vi.mock('@/entities/competition/portfolio', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/entities/competition/portfolio')>();
  return {
    ...actual,
    useTrade: () => ({ mutate, isPending: false, isError: false, error: null, data: null }),
    portfolioQueries: {
      all: () => ['competition', 'portfolio'],
      current: () => ({
        queryKey: ['competition', 'portfolio', 'current'],
        queryFn: () => Promise.resolve({ cash: 1_000_000, holdings: [] }),
      }),
    },
  };
});

import { FormTrade } from './form-trade';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function close() {
    this.open = false;
    this.dispatchEvent(new Event('close'));
  };
});

const renderForm = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return render(<FormTrade />, { wrapper });
};

/**
 * 시장가라 사용자는 얼마가 빠져나가는지 모른 채 버튼을 누른다. 그래서 이 Modal 은 수량이
 * 바뀔 때마다 예상 주문금액·체결 후 예수금을 **상시 보여주고**, 그 자체가 확인 화면이 되어
 * "확정" 하나로 체결한다. %버튼은 예수금 비율로 수량을 잡는다.
 */
describe('FormTrade — 예상금액·체결', () => {
  beforeEach(() => {
    // 장중(수요일 11:00 KST)이어야 확정 버튼이 열려 있다.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-08-26T02:00:00.000Z'));
    mutate.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('예상 주문금액과 체결 후 예수금을 본문에 상시 보여준다', async () => {
    renderForm();
    // 클릭 없이도(예상 확인 단계 진입 없이) preview 가 본문에 떠 있다.
    expect(await screen.findByText('체결 후 예수금')).toBeTruthy();
    expect(screen.getByText('거래대금')).toBeTruthy();
    expect(screen.getByText('수수료')).toBeTruthy();
  });

  it('확정 버튼 하나로 곧바로 체결한다', async () => {
    renderForm();
    fireEvent.click(await screen.findByRole('button', { name: '매수 확정' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0]?.[0]).toMatchObject({ code: '005930', side: 'buy', quantity: 1 });
  });

  it('%버튼으로 예수금 비율만큼 수량을 잡는다', async () => {
    renderForm();
    // 예수금 100만·가격 5만 → 최대 매수 19주, 50% = 9주.
    fireEvent.click(await screen.findByRole('button', { name: '50%' }));
    expect((screen.getByRole('spinbutton') as HTMLInputElement).value).toBe('9');
    fireEvent.click(screen.getByRole('button', { name: '매수 확정' }));
    await waitFor(() => expect(mutate).toHaveBeenCalledTimes(1));
    expect(mutate.mock.calls[0]?.[0]).toMatchObject({ quantity: 9 });
  });

  it('장 시간이 아니면 확정 버튼을 잠근다', async () => {
    // 토요일 — 휴장.
    vi.setSystemTime(new Date('2026-08-29T02:00:00.000Z'));
    renderForm();
    const submit = await screen.findByRole('button', { name: '거래시간 아님' });
    expect((submit as HTMLButtonElement).disabled).toBe(true);
    expect(mutate).not.toHaveBeenCalled();
  });
});
