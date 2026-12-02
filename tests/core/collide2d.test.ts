import { describe, expect, it } from 'vitest';
import { Colliders2D, contactWith, polygonArea2, type Contact, type Shape2D } from '../../src/core/collide2d';

const R = 0.3;
const square = (cx: number, cz: number, h: number): Shape2D => ({ kind: 'poly', pts: [cx - h, cz - h, cx + h, cz - h, cx + h, cz + h, cx - h, cz + h] });
describe('contacts', () => {
    const c: Contact = { nx: 0, nz: 0, depth: 0 };
    it('a circle: the normal points out of it and the depth is how far the walker is in', () => {
        expect(contactWith({ kind: 'circle', x: 0, z: 0, r: 1 }, 1.1, 0, R, c)).toBe(true);
        expect(c.nx).toBeCloseTo(1, 9);
        expect(c.depth).toBeCloseTo(0.2, 9);
        expect(contactWith({ kind: 'circle', x: 0, z: 0, r: 1 }, 1.4, 0, R, c)).toBe(false);
    });
    it('a capsule: it is the nearest point of the segment that counts', () => {
        const s: Shape2D = { kind: 'capsule', ax: -2, az: 0, bx: 2, bz: 0, r: 0.5 };
        expect(contactWith(s, 1, 0.6, R, c)).toBe(true);
        expect(c.nz).toBeCloseTo(1, 9);
        expect(c.depth).toBeCloseTo(0.2, 9);
        expect(contactWith(s, 2.7, 0, R, c)).toBe(true); // past the end: the cap
        expect(c.nx).toBeCloseTo(1, 9);
        expect(contactWith(s, 0, 1.0, R, c)).toBe(false);
    });
    it('a polygon: along a side, at a corner (rounded), and from the inside (out through the nearest side)', () => {
        const s = square(0, 0, 1);
        expect(contactWith(s, 0, 1.1, R, c)).toBe(true);
        expect(c.nz).toBeCloseTo(1, 9);
        expect(c.depth).toBeCloseTo(0.2, 9);
        expect(contactWith(s, 1.1, 1.1, R, c)).toBe(true); // the corner is a round one: 0.141 from it, inside R
        expect(c.nx).toBeCloseTo(Math.SQRT1_2, 6);
        expect(c.depth).toBeCloseTo(R - Math.hypot(0.1, 0.1), 9);
        expect(contactWith(s, 1.25, 1.25, R, c)).toBe(false); // diagonal 0.35 > R: outside the rounded corner, though inside the square's inflated box
        expect(contactWith(s, 0.8, 0.1, R, c)).toBe(true); // inside: nearest side is x = 1
        expect(c.nx).toBeCloseTo(1, 9);
        expect(c.depth).toBeCloseTo(R + 0.2, 9);
    });
});

describe('the world', () => {
    it('a polygon given clockwise is turned the right way on add (it still pushes outwards)', () => {
        const w = new Colliders2D();
        w.add({ kind: 'poly', pts: [-1, -1, -1, 1, 1, 1, 1, -1] }); // clockwise
        const p = { x: 0.9, z: 0.1 };
        expect(w.push(p, R)).toBe(1);
        expect(p.x).toBeGreaterThanOrEqual(1 + R - 1e-6);
    });
    it('a query gives each shape once, even one that covers many cells', () => {
        const w = new Colliders2D(2);
        w.add({ kind: 'capsule', ax: -20, az: 0, bx: 20, bz: 0, r: 1 });
        w.add({ kind: 'circle', x: 3, z: 3, r: 1 });
        const out: Shape2D[] = [];
        w.query(-30, -30, 30, 30, out);
        expect(out).toHaveLength(2);
        out.length = 0;
        w.query(100, 100, 110, 110, out);
        expect(out).toHaveLength(0);
    });
    it('clear forgets everything', () => {
        const w = new Colliders2D();
        w.add({ kind: 'circle', x: 0, z: 0, r: 1 });
        w.clear();
        expect(w.size).toBe(0);
        const p = { x: 0.2, z: 0 };
        expect(w.move(p, 0.1, 0, R)).toBe(false);
        expect(p.x).toBeCloseTo(0.3, 9);
    });
});

