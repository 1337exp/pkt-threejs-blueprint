import type { Ticker } from './ticker.js';

/**
 * Hit-stop: slow (or stop) the game for a moment on an impact. It rides on `Ticker.speed`, and the moment is measured in REAL time,
 * because at speed 0.05 or 0 anything counted in game time would never end.
 * Hit-stop: замедлить (или остановить) игру на миг при ударе. Работает поверх `Ticker.speed`, а миг отмеряется в РЕАЛЬНОМ времени:
 * при скорости 0.05 или 0 всё, что считается игровым временем, никогда бы не кончилось.
 */

export interface HitStopOptions {
    /** The ticker speed during the stop. Default 0.05 (0 is a full freeze). / Скорость тикера на время остановки. По умолчанию 0.05 (0 — полная заморозка). */
    scale?: number;
    /** Real seconds. Default 0.08. Zero or less does nothing. / Реальные секунды. По умолчанию 0.08. Ноль и меньше — ничего не делает. */
    duration?: number;
    /**
     * Real-time timer: run `fn` after `ms` milliseconds, return a function that cancels it. Default: `setTimeout` / `clearTimeout`.
     * Pass your own to drive it from a fake clock in tests, or from the frame loop.
     * Таймер реального времени: вызвать `fn` через `ms` миллисекунд, вернуть функцию отмены. По умолчанию `setTimeout` / `clearTimeout`.
     * Подставь свой, чтобы гонять на подменённых часах в тестах или от цикла кадров.
     */
    schedule?: (fn: () => void, ms: number) => () => void;
}

export interface HitStop {
    /** Cancel now: restores the speed at once if this is still the newest hit (otherwise nothing: the newer one owns it). Safe to call twice. / Отменить сейчас: если это всё ещё самый новый удар, скорость возвращается сразу (иначе ничего: ею владеет новый). Можно звать дважды. */
    cancel(): void;
    /** Resolves when this stop is over: restored, cancelled, or taken over by a newer hit. Never stays pending. / Выполняется, когда эта остановка кончилась: скорость вернулась, отмена или её перехватил новый удар. Не зависает. */
    readonly done: Promise<void>;
}

interface State {
    /** The speed to restore: what the ticker had before the FIRST of the overlapping hits. / Скорость для возврата: та, что была у тикера до ПЕРВОГО из наложившихся ударов. */
    base: number;
    /** The id of the newest hit; only it restores. / Номер самого нового удара; восстанавливает только он. */
    id: number;
    /** Ends the handle of this hit (called when a newer hit takes over). / Завершает дескриптор этого удара (зовётся, когда его перехватывает новый). */
    finish: () => void;
}

const active = new WeakMap<Ticker, State>();
let nextId = 0;

const defaultSchedule = (fn: () => void, ms: number): (() => void) => {
    const host = globalThis as unknown as {
        setTimeout(fn: () => void, ms: number): unknown;
        clearTimeout(handle: unknown): void;
    };
    const handle = host.setTimeout(fn, ms);
    return () => host.clearTimeout(handle);
};

/**
 * Slow the ticker for `duration` real seconds, then restore the previous speed. Overlapping hits are safe: only the newest hit
 * restores, and it restores what the ticker had before the first one, so an early timer never unfreezes a later stop
 * and the speed never gets stuck at `scale`. While a stop is active it owns `ticker.speed`.
 * Замедлить тикер на `duration` реальных секунд и вернуть прежнюю скорость. Наложение безопасно: восстанавливает только самый новый удар,
 * и возвращает то, что было до первого, поэтому ранний таймер не размораживает позднюю остановку, а скорость не залипает на `scale`.
 * Пока остановка идёт, `ticker.speed` принадлежит ей.
 */
export function hitStop(ticker: Ticker, options: HitStopOptions = {}): HitStop {
    const { scale = 0.05, duration = 0.08, schedule = defaultSchedule } = options;
    if (!(duration > 0)) return { cancel() {}, done: Promise.resolve() };

    const previous = active.get(ticker);
    previous?.finish();
    const id = ++nextId;
    const base = previous ? previous.base : ticker.speed;

    let resolveDone!: () => void;
    const done = new Promise<void>((resolve) => (resolveDone = resolve));
    let cancelTimer = (): void => {};
    let ended = false;
    const finish = (): void => {
        if (ended) return;
        ended = true;
        cancelTimer();
        resolveDone();
    };
    const restore = (): void => {
        if (active.get(ticker)?.id !== id) return;
        active.delete(ticker);
        ticker.speed = base;
        finish();
    };

    active.set(ticker, { base, id, finish });
    ticker.speed = scale;
    cancelTimer = schedule(restore, duration * 1000);
    return { cancel: restore, done };
}
