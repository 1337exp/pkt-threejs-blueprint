import { hitStop, type HitStop, type HitStopOptions } from './hitstop.js';
import type { TraumaShake } from './shake.js';
import type { Ticker } from './ticker.js';

/**
 * "Game feel" intensity: three tiers of impact and the player's accessibility settings in one small object. Optional: `shake`,
 * `hitstop` and `squash` work without it. A settings screen sets `feel.shake`, `feel.flash` and `feel.reduceMotion`; the game
 * asks the feel for amounts instead of hard-coding them, so the whole game stays proportional.
 * Интенсивность «game feel»: три уровня удара и настройки доступности игрока в одном маленьком объекте. Необязательно: `shake`,
 * `hitstop` и `squash` работают и без него. Экран настроек ставит `feel.shake`, `feel.flash` и `feel.reduceMotion`;
 * игра спрашивает у feel величины, а не зашивает их, так что вся игра остаётся соразмерной.
 */

export type FeelTier = 'small' | 'medium' | 'large';

export interface FeelTierSpec {
    /** Trauma range to add: `[min, max]`. / Диапазон травмы: `[min, max]`. */
    readonly trauma: readonly [number, number];
    /** Hit-stop in real seconds, 0 for none. / Hit-stop в реальных секундах, 0 — нет. */
    readonly hitStop: number;
}

/**
 * Small: footstep, coin, hover. Medium: a normal hit, a landing, a pickup. Large: a crit, a boss hit, a death.
 * Small: шаг, монета, наведение. Medium: обычный удар, приземление, подбор. Large: крит, удар босса, смерть.
 */
export const FEEL_TIERS: Readonly<Record<FeelTier, FeelTierSpec>> = {
    small: { trauma: [0.1, 0.2], hitStop: 0 },
    medium: { trauma: [0.3, 0.5], hitStop: 0.05 },
    large: { trauma: [0.7, 1], hitStop: 0.12 },
};

export interface FeelSettings {
    /** 0..1: strength of camera shake (a "reduce shake" slider). / 0..1: сила тряски камеры (ползунок «меньше тряски»). */
    shake: number;
    /** 0..1: strength of flashes (a "reduce flashing" slider). / 0..1: сила вспышек (ползунок «меньше вспышек»). */
    flash: number;
    /** No camera shake and no squash. Hit-stop stays: it removes motion rather than adding it. / Без тряски камеры и без squash. Hit-stop остаётся: он убирает движение, а не добавляет. */
    reduceMotion: boolean;
}

export interface FeelHitTargets {
    /** The shake that receives the trauma. / Тряска, которая получит травму. */
    shake?: TraumaShake;
    /** The ticker that gets the hit-stop. / Тикер, который получит hit-stop. */
    ticker?: Ticker;
    /** 0..1 position inside the tier's trauma range; pass `Math.random()` or a seeded `rng()` for variety. Default 0.5. / Положение 0..1 внутри диапазона травмы уровня; передай `Math.random()` или `rng()` с зерном для разнообразия. По умолчанию 0.5. */
    t?: number;
    /** `scale` and `schedule` of the hit-stop; the duration comes from the tier. / `scale` и `schedule` hit-stop; длительность берётся из уровня. */
    hitStop?: Omit<HitStopOptions, 'duration'>;
}

/** Clamp to 0..1; anything that is not a positive number is 0. / В диапазон 0..1; всё, что не положительное число, даёт 0. */
const unit = (v: number): number => (v > 0 ? Math.min(1, v) : 0);

export class Feel implements FeelSettings {
    shake: number;
    flash: number;
    reduceMotion: boolean;

    constructor(settings: Partial<FeelSettings> = {}) {
        this.shake = settings.shake ?? 1;
        this.flash = settings.flash ?? 1;
        this.reduceMotion = settings.reduceMotion ?? false;
    }

    /** Trauma to add for a tier, with the player's settings applied (0 when motion is reduced). / Травма для уровня с учётом настроек игрока (0 при уменьшенном движении). */
    trauma(tier: FeelTier, t = 0.5): number {
        if (this.reduceMotion) return 0;
        const [min, max] = FEEL_TIERS[tier].trauma;
        return (min + (max - min) * unit(t)) * unit(this.shake);
    }

    /** Hit-stop length for a tier, in real seconds (0: none). / Длина hit-stop для уровня в реальных секундах (0: нет). */
    hitStopDuration(tier: FeelTier): number {
        return FEEL_TIERS[tier].hitStop;
    }

    /** A flash alpha or intensity (0..1) scaled by the player's flash setting. / Прозрачность или сила вспышки (0..1) с учётом настройки вспышек. */
    flashAmount(intensity = 1): number {
        return unit(intensity) * unit(this.flash);
    }

    /** For `squash({ strength })`: 0 when motion is reduced, else 1. / Для `squash({ strength })`: 0 при уменьшенном движении, иначе 1. */
    get motionScale(): number {
        return this.reduceMotion ? 0 : 1;
    }

    /**
     * One call per impact: adds the tier's trauma to `targets.shake` and starts the tier's hit-stop on `targets.ticker`
     * (a target you leave out is skipped). Returns what was applied.
     * Один вызов на удар: добавляет травму уровня в `targets.shake` и запускает hit-stop уровня на `targets.ticker`
     * (пропущенная цель пропускается). Возвращает то, что применилось.
     */
    hit(tier: FeelTier, targets: FeelHitTargets = {}): { trauma: number; hitStop: HitStop | null } {
        const trauma = this.trauma(tier, targets.t);
        targets.shake?.add(trauma);
        const duration = this.hitStopDuration(tier);
        const stop = targets.ticker && duration > 0 ? hitStop(targets.ticker, { ...targets.hitStop, duration }) : null;
        return { trauma, hitStop: stop };
    }
}

/** `new Feel(settings)`, for symmetry with `createTuning`. / `new Feel(settings)` для единообразия с `createTuning`. */
export const createFeel = (settings: Partial<FeelSettings> = {}): Feel => new Feel(settings);
