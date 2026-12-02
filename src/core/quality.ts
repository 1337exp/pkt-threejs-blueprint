/**
 * Quality: named levels (low, medium, high) as plain objects of settings, and an adaptive resolution scale that follows the frame time.
 * No `three`, no DOM: the pieces are numbers and a clock you feed, so they are tested without a screen.
 * Качество: именованные уровни (низкое, среднее, высокое) как простые объекты настроек и адаптивный масштаб разрешения, который идёт за
 * временем кадра. Без `three` и DOM: части это числа и часы, которые ты подаёшь, поэтому проверяются без экрана.
 */

/**
 * A set of named quality levels. `settings` is the object of the current level: read it from the scene every frame (like a tuning),
 * or `subscribe` to rebuild what is expensive to change (a grid, a shader).
 * Набор именованных уровней качества. `settings` это объект текущего уровня: читай его из сцены каждый кадр (как настройку) или
 * `subscribe`, чтобы пересобрать то, что дорого менять (сетку, шейдер).
 */
export class Quality<L extends string, S> {
    private index: number;
    private readonly listeners = new Set<(level: L, settings: S) => void>();

    /** `order` goes from the cheapest to the dearest. / `order` идёт от самого дешёвого к самому дорогому. */
    constructor(
        private readonly levels: Readonly<Record<L, S>>,
        private readonly order: readonly L[],
        initial: L,
    ) {
        const i = order.indexOf(initial);
        if (i < 0) throw new RangeError(`Quality: "${initial}" is not one of ${order.join(', ')}`);
        this.index = i;
    }

    get level(): L {
        return this.order[this.index]!;
    }

    get settings(): S {
        return this.levels[this.level];
    }

    /** True when the level changed. / Истина, если уровень сменился. */
    set(level: L): boolean {
        const i = this.order.indexOf(level);
        if (i < 0) throw new RangeError(`Quality: "${level}" is not one of ${this.order.join(', ')}`);
        if (i === this.index) return false;
        this.index = i;
        for (const fn of [...this.listeners]) fn(this.level, this.settings);
        return true;
    }

    /** One level cheaper (-1) or dearer (+1), not past the ends; true when it moved. / На уровень дешевле (-1) или дороже (+1), не за края; истина, если сдвинулось. */
    step(direction: 1 | -1): boolean {
        const i = this.index + direction;
        if (i < 0 || i >= this.order.length) return false;
        return this.set(this.order[i]!);
    }

    /** Called after every change; returns the function that stops listening. / Зовётся после каждой смены; возвращает функцию отписки. */
    subscribe(fn: (level: L, settings: S) => void): () => void {
        this.listeners.add(fn);
        return () => this.listeners.delete(fn);
    }
}

export interface AdaptiveScaleOptions {
    /** The frame time to hold, ms (16.7 for 60 frames per second; a little more leaves room for the screen's own rounding). / Время кадра, которое держим, мс (16,7 для 60 к/с; чуть больше оставляет запас на округление экрана). */
    targetMs: number;
    /** Smallest and largest scale of the resolution, as a multiplier of the side. Defaults 0.5 and 1. / Наименьший и наибольший масштаб разрешения, множитель стороны. По умолчанию 0,5 и 1. */
    min?: number;
    max?: number;
    /** One move of the scale. Default 0.1. / Один шаг масштаба. По умолчанию 0,1. */
    step?: number;
    /** Too slow when the smoothed frame time is above `targetMs × slowAt`. Default 1.1. / Слишком медленно, когда сглаженное время кадра выше `targetMs × slowAt`. По умолчанию 1,1. */
    slowAt?: number;
    /** How long it must stay too slow before the scale goes down, s. Default 0.6. / Сколько оно должно оставаться слишком медленным, прежде чем масштаб упадёт, с. По умолчанию 0,6. */
    holdDown?: number;
    /** How long it must stay on target before the scale is tried upwards, s. Default 4. / Сколько оно должно держаться в цели, прежде чем масштаб пробуют поднять, с. По умолчанию 4. */
    holdUp?: number;
    /** Weight of a new frame in the smoothed time, 0..1. Default 0.1. / Вес нового кадра в сглаженном времени, 0..1. По умолчанию 0,1. */
    smoothing?: number;
    /** Start here (default `max`). / Начать отсюда (по умолчанию `max`). */
    initial?: number;
}

