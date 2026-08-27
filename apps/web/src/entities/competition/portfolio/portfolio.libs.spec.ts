import { describe, expect, it } from 'vitest';
import { BUY_FEE_RATE } from '@stock/contracts';
import {
  maxTradableQuantity,
  quantityForPercent,
  toTradeRequest,
  validateTradeForm,
} from './portfolio.libs';

/**
 * 매매 폼의 클라이언트 단계 검증 계약(서버도 같은 규칙을 다시 본다).
 * 코드는 6자리 미만이면 막고, 수량은 1주 이상이어야 한다.
 */
describe('validateTradeForm', () => {
  it('코드가 6자리 미만이면 막는다', () => {
    expect(validateTradeForm({ code: '005', side: 'buy', quantity: 1 })).toBe(
      '종목코드를 입력하세요',
    );
  });

  it('수량이 0 이하면 막는다', () => {
    expect(validateTradeForm({ code: '005930', side: 'buy', quantity: 0 })).toBe(
      '수량은 1주 이상이어야 합니다',
    );
  });

  it('유효하면 null(통과)', () => {
    expect(validateTradeForm({ code: '005930', side: 'sell', quantity: 3 })).toBeNull();
  });
});

describe('toTradeRequest', () => {
  it('코드 앞뒤 공백을 제거한다', () => {
    expect(toTradeRequest({ code: ' 005930 ', side: 'buy', quantity: 2 })).toEqual({
      code: '005930',
      side: 'buy',
      quantity: 2,
    });
  });
});

/**
 * %버튼의 기준이 되는 최대 매매 수량 계약.
 * - 매도는 보유 수량이 상한.
 * - 매수는 수수료까지 내고도 예수금을 넘지 않는 최대(경계에서 초과하지 않는다).
 */
describe('maxTradableQuantity', () => {
  it('매도는 보유 수량이 최대다(예수금·가격 무관)', () => {
    expect(maxTradableQuantity('sell', 50_000, 0, 7)).toBe(7);
  });

  it('매수는 수수료까지 포함해 예수금을 넘지 않는 최대를 준다', () => {
    // 예수금 100만, 가격 50,000 → 수수료 없으면 20주지만 수수료가 붙어 계산.
    const max = maxTradableQuantity('buy', 50_000, 1_000_000, 0);
    const cost = 50_000 * max + Math.floor(50_000 * max * BUY_FEE_RATE);
    expect(cost).toBeLessThanOrEqual(1_000_000);
    // 한 주 더 사면 반드시 예수금을 초과해야 한다(최대가 맞다는 뜻).
    const over = 50_000 * (max + 1) + Math.floor(50_000 * (max + 1) * BUY_FEE_RATE);
    expect(over).toBeGreaterThan(1_000_000);
  });

  it('가격이 0 이하면 매수 최대는 0이다', () => {
    expect(maxTradableQuantity('buy', 0, 1_000_000, 0)).toBe(0);
  });
});

describe('quantityForPercent', () => {
  it('최대 수량의 percent 를 내림해 준다', () => {
    expect(quantityForPercent(10, 25)).toBe(2); // 2.5 → 2
    expect(quantityForPercent(10, 50)).toBe(5);
    expect(quantityForPercent(10, 100)).toBe(10);
  });

  it('최대가 0이면 0이다', () => {
    expect(quantityForPercent(0, 100)).toBe(0);
  });
});
