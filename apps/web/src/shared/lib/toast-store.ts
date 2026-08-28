import { useSyncExternalStore } from 'react';

/**
 * 공통 알림(toast) 보관소 (도메인 무관 인프라).
 *
 * 어디서든 `toast.success('…')` 로 밀어 넣으면, 앱 셸에 한 번 마운트된 `ToastContainer`(shared/ui)가
 * 화면 우상단에 쌓아 보여준다. 각 알림은 기본 4초 뒤 자동으로 사라지고, ✕ 로 즉시 닫을 수도 있다.
 * 스토어는 mode-store 와 같은 방식(모듈 상태 + 리스너 + `useSyncExternalStore`)이다.
 */

export type ToastTone = 'success' | 'error' | 'info';

export interface Toast {
  id: string;
  message: string;
  tone: ToastTone;
}

const DEFAULT_DURATION_MS = 4000;
/** 빈 스냅샷은 같은 참조여야 useSyncExternalStore 가 무한 렌더에 빠지지 않는다. */
const EMPTY: readonly Toast[] = [];

let toasts: readonly Toast[] = EMPTY;
const listeners = new Set<() => void>();
const timers = new Map<string, ReturnType<typeof setTimeout>>();

const emit = (): void => {
  for (const listener of listeners) listener();
};

const dismiss = (id: string): void => {
  const timer = timers.get(id);
  if (timer) {
    clearTimeout(timer);
    timers.delete(id);
  }
  const next = toasts.filter((item) => item.id !== id);
  if (next.length !== toasts.length) {
    toasts = next;
    emit();
  }
};

const show = (message: string, tone: ToastTone, durationMs = DEFAULT_DURATION_MS): string => {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  toasts = [...toasts, { id, message, tone }];
  emit();
  if (durationMs > 0) timers.set(id, setTimeout(() => dismiss(id), durationMs));
  return id;
};

export const toastStore = {
  getSnapshot: (): readonly Toast[] => toasts,
  subscribe: (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  show,
  dismiss,
};

/** 공통 알림 발행 API — 어디서든 부른다. */
export const toast = {
  success: (message: string): string => show(message, 'success'),
  error: (message: string): string => show(message, 'error'),
  info: (message: string): string => show(message, 'info'),
};

/** 현재 떠 있는 알림 목록에 반응하는 훅(ToastContainer 전용). */
export const useToasts = (): readonly Toast[] =>
  useSyncExternalStore(toastStore.subscribe, toastStore.getSnapshot, () => EMPTY);
