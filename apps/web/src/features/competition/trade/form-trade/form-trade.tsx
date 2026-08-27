import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { previewTrade } from '@stock/contracts';
import { leaderboardQueries } from '@/entities/competition/leaderboard';
import {
  maxTradableQuantity,
  portfolioQueries,
  quantityForPercent,
  SIDE_LABEL,
  toTradeRequest,
  useTrade,
  validateTradeForm,
} from '@/entities/competition/portfolio';
import type { TradeFormValues } from '@/entities/competition/portfolio';
import { quoteQueries, useTickStream } from '@/entities/market/quote';
import { useMarketHours } from '@/entities/market/session';
import { useSymbolPicker } from '@/entities/market/symbol';
import type { SeedSymbol } from '@/entities/market/symbol';
import { formatWon } from '@/shared/lib';
import { SymbolSearchInput } from '@/shared/ui';
import { TradeConfirm } from './components/trade-confirm';

const INITIAL: TradeFormValues = { code: '', side: 'buy', quantity: 1 };

/** 예수금(매수)·보유수량(매도)의 몇 %로 살지 고르는 프리셋. */
const PERCENT_PRESETS = [25, 50, 75, 100] as const;

interface FormTradeProps {
  /**
   * 미리 채울 종목. 차트 우상단 "주문" 버튼이 여는 Modal 처럼 "지금 보고 있는 종목"이 있을 때 넘긴다.
   * 종목이 바뀌면 호출부가 `key={symbol.code}` 로 폼을 갈아끼운다.
   */
  symbol?: SeedSymbol | null;
}

/**
 * 매매 폼 (시장가) — 차트 우상단 버튼이 여는 Modal 안에서 쓴다.
 *
 * 종목은 **이름으로 검색해 고른다**(코드를 그대로 붙여넣어도 된다). 확정된 코드는
 * useSymbolPicker 가 판정하고, 정해지기 전에는 제출을 막는다. `symbol` 을 받으면 그 종목으로 시작한다.
 *
 * **장 운영시간 밖에는 잠근다.** 장외에는 시세가 전일 종가로 멈춰 있어 이미 결과를 아는
 * 가격에 체결되기 때문이다. 실제로 막는 것은 서버이고 여기서는 미리 잠가 이유를 보여준다.
 *
 * 시장가라 사용자는 **얼마가 빠져나가는지 모른 채** 버튼을 누르게 된다. 그래서 수량을 바꿀 때마다
 * 거래대금·수수료·세금과 **체결 후 예수금**을 본문에 상시 보여주고(예상금액=서버 체결식과 같은
 * @stock/contracts previewTrade), 이 Modal 자체가 확인 화면이 되어 확정 버튼 하나로 체결한다.
 * %버튼은 예수금(매수)·보유수량(매도)의 25/50/75/100% 로 수량을 잡아 준다.
 *
 * 체결가는 서버가 관측한 현재가로 정해지므로 단가 입력이 없다. 성공하면 포트폴리오·
 * 체결이력·리더보드를 무효화한다 — 여러 슬라이스를 건드리는 조합이라 이 features
 * 계층에서 한다(엔티티끼리 직접 참조하지 않는다).
 */
