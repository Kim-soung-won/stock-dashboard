import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toast, toastStore } from './toast-store';

/**
 * 공통 알림 스토어 계약:
 *  - 발행하면 목록에 쌓이고(tone 보존), 기본 시간 뒤 자동으로 사라진다.
 *  - dismiss 로 즉시 닫을 수 있다.
 */
describe('toast-store', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // 남은 알림 정리(테스트 격리).
    for (const item of toastStore.getSnapshot()) toastStore.dismiss(item.id);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('발행하면 목록에 tone 과 함께 쌓인다', () => {
    toast.success('매수 체결');
    const list = toastStore.getSnapshot();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ message: '매수 체결', tone: 'success' });
  });

  it('기본 시간이 지나면 자동으로 사라진다', () => {
    toast.info('안내');
    expect(toastStore.getSnapshot()).toHaveLength(1);
    vi.advanceTimersByTime(4000);
    expect(toastStore.getSnapshot()).toHaveLength(0);
  });

  it('dismiss 로 즉시 닫는다', () => {
    const id = toast.error('실패');
    expect(toastStore.getSnapshot()).toHaveLength(1);
    toastStore.dismiss(id);
    expect(toastStore.getSnapshot()).toHaveLength(0);
  });

  it('여러 개를 쌓고 발행 순서를 유지한다', () => {
    toast.success('첫번째');
    toast.success('두번째');
    expect(toastStore.getSnapshot().map((item) => item.message)).toEqual(['첫번째', '두번째']);
  });
});
