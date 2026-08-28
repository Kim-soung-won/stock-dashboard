import { toastStore, useToasts } from '@/shared/lib';

/**
 * 공통 알림 표시대 — 화면 **우상단**에 알림을 쌓는다. 앱 셸에 **한 번만** 마운트한다.
 * 발행은 어디서든 `toast.success/error/info`(shared/lib) 로 한다. 여기서는 그리기만 담당.
 */
export const ToastContainer = () => {
  const toasts = useToasts();
  if (toasts.length === 0) return null;

  return (
    <div className="toast-container" role="region" aria-label="알림" aria-live="polite">
      {toasts.map((item) => (
        <div key={item.id} className={'toast toast--' + item.tone} role="status">
          <span className="toast__msg">{item.message}</span>
          <button
            type="button"
            className="toast__close"
            aria-label="닫기"
            onClick={() => toastStore.dismiss(item.id)}
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
};
