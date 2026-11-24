import { afterEach, describe, expect, it, vi } from 'vitest';
import { hitStop } from '../../src/core/hitstop';
import { Ticker } from '../../src/core/ticker';

/** A hand-driven real-time clock: timers fire only when `advance` passes their time. */
function fakeClock() {
    let now = 0;
    const timers = new Map<number, { at: number; fn: () => void }>();
    let next = 0;
    return {
        schedule: (fn: () => void, ms: number) => {
            const id = ++next;
            timers.set(id, { at: now + ms, fn });
            return () => timers.delete(id);
        },
        advance(ms: number) {
            now += ms;
            for (const [id, t] of [...timers]) {
                if (t.at <= now && timers.has(id)) {
                    timers.delete(id);
                    t.fn();
                }
            }
        },
        get pending() {
            return timers.size;
        },
    };
}

describe('hitStop', () => {
    afterEach(() => vi.useRealTimers());

    it('slows the ticker, then restores the previous speed after the real duration', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        ticker.speed = 1;
        hitStop(ticker, { scale: 0.05, duration: 0.08, schedule: clock.schedule });
        expect(ticker.speed).toBe(0.05);
        clock.advance(79);
        expect(ticker.speed).toBe(0.05);
        clock.advance(1);
        expect(ticker.speed).toBe(1);
    });

    it('restores the speed the ticker had, not 1', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        ticker.speed = 0.5;
        hitStop(ticker, { schedule: clock.schedule });
        clock.advance(80);
        expect(ticker.speed).toBe(0.5);
    });

    it('defaults to scale 0.05 for 0.08 s', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        hitStop(ticker, { schedule: clock.schedule });
        expect(ticker.speed).toBe(0.05);
        clock.advance(79);
        expect(ticker.speed).toBe(0.05);
        clock.advance(1);
        expect(ticker.speed).toBe(1);
    });

    it('counts REAL time: the game barely moves while the stop lasts, yet it still ends', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        hitStop(ticker, { scale: 0, duration: 0.1, schedule: clock.schedule });
        ticker.update(5); // a frozen ticker eats any real delta
        expect(ticker.time).toBe(0);
        clock.advance(100);
        expect(ticker.speed).toBe(1);
        ticker.update(0.5);
        expect(ticker.time).toBeCloseTo(0.5, 12);
    });

    it('overlapping hits: the first timer does not unfreeze the second stop', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        hitStop(ticker, { duration: 0.08, schedule: clock.schedule });
        clock.advance(30);
        hitStop(ticker, { duration: 0.08, schedule: clock.schedule });
        clock.advance(50); // the first would have ended here (80 ms)
        expect(ticker.speed).toBe(0.05);
        clock.advance(29);
        expect(ticker.speed).toBe(0.05);
        clock.advance(1); // 30 + 80 = 110
        expect(ticker.speed).toBe(1);
    });

    it('overlapping hits never lock the speed at the scale (the base is the speed before the FIRST hit)', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        for (let i = 0; i < 5; i++) {
            hitStop(ticker, { duration: 0.08, schedule: clock.schedule });
            clock.advance(10);
        }
        clock.advance(200);
        expect(ticker.speed).toBe(1);
        expect(clock.pending).toBe(0);
    });

    it('a stale timer that fires anyway (a schedule whose cancel does nothing) does not restore early', () => {
        const fns: (() => void)[] = [];
        const schedule = (fn: () => void) => {
            fns.push(fn);
            return () => {}; // a cancel that cancels nothing
        };
        const ticker = new Ticker();
        hitStop(ticker, { schedule });
        hitStop(ticker, { schedule });
        fns[0]!(); // the first timer fires late, after the second hit took over
        expect(ticker.speed).toBe(0.05);
        fns[1]!();
        expect(ticker.speed).toBe(1);
        fns[1]!(); // and a repeat is harmless
        expect(ticker.speed).toBe(1);
    });

    it('the newest hit sets the scale', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        hitStop(ticker, { scale: 0.5, duration: 0.1, schedule: clock.schedule });
        hitStop(ticker, { scale: 0, duration: 0.1, schedule: clock.schedule });
        expect(ticker.speed).toBe(0);
    });

    it('a stop after a finished one starts from the restored speed again', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        hitStop(ticker, { schedule: clock.schedule });
        clock.advance(80);
        ticker.speed = 2;
        hitStop(ticker, { schedule: clock.schedule });
        clock.advance(80);
        expect(ticker.speed).toBe(2);
    });

    it('two tickers are independent', () => {
        const clock = fakeClock();
        const a = new Ticker();
        const b = new Ticker();
        hitStop(a, { duration: 0.05, schedule: clock.schedule });
        hitStop(b, { duration: 0.1, schedule: clock.schedule });
        clock.advance(50);
        expect(a.speed).toBe(1);
        expect(b.speed).toBe(0.05);
        clock.advance(50);
        expect(b.speed).toBe(1);
    });

    it('cancel() restores at once and clears the timer; calling it twice is safe', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        const stop = hitStop(ticker, { schedule: clock.schedule });
        stop.cancel();
        expect(ticker.speed).toBe(1);
        expect(clock.pending).toBe(0);
        stop.cancel();
        expect(ticker.speed).toBe(1);
    });

    it('cancel() of a superseded hit does nothing: the newer hit owns the speed', () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        const first = hitStop(ticker, { schedule: clock.schedule });
        hitStop(ticker, { schedule: clock.schedule });
        first.cancel();
        expect(ticker.speed).toBe(0.05);
    });

    it('done resolves on restore, on cancel and when superseded; it never stays pending', async () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        const seen: string[] = [];
        const a = hitStop(ticker, { schedule: clock.schedule });
        a.done.then(() => seen.push('a'));
        const b = hitStop(ticker, { schedule: clock.schedule });
        b.done.then(() => seen.push('b'));
        await Promise.resolve();
        expect(seen).toEqual(['a']); // superseded
        clock.advance(80);
        await Promise.resolve();
        expect(seen).toEqual(['a', 'b']);
        const c = hitStop(ticker, { schedule: clock.schedule });
        c.cancel();
        await c.done;
    });

    it('a zero or negative duration changes nothing and returns a finished handle', async () => {
        const clock = fakeClock();
        const ticker = new Ticker();
        const stop = hitStop(ticker, { duration: 0, schedule: clock.schedule });
        expect(ticker.speed).toBe(1);
        expect(clock.pending).toBe(0);
        await stop.done;
        stop.cancel();
        hitStop(ticker, { duration: -1, schedule: clock.schedule });
        expect(ticker.speed).toBe(1);
    });

    it('works with the default timer (setTimeout) too', () => {
        vi.useFakeTimers();
        const ticker = new Ticker();
        hitStop(ticker, { duration: 0.08 });
        expect(ticker.speed).toBe(0.05);
        vi.advanceTimersByTime(79);
        expect(ticker.speed).toBe(0.05);
        vi.advanceTimersByTime(1);
        expect(ticker.speed).toBe(1);
    });
});
