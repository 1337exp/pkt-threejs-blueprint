import { easeOutBack, type Ease } from './ease.js';
import type { Ticker } from './ticker.js';

/**
 * Squash and stretch: a quick scale pop that settles back to rest with an overshoot. A target is anything with numeric `x` and `y`
 * (`mesh.scale` of three.js fits, so does a plain object). It is the ticker's own `tween`, not a second tween system,
 * so it slows with the game during a hit-stop and stops with `ticker.clear()`.
 * Сжатие и растяжение: быстрый «поп» масштаба, который возвращается к покою с перелётом. Цель это любой объект с числами `x` и `y`
 * (подходит `mesh.scale` из three.js и простой объект). Это обычный `tween` тикера, а не вторая система твинов:
 * во время hit-stop он замедляется вместе с игрой и останавливается через `ticker.clear()`.
 */

export interface Scale2 {
    x: number;
    y: number;
}

export interface SquashOptions {
    /** The scale at the moment of the hit. Default 1.3 × 0.7 (area roughly kept: stretch one axis, squash the other). / Масштаб в момент удара. По умолчанию 1.3 × 0.7 (площадь примерно сохраняется). */
    from?: Scale2;
    /** The scale it settles at. Default 1 × 1. / Масштаб покоя. По умолчанию 1 × 1. */
    rest?: Scale2;
    /** Game seconds. Default 0.18. / Игровые секунды. По умолчанию 0.18. */
    duration?: number;
    /** Default `easeOutBack`: it overshoots past rest and settles. / По умолчанию `easeOutBack`: проскакивает покой и успокаивается. */
    ease?: Ease;
    /** 0..1: how much of the pop to play. 0 snaps to rest (reduced motion). Default 1. / 0..1: какую долю попа играть. 0 сразу ставит покой (уменьшенное движение). По умолчанию 1. */
    strength?: number;
}

/** The newest squash per target: an older tween sees a different id and stops writing. / Новейший squash на цель: старый твин видит другой номер и перестаёт писать. */
const newest = new WeakMap<object, number>();
let nextId = 0;

/**
 * Pop `target` and settle it back. The pose changes immediately (the hit frame already shows it). Retriggering on the same target
 * kills the previous squash, so two tweens never fight and the target always ends exactly at `rest`.
 * The promise resolves when this squash ends; if a newer one took the target over, it resolves when this one's own time runs out.
 * Поп цели и возврат к покою. Поза меняется сразу (кадр удара уже её показывает). Повторный запуск на той же цели убивает прошлый squash:
 * два твина не дерутся, цель всегда заканчивает ровно в `rest`. Обещание выполняется, когда этот squash закончился;
 * если цель перехватил новый, то когда у этого выйдет собственное время.
 */
export function squash(ticker: Ticker, target: Scale2, options: SquashOptions = {}): Promise<void> {
    const { rest = { x: 1, y: 1 }, duration = 0.18, ease = easeOutBack } = options;
    const from = options.from ?? { x: 1.3, y: 0.7 };
    const strength = options.strength === undefined ? 1 : options.strength > 0 ? Math.min(1, options.strength) : 0;
    const id = ++nextId;
    newest.set(target, id);

    // Copy the numbers: the caller may mutate its options objects while the tween runs.
    // Копируем числа: вызывающий может менять свои объекты опций, пока идёт твин.
    const rx = rest.x;
    const ry = rest.y;
    if (strength === 0) {
        target.x = rx;
        target.y = ry;
        return Promise.resolve();
    }
    const fx = rx + (from.x - rx) * strength;
    const fy = ry + (from.y - ry) * strength;
    target.x = fx;
    target.y = fy;
    return ticker.tween(
        duration,
        (k) => {
            if (newest.get(target) !== id) return;
            // `rest + delta * (1 - k)`: at k = 1 this is exactly `rest`, with no rounding drift.
            // `rest + дельта * (1 - k)`: при k = 1 это ровно `rest`, без накопления округления.
            target.x = rx + (fx - rx) * (1 - k);
            target.y = ry + (fy - ry) * (1 - k);
        },
        ease,
    );
}
