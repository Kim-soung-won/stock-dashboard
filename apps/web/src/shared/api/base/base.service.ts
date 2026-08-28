import type { z } from 'zod';
import { authStore } from '@/shared/lib/auth-store';
import { getClientId } from '@/shared/lib/client-id';
import { toast } from '@/shared/lib/toast-store';

/**
 * BFF 호출 공용 인프라 (도메인 아님 — 수정 시 전체에 영향).
 *
 * 키움을 직접 부르지 않는다. appkey/토큰은 BFF 에만 있고, 브라우저는 정규화된
 * 도메인 모델만 받는다.
 *
 * 경쟁 로그인 토큰이 있으면 `Authorization: Bearer` 로 실어 보낸다(참가자 스코프 API).
 */

export class ApiError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly kiwoomCode: string | null = null,
    readonly detail: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const authHeaders = (): Record<string, string> => {
  const token = authStore.getToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const request = async (path: string, init?: RequestInit): Promise<unknown> => {
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      // 모든 요청에 식별자를 실어 서버가 사용 이력을 귀속시킨다(비로그인 포함).
      'X-User-Id': getClientId(),
      ...authHeaders(),
      ...(init?.headers ?? {}),
    },
  });

  // 토큰 만료/무효는 401 로 온다. 남은 토큰이 재요청을 계속 실패시키지 않도록 비우고
  // (→ RequireAuth 가 로그인 화면으로 보낸다), 세션이 있던 경우에만 사용자에게 알린다.
  // getToken() 가드로 병렬 401 이 와도 토스트는 한 번만 뜬다(첫 401 이 비우면 나머지는 null).
  if (response.status === 401 && authStore.getToken()) {
    authStore.clear();
    toast.error('세션이 만료되었습니다. 다시 로그인해 주세요.');
  }

  const body: unknown = await response.json().catch(() => null);
  if (body === null) {
    throw new ApiError(response.status, response.status === 401 ? '로그인이 필요합니다' : '응답을 해석할 수 없습니다');
  }

  const envelope = body as {
    code?: number;
    message?: string;
    data?: { kiwoomCode?: string | null; detail?: string | null };
  };

  // HTTP 200 이어도 code !== 0 이면 실패다(BFF 가 키움 규약을 그대로 물려받았다).
  if (!response.ok || envelope.code !== 0) {
    throw new ApiError(
      envelope.code ?? response.status,
      envelope.message ?? '요청이 실패했습니다',
      envelope.data?.kiwoomCode ?? null,
      envelope.data?.detail ?? null,
    );
  }
  return body;
};

/** 응답 봉투를 벗기고 data 만 스키마로 검증해 돌려준다. */
export const BaseService = {
  async get<T extends z.ZodTypeAny>(path: string, dataSchema: T): Promise<z.infer<T>> {
    const body = await request(path);
    // 봉투(code/message)는 request 가 이미 검증했다. 여기서는 data 만 스키마로 좁힌다.
    return dataSchema.parse((body as { data: unknown }).data) as z.infer<T>;
  },

  async post<T extends z.ZodTypeAny>(
    path: string,
    dataSchema: T,
    payload: unknown,
  ): Promise<z.infer<T>> {
    const body = await request(path, { method: 'POST', body: JSON.stringify(payload) });
    return dataSchema.parse((body as { data: unknown }).data) as z.infer<T>;
  },

  async del<T extends z.ZodTypeAny>(path: string, dataSchema: T): Promise<z.infer<T>> {
    const body = await request(path, { method: 'DELETE' });
    return dataSchema.parse((body as { data: unknown }).data) as z.infer<T>;
  },

  async patch<T extends z.ZodTypeAny>(
    path: string,
    dataSchema: T,
    payload: unknown,
  ): Promise<z.infer<T>> {
    const body = await request(path, { method: 'PATCH', body: JSON.stringify(payload) });
    return dataSchema.parse((body as { data: unknown }).data) as z.infer<T>;
  },
};
