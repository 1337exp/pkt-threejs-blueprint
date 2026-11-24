import { describe, expect, it } from 'vitest';
import { createFeel, Feel, FEEL_TIERS } from '../../src/core/feel';
import { TraumaShake } from '../../src/core/shake';
import { Ticker } from '../../src/core/ticker';

const instant = (fn: () => void) => {
    fn();
    return () => {};
};

describe('Feel', () => {
    it('has the three tiers from the spec', () => {
        expect(FEEL_TIERS.small).toEqual({ trauma: [0.1, 0.2], hitStop: 0 });
        expect(FEEL_TIERS.medium).toEqual({ trauma: [0.3, 0.5], hitStop: 0.05 });
        expect(FEEL_TIERS.large).toEqual({ trauma: [0.7, 1], hitStop: 0.12 });
    });

    it('trauma(tier, t) picks a point in the tier range, full strength by default', () => {
        const feel = createFeel();
        expect(feel.trauma('small', 0)).toBeCloseTo(0.1, 12);
        expect(feel.trauma('small', 1)).toBeCloseTo(0.2, 12);
        expect(feel.trauma('medium')).toBeCloseTo(0.4, 12);
        expect(feel.trauma('large', 1)).toBeCloseTo(1, 12);
        expect(feel.trauma('large', 7)).toBeCloseTo(1, 12); // t is clamped
    });

    it('the shake slider scales trauma, clamped to 0..1', () => {
        const feel = new Feel({ shake: 0.5 });
        expect(feel.trauma('large', 1)).toBeCloseTo(0.5, 12);
        feel.shake = 2;
        expect(feel.trauma('large', 1)).toBeCloseTo(1, 12);
        feel.shake = 0;
        expect(feel.trauma('large', 1)).toBe(0);
        feel.shake = Number.NaN;
        expect(feel.trauma('large', 1)).toBe(0);
    });

    it('reduceMotion removes shake and squash, not hit-stop', () => {
        const feel = new Feel({ reduceMotion: true });
        expect(feel.trauma('large', 1)).toBe(0);
        expect(feel.motionScale).toBe(0);
        expect(feel.hitStopDuration('large')).toBe(0.12);
        feel.reduceMotion = false;
        expect(feel.motionScale).toBe(1);
    });

    it('flashAmount scales by the flash setting', () => {
        const feel = new Feel({ flash: 0.25 });
        expect(feel.flashAmount(0.8)).toBeCloseTo(0.2, 12);
        expect(feel.flashAmount()).toBeCloseTo(0.25, 12);
        feel.flash = 0;
        expect(feel.flashAmount(1)).toBe(0);
    });

    it('hit() adds trauma and starts the tier hit-stop; small has no hit-stop', () => {
        const feel = new Feel();
        const shake = new TraumaShake();
        const ticker = new Ticker();
        const small = feel.hit('small', { shake, ticker, hitStop: { schedule: () => () => {} } });
        expect(small.hitStop).toBeNull();
        expect(ticker.speed).toBe(1);
        expect(shake.trauma).toBeCloseTo(0.15, 12);

        const large = feel.hit('large', { shake, ticker, t: 0, hitStop: { scale: 0.1, schedule: () => () => {} } });
        expect(large.hitStop).not.toBeNull();
        expect(ticker.speed).toBe(0.1);
        expect(shake.trauma).toBeCloseTo(0.85, 12);
    });

    it('hit() takes the hit-stop length from the tier', () => {
        const feel = new Feel();
        const ticker = new Ticker();
        const delays: number[] = [];
        feel.hit('medium', {
            ticker,
            hitStop: {
                schedule: (_fn, ms) => {
                    delays.push(ms);
                    return () => {};
                },
            },
        });
        expect(delays).toEqual([50]);
    });

    it('hit() with reduceMotion adds no trauma but still stops', () => {
        const feel = new Feel({ reduceMotion: true });
        const shake = new TraumaShake();
        const ticker = new Ticker();
        const result = feel.hit('large', { shake, ticker, hitStop: { schedule: instant } });
        expect(result.trauma).toBe(0);
        expect(shake.trauma).toBe(0);
        expect(ticker.speed).toBe(1); // restored at once by the instant timer: it did run
    });

    it('hit() with no targets only computes the trauma', () => {
        expect(new Feel().hit('medium').trauma).toBeCloseTo(0.4, 12);
    });
});
