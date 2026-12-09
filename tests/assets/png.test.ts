import { describe, expect, it } from 'vitest';
import { decodePng, encodePng, unfilter } from '../../src/assets/png.js';

const sheet = (width: number, height: number) => ({ width, height, rgba: Uint8Array.from({ length: width * height * 4 }, (_, i) => (i * 7) % 256) });

describe('png', () => {
    it('comes back byte for byte, half-transparent pixels too', async () => {
        const picture = sheet(13, 7);
        const back = await decodePng(await encodePng(picture));
        expect([back.width, back.height]).toEqual([13, 7]);
        expect([...back.rgba]).toEqual([...picture.rgba]);
    });

    it('undoes every filter of a row', () => {
        // two pixels a row, three rows: none, sub, up, then average and Paeth on a fourth and fifth
        const rows = [
            [0, 10, 20, 30, 40, 50, 60, 70, 80],
            [1, 1, 1, 1, 1, 1, 1, 1, 1],
            [2, 5, 5, 5, 5, 5, 5, 5, 5],
            [3, 1, 1, 1, 1, 2, 2, 2, 2],
            [4, 1, 1, 1, 1, 1, 1, 1, 1],
        ];
        const out = unfilter(Uint8Array.from(rows.flat()), 8, 5);
        expect([...out.subarray(0, 8)]).toEqual([10, 20, 30, 40, 50, 60, 70, 80]);
        expect([...out.subarray(8, 16)]).toEqual([1, 1, 1, 1, 2, 2, 2, 2]);
        expect([...out.subarray(16, 24)]).toEqual([6, 6, 6, 6, 7, 7, 7, 7]);
        // average: (left + up) / 2 rounded down
        expect([...out.subarray(24, 32)]).toEqual([4, 4, 4, 4, 7, 7, 7, 7]);
        // Paeth: the nearest of left, up and corner to left + up - corner
        expect([...out.subarray(32, 40)]).toEqual([5, 5, 5, 5, 8, 8, 8, 8]);
        expect(() => unfilter(Uint8Array.from([9, 0, 0, 0, 0]), 4, 1)).toThrow(/unknown filter 9/);
    });

    it('says what is wrong with a file it cannot read', async () => {
        const good = await encodePng(sheet(2, 2));
        await expect(decodePng(Uint8Array.from([1, 2, 3]))).rejects.toThrow(/not a PNG/);
        const damaged = good.slice();
        damaged[20]! ^= 1;
        await expect(decodePng(damaged)).rejects.toThrow(/checksum/);
        await expect(decodePng(good.subarray(0, 40))).rejects.toThrow(/cut short|no header/);
    });
});
