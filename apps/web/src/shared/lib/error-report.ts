import { ApiError } from '@/shared/api/base';

/**
 * 잡힌 에러를 "디버깅에 필요한 정보"로 정형화한다.
 *
 * 이 앱의 에러는 대개 BFF 봉투에서 온다(`ApiError`). 그때 진짜 원인은 HTTP 상태가
 * 아니라 **키움 코드**(`8030` 투자구분 불일치, `8010` IP 불일치, `1700` 유량 초과 …)라서
 * 화면과 콘솔 양쪽에 그 코드를 반드시 남긴다.
 */
/**
 * 오류 출처 — 개발자에게 "누구 탓인지"를 바로 보이기 위한 분류.
 *  - kiwoom  : 키움 API(서버↔키움). 인증(8005/8010/8030) · 유량(1700) · 연결(NETWORK).
 *  - session : 경쟁 로그인/세션(브라우저 토큰, 401). 키움과 무관.
 *  - network : 브라우저↔BFF 네트워크(fetch 자체 실패).
 *  - bff     : 우리 BFF/서버 오류(키움 코드 없는 봉투 오류).
 *  - app     : 프론트 런타임 오류.
 */
export type ErrorSource = 'kiwoom' | 'session' | 'network' | 'bff' | 'app';

export interface ErrorReport {
  title: string;
  message: string;
  /** 오류 출처(누구 탓인지). */
  source: ErrorSource;
  /** 배지에 쓸 짧은 출처 라벨(예: '키움 API', '세션'). */
  sourceLabel: string;
  /** BFF 봉투 code (0 이 아니면 실패) */
  code: number | null;
  /** 키움 return_code / 하위 코드 */
  kiwoomCode: string | null;
  /** 키움 return_msg 등 원문 */
  detail: string | null;
  stack: string | null;
  /** React 가 알려주는 컴포넌트 트리 (어느 컴포넌트에서 터졌는지) */
  componentStack: string | null;
}

/** 키움 인증 계열(재발급/IP/투자구분/키). `NETWORK` 는 연결 실패(우리 클라이언트가 붙인 마커). */
const KIWOOM_AUTH_CODES = new Set(['8005', '8010', '8030', '8031', '8001', '8002']);
/** 키움 유량 계열. */
const KIWOOM_THROTTLE_CODES = new Set(['1700', '1701', '1702', '1687']);

const NETWORK_PATTERN = /failed to fetch|networkerror|fetch failed|load failed|net::|network request/i;

/** ApiError(BFF 봉투)의 출처·제목을 정한다. */
const classifyApiError = (
  code: number,
  kiwoomCode: string | null,
): Pick<ErrorReport, 'source' | 'sourceLabel' | 'title'> => {
  if (kiwoomCode) {
    if (kiwoomCode === 'NETWORK')
      return { source: 'kiwoom', sourceLabel: '키움 API', title: '키움 API 연결 실패 (네트워크)' };
    if (KIWOOM_AUTH_CODES.has(kiwoomCode))
      return { source: 'kiwoom', sourceLabel: '키움 API', title: `키움 API 인증 오류 (${kiwoomCode})` };
    if (KIWOOM_THROTTLE_CODES.has(kiwoomCode))
      return { source: 'kiwoom', sourceLabel: '키움 API', title: `키움 API 유량 초과 (${kiwoomCode})` };
    return { source: 'kiwoom', sourceLabel: '키움 API', title: `키움 API 오류 (${kiwoomCode})` };
  }
  if (code === 401)
    return { source: 'session', sourceLabel: '세션', title: '세션·로그인 오류 (경쟁 인증, 키움 아님)' };
  return { source: 'bff', sourceLabel: 'BFF', title: `BFF·서버 오류 (code ${code})` };
};

export const toErrorReport = (error: unknown, componentStack?: string | null): ErrorReport => {
  if (error instanceof ApiError) {
    return {
      ...classifyApiError(error.code, error.kiwoomCode),
      message: error.message,
      code: error.code,
      kiwoomCode: error.kiwoomCode,
      detail: error.detail,
      stack: error.stack ?? null,
      componentStack: componentStack ?? null,
    };
  }

  if (error instanceof Error) {
    const network = NETWORK_PATTERN.test(error.message);
    return {
      source: network ? 'network' : 'app',
      sourceLabel: network ? '네트워크' : '앱',
      title: network ? '네트워크 오류 (브라우저↔BFF)' : error.name || 'Error',
      message: error.message,
      code: null,
      kiwoomCode: null,
      detail: null,
      stack: error.stack ?? null,
      componentStack: componentStack ?? null,
    };
  }

  return {
    source: 'app',
    sourceLabel: '앱',
    title: '알 수 없는 오류',
    message: typeof error === 'string' ? error : JSON.stringify(error),
    code: null,
    kiwoomCode: null,
    detail: null,
    stack: null,
    componentStack: componentStack ?? null,
  };
};

/** 이슈에 붙이거나 채팅에 던질 수 있는 텍스트 리포트. */
export const formatErrorReport = (report: ErrorReport, context?: string): string =>
  [
    `[${report.title}] ${report.message}`,
    `출처: ${report.sourceLabel} (${report.source})`,
    context ? `위치: ${context}` : null,
    report.code === null ? null : `BFF code: ${report.code}`,
    report.kiwoomCode ? `키움 코드: ${report.kiwoomCode}` : null,
    report.detail ? `원문: ${report.detail}` : null,
    `시각: ${new Date().toISOString()}`,
    `URL: ${typeof window === 'undefined' ? '-' : window.location.href}`,
    report.componentStack ? `\n컴포넌트 스택:${report.componentStack}` : null,
    report.stack ? `\n스택:\n${report.stack}` : null,
  ]
    .filter((line): line is string => line !== null)
    .join('\n');
