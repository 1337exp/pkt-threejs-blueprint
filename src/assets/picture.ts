/**
 * A picture as pixels, from the bytes of a file. PNG is read by our own reader (`png.ts`), byte for byte. Other formats (webp, jpg) are decoded by the browser
 * (`createImageBitmap` with nothing multiplied in and no colour conversion) and read back through a canvas. A 2D canvas keeps alpha multiplied in, so a
 * half-transparent pixel can come back a step or two off, and a fully transparent one comes back black. Sheets that are cut opaque (alpha only 0 or 255)
 * come back exactly. A sheet that needs exact half-transparency stays PNG.
 * Картинка пикселями из байтов файла. PNG читает наше чтение (`png.ts`), байт в байт. Остальные форматы (webp, jpg) разбирает браузер (`createImageBitmap`
 * без домножения альфы и без перевода цвета), а пиксели забираются через холст. 2D-холст держит альфу домноженной, поэтому полупрозрачный пиксель может
 * вернуться на шаг-два другим, а полностью прозрачный возвращается чёрным. Листы, вырезанные непрозрачно (альфа только 0 или 255), возвращаются точно.
 * Лист, которому нужна точная полупрозрачность, остаётся PNG.
 */
import { FORMATS, formatOf } from './formats.js';
import { decodePng } from './png.js';

export interface Picture {
    width: number;
    height: number;
    /** Four bytes per pixel, row by row from the top; alpha is not multiplied in. / Четыре байта на пиксель, построчно сверху; альфа не домножена. */
    rgba: Uint8Array;
}

export interface BitmapOptions {
    /** Rows from the bottom, as a texture of three wants them (`flipY` does nothing for a bitmap). / Строки снизу, как их хочет текстура three (`flipY` у битмапа не работает). */
    flipY?: boolean;
    /**
     * Colour multiplied by alpha (default: not). A sprite drawn with mipmaps wants it: a smaller mip mixes a pixel with its transparent neighbours,
     * and with straight alpha their colour (black or white in most PNGs) bleeds in as a dark or light fringe. Pixels read back for game data want it off.
     * Цвет, домноженный на альфу (по умолчанию нет). Он нужен спрайту с мипмапами: мелкий мип смешивает пиксель с прозрачными соседями, и при прямой
     * альфе их цвет (в большинстве PNG чёрный или белый) просачивается тёмной или светлой каймой. Пикселям, читаемым как данные игры, он не нужен.
     */
    premultiply?: boolean;
}

/** The browser's decoding of a picture file, with no colour conversion; alpha multiplied in only on request. / Разбор файла картинки браузером без перевода цвета; альфа домножается только по просьбе. */
export function readBitmap(bytes: Uint8Array, options: BitmapOptions = {}): Promise<ImageBitmap> {
    const format = formatOf(bytes);
    if (format !== 'png' && format !== 'webp' && format !== 'jpg') throw new Error(`not a picture (${format ?? 'unknown bytes'})`);
    const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: FORMATS[format].mime });
    return createImageBitmap(blob, {
        premultiplyAlpha: options.premultiply ? 'premultiply' : 'none',
        colorSpaceConversion: 'none',
        imageOrientation: options.flipY ? 'flipY' : 'from-image',
    });
}

/** A picture file as pixels: PNG exactly, the others through the browser (see above). / Файл картинки пикселями: PNG точно, остальные через браузер. */
export async function decodePicture(bytes: Uint8Array): Promise<Picture> {
    const format = formatOf(bytes);
    if (format === 'png') return decodePng(bytes);
    const bitmap = await readBitmap(bytes);
    try {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const g = canvas.getContext('2d', { willReadFrequently: true });
        if (!g) throw new Error('no 2D canvas to read the picture through');
        g.drawImage(bitmap, 0, 0);
        const data = g.getImageData(0, 0, bitmap.width, bitmap.height).data;
        return { width: bitmap.width, height: bitmap.height, rgba: new Uint8Array(data.buffer, data.byteOffset, data.byteLength) };
    } finally {
        bitmap.close();
    }
}
