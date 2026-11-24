import { describe, expect, it } from 'vitest';
import { TraumaShake } from '../../src/core/shake';

describe('TraumaShake', () => {
    it('add stacks and clamps to 1, and ignores negatives and NaN', () => {
        const s = new TraumaShake();
        s.add(0.4);
        s.add(0.4);
        expect(s.trauma).toBeCloseTo(0.8, 12);
        s.add(0.9);
        expect(s.trauma).toBe(1);
        s.add(-5);
        s.add(Number.NaN);
        expect(s.trauma).toBe(1);
    });

    it('decays linearly at 1.2 per real second by default and stops at 0', () => {
        const s = new TraumaShake();
        s.add(1);
        s.update(0.5);
        expect(s.trauma).toBeCloseTo(0.4, 12);
        s.update(0.5);
        expect(s.trauma).toBe(0);
        s.update(1);
        expect(s.trauma).toBe(0);
    });

    it('reaches 0 within 1 / decay seconds from a full hit, at any frame rate', () => {
        for (const fps of [30, 60, 144]) {
            const s = new TraumaShake();
            s.add(1);
            const frames = Math.ceil((1 / 1.2) * fps);
            for (let i = 0; i < frames; i++) s.update(1 / fps);
            expect(s.trauma).toBeCloseTo(0, 9); // float rounding may leave 1e-15 on the last frame
        }
    });

    it('ignores a zero, negative or NaN delta', () => {
        const s = new TraumaShake();
        s.add(0.5);
        s.update(0);
        s.update(-1);
        s.update(Number.NaN);
        expect(s.trauma).toBe(0.5);
    });

    it('offset is exactly zero at zero trauma and reuses `out`', () => {
        const s = new TraumaShake();
        const out = { x: 9, y: 9, roll: 9 };
        expect(s.offset(1.234, out)).toBe(out);
        expect(out).toEqual({ x: 0, y: 0, roll: 0 });
    });

    it('scales with trauma squared: half the trauma is a quarter of the shake', () => {
        const a = new TraumaShake();
        const b = new TraumaShake();
        a.trauma = 1;
        b.trauma = 0.5;
        for (const t of [0.01, 0.37, 1.9, 7.3]) {
            const full = a.offset(t);
            const half = b.offset(t);
            expect(half.x).toBeCloseTo(full.x * 0.25, 12);
            expect(half.y).toBeCloseTo(full.y * 0.25, 12);
            expect(half.roll).toBeCloseTo(full.roll * 0.25, 12);
        }
    });

    it('stays inside max offset and max roll (12 × 8, 0.1 rad) at full trauma', () => {
        const s = new TraumaShake();
        s.trauma = 1;
        let peakX = 0;
        let peakY = 0;
        let peakR = 0;
        for (let i = 0; i < 5000; i++) {
            const o = s.offset(i / 100);
            peakX = Math.max(peakX, Math.abs(o.x));
            peakY = Math.max(peakY, Math.abs(o.y));
            peakR = Math.max(peakR, Math.abs(o.roll));
        }
        expect(peakX).toBeLessThanOrEqual(12);
        expect(peakY).toBeLessThanOrEqual(8);
        expect(peakR).toBeLessThanOrEqual(0.1);
        // and it really uses the range: not stuck near zero
        expect(peakX).toBeGreaterThan(11);
        expect(peakY).toBeGreaterThan(7);
        expect(peakR).toBeGreaterThan(0.09);
    });

    it('is smooth: no frame-to-frame jump above the sine derivative bound (not a random buzz)', () => {
        const s = new TraumaShake();
        s.trauma = 1;
        const dt = 1 / 60;
        let prev = s.offset(0);
        for (let i = 1; i < 600; i++) {
            const o = s.offset(i * dt);
            // |d/dt (A sin(30 r t))| <= A * 30 * r
            expect(Math.abs(o.x - prev.x)).toBeLessThanOrEqual(12 * 30 * 1.7 * dt + 1e-9);
            expect(Math.abs(o.y - prev.y)).toBeLessThanOrEqual(8 * 30 * 2.3 * dt + 1e-9);
            expect(Math.abs(o.roll - prev.roll)).toBeLessThanOrEqual(0.1 * 30 * 1.1 * dt + 1e-9);
            prev = { ...o };
        }
    });

    it('uses the documented rates: x, y and roll are the three different sines', () => {
        const s = new TraumaShake();
        s.trauma = 1;
        const t = 0.123;
        const o = s.offset(t);
        expect(o.x).toBeCloseTo(12 * Math.sin(t * 30 * 1.7), 12);
        expect(o.y).toBeCloseTo(8 * Math.sin(t * 30 * 2.3), 12);
        expect(o.roll).toBeCloseTo(0.1 * Math.sin(t * 30 * 1.1), 12);
    });

    it('takes every default from options', () => {
        const s = new TraumaShake({ decay: 2, maxOffset: { x: 1, y: 2 }, maxRoll: 0.5, rates: { x: 1, y: 1, roll: 1 }, frequency: 1 });
        s.add(1);
        s.update(0.25);
        expect(s.trauma).toBeCloseTo(0.5, 12);
        const o = s.offset(Math.PI / 2);
        expect(o.x).toBeCloseTo(0.25, 12);
        expect(o.y).toBeCloseTo(0.5, 12);
        expect(o.roll).toBeCloseTo(0.125, 12);
    });
});
