import { describe, expect, it } from 'vitest';
import { GpuTimer, type TimerGl } from '../../src/three/gpu-timer';

/** A fake WebGL2 context with timer queries that finish when the test says so. */
class FakeGl implements TimerGl {
    QUERY_RESULT_AVAILABLE = 1;
    QUERY_RESULT = 2;
    disjoint = false;
    hasExt = true;
    active: object | null = null;
    deleted = 0;
    readonly done = new Map<object, number>(); // finished: query -> nanoseconds
    readonly issued: object[] = [];
    getExtension(name: string): unknown {
        return this.hasExt && name === 'EXT_disjoint_timer_query_webgl2' ? { TIME_ELAPSED_EXT: 10, GPU_DISJOINT_EXT: 11 } : null;
    }
    getParameter(pname: number): unknown {
        return pname === 11 ? this.disjoint : null;
    }
    createQuery(): unknown {
        const q = {};
        this.issued.push(q);
        return q;
    }
    deleteQuery(): void {
        this.deleted++;
    }
    beginQuery(_target: number, q: unknown): void {
        if (this.active) throw new Error('queries must not nest');
        this.active = q as object;
    }
    endQuery(): void {
        if (!this.active) throw new Error('no query is running');
        this.active = null;
    }
    getQueryParameter(q: unknown, pname: number): unknown {
        return pname === 1 ? this.done.has(q as object) : this.done.get(q as object);
    }
    finish(index: number, ms: number): void {
        this.done.set(this.issued[index]!, ms * 1e6);
    }
}

describe('GpuTimer', () => {
    it('is a harmless no-op without the extension', () => {
        const gl = new FakeGl();
        gl.hasExt = false;
        const t = new GpuTimer(gl);
        expect(t.supported).toBe(false);
        t.begin('a');
        t.end();
        expect(t.measure('b', () => 7)).toBe(7);
        expect(t.poll()).toBe(0);
        expect(gl.issued).toHaveLength(0);
    });

    it('reports each result with its tag, in issue order; a disjoint event reports none', () => {
        const gl = new FakeGl();
        const got: [string, number, number | undefined][] = [];
        const t = new GpuTimer(gl, { onResult: (name, ms, tag) => got.push([name, ms, tag]) });
        t.measure('frame', () => {}, 7);
        t.measure('frame', () => {}, 8);
        t.measure('untagged', () => {});
        gl.finish(1, 2); // a later one finished first: it waits for the earlier
        expect(t.poll()).toBe(0);
        gl.finish(0, 1);
        gl.finish(2, 3);
        expect(t.poll()).toBe(3);
        expect(got).toEqual([['frame', 1, 7], ['frame', 2, 8], ['untagged', 3, undefined]]);
        t.measure('frame', () => {}, 9);
        gl.disjoint = true;
        gl.finish(3, 4);
        expect(t.poll()).toBe(0);
        expect(got).toHaveLength(3);
    });

    it('collects finished sections in milliseconds, by name', () => {
        const gl = new FakeGl();
        const t = new GpuTimer(gl);
        t.measure('snow', () => {});
        t.measure('trail', () => {});
        expect(t.poll()).toBe(0); // nothing has finished yet
        gl.finish(0, 3.5);
        gl.finish(1, 0.25);
        expect(t.poll()).toBe(2);
        expect(t.stats().get('snow')?.last).toBeCloseTo(3.5, 9);
        expect(t.stats().get('trail')?.last).toBeCloseTo(0.25, 9);
        expect(gl.deleted).toBe(2);
    });

    it('a section that is still running when the next begins is ended first (queries never nest)', () => {
        const gl = new FakeGl();
        const t = new GpuTimer(gl);
        t.begin('a');
        t.begin('b'); // would throw in the fake if a were still open
        t.end();
        expect(gl.issued).toHaveLength(2);
    });

    it('measure ends the section even when the function throws', () => {
        const gl = new FakeGl();
        const t = new GpuTimer(gl);
        expect(() => t.measure('x', () => { throw new Error('boom'); })).toThrow('boom');
        expect(gl.active).toBeNull();
    });

    it('does not read a later result before an earlier one that is not ready (order is kept)', () => {
        const gl = new FakeGl();
        const t = new GpuTimer(gl);
        t.measure('a', () => {});
        t.measure('b', () => {});
        gl.finish(1, 2); // only the second finished
        expect(t.poll()).toBe(0);
        gl.finish(0, 1);
        expect(t.poll()).toBe(2);
    });

    it('throws away every query in flight on a disjoint event', () => {
        const gl = new FakeGl();
        const t = new GpuTimer(gl);
        t.measure('a', () => {});
        t.measure('b', () => {});
        gl.finish(0, 5);
        gl.finish(1, 5);
        gl.disjoint = true;
        expect(t.poll()).toBe(0);
        expect(t.stats().size).toBe(0);
        expect(gl.deleted).toBe(2);
        gl.disjoint = false;
        t.measure('c', () => {});
        gl.finish(2, 1);
        expect(t.poll()).toBe(1);
    });

    it('keeps last, an exponential mean, the largest and a count', () => {
        const gl = new FakeGl();
        const t = new GpuTimer(gl, { smoothing: 0.5 });
        for (const ms of [2, 4, 1]) {
            t.measure('x', () => {});
            gl.finish(gl.issued.length - 1, ms);
            t.poll();
        }
        const s = t.stats().get('x')!;
        expect(s.last).toBe(1);
        expect(s.max).toBe(4);
        expect(s.samples).toBe(3);
        expect(s.mean).toBeCloseTo(((2 + (4 - 2) * 0.5) + (1 - 3) * 0.5), 9); // 3 then 2
        t.reset();
        expect(t.stats().size).toBe(0);
    });
});
