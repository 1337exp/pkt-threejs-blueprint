/// <reference types="node" />
/**
 * Node only (not exported from index.ts): turning the source pictures into the files a game loads. A source is kept as it was drawn (PNG, JPG); the game gets
 * a webp made from it by ffmpeg, by the rule of its folder (lossless for pixel art, a quality for painted textures). A file is made again only when its source
 * is newer, so it is cheap to run at every start of a dev server and before a build. Files beside the pictures (`*.json` of a figure) are copied.
 * Только Node (не экспортируется из index.ts): исходные картинки превращаются в файлы, которые грузит игра. Исходник хранится, как нарисован (PNG, JPG);
 * игра получает webp, сделанный из него ffmpeg по правилу его папки (без потерь для пиксель-арта, с качеством для рисованных текстур). Файл делается заново,
 * только если исходник новее, так что это дёшево запускать при каждом старте dev-сервера и перед сборкой. Файлы рядом с картинками (`*.json` фигурки)
 * копируются.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

export interface ConvertRule {
    /** The folder of the sources. / Папка исходников. */
    from: string;
    /** The folder of the files the game loads. / Папка файлов, которые грузит игра. */
    to: string;
    /** How ffmpeg writes the webp: `{ lossless: true }` or `{ quality: 80 }`. / Как ffmpeg пишет webp. */
    webp: { lossless: true } | { quality: number };
    /**
     * The longest side of a made picture, in pixels; a bigger source is scaled down (aspect kept), a smaller one is left as it is. A painting of
     * 1536 px for a sprite that is 400 px on the screen costs four times the memory of what is seen.
     * Самая длинная сторона сделанной картинки в пикселях; исходник больше уменьшается (с сохранением пропорций), меньше остаётся как есть. Рисунок в
     * 1536 px для спрайта, который на экране 400 px, стоит вчетверо больше памяти, чем видно.
     */
    maxSize?: number;
    /** Extensions copied as they are (`.json`). / Расширения, которые копируются как есть. */
    copy?: readonly string[];
}

const PICTURES = new Set(['.png', '.jpg', '.jpeg', '.webp']);

export interface ConvertResult {
    made: string[];
    /** Outputs that are there but could not be made again (no ffmpeg): they are used as they are. / Выходы, которые есть, но не пересобраны (нет ffmpeg). */
    stale: string[];
}

const newer = (src: string, dst: string): boolean => !existsSync(dst) || statSync(src).mtimeMs > statSync(dst).mtimeMs;

/** The ffmpeg arguments of one picture. / Аргументы ffmpeg одной картинки. */
export function ffmpegArgs(src: string, dst: string, webp: ConvertRule['webp'], maxSize?: number): string[] {
    const how = 'lossless' in webp ? ['-lossless', '1'] : ['-quality', String(webp.quality)];
    // never up: min() keeps a smaller side, "decrease" keeps the aspect / никогда не увеличивать: min() оставляет меньшую сторону, decrease держит пропорции
    const scale = maxSize ? ['-vf', `scale='min(iw,${maxSize})':'min(ih,${maxSize})':force_original_aspect_ratio=decrease:flags=lanczos`] : [];
    // the alpha channel of the source stays; -compression_level 6 is the slowest and smallest / альфа исходника остаётся; 6 медленнее всего и меньше всего
    return ['-y', '-loglevel', 'error', '-i', src, ...scale, '-c:v', 'libwebp', ...how, '-compression_level', '6', dst];
}

/** Bring the outputs of every rule up to date; paths are relative to `root`. / Обновить выходы каждого правила; пути от `root`. */
export function convertAssets(root: string, rules: readonly ConvertRule[], ffmpeg = process.env.FFMPEG || 'ffmpeg'): ConvertResult {
    const out: ConvertResult = { made: [], stale: [] };
    for (const rule of rules) {
        const from = join(root, rule.from);
        if (!existsSync(from)) continue;
        const to = join(root, rule.to);
        for (const name of readdirSync(from)) {
            const src = join(from, name);
            if (!statSync(src).isFile()) continue;
            const ext = extname(name).toLowerCase();
            const base = name.slice(0, name.length - ext.length);
            if (rule.copy?.includes(ext)) {
                const dst = join(to, name);
                if (!newer(src, dst)) continue;
                mkdirSync(to, { recursive: true });
                copyFileSync(src, dst);
                out.made.push(relative(root, dst));
            } else if (PICTURES.has(ext)) {
                const dst = join(to, `${base}.webp`);
                if (!newer(src, dst)) continue;
                mkdirSync(to, { recursive: true });
                try {
                    execFileSync(ffmpeg, ffmpegArgs(src, dst, rule.webp, rule.maxSize), { stdio: ['ignore', 'ignore', 'pipe'], timeout: 120_000 });
                    out.made.push(relative(root, dst));
                } catch (e) {
                    const missing = (e as NodeJS.ErrnoException).code === 'ENOENT';
                    if (missing && existsSync(dst)) {
                        out.stale.push(relative(root, dst));
                        continue;
                    }
                    const why = missing ? `no ffmpeg (${ffmpeg}); put it in PATH or set FFMPEG` : String((e as { stderr?: Buffer }).stderr ?? e).trim();
                    throw new Error(`${relative(root, src)} -> ${relative(root, dst)}: ${why}`);
                }
            }
        }
    }
    return out;
}