describe('move', () => {
    const shapes: [string, Shape2D][] = [
        ['a square', square(0, 0, 1)],
        ['a thin wall (2 cm)', { kind: 'poly', pts: [-3, -0.01, 3, -0.01, 3, 0.01, -3, 0.01] }],
        ['a circle', { kind: 'circle', x: 0, z: 0, r: 1.2 }],
        ['a capsule', { kind: 'capsule', ax: -1.5, az: 0, bx: 1.5, bz: 0, r: 0.4 }],
        ['a triangle', { kind: 'poly', pts: [-1.5, -1, 1.5, -1, 0.2, 1.8] }],
    ];

    for (const [name, shape] of shapes) {
        it(`walking into ${name} from any angle at any speed never ends inside it`, () => {
            const w = new Colliders2D();
            w.add(shape);
            const inflatedBy = (x: number, z: number): number => {
                const c: Contact = { nx: 0, nz: 0, depth: 0 };
                return contactWith(shape, x, z, R, c) ? c.depth : 0;
            };
            let touchedAny = false;
            for (const speed of [1, 5, 9, 30, 120, 600]) {
                for (let a = 0; a < 360; a += 7) {
                    const ang = (a * Math.PI) / 180;
                    const p = { x: 6 * Math.cos(ang), z: 6 * Math.sin(ang) };
                    const v = { x: -Math.cos(ang) * speed, z: -Math.sin(ang) * speed };
                    // the walker aims at a point a little off the centre, so the corners are met too
                    const aim = (((a * 37) % 11) - 5) * 0.15;
                    for (let frame = 0; frame < 90; frame++) {
                        const dt = 1 / 60;
                        const tx = -aim * Math.sin(ang) - p.x;
                        const tz = aim * Math.cos(ang) - p.z;
                        const tl = Math.hypot(tx, tz) || 1;
                        v.x = (tx / tl) * speed;
                        v.z = (tz / tl) * speed;
                        if (w.move(p, v.x * dt, v.z * dt, R, v)) touchedAny = true;
                        expect(inflatedBy(p.x, p.z)).toBeLessThan(1e-6);
                    }
                }
            }
            expect(touchedAny).toBe(true);
        });
    }

    it('sliding along a wall: the part of the motion along it is kept, the part into it is lost', () => {
        const w = new Colliders2D();
        w.add({ kind: 'poly', pts: [-10, -1, 10, -1, 10, 0, -10, 0] }); // a wall: z from -1 to 0
        const p = { x: 0, z: 1 };
        const v = { x: 3, z: -3 }; // aslant into the wall
        let touched = false;
        for (let i = 0; i < 60; i++) {
            v.x = 3;
            v.z = -3;
            if (w.move(p, v.x / 60, v.z / 60, R, v)) touched = true;
        }
        expect(touched).toBe(true);
        expect(p.z).toBeGreaterThanOrEqual(R - 1e-6); // stopped at the wall
        expect(p.z).toBeLessThan(R + 1e-3);
        expect(p.x).toBeGreaterThan(2.9); // and it went on along it: 3 m/s for one second
        expect(v.z).toBeGreaterThanOrEqual(0); // the speed into the wall is dropped
        expect(v.x).toBeCloseTo(3, 6);
    });

    it('a corner between two walls: the walker stops in it and does not pass through either', () => {
        const w = new Colliders2D();
        w.add({ kind: 'poly', pts: [-10, -1, 10, -1, 10, 0, -10, 0] });
        w.add({ kind: 'poly', pts: [0, -10, 1, -10, 1, 10, 0, 10] });
        const p = { x: -3, z: 3 };
        for (let i = 0; i < 120; i++) w.move(p, 4 / 60, -4 / 60, R, { x: 0, z: 0 });
        expect(p.x).toBeLessThanOrEqual(-R + 1e-6);
        expect(p.z).toBeGreaterThanOrEqual(R - 1e-6);
    });

    it('squeezed between two shapes closer than its width: it is not pushed through either and ends outside both or stays where it was', () => {
        const w = new Colliders2D();
        w.add({ kind: 'circle', x: -0.5, z: 0, r: 0.4 });
        w.add({ kind: 'circle', x: 0.5, z: 0, r: 0.4 }); // gap 0.2 m < the walker's 0.6 m
        const p = { x: 0, z: 3 };
        for (let i = 0; i < 200; i++) {
            w.move(p, 0, -0.05, R);
            const c: Contact = { nx: 0, nz: 0, depth: 0 };
            expect(w.contact(p.x, p.z, R, c) ? c.depth : 0).toBeLessThan(1e-4);
        }
        expect(p.z).toBeGreaterThan(0); // the gap is shut to it
    });

    it('a step bigger than the shape: no tunnelling', () => {
        const w = new Colliders2D();
        w.add({ kind: 'circle', x: 0, z: 0, r: 0.05 });
        const p = { x: -5, z: 0.01 };
        w.move(p, 10, 0, R);
        const c: Contact = { nx: 0, nz: 0, depth: 0 };
        expect(w.contact(p.x, p.z, R, c)).toBe(false);
        expect(Math.hypot(p.x, p.z)).toBeGreaterThanOrEqual(R + 0.05 - 1e-6);
    });

    it('with no shapes it is a plain step', () => {
        const w = new Colliders2D();
        const p = { x: 1, z: 2 };
        expect(w.move(p, 3, -1, R)).toBe(false);
        expect(p).toEqual({ x: 4, z: 1 });
    });

    it('a ring of shapes: many substeps stay fast (thousands of moves a millisecond or two)', () => {
        const w = new Colliders2D();
        for (let i = 0; i < 400; i++) w.add({ kind: 'circle', x: Math.cos(i) * (3 + (i % 40)), z: Math.sin(i * 1.7) * (3 + (i % 37)), r: 0.6 });
        const p = { x: 0, z: 0 };
        const t0 = performance.now();
        for (let i = 0; i < 5000; i++) w.move(p, Math.cos(i * 0.01) * 0.1, Math.sin(i * 0.013) * 0.1, R);
        expect(performance.now() - t0).toBeLessThan(1000);
    });
});

