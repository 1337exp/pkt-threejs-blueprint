/**
 * COLLISION IN THE PLAN VIEW: a walker that is a circle (a capsule seen from above) against flat shapes on the ground: circles, capsules and
 * convex polygons, kept in a spatial hash by cell. `move` pushes the walker out of what it runs into and lets it slide along the edge, over
 * several contacts at once (a corner, two stones close together), and it walks in substeps shorter than half the walker's radius, so no speed
 * goes through a thin shape. No three.js here: only numbers (x to the right, z the other way on the ground).
 * СТОЛКНОВЕНИЯ В ПЛАНЕ: идущий это круг (капсула, увиденная сверху) против плоских фигур на земле: кругов, капсул и выпуклых многоугольников,
 * хранимых в пространственном хеше по клеткам. `move` выталкивает идущего из того, во что он упёрся, и даёт ему скользить вдоль края, по
 * нескольким касаниям сразу (угол, два близких камня); идёт он подшагами короче половины радиуса, так что никакая скорость не проходит
 * сквозь тонкую фигуру. Three.js здесь нет: только числа (x вправо, z в другую сторону по земле).
 */

/** A flat shape: `pts` of a polygon are x, z pairs, convex (the order is fixed on `add`). / Плоская фигура: `pts` многоугольника пары x, z, выпуклый (порядок исправляется в `add`). */
export type Shape2D =
    | { kind: 'circle'; x: number; z: number; r: number }
    | { kind: 'capsule'; ax: number; az: number; bx: number; bz: number; r: number }
    | { kind: 'poly'; pts: readonly number[] };

/** Where a circle touches a shape: the unit normal out of the shape and how deep it is in (metres). / Где круг касается фигуры: единичная нормаль из фигуры и глубина (метры). */
export interface Contact {
    nx: number;
    nz: number;
    depth: number;
}

const EPS = 1e-9;

/** The twice-signed area of a polygon given as x, z pairs (positive when counter-clockwise in x, z). / Удвоенная площадь со знаком (положительная при обходе против часовой в x, z). */
export function polygonArea2(pts: readonly number[]): number {
    let a = 0;
    const n = pts.length / 2;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        a += pts[2 * i]! * pts[2 * j + 1]! - pts[2 * j]! * pts[2 * i + 1]!;
    }
    return a;
}

/** Fill `out` with how the circle (px, pz, radius) overlaps `s`; false if it does not. / Заполнить `out`: как круг (px, pz, radius) пересекает `s`; false, если не пересекает. */
export function contactWith(s: Shape2D, px: number, pz: number, radius: number, out: Contact): boolean {
    if (s.kind === 'circle') return contactCircle(s.x, s.z, s.r + radius, px, pz, out);
    if (s.kind === 'capsule') {
        const ex = s.bx - s.ax;
        const ez = s.bz - s.az;
        const l2 = ex * ex + ez * ez;
        const t = l2 > EPS ? Math.min(Math.max(((px - s.ax) * ex + (pz - s.az) * ez) / l2, 0), 1) : 0;
        return contactCircle(s.ax + ex * t, s.az + ez * t, s.r + radius, px, pz, out);
    }
    const pts = s.pts;
    const n = pts.length / 2;
    let inside = true;
    let bestSd = -Infinity;
    let bnx = 0;
    let bnz = 0;
    let minD2 = Infinity;
    let cx = 0;
    let cz = 0;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const ax = pts[2 * i]!;
        const az = pts[2 * i + 1]!;
        const ex = pts[2 * j]! - ax;
        const ez = pts[2 * j + 1]! - az;
        const len = Math.hypot(ex, ez) || 1;
        const nx = ez / len;
        const nz = -ex / len;
        const sd = (px - ax) * nx + (pz - az) * nz;
        if (sd > 0) inside = false;
        if (sd > bestSd) {
            bestSd = sd;
            bnx = nx;
            bnz = nz;
        }
        const t = Math.min(Math.max(((px - ax) * ex + (pz - az) * ez) / (len * len), 0), 1);
        const qx = ax + ex * t;
        const qz = az + ez * t;
        const d2 = (px - qx) * (px - qx) + (pz - qz) * (pz - qz);
        if (d2 < minD2) {
            minD2 = d2;
            cx = qx;
            cz = qz;
        }
    }
    if (inside) {
        out.nx = bnx;
        out.nz = bnz;
        out.depth = radius - bestSd;
        return true;
    }
    if (minD2 >= radius * radius - EPS) return false;
    const d = Math.sqrt(minD2);
    out.nx = d > EPS ? (px - cx) / d : bnx;
    out.nz = d > EPS ? (pz - cz) / d : bnz;
    out.depth = radius - d;
    return true;
}

