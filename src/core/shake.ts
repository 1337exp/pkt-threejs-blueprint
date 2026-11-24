/**
 * Trauma shake: one number `trauma` (0..1) that hits add to and time drains; the visible shake is `trauma²`, so light hits barely
 * move the picture and heavy ones punch. The offset is a sum of sines at unrelated rates (smooth, never a per-frame random buzz).
 * Pure maths: no `three`, no DOM. You apply `offset()` to the camera (or to a visual-only pivot), never to bodies and never to the simulation.
 * Тряска от «травмы»: одно число `trauma` (0..1), удары его прибавляют, время сливает; видимая тряска это `trauma²`, поэтому
 * лёгкие удары почти не двигают картинку, а тяжёлые бьют. Смещение это сумма синусов с несоизмеримыми частотами
 * (плавно, а не случайный дребезг каждый кадр). Чистая математика: без `three` и без DOM. `offset()` применяют к камере
 * (или к визуальной оси), но не к телам и не к симуляции.
 */

/** The shake at one moment, in the caller's units (pixels, world units) and radians. / Тряска в один момент: в единицах вызывающего (пиксели, мир) и радианы. */
export interface ShakeOffset {
    x: number;
    y: number;
    /** Roll in radians. / Крен в радианах. */
    roll: number;
}

export interface ShakeOptions {
    /** Trauma lost per REAL second. Default 1.2 (a full hit is gone in ~0.83 s). / Потеря травмы в РЕАЛЬНУЮ секунду. По умолчанию 1.2 (полный удар уходит за ~0.83 с). */
    decay?: number;
    /** Largest offset at trauma 1, in the caller's units. Default 12 × 8. / Наибольшее смещение при травме 1 в единицах вызывающего. По умолчанию 12 × 8. */
    maxOffset?: { x: number; y: number };
    /** Largest roll at trauma 1, radians. Default 0.1. / Наибольший крен при травме 1, радианы. По умолчанию 0.1. */
    maxRoll?: number;
    /** Relative rates of the three sines. Default 1.7, 2.3, 1.1: unrelated, so the path does not repeat quickly. / Относительные частоты трёх синусов. По умолчанию 1.7, 2.3, 1.1: несоизмеримые, путь не повторяется быстро. */
    rates?: { x: number; y: number; roll: number };
    /** Phase speed: radians per real second at rate 1. Default 30. / Скорость фазы: радиан в реальную секунду при частоте 1. По умолчанию 30. */
    frequency?: number;
}

export class TraumaShake {
    /** 0..1. Read it, or set it directly to reset. / 0..1. Можно читать и ставить напрямую для сброса. */
    trauma = 0;
    readonly decay: number;
    readonly maxOffset: { x: number; y: number };
    readonly maxRoll: number;
    readonly rates: { x: number; y: number; roll: number };
    readonly frequency: number;

    constructor(options: ShakeOptions = {}) {
        this.decay = options.decay ?? 1.2;
        this.maxOffset = { x: options.maxOffset?.x ?? 12, y: options.maxOffset?.y ?? 8 };
        this.maxRoll = options.maxRoll ?? 0.1;
        this.rates = { x: options.rates?.x ?? 1.7, y: options.rates?.y ?? 2.3, roll: options.rates?.roll ?? 1.1 };
        this.frequency = options.frequency ?? 30;
    }

    /**
     * A hit adds, it does not reset (two hits stack, up to 1). Non-numbers and negatives are ignored.
     * Удар прибавляет, а не сбрасывает (два удара складываются, до 1). Не числа и отрицательные игнорируются.
     */
    add(amount: number): void {
        if (!(amount > 0)) return;
        this.trauma = Math.min(1, this.trauma + amount);
    }

    /**
     * Drain by a REAL frame delta in seconds. Do not pass the ticker's scaled delta: then the shake would freeze off-centre during a hit-stop.
     * Слить по РЕАЛЬНОЙ дельте кадра в секундах. Не передавай масштабированную дельту тикера: тогда тряска застынет в смещении на время hit-stop.
     */
    update(realDt: number): void {
        if (this.trauma <= 0 || !(realDt > 0)) return;
        this.trauma = Math.max(0, this.trauma - this.decay * realDt);
    }

    /** `trauma²`, 0..1: the strength the offset is scaled by. / `trauma²`, 0..1: сила, на которую умножается смещение. */
    get amount(): number {
        return this.trauma * this.trauma;
    }

    /**
     * The shake at `time` (real seconds, any origin, keep it monotonic). Exactly zero at zero trauma.
     * Pass `out` to reuse an object and avoid an allocation every frame.
     * Тряска в момент `time` (реальные секунды, любое начало, держи его монотонным). Ровно ноль при нулевой травме.
     * Передай `out`, чтобы переиспользовать объект и не создавать новый каждый кадр.
     */
    offset(time: number, out: ShakeOffset = { x: 0, y: 0, roll: 0 }): ShakeOffset {
        const k = this.amount;
        if (k <= 0) {
            out.x = 0;
            out.y = 0;
            out.roll = 0;
            return out;
        }
        const phase = time * this.frequency;
        out.x = this.maxOffset.x * k * Math.sin(phase * this.rates.x);
        out.y = this.maxOffset.y * k * Math.sin(phase * this.rates.y);
        out.roll = this.maxRoll * k * Math.sin(phase * this.rates.roll);
        return out;
    }
}
