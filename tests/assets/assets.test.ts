import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { convertAssets, ffmpegArgs } from '../../src/assets/convert.js';
import { AssetLoadError, decodePng, encodePng, formatOf, formatOfName, loadAll, readBitmap } from '../../src/assets/index.js';

const text = (s: string) => new TextEncoder().encode(s);

/** A fetch over a map of address → bytes; a missing address is a 404 page, as a dev server gives. / fetch по карте адрес → байты; нет адреса: страница 404. */
const fakeFetch =
    (files: Record<string, Uint8Array>): typeof fetch =>
    async (input) => {
        const bytes = files[String(input)];
        return bytes ? new Response(bytes as Uint8Array<ArrayBuffer>) : new Response('<!doctype html>not found', { status: 404 });
    };

describe('formats', () => {
    it('knows a file by its first bytes, not its name', async () => {
        const png = await encodePng({ width: 1, height: 1, rgba: new Uint8Array(4) });
        expect(formatOf(png)).toBe('png');
        expect(formatOf(text('RIFF\0\0\0\0WEBPVP8L'))).toBe('webp');
        expect(formatOf(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpg');
        expect(formatOf(text('﻿  \n{"a":1}'))).toBe('json');
        expect(formatOf(text('<!doctype html>'))).toBe(null);
        expect(formatOfName('local/assets/figures/Body.WEBP?v=2')).toBe('webp');
        expect(formatOfName('a/crate.jpeg')).toBe('jpg');
        expect(formatOfName('notes.txt')).toBe(null);
    });
});

describe('loadAll', () => {
    it('reads every file the way its request asks, with progress by files', async () => {
        const seen: string[] = [];
        const got = await loadAll(
            { a: { url: 'a.json', read: 'json' }, b: { url: 'b.txt', read: 'text' }, c: { url: 'c.bin', read: 'bytes' } },
            { fetch: fakeFetch({ 'a.json': text('{"x":2}'), 'b.txt': text('hi'), 'c.bin': Uint8Array.from([1, 2]) }), onProgress: (d, t) => seen.push(`${d}/${t}`) },
        );
        expect(got.a).toEqual({ x: 2 });
        expect(got.b).toBe('hi');
        expect([...got.c]).toEqual([1, 2]);
        expect(seen).toEqual(['0/3', '1/3', '2/3', '3/3']);
    });

    it('fails whole, with every file that failed named in one error', async () => {
        const files = { 'ok.json': text('{}'), 'broken.json': text('{"x":'), 'fake.webp': text('<!doctype html>') };
        const load = loadAll(
            {
                ok: { url: 'ok.json', read: 'json' },
                gone: { url: 'gone.png', read: 'picture' },
                broken: { url: 'broken.json', read: 'json' },
                fake: { url: 'fake.webp', read: 'picture' },
            },
            { fetch: fakeFetch(files) },
        );
        const e = (await load.catch((x: unknown) => x)) as AssetLoadError;
        expect(e).toBeInstanceOf(AssetLoadError);
        expect(e.failures.map((f) => f.key)).toEqual(['gone', 'broken', 'fake']);
        expect(e.failures[0]!.reason).toBe('HTTP 404');
        expect(e.failures[2]!.reason).toMatch(/the name says webp, the bytes are not a known format/);
        expect(e.message).toMatch(/3 file\(s\) did not load/);
    });

    it('reads a PNG picture exactly', async () => {
        const rgba = Uint8Array.from({ length: 3 * 2 * 4 }, (_, i) => (i * 37) % 256);
        const png = await encodePng({ width: 3, height: 2, rgba });
        const got = await loadAll({ p: { url: 'p.png', read: 'picture' } }, { fetch: fakeFetch({ 'p.png': png }) });
        expect([got.p.width, got.p.height]).toEqual([3, 2]);
        expect([...got.p.rgba]).toEqual([...rgba]);
    });
});

let ffmpeg = true;
try {
    execFileSync(process.env.FFMPEG || 'ffmpeg', ['-version'], { stdio: 'ignore' });
} catch {
    ffmpeg = false;
}

describe.skipIf(!ffmpeg)('convertAssets', () => {
    it('makes a webp of each source picture, copies the files beside it, and makes nothing again until a source is newer', async () => {
        const root = mkdtempSync(join(tmpdir(), 'assets-'));
        try {
            mkdirSync(join(root, 'art'));
            const rgba = new Uint8Array(4 * 4 * 4).fill(255);
            writeFileSync(join(root, 'art', 'body.png'), await encodePng({ width: 4, height: 4, rgba }));
            writeFileSync(join(root, 'art', 'body.json'), '{}');
            writeFileSync(join(root, 'art', 'notes.txt'), 'left alone');
            const rules = [{ from: 'art', to: 'out', webp: { lossless: true as const }, copy: ['.json'] }];
            const first = convertAssets(root, rules);
            expect(first.made.map((p) => p.replaceAll('\\', '/')).sort()).toEqual(['out/body.json', 'out/body.webp']);
            expect(formatOf(readFileSync(join(root, 'out', 'body.webp')))).toBe('webp');
            expect(convertAssets(root, rules).made).toEqual([]);
            // the source drawn again: only its picture is made again / исходник перерисован: заново делается только его картинка
            const later = statSync(join(root, 'out', 'body.webp')).mtimeMs / 1000 + 5;
            utimesSync(join(root, 'art', 'body.png'), later, later);
            expect(convertAssets(root, rules).made.map((p) => p.replaceAll('\\', '/'))).toEqual(['out/body.webp']);
        } finally {
            rmSync(join(root, 'art'), { recursive: true, force: true });
            rmSync(join(root, 'out'), { recursive: true, force: true });
            rmSync(root, { recursive: true, force: true });
        }
    });
});

describe('ffmpegArgs', () => {
    it('scales down only past maxSize, keeping the aspect; no scale filter without it', () => {
        const args = ffmpegArgs('a.png', 'a.webp', { quality: 80 }, 1024);
        expect(args.slice(args.indexOf('-vf'), args.indexOf('-vf') + 2)).toEqual(['-vf', "scale='min(iw,1024)':'min(ih,1024)':force_original_aspect_ratio=decrease:flags=lanczos"]);
        expect(args.indexOf('-vf')).toBeGreaterThan(args.indexOf('-i'));
        expect(ffmpegArgs('a.png', 'a.webp', { lossless: true })).not.toContain('-vf');
    });
});

describe.skipIf(!ffmpeg)('convertAssets maxSize', () => {
    it('a picture bigger than maxSize comes out with its longest side at maxSize; a smaller one is left as it is', async () => {
        const root = mkdtempSync(join(tmpdir(), 'assets-'));
        try {
            mkdirSync(join(root, 'art'));
            writeFileSync(join(root, 'art', 'big.png'), await encodePng({ width: 8, height: 4, rgba: new Uint8Array(8 * 4 * 4).fill(200) }));
            writeFileSync(join(root, 'art', 'small.png'), await encodePng({ width: 2, height: 2, rgba: new Uint8Array(2 * 2 * 4).fill(200) }));
            convertAssets(root, [{ from: 'art', to: 'out', webp: { lossless: true }, maxSize: 4 }]);
            const size = async (name: string): Promise<[number, number]> => {
                const png = join(root, 'out', `${name}.png`);
                execFileSync(process.env.FFMPEG || 'ffmpeg', ['-y', '-loglevel', 'error', '-i', join(root, 'out', `${name}.webp`), png]);
                const p = await decodePng(readFileSync(png));
                return [p.width, p.height];
            };
            expect(await size('big')).toEqual([4, 2]);
            expect(await size('small')).toEqual([2, 2]);
        } finally {
            rmSync(root, { recursive: true, force: true });
        }
    });
});

describe('readBitmap', () => {
    it('asks the browser for premultiplied alpha only when told, never a colour conversion, and flips on request', async () => {
        const calls: ImageBitmapOptions[] = [];
        const was = globalThis.createImageBitmap;
        globalThis.createImageBitmap = ((_: Blob, o: ImageBitmapOptions) => (calls.push(o), Promise.resolve({} as ImageBitmap))) as typeof createImageBitmap;
        try {
            const png = await encodePng({ width: 1, height: 1, rgba: new Uint8Array(4) });
            await readBitmap(png);
            await readBitmap(png, { premultiply: true, flipY: true });
            await loadAll({ b: { url: 'b.png', read: 'bitmap', premultiply: true } }, { fetch: fakeFetch({ 'b.png': png }) });
        } finally {
            globalThis.createImageBitmap = was;
        }
        expect(calls.map((o) => [o.premultiplyAlpha, o.colorSpaceConversion, o.imageOrientation])).toEqual([
            ['none', 'none', 'from-image'],
            ['premultiply', 'none', 'flipY'],
            ['premultiply', 'none', 'from-image'],
        ]);
    });
});