describe('polygonArea2', () => {
    it('is positive for counter-clockwise', () => {
        expect(polygonArea2([0, 0, 1, 0, 1, 1, 0, 1])).toBeCloseTo(2, 9);
        expect(polygonArea2([0, 0, 0, 1, 1, 1, 1, 0])).toBeCloseTo(-2, 9);
    });
});

describe('bounded movement', () => {
    it('stays on the near side of a thin wall within the limit', () => {
        const world = new Colliders2D();
        world.add({ kind: 'poly', pts: [-0.01, -5, 0.01, -5, 0.01, 5, -0.01, 5] });
        const p = { x: -5, z: 0 };
        expect(world.move(p, 10, 0, 0.3)).toBe(true);
        expect(p.x).toBeCloseTo(-0.31, 5);
    });
    it('rejects excessive movement without changing position or velocity, but permits it in an empty world', () => {
        const world = new Colliders2D();
        world.add({ kind: 'circle', x: 0, z: 0, r: 1 });
        const p = { x: -50, z: 0 }, v = { x: 10, z: 0 };
        expect(() => world.move(p, 100, 0, 0.3, v)).toThrow(RangeError);
        expect(p).toEqual({ x: -50, z: 0 }); expect(v).toEqual({ x: 10, z: 0 });
        world.clear(); expect(world.move(p, 100, 0, 0.3, v)).toBe(false); expect(p.x).toBe(50);
    });
    it('rejects invalid cell, shape, query and movement arguments', () => {
        for (const cell of [0, -1, NaN, Infinity]) expect(() => new Colliders2D(cell)).toThrow(RangeError);
        const w = new Colliders2D();
        expect(() => w.add({ kind: 'circle', x: Infinity, z: 0, r: 1 })).toThrow(RangeError);
        expect(() => w.query(0, 0, Infinity, 1, [])).toThrow(RangeError);
        for (const r of [0, -1, NaN, Infinity]) expect(() => w.move({ x: 0, z: 0 }, 1, 0, r)).toThrow(RangeError);
        expect(() => w.move({ x: 0, z: 0 }, Infinity, 0, 1)).toThrow(RangeError);
    });
});