function contactCircle(cx: number, cz: number, need: number, px: number, pz: number, out: Contact): boolean {
    const dx = px - cx;
    const dz = pz - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= need * need - EPS) return false;
    const d = Math.sqrt(d2);
    out.nx = d > 1e-7 ? dx / d : 1;
    out.nz = d > 1e-7 ? dz / d : 0;
    out.depth = need - d;
    return true;
}

/** The box of a shape: x0, z0, x1, z1. / Рамка фигуры: x0, z0, x1, z1. */
function boxOf(s: Shape2D): [number, number, number, number] {
    if (s.kind === 'circle') return [s.x - s.r, s.z - s.r, s.x + s.r, s.z + s.r];
    if (s.kind === 'capsule') return [Math.min(s.ax, s.bx) - s.r, Math.min(s.az, s.bz) - s.r, Math.max(s.ax, s.bx) + s.r, Math.max(s.az, s.bz) + s.r];
    let x0 = Infinity;
    let z0 = Infinity;
    let x1 = -Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < s.pts.length; i += 2) {
        x0 = Math.min(x0, s.pts[i]!);
        x1 = Math.max(x1, s.pts[i]!);
        z0 = Math.min(z0, s.pts[i + 1]!);
        z1 = Math.max(z1, s.pts[i + 1]!);
    }
    return [x0, z0, x1, z1];
}

/**
 * The world of shapes: a spatial hash (a map from a cell to the shapes whose box touches it). `move` is the walker's step; `contact`, `push` and
 * `query` are the pieces it is made of.
 * Мир фигур: пространственный хеш (карта от клетки к фигурам, чья рамка её касается). `move` шаг идущего; `contact`, `push` и `query` его части.
 */
export class Colliders2D {
    private readonly shapes: Shape2D[] = [];
    private readonly boxes: [number, number, number, number][] = [];
    private readonly cells = new Map<number, number[]>();
    private seen: Uint32Array = new Uint32Array(64);
    private stamp = 0;
    private readonly hit: Contact = { nx: 0, nz: 0, depth: 0 };

    /** `cell` is the side of a hash cell in metres: about the size of a typical shape. / `cell` сторона клетки хеша в метрах: примерно с обычную фигуру. */
    constructor(readonly cell = 4) {}

    get size(): number {
        return this.shapes.length;
    }

    clear(): void {
        this.shapes.length = 0;
        this.boxes.length = 0;
        this.cells.clear();
    }

    add(shape: Shape2D): void {
        let s = shape;
        if (s.kind === 'poly') {
            if (s.pts.length < 6) return;
            if (polygonArea2(s.pts) < 0) {
                const rev: number[] = [];
                for (let i = s.pts.length / 2 - 1; i >= 0; i--) rev.push(s.pts[2 * i]!, s.pts[2 * i + 1]!);
                s = { kind: 'poly', pts: rev };
            }
        }
        const id = this.shapes.length;
        const box = boxOf(s);
        this.shapes.push(s);
        this.boxes.push(box);
        const c = this.cell;
        for (let j = Math.floor(box[1] / c); j <= Math.floor(box[3] / c); j++) {
            for (let i = Math.floor(box[0] / c); i <= Math.floor(box[2] / c); i++) {
                const key = hashCell(i, j);
                const list = this.cells.get(key);
                if (list) list.push(id);
                else this.cells.set(key, [id]);
            }
        }
        if (this.seen.length < this.shapes.length) this.seen = new Uint32Array(this.shapes.length * 2);
    }

    /** The shapes whose box touches the box (x0, z0)–(x1, z1), each once, appended to `out`. / Фигуры, чья рамка касается рамки (x0, z0)–(x1, z1), по разу, добавляются в `out`. */
    query(x0: number, z0: number, x1: number, z1: number, out: Shape2D[]): Shape2D[] {
        const c = this.cell;
        this.stamp = (this.stamp + 1) >>> 0 || 1;
        for (let j = Math.floor(z0 / c); j <= Math.floor(z1 / c); j++) {
            for (let i = Math.floor(x0 / c); i <= Math.floor(x1 / c); i++) {
                const list = this.cells.get(hashCell(i, j));
                if (!list) continue;
                for (const id of list) {
                    if (this.seen[id] === this.stamp) continue;
                    this.seen[id] = this.stamp;
                    const b = this.boxes[id]!;
                    if (b[0] <= x1 && b[2] >= x0 && b[1] <= z1 && b[3] >= z0) out.push(this.shapes[id]!);
                }
            }
        }
        return out;
    }