/**
 * Adaptive resolution: feed it every frame's time and render at `scale` × the full resolution. It goes down quickly when the frame is slow
 * and goes back up cautiously: a screen that waits for the vertical sync never shows a frame faster than its refresh, so "faster than the
 * target" cannot be seen; the scale is *tried* upwards after `holdUp` seconds on target, and if the try makes the frame slow again it is taken
 * back at once and the next try waits twice as long (up to a minute). So it settles instead of swinging.
 * Адаптивное разрешение: подавай время каждого кадра и рисуй в `scale` × полного разрешения. Падает быстро, когда кадр медленный, и
 * поднимается осторожно: экран, ждущий вертикальной синхронизации, не покажет кадр быстрее своей частоты, поэтому «быстрее цели» увидеть
 * нельзя; масштаб *пробуют* поднять после `holdUp` секунд в цели, и если проба снова делает кадр медленным, её тут же отменяют, а следующая
 * проба ждёт вдвое дольше (до минуты). Так масштаб успокаивается, а не качается.
 */
export class AdaptiveScale {
    /** The current scale of the resolution side. / Текущий масштаб стороны разрешения. */
    scale: number;
    /** The smoothed frame time, ms. / Сглаженное время кадра, мс. */
    smoothed: number;
    private readonly o: Required<Omit<AdaptiveScaleOptions, 'initial'>>;
    private slowFor = 0;
    private fastFor = 0;
    private wait: number;
    private probing = 0; // seconds left in which a slow frame counts against the last upward try / секунд, пока медленный кадр считается против последней пробы вверх
    private failedTries = 0;

    constructor(options: AdaptiveScaleOptions) {
        this.o = {
            targetMs: options.targetMs,
            min: options.min ?? 0.5,
            max: options.max ?? 1,
            step: options.step ?? 0.1,
            slowAt: options.slowAt ?? 1.1,
            holdDown: options.holdDown ?? 0.6,
            holdUp: options.holdUp ?? 4,
            smoothing: options.smoothing ?? 0.1,
        };
        this.scale = Math.min(Math.max(options.initial ?? this.o.max, this.o.min), this.o.max);
        this.smoothed = this.o.targetMs;
        this.wait = this.o.holdUp;
    }

    /**
     * One frame took `frameMs` and `dt` seconds passed (the same thing for a game that does not skip frames). Returns true when the scale
     * changed this frame: resize the buffer then.
     * Один кадр занял `frameMs`, прошло `dt` секунд (для игры, не пропускающей кадры, это одно и то же). Возвращает истину, если масштаб
     * сменился на этом кадре: тогда меняй размер буфера.
     */
    update(frameMs: number, dt: number): boolean {
        const o = this.o;
        this.smoothed += (frameMs - this.smoothed) * o.smoothing;
        if (this.probing > 0) this.probing -= dt;
        const slow = this.smoothed > o.targetMs * o.slowAt;

        if (slow) {
            this.fastFor = 0;
            this.slowFor += dt;
            if (this.slowFor >= o.holdDown && this.scale > o.min + 1e-9) {
                if (this.probing > 0) {
                    // the last try upwards did not hold: back off, and wait longer before the next one / проба вверх не удержалась: отступаем и ждём дольше до следующей
                    this.failedTries++;
                    this.wait = Math.min(o.holdUp * 2 ** this.failedTries, 60);
                }
                return this.move(-o.step);
            }
            return false;
        }

        this.slowFor = 0;
        this.fastFor += dt;
        if (this.fastFor >= this.wait && this.scale < o.max - 1e-9) {
            this.probing = o.holdDown * 3;
            return this.move(o.step);
        }
        return false;
    }

    /** Forget the history (the window was resized, the scene changed): keep the scale, start counting again. / Забыть историю (окно изменили, сцена сменилась): масштаб оставить, считать заново. */
    reset(): void {
        this.slowFor = 0;
        this.fastFor = 0;
        this.probing = 0;
        this.failedTries = 0;
        this.wait = this.o.holdUp;
        this.smoothed = this.o.targetMs;
    }

    private move(delta: number): boolean {
        const next = Math.min(Math.max(this.scale + delta, this.o.min), this.o.max);
        if (Math.abs(next - this.scale) < 1e-9) return false;
        this.scale = Math.round(next * 1000) / 1000;
        this.slowFor = 0;
        this.fastFor = 0;
        // the smoothed time describes the old scale: start it from the target so that one move is not judged by the frames before it
        // сглаженное время описывает старый масштаб: начинаем его с цели, чтобы один шаг не судили по кадрам до него
        this.smoothed = this.o.targetMs;
        return true;
    }
}
