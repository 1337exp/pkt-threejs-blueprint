/**
 * Fitting a designed frame (a layout drawn for one screen, such as 941 × 1672) into a view of any size, for a 2D scene under an orthographic camera.
 * Pure maths, no `three`: the three side is `fitOrtho` in `./sprite`.
 * Вписать задуманный кадр (раскладку, нарисованную под один экран, например 941 × 1672) в окно любого размера, для 2D-сцены под ортографической камерой.
 * Чистая математика без `three`: сторона three это `fitOrtho` в `./sprite`.
 */

export interface Size {
    width: number;
    height: number;
}

/**
 * `contain`: the whole frame is seen, the longer side of the view shows more around it (the safe area of a game).
 * `cover`: the view is filled, the frame is cut on the longer side (a background).
 * `contain`: кадр виден целиком, по длинной стороне окна видно больше вокруг него (безопасная зона игры).
 * `cover`: окно заполнено, кадр обрезается по длинной стороне (фон).
 */
export type FitMode = 'contain' | 'cover';

/**
 * The part of the world seen by a view of `view` pixels when the frame `design` (in world units) is fitted by `mode`, centred.
 * The answer has the aspect of the view; with `contain` it is never smaller than the frame, with `cover` never larger.
 * A view of zero size gives the frame itself.
 * Часть мира, которую видит окно размером `view` в пикселях, когда кадр `design` (в единицах мира) вписан по `mode` по центру.
 * У ответа пропорции окна; при `contain` он не меньше кадра, при `cover` не больше. Окно нулевого размера даёт сам кадр.
 */
export function fitView(view: Size, design: Size, mode: FitMode = 'contain'): Size {
    if (!(view.width > 0) || !(view.height > 0)) return { width: design.width, height: design.height };
    const wide = view.width / view.height > design.width / design.height;
    // contain: the view is wider than the frame, so the frame's height decides; cover: the other side decides
    // contain: окно шире кадра, значит решает высота кадра; cover: решает другая сторона
    const byHeight = mode === 'contain' ? wide : !wide;
    return byHeight
        ? { width: (design.height * view.width) / view.height, height: design.height }
        : { width: design.width, height: (design.width * view.height) / view.width };
}

/**
 * How many world units one pixel of the view is, for that fit (to turn a finger's slop of 10 px into world units).
 * Сколько единиц мира в одном пикселе окна при таком вписывании (перевести допуск пальца 10 px в единицы мира).
 */
export function worldPerPixel(view: Size, design: Size, mode: FitMode = 'contain'): number {
    if (!(view.width > 0)) return 0;
    return fitView(view, design, mode).width / view.width;
}
