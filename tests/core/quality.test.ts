import { describe, expect, it } from 'vitest';
import { AdaptiveScale, Quality } from '../../src/core/quality';

describe('Quality', () => {
    const levels = { low: { cell: 0.2, march: 0 }, medium: { cell: 0.14, march: 5 }, high: { cell: 0.1, march: 9 } };
    const order = ['low', 'medium', 'high'] as const;

    it('hands out the settings of the current level', () => {
        const q = new Quality(levels, order, 'medium');
        expect(q.level).toBe('medium');
        expect(q.settings.march).toBe(5);
    });

    it('set changes the level, tells subscribers once, and says whether it changed', () => {
        const q = new Quality(levels, order, 'low');
        const seen: string[] = [];
        const off = q.subscribe((level) => seen.push(level));
        expect(q.set('high')).toBe(true);
        expect(q.set('high')).toBe(false);
        expect(seen).toEqual(['high']);
        off();
        q.set('low');
        expect(seen).toEqual(['high']);
    });

    it('step moves one level and stops at the ends', () => {
        const q = new Quality(levels, order, 'medium');
        expect(q.step(-1)).toBe(true);
        expect(q.level).toBe('low');
        expect(q.step(-1)).toBe(false);
        q.step(1);
        q.step(1);
        expect(q.step(1)).toBe(false);
        expect(q.level).toBe('high');
    });

    it('rejects a level it does not know', () => {
        expect(() => new Quality(levels, order, 'ultra' as never)).toThrow(RangeError);
        expect(() => new Quality(levels, order, 'low').set('ultra' as never)).toThrow(RangeError);
    });
});

/** Runs the scale against a model: the frame costs `cost` ms at scale 1 and falls with the square of the scale, the screen waits for 60 Hz. */
function run(scale: AdaptiveScale, cost: number, seconds: number, vsync = 1000 / 60): number {
    let changes = 0;
    for (let t = 0; t < seconds; t += vsync / 1000) {
        const ms = Math.max(vsync, cost * scale.scale * scale.scale);
        if (scale.update(ms, ms / 1000)) changes++;
    }
    return changes;
}

describe('AdaptiveScale', () => {
    it('stays at full resolution when the frame is on target', () => {
        const s = new AdaptiveScale({ targetMs: 16.7 });
        expect(run(s, 10, 30)).toBe(0);
        expect(s.scale).toBe(1);
    });

    it('goes down when the frame is too slow, to a scale that fits, and stops there', () => {
        const s = new AdaptiveScale({ targetMs: 16.7 });
        run(s, 40, 20);
        // 40 ms × scale² must come to about 16.7 ms: scale about 0.65
        expect(s.scale).toBeLessThan(0.8);
        expect(40 * s.scale * s.scale).toBeLessThan(16.7 * 1.1);
        const before = s.scale;
        run(s, 40, 10);
        expect(Math.abs(s.scale - before)).toBeLessThanOrEqual(0.1 + 1e-9);
    });

    it('never goes below the minimum', () => {
        const s = new AdaptiveScale({ targetMs: 16.7, min: 0.6 });
        run(s, 400, 30);
        expect(s.scale).toBeCloseTo(0.6, 9);
    });

    it('comes back up when the load goes away, one step at a time, after holding on target', () => {
        const s = new AdaptiveScale({ targetMs: 16.7, holdUp: 2 });
        run(s, 40, 15);
        const low = s.scale;
        expect(low).toBeLessThan(0.8);
        run(s, 8, 30);
        expect(s.scale).toBe(1);
    });

    it('does not swing: a load that a bigger scale cannot carry makes it settle, with the next tries ever further apart', () => {
        const s = new AdaptiveScale({ targetMs: 16.7, holdUp: 1 });
        const changesFirst = run(s, 30, 30);
        const changesLater = run(s, 30, 60);
        // it can try upwards now and then, but the tries thin out; the second half-minute has no more moves than the first
        expect(changesLater).toBeLessThanOrEqual(changesFirst);
        expect(s.scale).toBeLessThan(0.85);
        // and in the long run it spends most of the time at the scale that fits
        let atFit = 0;
        let total = 0;
        for (let t = 0; t < 60; t += 1 / 60) {
            const ms = Math.max(1000 / 60, 30 * s.scale * s.scale);
            s.update(ms, ms / 1000);
            total++;
            if (30 * s.scale * s.scale <= 16.7 * 1.1) atFit++;
        }
        expect(atFit / total).toBeGreaterThan(0.7);
    });

    it('a single slow frame (a hiccup) does not move the scale', () => {
        const s = new AdaptiveScale({ targetMs: 16.7 });
        for (let i = 0; i < 60; i++) s.update(16.7, 0.0167);
        s.update(200, 0.2);
        for (let i = 0; i < 20; i++) s.update(16.7, 0.0167);
        expect(s.scale).toBe(1);
    });

    it('reset keeps the scale and starts counting again', () => {
        const s = new AdaptiveScale({ targetMs: 16.7 });
        run(s, 40, 10);
        const scale = s.scale;
        s.reset();
        expect(s.scale).toBe(scale);
    });

    it('starts where it is told, inside the limits', () => {
        expect(new AdaptiveScale({ targetMs: 16.7, initial: 0.7 }).scale).toBe(0.7);
        expect(new AdaptiveScale({ targetMs: 16.7, initial: 5 }).scale).toBe(1);
        expect(new AdaptiveScale({ targetMs: 16.7, min: 0.5, initial: 0.1 }).scale).toBe(0.5);
    });
});
