/**
 * Loading a set of files at once: every file is fetched in parallel, checked by its first bytes and read the way its request asks (bytes, text, JSON,
 * pixels, a bitmap for a texture). Progress goes by files. Nothing half-loaded comes back: if any file fails, the whole load fails with ONE error that names
 * every file that failed and why, so a missing picture and a broken JSON are seen together.
 * Загрузка набора файлов разом: каждый файл берётся параллельно, проверяется по первым байтам и читается так, как просит запрос (байты, текст, JSON,
 * пиксели, битмап для текстуры). Прогресс идёт по файлам. Наполовину загруженного не возвращается: если какой-то файл не загрузился, падает вся загрузка
 * с ОДНОЙ ошибкой, которая называет каждый неудавшийся файл и причину, так что пропавшая картинка и сломанный JSON видны вместе.
 */
import { FORMATS, formatOf, formatOfName, type FormatId } from './formats.js';
import { decodePicture, readBitmap, type Picture } from './picture.js';

export type AssetRequest =
    | { url: string; read: 'bytes' }
    | { url: string; read: 'text' }
    | { url: string; read: 'json' }
    | { url: string; read: 'picture' }
    | { url: string; read: 'bitmap'; flipY?: boolean; premultiply?: boolean };

type ResultOf<R extends AssetRequest> = R['read'] extends 'bytes'
    ? Uint8Array
    : R['read'] extends 'text'
      ? string
      : R['read'] extends 'json'
        ? unknown
        : R['read'] extends 'picture'
          ? Picture
          : ImageBitmap;

export type Loaded<T extends Record<string, AssetRequest>> = { [K in keyof T]: ResultOf<T[K]> };

export interface AssetFailure {
    key: string;
    url: string;
    reason: string;
}

/** Every file that did not load, in one error. / Все файлы, что не загрузились, одной ошибкой. */
export class AssetLoadError extends Error {
    constructor(readonly failures: readonly AssetFailure[]) {
        super(`${failures.length} file(s) did not load:\n${failures.map((f) => `  ${f.key} (${f.url}): ${f.reason}`).join('\n')}`);
        this.name = 'AssetLoadError';
    }
}

export interface LoadOptions {
    /** Called after each file, and once with 0 before the first. / Зовётся после каждого файла и раз с 0 до первого. */
    onProgress?: (done: number, total: number) => void;
    fetch?: typeof fetch;
}

async function readOne(r: AssetRequest, get: typeof fetch): Promise<unknown> {
    const res = await get(r.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (r.read === 'bytes') return bytes;
    // the bytes must be what the name says (a dev server answers a missing file with its page) / байты должны быть тем, что говорит имя (dev-сервер отвечает на пропавший файл своей страницей)
    const named: FormatId | null = formatOfName(r.url);
    const found = formatOf(bytes);
    if (named && !FORMATS[named].is(bytes)) throw new Error(`the name says ${named}, the bytes are ${found ?? 'not a known format'}`);
    if (r.read === 'text') return new TextDecoder().decode(bytes);
    if (r.read === 'json') return JSON.parse(new TextDecoder().decode(bytes));
    if (r.read === 'picture') return decodePicture(bytes);
    return readBitmap(bytes, { flipY: r.flipY, premultiply: r.premultiply });
}

/** Load every request; the result has the same keys. / Загрузить каждый запрос; у результата те же ключи. */
export async function loadAll<T extends Record<string, AssetRequest>>(requests: T, options: LoadOptions = {}): Promise<Loaded<T>> {
    const get = options.fetch ?? fetch;
    const keys = Object.keys(requests);
    let done = 0;
    options.onProgress?.(0, keys.length);
    const failures: AssetFailure[] = [];
    const out: Record<string, unknown> = {};
    await Promise.all(
        keys.map(async (key) => {
            const r = requests[key]!;
            try {
                out[key] = await readOne(r, get);
            } catch (e) {
                failures.push({ key, url: r.url, reason: e instanceof Error ? e.message : String(e) });
            }
            options.onProgress?.(++done, keys.length);
        }),
    );
    if (failures.length) {
        // a bitmap that did load is let go: nothing of a failed load is kept / загрузившийся битмап отпускается: от неудачной загрузки ничего не остаётся
        for (const v of Object.values(out)) if (typeof ImageBitmap !== 'undefined' && v instanceof ImageBitmap) v.close();
        failures.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key));
        throw new AssetLoadError(failures);
    }
    return out as Loaded<T>;
}