    private readonly near: Shape2D[] = [];

    /** The deepest contact of the circle with any shape; false if it touches none. / Самое глубокое касание круга с любой фигурой; false, если не касается ничего. */
    contact(px: number, pz: number, radius: number, out: Contact): boolean {
        this.near.length = 0;
        this.query(px - radius, pz - radius, px + radius, pz + radius, this.near);
        let found = false;
        let depth = 0;
        for (const s of this.near) {
            if (!contactWith(s, px, pz, radius, this.hit)) continue;
            if (!found || this.hit.depth > depth) {
                found = true;
                depth = this.hit.depth;
                out.nx = this.hit.nx;
                out.nz = this.hit.nz;
                out.depth = depth;
            }
        }
        return found;
    }

    private readonly c: Contact = { nx: 0, nz: 0, depth: 0 };

    /**
     * Push the circle out of every shape it overlaps: the deepest contact first, again and again (up to `passes`), so a corner and two close
     * shapes are settled together. `v`, if given, loses its part that points into each shape. Returns 0 when nothing was touched, 1 when it
     * was touched and the circle ended outside everything, 2 when it could not be settled (squeezed between shapes): then `p` is left as it is.
     * Вытолкнуть круг из каждой фигуры, которую он пересекает: самое глубокое касание первым, снова и снова (до `passes`), так что угол и две
     * близкие фигуры улаживаются вместе. `v`, если дана, теряет часть, направленную в каждую фигуру. Возвращает 0, если ничего не задето, 1,
     * если задето и круг оказался снаружи всего, 2, если уладить не вышло (зажат между фигурами): тогда `p` остаётся как есть.
     */
    push(p: { x: number; z: number }, radius: number, v?: { x: number; z: number }, passes = 8): 0 | 1 | 2 {
        let touched = false;
        const c = this.c;
        for (let i = 0; i < passes; i++) {
            if (!this.contact(p.x, p.z, radius, c)) return touched ? 1 : 0;
            touched = true;
            p.x += c.nx * (c.depth + 1e-7);
            p.z += c.nz * (c.depth + 1e-7);
            if (v) {
                const into = v.x * c.nx + v.z * c.nz;
                if (into < 0) {
                    v.x -= into * c.nx;
                    v.z -= into * c.nz;
                }
            }
        }
        return this.contact(p.x, p.z, radius, c) ? 2 : 1;
    }

    /**
     * Walk the circle at `p` by (dx, dz): in substeps no longer than half the radius, each followed by `push`, so the circle slides along what it
     * meets and never ends inside it, at any speed. When a substep leaves it squeezed, it goes back to where it was before the substep. `v`, if
     * given, loses what points into the shapes touched. Returns whether anything was touched.
     * Провести круг в `p` на (dx, dz): подшагами не длиннее половины радиуса, после каждого `push`, так что круг скользит вдоль встреченного и
     * не оказывается внутри ни на какой скорости. Если подшаг оставил его зажатым, он возвращается туда, где был до подшага. `v`, если дана,
     * теряет то, что направлено в задетые фигуры. Возвращает, задето ли что-то.
     */
    move(p: { x: number; z: number }, dx: number, dz: number, radius: number, v?: { x: number; z: number }): boolean {
        if (this.shapes.length === 0) {
            p.x += dx;
            p.z += dz;
            return false;
        }
        const dist = Math.hypot(dx, dz);
        const n = Math.min(Math.max(Math.ceil(dist / (radius * 0.5)), 1), 256);
        const sx = dx / n;
        const sz = dz / n;
        let touched = false;
        for (let i = 0; i < n; i++) {
            const px = p.x;
            const pz = p.z;
            p.x += sx;
            p.z += sz;
            const r = this.push(p, radius, v);
            if (r === 0) continue;
            touched = true;
            if (r === 2) {
                p.x = px;
                p.z = pz;
                if (v) {
                    v.x = 0;
                    v.z = 0;
                }
                break;
            }
        }
        return touched;
    }
}

function hashCell(i: number, j: number): number {
    return (Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) | 0;
}
