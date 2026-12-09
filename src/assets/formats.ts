/**
 * The file formats a game loads, ONE row each: the media type and what the first bytes of a file of it look like. The bytes decide, not the name: a
 * `body.webp` that is really a PNG, or an HTML page of "not found" served for a missing file, is caught before it is decoded.
 * Форматы файлов, которые грузит игра, по ОДНОЙ строке: тип и как выглядят первые байты. Решают байты, а не имя: `body.webp`, который на деле PNG, или
 * страница «не найдено», отданная вместо файла, ловятся до разбора.
 */

const ascii = (b: Uint8Array, from: number, to: number): string => String.fromCharCode(...b.subarray(from, to));

export interface FileFormat {
    readonly mime: string;
    /** The first bytes are of this format. / Первые байты этого формата. */
    is(bytes: Uint8Array): boolean;
}

export const FORMATS = {
    png: { mime: 'image/png', is: (b) => b[0] === 0x89 && ascii(b, 1, 8) === 'PNG\r\n\u001a\n' },
    webp: { mime: 'image/webp', is: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP' },
    jpg: { mime: 'image/jpeg', is: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
    ogg: { mime: 'audio/ogg', is: (b) => ascii(b, 0, 4) === 'OggS' },
    // a tag `ID3`, or a frame header: eleven bits of sync / тег `ID3` или заголовок кадра: одиннадцать бит синхронизации
    mp3: { mime: 'audio/mpeg', is: (b) => ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && ((b[1] ?? 0) & 0xe0) === 0xe0) },
    wav: { mime: 'audio/wav', is: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE' },
    woff2: { mime: 'font/woff2', is: (b) => ascii(b, 0, 4) === 'wOF2' },
    glb: { mime: 'model/gltf-binary', is: (b) => ascii(b, 0, 4) === 'glTF' },
    // text that opens an object or a list, after spaces and a byte-order mark / текст, открывающий объект или список, после пробелов и метки порядка байт
    json: {
        mime: 'application/json',
        is: (b) => {
            let i = b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf ? 3 : 0;
            while (i < b.length && (b[i] === 0x20 || b[i] === 0x09 || b[i] === 0x0a || b[i] === 0x0d)) i++;
            return b[i] === 0x7b || b[i] === 0x5b;
        },
    },
} satisfies Record<string, FileFormat>;

export type FormatId = keyof typeof FORMATS;

/** The format the bytes are in, or null. / Формат, в котором байты, или null. */
export function formatOf(bytes: Uint8Array): FormatId | null {
    for (const id of Object.keys(FORMATS) as FormatId[]) if (FORMATS[id].is(bytes)) return id;
    return null;
}

/** The format a file's name says (`a/b.WEBP` → `webp`, `jpeg` → `jpg`), or null. / Формат по имени файла, или null. */
export function formatOfName(name: string): FormatId | null {
    const ext = /\.([a-z0-9]+)(?:[?#].*)?$/i.exec(name)?.[1]?.toLowerCase();
    const id = ext === 'jpeg' ? 'jpg' : ext;
    return id && id in FORMATS ? (id as FormatId) : null;
}
