import { BUY_FEE_RATE, type OrderSide, type TradeRequest } from '@stock/contracts';

/** 매매 폼 값. 시장가만 지원하므로 단가는 없다(서버가 현재가로 체결). */
export interface TradeFormValues {
  code: string;
  side: OrderSide;
  quantity: number;
}

export const toTradeRequest = (values: TradeFormValues): TradeRequest => ({
  code: values.code.trim(),
  side: values.side,
  quantity: values.quantity,
});

/** 폼 단계 검증. 서버도 같은 규칙을 다시 본다. */
export const validateTradeForm = (values: TradeFormValues): string | null => {
  if (values.code.trim().length < 6) return '종목코드를 입력하세요';
  if (values.quantity <= 0) return '수량은 1주 이상이어야 합니다';
  return null;
};

export const SIDE_LABEL: Readonly<Record<OrderSide, string>> = {
  buy: '매수',
  sell: '매도',
};

/**
 * 매매 가능한 최대 수량. %버튼(예수금·보유수량의 25/50/100%)의 100% 기준값이다.
 * - 매도: 보유 수량이 곧 최대.
 * - 매수: 수수료까지 내고 살 수 있는 최대. 수수료가 `floor` 라 경계에서 한 주 어긋날 수 있어,
 *   실제로 예수금을 넘지 않을 때까지 한 주씩 낮춰 맞춘다(서버 preview 와 어긋나지 않게).
 */
export const maxTradableQuantity = (
  side: OrderSide,
  price: number,
  cash: number,
  holdingQuantity: number,
): number => {
  if (side === 'sell') return Math.max(0, holdingQuantity);
  if (price <= 0) return 0;
  let quantity = Math.floor(cash / (price * (1 + BUY_FEE_RATE)));
  while (quantity > 0 && price * quantity + Math.floor(price * quantity * BUY_FEE_RATE) > cash) {
    quantity -= 1;
  }
  return Math.max(0, quantity);
};

/** 최대 수량의 percent(%) 에 해당하는 정수 수량(내림). */
export const quantityForPercent = (maxQuantity: number, percent: number): number =>
  Math.max(0, Math.floor((maxQuantity * percent) / 100));
