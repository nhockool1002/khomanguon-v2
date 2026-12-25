import { ONLINE_WINDOW_MS, PresenceTracker } from './presence-tracker';

describe('PresenceTracker', () => {
  it('đếm mỗi thành viên/khách 1 lần', () => {
    const tracker = new PresenceTracker();
    tracker.touch('a', 'u1', 0);
    tracker.touch('b', 'u1', 1);
    tracker.touch('c', undefined, 1);
    tracker.touch('c', undefined, 2);
    expect(tracker.snapshot(3)).toEqual({ memberIds: ['u1'], guests: 1 });
  });

  it('khách đăng nhập không bị đếm 2 lần', () => {
    const tracker = new PresenceTracker();
    tracker.touch('a', undefined, 0);
    tracker.touch('a', 'u1', 1);
    expect(tracker.snapshot(2)).toEqual({ memberIds: ['u1'], guests: 0 });
  });

  it('bỏ người đã quá hạn', () => {
    const tracker = new PresenceTracker();
    tracker.touch('a', 'u1', 0);
    tracker.touch('b', undefined, 0);
    expect(tracker.snapshot(ONLINE_WINDOW_MS + 1)).toEqual({
      memberIds: [],
      guests: 0,
    });
  });
});
