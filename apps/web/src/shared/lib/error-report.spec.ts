import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/api/base';
import { toErrorReport } from './error-report';

/**
 * 오류 출처 분류 계약 — 개발자에게 "키움 API 이슈인지, 세션인지, 네트워크/BFF/앱인지"를
 * 명확히 보이기 위한 것. 봉투의 kiwoomCode 가 키움 판별의 결정적 신호다.
 */
describe('toErrorReport — 출처 분류', () => {
  it('키움 인증 코드(8005/8010/8030)는 키움 API·인증으로 분류한다', () => {
    for (const code of ['8005', '8010', '8030']) {
      const report = toErrorReport(new ApiError(-1, '인증 실패', code));
      expect(report.source).toBe('kiwoom');
      expect(report.sourceLabel).toBe('키움 API');
      expect(report.title).toContain('인증');
      expect(report.title).toContain(code);
    }
  });

  it('키움 유량 코드(1700)는 키움 API·유량으로 분류한다', () => {
    const report = toErrorReport(new ApiError(-1, '유량 초과', '1700'));
    expect(report.source).toBe('kiwoom');
    expect(report.title).toContain('유량');
  });

  it('키움 연결 실패(NETWORK 마커)는 키움 API·연결로 분류한다', () => {
    const report = toErrorReport(new ApiError(-1, 'fetch failed', 'NETWORK'));
    expect(report.source).toBe('kiwoom');
    expect(report.title).toContain('연결');
  });

  it('401 은 세션(경쟁 로그인) 으로 분류한다 — 키움이 아니다', () => {
    const report = toErrorReport(new ApiError(401, '로그인이 필요합니다', null));
    expect(report.source).toBe('session');
    expect(report.sourceLabel).toBe('세션');
    expect(report.title).toContain('키움 아님');
  });

  it('키움 코드 없는 봉투 오류는 BFF·서버로 분류한다', () => {
    const report = toErrorReport(new ApiError(500, '서버 내부 오류', null));
    expect(report.source).toBe('bff');
  });

  it('fetch 실패한 일반 Error 는 네트워크(브라우저↔BFF)로 분류한다', () => {
    const report = toErrorReport(new Error('Failed to fetch'));
    expect(report.source).toBe('network');
  });

  it('그 외 런타임 Error 는 앱으로 분류한다', () => {
    const report = toErrorReport(new TypeError('x is not a function'));
    expect(report.source).toBe('app');
  });
});
