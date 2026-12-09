import { describe, expect, it } from 'vitest';
import { fitView, worldPerPixel } from '../../src/core/fit';

const design = { width: 941, height: 1672 };

describe('fitView', () => {
    it('contain on a wide view: the frame height is kept, more is seen at the sides', () => {
        const seen = fitView({ width: 1920, height: 1080 }, design, 'contain');
        expect(seen.height).toBe(1672);
        expect(seen.width).toBeCloseTo((1672 * 1920) / 1080, 9);
    });

    it('contain on a tall view: the frame width is kept, more is seen above and below', () => {
        const seen = fitView({ width: 390, height: 844 }, design, 'contain');
        expect(seen.width).toBe(941);
        expect(seen.height).toBeCloseTo((941 * 844) / 390, 9);
    });

    it('cover is the other side: the view is filled and the frame cut', () => {
        expect(fitView({ width: 1920, height: 1080 }, design, 'cover').width).toBe(941);
        expect(fitView({ width: 390, height: 844 }, design, 'cover').height).toBe(1672);
    });

    it('the answer has the aspect of the view; contain never cuts, cover never shows past the frame', () => {
        for (const view of [{ width: 1920, height: 1080 }, { width: 390, height: 844 }, { width: 941, height: 1672 }, { width: 1000, height: 1000 }]) {
            const c = fitView(view, design, 'contain');
            const k = fitView(view, design, 'cover');
            expect(c.width / c.height).toBeCloseTo(view.width / view.height, 9);
            expect(k.width / k.height).toBeCloseTo(view.width / view.height, 9);
            expect(c.width).toBeGreaterThanOrEqual(design.width - 1e-9);
            expect(c.height).toBeGreaterThanOrEqual(design.height - 1e-9);
            expect(k.width).toBeLessThanOrEqual(design.width + 1e-9);
            expect(k.height).toBeLessThanOrEqual(design.height + 1e-9);
        }
    });

    it('a zero view gives the frame itself, not NaN', () => {
        expect(fitView({ width: 0, height: 500 }, design)).toEqual(design);
    });

    it('worldPerPixel turns a slop in pixels into world units', () => {
        expect(worldPerPixel({ width: 470.5, height: 836 }, design)).toBeCloseTo(2, 9);
        expect(worldPerPixel({ width: 0, height: 10 }, design)).toBe(0);
    });
});
