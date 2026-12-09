import { describe, expect, it } from 'vitest';
import { alphaMask, maskBounds, maskHit } from '../../src/core/alpha-mask';

/** A picture with rows from the top: '#' solid, '.' empty. / Картинка строками сверху: '#' плотно, '.' пусто. */
function picture(rows: string[]): { rgba: Uint8Array; width: number; height: number } {
    const width = rows[0]!.length;
    const height = rows.length;
    const rgba = new Uint8Array(width * height * 4);
    rows.forEach((row, y) => [...row].forEach((ch, x) => (rgba[(y * width + x) * 4 + 3] = ch === '#' ? 255 : ch === '+' ? 100 : 0)));
    return { rgba, width, height };
}

describe('alphaMask', () => {
    // solid only in the top-left corner / плотно только в левом верхнем углу
    const p = picture(['##..', '##..', '....', '....']);

    it('rows go from the bottom, as the v of a texture', () => {
        const m = alphaMask(p.rgba, p.width, p.height);
        expect([m.width, m.height]).toEqual([4, 4]);
        expect(maskHit(m, 0.1, 0.9)).toBe(true); // top left
        expect(maskHit(m, 0.1, 0.1)).toBe(false); // bottom left
        expect(maskHit(m, 0.9, 0.9)).toBe(false); // top right
    });

    it('bottomUp reads rows that already go from the bottom (a flipped bitmap)', () => {
        const m = alphaMask(p.rgba, p.width, p.height, { bottomUp: true });
        expect(maskHit(m, 0.1, 0.1)).toBe(true);
        expect(maskHit(m, 0.1, 0.9)).toBe(false);
    });

    it('a cell is solid if any pixel of its block is (a coarse mask keeps thin parts)', () => {
        const thin = picture(['#...', '....', '....', '....']);
        const m = alphaMask(thin.rgba, 4, 4, { maxSide: 2 });
        expect([m.width, m.height]).toEqual([2, 2]);
        expect([...m.cells]).toEqual([0, 0, 1, 0]);
    });

    it('the threshold decides half-transparent pixels', () => {
        const half = picture(['+']);
        expect(maskHit(alphaMask(half.rgba, 1, 1), 0.5, 0.5)).toBe(false);
        expect(maskHit(alphaMask(half.rgba, 1, 1, { threshold: 50 }), 0.5, 0.5)).toBe(true);
    });

    it('outside 0..1 is never solid, the edge 1 is the last cell', () => {
        const full = picture(['##', '##']);
        const m = alphaMask(full.rgba, 2, 2);
        expect(maskHit(m, 1, 1)).toBe(true);
        expect(maskHit(m, -0.01, 0.5)).toBe(false);
        expect(maskHit(m, 0.5, 1.01)).toBe(false);
        expect(maskHit(m, Number.NaN, 0.5)).toBe(false);
    });

    it('refuses too few bytes', () => {
        expect(() => alphaMask(new Uint8Array(3), 1, 1)).toThrow(RangeError);
    });
});

describe('maskBounds', () => {
    it('the box of the solid cells, v from the bottom; null when nothing is solid', () => {
        // solid: columns 1..2 of the top two rows (rows 2..3 from the bottom) / плотно: столбцы 1..2 двух верхних рядов
        const p = picture(['.##.', '.#..', '....', '....']);
        expect(maskBounds(alphaMask(p.rgba, 4, 4))).toEqual({ u0: 0.25, v0: 0.5, u1: 0.75, v1: 1 });
        const empty = picture(['..', '..']);
        expect(maskBounds(alphaMask(empty.rgba, 2, 2))).toBeNull();
        const corner = picture(['..', '.#']);
        expect(maskBounds(alphaMask(corner.rgba, 2, 2))).toEqual({ u0: 0.5, v0: 0, u1: 1, v1: 0.5 });
    });
});
