/**
 * Flat 2D pictures in a three scene: a creature, a prop, a background, drawn as a quad under an orthographic camera (or standing in 3D).
 * What every one of our 2D scenes wrote again: a size in world units from the picture's pixels, a pivot (feet, centre), an outline traced by alpha
 * (our art is drawn without one), a flash to a colour (a hit, a merge), a morph of the silhouette into a round blob, and grabbing by solid pixels only.
 * Плоские 2D-картинки в сцене three: существо, предмет, фон, нарисованные квадратом под ортографической камерой (или стоящие в 3D).
 * То, что каждая наша 2D-сцена писала заново: размер в единицах мира из пикселей картинки, опорная точка (ноги, центр), обводка по альфе
 * (наши рисунки без неё), вспышка в цвет (удар, слияние), превращение силуэта в круглый шарик и хватание только за плотные пиксели.
 *
 * Colour: the shader works in display (sRGB) values and blends them as a paint program does: the texture is not decoded to linear and the output is
 * not encoded again. Right for painted art on the default canvas; a scene that renders sprites into a linear target (bloom) must convert itself.
 * Цвет: шейдер работает в экранных (sRGB) значениях и смешивает их, как рисовалка: текстура не переводится в линейное, выход не кодируется заново.
 * Верно для рисованных картинок на обычном холсте; сцена, которая рисует спрайты в линейную цель (bloom), переводит сама.
 */
import {
    Color,
    LinearMipmapLinearFilter,
    LinearFilter,
    Mesh,
    NoColorSpace,
    NormalBlending,
    PlaneGeometry,
    ShaderMaterial,
    Texture,
    Vector2,
    Vector3,
    type ColorRepresentation,
    type OrthographicCamera,
} from 'three';
import { alphaMask, maskHit, type AlphaMask, type MaskOptions } from '../core/alpha-mask.js';
import { fitView, type FitMode, type Size } from '../core/fit.js';

/**
 * A texture for a sprite. An `ImageBitmap` must be read with `flipY` and `premultiply` (`loadAll`: `{ read: 'bitmap', flipY: true, premultiply: true }`),
 * because three changes neither for a bitmap; any other image (an `<img>`, a canvas) is flipped and premultiplied by WebGL on upload.
 * Mipmaps on: a creature is drawn at many sizes. Premultiplied, so a small mip has no dark fringe from the colour of transparent pixels.
 * Текстура для спрайта. `ImageBitmap` нужно читать с `flipY` и `premultiply` (`loadAll`: `{ read: 'bitmap', flipY: true, premultiply: true }`), потому что three
 * для битмапа не меняет ни того, ни другого; любую другую картинку (`<img>`, холст) переворачивает и домножает WebGL при загрузке.
 * С мипмапами: существо рисуется в разных размерах. Домноженная альфа: у мелкого мипа нет тёмной каймы от цвета прозрачных пикселей.
 */
export function spriteTexture(image: TexImageSource): Texture {
    const t = new Texture(image);
    const bitmap = typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap;
    t.flipY = !bitmap;
    t.premultiplyAlpha = !bitmap;
    t.colorSpace = NoColorSpace;
    t.generateMipmaps = true;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.needsUpdate = true;
    return t;
}

const vertexShader = /* glsl */ `
varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragmentShader = /* glsl */ `
uniform sampler2D map;
uniform vec3 tint;
uniform float opacity;
uniform vec3 flashColor;
uniform float flash;
uniform vec3 outlineColor;
uniform vec2 outlineWidth;
uniform float outlineOpacity;
uniform float outlineSoftness;
uniform float disk;
uniform float diskSoftness;
uniform float aspect;
varying vec2 vUv;

// outside the picture (the padding around it) is empty, not the clamped edge
// за картинкой (поле вокруг неё) пусто, а не растянутый край
float tapA(vec2 uv) {
    vec2 i = step(vec2(0.0), uv) * step(uv, vec2(1.0));
    return texture2D(map, uv).a * i.x * i.y;
}

