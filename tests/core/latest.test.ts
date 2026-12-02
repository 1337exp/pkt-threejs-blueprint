/**
 * Latest wins: only the newest try says yes; a slow answer that arrives after a faster newer one is dropped.
 * Последний побеждает: «да» говорит только новейшая попытка; медленный ответ, пришедший после более быстрого и нового, отбрасывается.
 */
import { describe, expect, it } from 'vitest';
import { latest } from '../../src/core/latest';

describe('latest', () => {
    it('says yes only to the newest try, and no to all after a cancel', () => {
        const l = latest();
        const one = l.next();
        expect(one()).toBe(true);
        const two = l.next();
        expect(one()).toBe(false);
        expect(two()).toBe(true);
        l.cancel();
        expect(two()).toBe(false);
        expect(l.next()()).toBe(true);
    });

    it('drops a slow answer that comes after a faster newer one', async () => {
        const l = latest();
        const written: string[] = [];
        const load = async (name: string, ms: number): Promise<void> => {
            const ok = l.next();
            await new Promise((r) => setTimeout(r, ms));
            if (ok()) written.push(name);
        };
        await Promise.all([load('slow', 30), load('fast', 5)]);
        expect(written).toEqual(['fast']);
    });
});
