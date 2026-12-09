/**
 * PNG, as much of it as a sheet of pixels needs: 8 bits per channel, colour with alpha, no interlace. Read and written exactly, byte for byte, the same
 * way in a browser and in Node; a canvas would multiply alpha in and lose a little of every half-transparent pixel. Other files go through
 * `decodePicture` (picture.ts).
 *
 * PNG ровно в том объёме, что нужен листу пикселей: 8 бит на канал, цвет с прозрачностью, без чересстрочности. Читается и пишется точно, байт в байт,
 * одинаково в браузере и в Node; холст домножил бы альфу и потерял бы понемногу в каждом полупрозрачном пикселе. Остальные файлы идут через
 * `decodePicture` (picture.ts).
 */
import type { Picture } from './picture.js';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

let table: Uint32Array | null = null;
function crc32(bytes: Uint8Array, from: number, to: number): number {
    if (!table) {
        table = new Uint32Array(256);
        for (let n = 0; n < 256; n++) {
            let c = n;
            for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
            table[n] = c >>> 0;
        }
    }
    let c = 0xffffffff;
    for (let i = from; i < to; i++) c = table[(c ^ bytes[i]!) & 255]! ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
}

async function through(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
    const piped = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(stream);
    return new Uint8Array(await new Response(piped).arrayBuffer());
}

/** Write a picture as a PNG file. / Записать картинку файлом PNG. */
export async function encodePng(picture: Picture): Promise<Uint8Array> {
    const { width, height, rgba } = picture;
    if (rgba.length !== width * height * 4) throw new Error(`a picture of ${width}×${height} needs ${width * height * 4} bytes, got ${rgba.length}`);
    // every row begins with the byte "no filter" / каждая строка начинается с байта «без фильтра»
    const raw = new Uint8Array((width * 4 + 1) * height);
    for (let y = 0; y < height; y++) raw.set(rgba.subarray(y * width * 4, (y + 1) * width * 4), y * (width * 4 + 1) + 1);
    const packed = await through(raw, new CompressionStream('deflate'));

    const header = new Uint8Array(13);
    const h = new DataView(header.buffer);
    h.setUint32(0, width);
    h.setUint32(4, height);
    header.set([8, 6, 0, 0, 0], 8);
    const chunks: [string, Uint8Array][] = [
        ['IHDR', header],
        ['IDAT', packed],
        ['IEND', new Uint8Array(0)],
    ];
    const out = new Uint8Array(8 + chunks.reduce((sum, [, data]) => sum + 12 + data.length, 0));
    out.set(SIGNATURE);
    const view = new DataView(out.buffer);
    let at = 8;
    for (const [name, data] of chunks) {
        view.setUint32(at, data.length);
        for (let i = 0; i < 4; i++) out[at + 4 + i] = name.charCodeAt(i);
        out.set(data, at + 8);
        view.setUint32(at + 8 + data.length, crc32(out, at + 4, at + 8 + data.length));
        at += 12 + data.length;
    }
    return out;
}

/**
 * Undo the filters of the rows in place: `raw` is `height` rows of one filter byte and `stride` bytes. Returns the rows without the filter bytes.
 * Снять фильтры строк на месте: `raw` это `height` строк из байта фильтра и `stride` байт. Возвращает строки без байтов фильтра.
 */
export function unfilter(raw: Uint8Array, stride: number, height: number, pixel = 4): Uint8Array {
    if (raw.length < (stride + 1) * height) throw new Error('the picture inside the PNG is cut short');
    const out = new Uint8Array(stride * height);
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (stride + 1)]!;
        const from = y * (stride + 1) + 1;
        const to = y * stride;
        for (let x = 0; x < stride; x++) {
            const left = x >= pixel ? out[to + x - pixel]! : 0;
            const up = y > 0 ? out[to + x - stride]! : 0;
            const corner = x >= pixel && y > 0 ? out[to + x - stride - pixel]! : 0;
            let guess = 0;
            if (filter === 1) guess = left;
            else if (filter === 2) guess = up;
            else if (filter === 3) guess = (left + up) >> 1;
            else if (filter === 4) {
                const p = left + up - corner;
                const a = Math.abs(p - left);
                const b = Math.abs(p - up);
                const c = Math.abs(p - corner);
                guess = a <= b && a <= c ? left : b <= c ? up : corner;
            } else if (filter !== 0) throw new Error(`row ${y} of the PNG has an unknown filter ${filter}`);
            out[to + x] = (raw[from + x]! + guess) & 255;
        }
    }
    return out;
}

/** Read a PNG file. Says what is wrong with a file it cannot read. / Прочитать файл PNG. Говорит, что не так с файлом, который не может прочитать. */
export async function decodePng(bytes: Uint8Array): Promise<Picture> {
    if (bytes.length < 8 || SIGNATURE.some((b, i) => bytes[i] !== b)) throw new Error('not a PNG file');
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let width = 0;
    let height = 0;
    const data: Uint8Array[] = [];
    let at = 8;
    let ended = false;
    while (at + 12 <= bytes.length && !ended) {
        const length = view.getUint32(at);
        const name = String.fromCharCode(bytes[at + 4]!, bytes[at + 5]!, bytes[at + 6]!, bytes[at + 7]!);
        if (at + 12 + length > bytes.length) throw new Error(`the PNG is cut short inside "${name}"`);
        if (view.getUint32(at + 8 + length) !== crc32(bytes, at + 4, at + 8 + length)) throw new Error(`the PNG is damaged: "${name}" does not match its checksum`);
        if (name === 'IHDR') {
            width = view.getUint32(at + 8);
            height = view.getUint32(at + 12);
            const [depth, colour, , , interlace] = bytes.subarray(at + 16, at + 21);
            if (depth !== 8 || colour !== 6) throw new Error(`the PNG must be 8 bits per channel with alpha (RGBA); this one has depth ${depth} and colour type ${colour}`);
            if (interlace !== 0) throw new Error('an interlaced PNG is not read; save it without interlace');
        } else if (name === 'IDAT') data.push(bytes.subarray(at + 8, at + 8 + length));
        else if (name === 'IEND') ended = true;
        at += 12 + length;
    }
    if (!ended) throw new Error('the PNG is cut short: it has no end');
    if (width === 0 || height === 0) throw new Error('the PNG has no header');
    const packed = new Uint8Array(data.reduce((sum, d) => sum + d.length, 0));
    let to = 0;
    for (const d of data) {
        packed.set(d, to);
        to += d.length;
    }
    const raw = await through(packed, new DecompressionStream('deflate'));
    return { width, height, rgba: unfilter(raw, width * 4, height) };
}
