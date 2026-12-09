/**
 * Which pixels of a picture are solid: a small grid of bits made once from the alpha channel, so that a finger grabs a creature by its body and not by
 * the empty corner of its picture. Pure, no DOM: the pixels come from anywhere (a decoded PNG, `getImageData`); `maskOfImage` in `./sprite` reads an image.
 * Какие пиксели картинки плотные: маленькая сетка бит, собранная один раз из альфы, чтобы палец хватал существо за тело, а не за пустой угол картинки.
 * Чистая, без DOM: пиксели откуда угодно (разобранный PNG, `getImageData`); `maskOfImage` в `./sprite` читает картинку.
 */

export interface AlphaMask {
    /** Cells across and down. / Клеток по ширине и высоте. */
    readonly width: number;
    readonly height: number;
    /** One byte per cell, rows from the BOTTOM (as texture `v`): 1 is solid. / Байт на клетку, строки СНИЗУ (как `v` текстуры): 1 плотная. */
    readonly cells: Uint8Array;
}

export interface MaskOptions {
    /** The longest side of the mask in cells (default 128): a finger is far coarser than a pixel. / Длинная сторона маски в клетках (по умолчанию 128): палец намного грубее пикселя. */
    maxSide?: number;
    /** A cell is solid when any of its pixels has alpha at least this (0..255, default 128). / Клетка плотная, если хоть у одного её пикселя альфа не меньше (по умолчанию 128). */
    threshold?: number;
    /** The rows of `rgba` go from the bottom (a bitmap read with `flipY`). Default: from the top. / Строки `rgba` идут снизу (битмап с `flipY`). По умолчанию сверху. */
    bottomUp?: boolean;
}

/**
 * Build a mask from RGBA pixels (`width × height × 4` bytes). A cell covers a block of pixels and is solid if any pixel of the block is.
 * Собрать маску из пикселей RGBA (`width × height × 4` байт). Клетка покрывает блок пикселей и плотная, если плотен хоть один пиксель блока.
 */
export function alphaMask(rgba: ArrayLike<number>, width: number, height: number, options: MaskOptions = {}): AlphaMask {
    const { maxSide = 128, threshold = 128, bottomUp = false } = options;
    if (!(width > 0 && height > 0) || rgba.length < width * height * 4) throw new RangeError(`alphaMask: ${width} × ${height} needs ${width * height * 4} bytes, got ${rgba.length}`);
    const k = Math.max(1, Math.max(width, height) / Math.max(1, maxSide));
    const w = Math.max(1, Math.ceil(width / k));
    const h = Math.max(1, Math.ceil(height / k));
    const cells = new Uint8Array(w * h);
    for (let y = 0; y < height; y++) {
        // the cell row counted from the bottom / ряд клеток, считая снизу
        const fromBottom = bottomUp ? y : height - 1 - y;
        const cy = Math.min(h - 1, Math.floor(fromBottom / k));
        for (let x = 0; x < width; x++) {
            if ((rgba[(y * width + x) * 4 + 3] ?? 0) >= threshold) cells[cy * w + Math.min(w - 1, Math.floor(x / k))] = 1;
        }
    }
    return { width: w, height: h, cells };
}

/**
 * Is the point solid? `u` from the left, `v` from the bottom, both 0..1 over the picture; outside is never solid.
 * Плотна ли точка? `u` слева, `v` снизу, оба 0..1 по картинке; снаружи никогда не плотно.
 */
export function maskHit(mask: AlphaMask, u: number, v: number): boolean {
    if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return false;
    const x = Math.min(mask.width - 1, Math.floor(u * mask.width));
    const y = Math.min(mask.height - 1, Math.floor(v * mask.height));
    return mask.cells[y * mask.width + x] === 1;
}

/** The solid part of a mask as `u, v` from 0 to 1 (v from the bottom). / Плотная часть маски в `u, v` от 0 до 1 (v снизу). */
export interface MaskBounds {
    u0: number;
    v0: number;
    u1: number;
    v1: number;
}

/**
 * The box around the solid cells, or null when none is solid. A painting has empty margins: size a creature by its body, and stand it on its lowest
 * solid row (`anchor: { x: (u0 + u1) / 2, y: v0 }`), not on the edge of the canvas.
 * Рамка вокруг плотных клеток, или null, если плотных нет. У рисунка пустые поля: размер существа бери по телу, а ставь его на нижний плотный ряд
 * (`anchor: { x: (u0 + u1) / 2, y: v0 }`), а не на край холста.
 */
export function maskBounds(mask: AlphaMask): MaskBounds | null {
    let x0 = mask.width;
    let y0 = mask.height;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < mask.height; y++) {
        for (let x = 0; x < mask.width; x++) {
            if (mask.cells[y * mask.width + x] !== 1) continue;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
        }
    }
    if (x1 < 0) return null;
    return { u0: x0 / mask.width, v0: y0 / mask.height, u1: (x1 + 1) / mask.width, v1: (y1 + 1) / mask.height };
}