void main() {
    vec2 inside = step(vec2(0.0), vUv) * step(vUv, vec2(1.0));
    vec4 c = texture2D(map, vUv) * inside.x * inside.y;
    float a = c.a;
    vec3 rgb = a > 0.0 ? c.rgb / a * tint : flashColor;

    if (outlineWidth.x > 0.0 && outlineOpacity > 0.0) {
        // three rings of taps; softness fades the outer ones, so the edge thins out instead of ending in a hard line
        // три кольца проб; мягкость гасит внешние, и край сходит на нет, а не обрывается жёсткой линией
        float outer = 0.0;
        for (int i = 0; i < 16; i++) {
            float t = float(i) * 0.39269908;
            outer = max(outer, tapA(vUv + vec2(cos(t), sin(t)) * outlineWidth));
        }
        float mid = 0.0;
        for (int i = 0; i < 12; i++) {
            float t = float(i) * 0.52359878 + 0.26179939;
            mid = max(mid, tapA(vUv + vec2(cos(t), sin(t)) * outlineWidth * 0.72));
        }
        float inner = 0.0;
        for (int i = 0; i < 8; i++) {
            float t = float(i) * 0.78539816 + 0.39269908;
            inner = max(inner, tapA(vUv + vec2(cos(t), sin(t)) * outlineWidth * 0.45));
        }
        float o = max(inner, max(mid * (1.0 - 0.55 * outlineSoftness), outer * (1.0 - outlineSoftness)));
        float total = max(a, o * outlineOpacity);
        rgb = mix(outlineColor, rgb, total > 0.0 ? a / total : 1.0);
        a = total;
    }

    rgb = mix(rgb, flashColor, flash);

    if (disk > 0.0) {
        // a round blob on the centre, its radius half the shorter side / круглый шарик в центре, радиус половина короткой стороны
        vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
        float r = 0.5 * min(aspect, 1.0);
        float d = length(p) / r;
        float blob = 1.0 - smoothstep(1.0 - diskSoftness, 1.0, d);
        float body = a;
        a = mix(a, blob, disk);
        // where the blob reaches past the body it is filled with the flash colour / где шарик выходит за тело, он залит цветом вспышки
        rgb = mix(flashColor, rgb, a > 0.0 ? clamp(body / a, 0.0, 1.0) : 1.0);
    }

    a *= opacity;
    gl_FragColor = vec4(rgb * a, a);
}`;

export interface SpriteLook {
    /** Multiplies the picture's colour (default white). / Множитель цвета картинки (по умолчанию белый). */
    tint?: ColorRepresentation;
    opacity?: number;
    /** The colour of a flash and of the blob (default white). / Цвет вспышки и шарика (по умолчанию белый). */
    flashColor?: ColorRepresentation;
    outlineColor?: ColorRepresentation;
    /** Outline width in pixels of the picture (0 is none). It must fit the sprite's `pad`. / Ширина обводки в пикселях картинки (0 без неё). Должна помещаться в `pad` спрайта. */
    outline?: number;
    /** 0..1, how opaque the outline is (default 1): a dark outline at 0.4 grounds a figure without the cut-out paper look. / 0..1, насколько обводка непрозрачна (по умолчанию 1): тёмная обводка на 0.4 держит фигуру без вида вырезанной бумаги. */
    outlineOpacity?: number;
    /** 0..1, how softly the outline fades outwards (default 0: a hard edge). / 0..1, насколько мягко обводка сходит наружу (по умолчанию 0: жёсткий край). */
    outlineSoftness?: number;
}

/**
 * The material of a sprite. Its effects are plain numbers to animate: `flash` 0..1 (to `flashColor`), `disk` 0..1 (the silhouette becomes a round blob),
 * `opacity`, the outline. Transparent, premultiplied, does not write depth: sprites are ordered by `renderOrder` or by distance.
 * Материал спрайта. Эффекты это простые числа для анимации: `flash` 0..1 (к `flashColor`), `disk` 0..1 (силуэт становится круглым шариком),
 * `opacity`, обводка. Прозрачный, с домноженной альфой, глубину не пишет: порядок спрайтов задаёт `renderOrder` или расстояние.
 */
export class SpriteMaterial extends ShaderMaterial {
    constructor(map: Texture, look: SpriteLook = {}) {
        super({
            vertexShader,
            fragmentShader,
            uniforms: {
                map: { value: map },
                tint: { value: new Color(look.tint ?? 0xffffff) },
                opacity: { value: look.opacity ?? 1 },
                flashColor: { value: new Color(look.flashColor ?? 0xffffff) },
                flash: { value: 0 },
                outlineColor: { value: new Color(look.outlineColor ?? 0xffffff) },
                outlineWidth: { value: new Vector2() },
                outlineOpacity: { value: look.outlineOpacity ?? 1 },
                outlineSoftness: { value: look.outlineSoftness ?? 0 },
                disk: { value: 0 },
                diskSoftness: { value: 0.08 },
                aspect: { value: 1 },
            },
            transparent: true,
            premultipliedAlpha: true,
            blending: NormalBlending,
            depthWrite: false,
            toneMapped: false,
        });
    }
    get map(): Texture {
        return this.uniforms.map!.value as Texture;
    }
    get flash(): number {
        return this.uniforms.flash!.value as number;
    }
    set flash(v: number) {
        this.uniforms.flash!.value = v;
    }
    get disk(): number {
        return this.uniforms.disk!.value as number;
    }
    set disk(v: number) {
        this.uniforms.disk!.value = v;
    }
    get spriteOpacity(): number {
        return this.uniforms.opacity!.value as number;
    }
    set spriteOpacity(v: number) {
        this.uniforms.opacity!.value = v;
    }
    get tint(): Color {
        return this.uniforms.tint!.value as Color;
    }
    get flashColor(): Color {
        return this.uniforms.flashColor!.value as Color;
    }
    get outlineColor(): Color {
        return this.uniforms.outlineColor!.value as Color;
    }
    get outlineOpacity(): number {
        return this.uniforms.outlineOpacity!.value as number;
    }
    set outlineOpacity(v: number) {
        this.uniforms.outlineOpacity!.value = Math.min(1, Math.max(0, v));
    }
    get outlineSoftness(): number {
        return this.uniforms.outlineSoftness!.value as number;
    }
    set outlineSoftness(v: number) {
        this.uniforms.outlineSoftness!.value = Math.min(1, Math.max(0, v));
    }
}

export interface SpriteOptions extends SpriteLook {
    /**
     * The size: give ONE of `height`, `width` (world units, the other side keeps the picture's aspect) or `pixelsPerUnit`. Default: 100 pixels a unit.
     * Размер: задай ОДНО из `height`, `width` (единицы мира, другая сторона по пропорциям картинки) или `pixelsPerUnit`. По умолчанию 100 пикселей на единицу.
     */
    height?: number;
    width?: number;
    pixelsPerUnit?: number;
    /** The pivot, 0..1 from the left and from the bottom of the picture. Default (0.5, 0): the feet. / Опорная точка, 0..1 слева и снизу картинки. По умолчанию (0.5, 0): ноги. */
    anchor?: { x: number; y: number };
    /** Empty pixels added around the picture for the outline to draw into (default: the outline's width + 1, or 0). / Пустое поле в пикселях вокруг картинки, куда рисуется обводка (по умолчанию ширина обводки + 1 или 0). */
    pad?: number;
    /** The solid pixels for `hits` (see `maskOfImage`). Without it the whole rectangle counts. / Плотные пиксели для `hits` (см. `maskOfImage`). Без неё считается весь прямоугольник. */
    mask?: AlphaMask;
}

const local = new Vector3();

/**
 * A picture on a quad. `size` is the picture in world units (without the pad), the origin is at `anchor`. The geometry is the sprite's own and goes
 * with `dispose()`; the texture is the caller's (one texture, many sprites).
 * Картинка на квадрате. `size` это картинка в единицах мира (без поля), начало координат в `anchor`. Геометрия своя у спрайта и уходит с `dispose()`;
 * текстура вызывающего (одна текстура, много спрайтов).
 */
export class Sprite2D extends Mesh<PlaneGeometry, SpriteMaterial> {
    readonly size: Size;
    readonly anchor: { x: number; y: number };
    /** Picture size in pixels. / Размер картинки в пикселях. */
    readonly pixels: Size;
    mask: AlphaMask | undefined;
    private readonly padPx: number;

    constructor(texture: Texture, options: SpriteOptions = {}) {
        const image = texture.image as { width?: number; height?: number } | null;
        const pw = image?.width ?? 0;
        const ph = image?.height ?? 0;
        if (!(pw > 0 && ph > 0)) throw new Error('Sprite2D: the texture has no image size yet (load it first)');
        const per = options.height ? ph / options.height : options.width ? pw / options.width : (options.pixelsPerUnit ?? 100);
        const outline = options.outline ?? 0;
        const pad = Math.max(0, options.pad ?? (outline > 0 ? Math.ceil(outline) + 1 : 0));
        const anchor = { x: options.anchor?.x ?? 0.5, y: options.anchor?.y ?? 0 };
        const geometry = quad(pw, ph, pad, anchor, per);
        super(geometry, new SpriteMaterial(texture, options));
        this.pixels = { width: pw, height: ph };
        this.size = { width: pw / per, height: ph / per };
        this.anchor = anchor;
        this.mask = options.mask;
        this.padPx = pad;
        this.material.uniforms.aspect!.value = pw / ph;
        this.setOutline(outline);
    }

    /** Outline width in picture pixels, clamped to the pad. / Ширина обводки в пикселях картинки, не больше поля. */
    setOutline(px: number, color?: ColorRepresentation): void {
        const w = Math.min(Math.max(px, 0), this.padPx);
        (this.material.uniforms.outlineWidth!.value as Vector2).set(w / this.pixels.width, w / this.pixels.height);
        if (color !== undefined) this.material.outlineColor.set(color);
    }

    /**
     * The point (world) as `u, v` over the picture (0..1 from the left and the bottom), or null when the sprite cannot be inverted (scale 0).
     * Точка мира как `u, v` по картинке (0..1 слева и снизу), или null, если спрайт не обратить (масштаб 0).
     */
    uvOf(world: { x: number; y: number; z: number }, out: Vector2 = new Vector2()): Vector2 | null {
        this.updateWorldMatrix(true, false);
        const e = this.matrixWorld.elements;
        const det = e[0]! * e[5]! - e[1]! * e[4]!;
        if (!det) return null;
        local.set(world.x, world.y, world.z);
        this.worldToLocal(local);
        return out.set(local.x / this.size.width + this.anchor.x, local.y / this.size.height + this.anchor.y);
    }

    /**
     * Does the world point fall on the sprite: on a solid cell of `mask`, or anywhere in the picture's rectangle without one. Invisible sprites never hit.
     * Попадает ли точка мира в спрайт: в плотную клетку `mask` или в любое место прямоугольника картинки, если маски нет. Невидимый спрайт не попадает.
     */
    hits(world: { x: number; y: number; z: number }): boolean {
        if (!this.visible) return false;
        const uv = this.uvOf(world, hitUv);
        if (!uv) return false;
        if (this.mask) return maskHit(this.mask, uv.x, uv.y);
        return uv.x >= 0 && uv.x <= 1 && uv.y >= 0 && uv.y <= 1;
    }

    /** Frees the geometry and the material, not the texture. / Освобождает геометрию и материал, но не текстуру. */
    dispose(): void {
        this.geometry.dispose();
        this.material.dispose();
    }
}

const hitUv = new Vector2();

/** The quad of a sprite: pivot at the origin, UVs past 0..1 over the pad. / Квадрат спрайта: опорная точка в начале координат, UV за 0..1 на поле. */
function quad(pw: number, ph: number, pad: number, anchor: { x: number; y: number }, per: number): PlaneGeometry {
    const w = (pw + 2 * pad) / per;
    const h = (ph + 2 * pad) / per;
    const g = new PlaneGeometry(w, h);
    g.translate((0.5 - anchor.x) * (pw / per), (0.5 - anchor.y) * (ph / per), 0);
    const uv = g.attributes.uv!;
    const pu = pad / pw;
    const pv = pad / ph;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (1 + 2 * pu) - pu, uv.getY(i) * (1 + 2 * pv) - pv);
    return g;
}

/**
 * The solid pixels of an image (a bitmap, an `<img>`, a canvas) as a mask for `Sprite2D.hits`. Drawn once at a small size; `flipY` says the image is
 * a bitmap read upside down for a texture (so its rows already go from the bottom).
 * Плотные пиксели картинки (битмап, `<img>`, холст) маской для `Sprite2D.hits`. Рисуется один раз в малом размере; `flipY` говорит, что картинка это битмап,
 * прочитанный вверх ногами для текстуры (значит, строки уже снизу).
 */
export function maskOfImage(image: CanvasImageSource & { width: number; height: number }, options: MaskOptions & { flipY?: boolean } = {}): AlphaMask {
    const maxSide = options.maxSide ?? 128;
    // twice the mask's size, so a cell still sees several pixels / вдвое больше маски, чтобы клетка видела несколько пикселей
    const k = Math.min(1, (2 * maxSide) / Math.max(image.width, image.height));
    const w = Math.max(1, Math.round(image.width * k));
    const h = Math.max(1, Math.round(image.height * k));
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!g) throw new Error('maskOfImage: no 2D canvas');
    g.drawImage(image, 0, 0, w, h);
    const data = g.getImageData(0, 0, w, h).data;
    return alphaMask(data, w, h, { maxSide, threshold: options.threshold, bottomUp: options.flipY ?? options.bottomUp });
}

/**
 * Fit an orthographic camera so that the frame `design` (world units, centred on the camera) is seen by `mode` in a view of `view` pixels.
 * Returns the part of the world that is seen. Call it from `bindResize`.
 * Вписать ортографическую камеру так, чтобы кадр `design` (единицы мира, по центру камеры) был виден по `mode` в окне размером `view` пикселей.
 * Возвращает видимую часть мира. Звать из `bindResize`.
 */
export function fitOrtho(camera: OrthographicCamera, view: Size, design: Size, mode: FitMode = 'contain'): Size {
    const seen = fitView(view, design, mode);
    camera.left = -seen.width / 2;
    camera.right = seen.width / 2;
    camera.top = seen.height / 2;
    camera.bottom = -seen.height / 2;
    camera.updateProjectionMatrix();
    return seen;
}
