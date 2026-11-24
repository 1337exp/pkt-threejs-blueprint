import { describe, expect, it } from 'vitest';
import { easeOutBack, easeOutCubic } from '../../src/core/ease';
import { squash } from '../../src/core/squash';
import { Ticker } from '../../src/core/ticker';

describe('squash', () => {
    it('sets 1.3 × 0.7 at once, then returns to exactly 1 × 1 after 0.18 s', async () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1 };
        const done = squash(ticker, scale);
        expect(scale).toEqual({ x: 1.3, y: 0.7 });
        ticker.update(0.18);
        await done;
        expect(scale.x).toBe(1);
        expect(scale.y).toBe(1);
        expect(ticker.busy).toBe(false);
    });

    it('follows the back ease-out curve, overshooting past rest', () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1 };
        squash(ticker, scale);
        ticker.update(0.18 * 0.5);
        const k = easeOutBack(0.5);
        expect(k).toBeGreaterThan(1); // the curve overshoots by the middle
        expect(scale.x).toBeCloseTo(1 + 0.3 * (1 - k), 12);
        expect(scale.y).toBeCloseTo(1 - 0.3 * (1 - k), 12);
        expect(scale.x).toBeLessThan(1); // past rest on the other side
        expect(scale.y).toBeGreaterThan(1);
    });

    it('retrigger kills the previous squash: the target ends exactly at rest, never fought over', () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1 };
        squash(ticker, scale);
        ticker.update(0.1);
        squash(ticker, scale); // hit again mid-way
        expect(scale).toEqual({ x: 1.3, y: 0.7 });
        // The older tween's remaining 0.08 s runs out while the newer one is still at its start.
        ticker.update(0.08);
        const k = easeOutBack(0.08 / 0.18);
        expect(scale.x).toBeCloseTo(1 + 0.3 * (1 - k), 12); // the newer path, untouched by the older tween
        ticker.update(0.1);
        expect(scale.x).toBe(1);
        expect(scale.y).toBe(1);
    });

    it('an older, longer squash does not drag the target away after the newer one has settled', () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1 };
        squash(ticker, scale, { duration: 1 });
        squash(ticker, scale); // 0.18 s, ends first
        ticker.update(0.18);
        expect(scale).toEqual({ x: 1, y: 1 });
        ticker.update(0.3); // the older tween is still alive: it must not write
        expect(scale).toEqual({ x: 1, y: 1 });
        ticker.update(1);
        expect(scale).toEqual({ x: 1, y: 1 });
    });

    it('retriggers in a loop still end exactly at rest', () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1 };
        for (let i = 0; i < 20; i++) {
            squash(ticker, scale);
            ticker.update(0.05);
        }
        ticker.update(1);
        expect(scale).toEqual({ x: 1, y: 1 });
        expect(ticker.busy).toBe(false);
    });

    it('two different targets do not kill each other', () => {
        const ticker = new Ticker();
        const a = { x: 1, y: 1 };
        const b = { x: 1, y: 1 };
        squash(ticker, a);
        squash(ticker, b);
        ticker.update(0.05);
        expect(a.x).toBeCloseTo(b.x, 12);
        expect(a.x).not.toBe(1);
    });

    it('is the ticker tween: it slows with the ticker speed and ticker.clear() stops it', () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1 };
        squash(ticker, scale);
        ticker.speed = 0;
        ticker.update(5);
        expect(scale).toEqual({ x: 1.3, y: 0.7 });
        ticker.clear();
        expect(ticker.busy).toBe(false);
    });

    it('takes from, rest, duration and ease', () => {
        const ticker = new Ticker();
        const scale = { x: 2, y: 2 };
        squash(ticker, scale, { from: { x: 2, y: 0.5 }, rest: { x: 3, y: 3 }, duration: 1, ease: easeOutCubic });
        expect(scale).toEqual({ x: 2, y: 0.5 });
        ticker.update(0.5);
        const k = easeOutCubic(0.5);
        expect(scale.x).toBeCloseTo(3 + (2 - 3) * (1 - k), 12);
        ticker.update(0.5);
        expect(scale).toEqual({ x: 3, y: 3 });
    });

    it('strength 0 (reduced motion) snaps to rest and still kills the previous squash', () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1 };
        squash(ticker, scale);
        ticker.update(0.05);
        const settled = squash(ticker, scale, { strength: 0 });
        expect(scale).toEqual({ x: 1, y: 1 });
        ticker.update(0.2);
        expect(scale).toEqual({ x: 1, y: 1 });
        return settled;
    });

    it('strength 0.5 plays half of the pop', () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1 };
        squash(ticker, scale, { strength: 0.5 });
        expect(scale.x).toBeCloseTo(1.15, 12);
        expect(scale.y).toBeCloseTo(0.85, 12);
        ticker.update(1);
        expect(scale).toEqual({ x: 1, y: 1 });
    });

    it('works on a three.js-like scale object (a Vector3 keeps its z)', () => {
        const ticker = new Ticker();
        const scale = { x: 1, y: 1, z: 1 };
        squash(ticker, scale);
        ticker.update(1);
        expect(scale).toEqual({ x: 1, y: 1, z: 1 });
    });
});