export const FormTrade = ({ symbol }: FormTradeProps = {}) => {
  const [values, setValues] = useState<TradeFormValues>(INITIAL);
  const [validationError, setValidationError] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const trade = useTrade();
  const picker = useSymbolPicker(symbol);
  const marketHours = useMarketHours();

  // 종목코드는 폼 상태가 아니라 picker 가 확정하는 파생값이다(effect 로 되쓰지 않는다).
  const formValues: TradeFormValues = { ...values, code: picker.code ?? '' };

  // 예상 체결가: REST 스냅샷 위에 실시간 틱을 얹는다(폴링 없음).
  const { data: quote } = useQuery(quoteQueries.detail(formValues.code));
  const ticks = useTickStream('trade', formValues.code ? [formValues.code] : []);
  const price = ticks.get(formValues.code)?.price ?? quote?.price ?? null;

  // 예수금·보유수량은 이미 받아둔 포트폴리오에서 읽는다(추가 요청 없음).
  const { data: portfolio } = useQuery(portfolioQueries.current());
  const holdingQuantity =
    portfolio?.holdings.find((holding) => holding.code === formValues.code)?.quantity ?? 0;

  // %버튼의 100% 기준. 시세·예수금이 아직 없으면 0(버튼 비활성).
  const maxQuantity =
    price !== null && portfolio
      ? maxTradableQuantity(formValues.side, price, portfolio.cash, holdingQuantity)
      : 0;

  const preview =
    price !== null && portfolio
      ? previewTrade({
          side: formValues.side,
          price,
          quantity: formValues.quantity,
          cash: portfolio.cash,
          holdingQuantity,
        })
      : null;

  const update = <K extends keyof TradeFormValues>(key: K, value: TradeFormValues[K]) => {
    setValues((previous) => ({ ...previous, [key]: value }));
  };

  const canSubmit =
    !trade.isPending &&
    !!picker.code &&
    marketHours.isOpen &&
    !!preview &&
    preview.blockedReason === null;

  /** 입력을 검증하고 바로 체결한다(예상 금액은 위에 상시 노출돼 있어 별도 확인 단계가 없다). */
  const submit = () => {
    if (!marketHours.isOpen) return;
    const message = validateTradeForm(formValues);
    setValidationError(message);
    if (message) return;
    if (!preview || preview.blockedReason !== null) return;
    trade.mutate(toTradeRequest(formValues), {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: portfolioQueries.all() });
        void queryClient.invalidateQueries({ queryKey: leaderboardQueries.all() });
        picker.reset();
      },
    });
  };

  return (
    <form
      className="form-trade"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {/* 좌: 입력·%프리셋·확정. 우: 예상금액. 넓은 Modal 에서 2열로 나뉘어 세로 스크롤이 없다. */}
      <div className="form-trade__col">
        <label className="field">
          <span>종목</span>
          <SymbolSearchInput
            value={picker.query}
            onChange={picker.onChange}
            suggestions={picker.suggestions}
            isSearching={picker.isSearching}
            onPick={picker.onPick}
            placeholder="종목명 또는 코드 (예: 삼성전자)"
          />
          <span className="field__hint">
            {picker.code ? '선택: ' + picker.code : '이름으로 검색해 종목을 고르세요'}
          </span>
        </label>

        <div className="field-row">
          <label className="field">
            <span>구분</span>
            <select
              value={values.side}
              onChange={(event) => update('side', event.target.value as TradeFormValues['side'])}
            >
              {(['buy', 'sell'] as const).map((side) => (
                <option key={side} value={side}>
                  {SIDE_LABEL[side]}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>수량(주)</span>
            <input
              type="number"
              min={1}
              value={values.quantity}
              onChange={(event) => update('quantity', Number(event.target.value))}
            />
          </label>
        </div>

        {/* %프리셋 — 예수금(매수)·보유수량(매도)의 비율로 수량을 잡는다. */}
        <div className="pct-row">
          {PERCENT_PRESETS.map((percent) => {
            const quantity = quantityForPercent(maxQuantity, percent);
            const isActive = maxQuantity > 0 && quantity === values.quantity;
            return (
              <button
                key={percent}
                type="button"
                className={isActive ? 'is-active' : undefined}
                disabled={maxQuantity <= 0}
                onClick={() => update('quantity', Math.max(1, quantity))}
              >
                {percent}%
              </button>
            );
          })}
          <span className="pct-row__max">
            {formValues.side === 'buy' ? '최대 매수' : '보유'} {maxQuantity.toLocaleString('ko-KR')}주
          </span>
        </div>

        {marketHours.isOpen ? null : (
          <p className="state state--error">
            {marketHours.closedReason} — 거래는 평일 09:00~15:30 에만 가능합니다.
          </p>
        )}

        {validationError ? <p className="state state--error">{validationError}</p> : null}
        {trade.isError ? (
          <p className="state state--error">체결 실패: {trade.error.message}</p>
        ) : null}
        {trade.data ? (
          <p className="state state--ok">
            {SIDE_LABEL[trade.data.trade.side]} 체결 — {trade.data.trade.name}{' '}
            {trade.data.trade.quantity}주 @ {formatWon(trade.data.trade.price)}원 (수수료·세금{' '}
            {formatWon(trade.data.trade.fee + trade.data.trade.tax)}원)
          </p>
        ) : null}

        <button type="submit" className={'btn-trade btn-trade--' + values.side} disabled={!canSubmit}>
          {trade.isPending
            ? '체결 중…'
            : !marketHours.isOpen
              ? '거래시간 아님'
              : SIDE_LABEL[values.side] + ' 확정'}
        </button>
      </div>

      {/* 수량이 바뀔 때마다 예상 주문금액·체결 후 예수금을 여기서 상시 보여준다(이 창이 곧 확인). */}
      <div className="form-trade__col form-trade__col--preview">
        {preview && price !== null ? (
          <TradeConfirm
            side={formValues.side}
            name={picker.name ?? formValues.code}
            code={formValues.code}
            quantity={formValues.quantity}
            price={price}
            preview={preview}
          />
        ) : (
          <p className="form-trade__hint">
            {picker.code
              ? '현재가와 예수금을 확인하는 중입니다.'
              : '종목을 고르면 예상 주문금액과 예수금 변화를 보여줍니다.'}
          </p>
        )}
      </div>
    </form>
  );
};
