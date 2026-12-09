/**
 * The three side of loaded files: a texture from a bitmap, and sending textures to the card before the first frame, so a picture does not cost the frame it
 * first appears in. A bitmap can be shared by several scenes (each with its own renderer); each makes its own texture of it and disposes that, never the
 * bitmap: a texture remembers every renderer it was sent to until it is disposed.
 * Сторона three у загруженных файлов: текстура из битмапа и отправка текстур на карту до первого кадра, чтобы картинка не стоила кадра, в котором она
 * впервые появилась. Один битмап могут делить несколько сцен (у каждой свой рендерер); каждая делает из него свою текстуру и возвращает её, а не битмап:
 * текстура помнит каждый рендерер, которому её отправили, пока её не вернут.
 */
import { SRGBColorSpace, Texture, type ColorSpace, type Material, type Object3D, type WebGLRenderer } from 'three';

export interface TextureOptions {
    /** sRGB for a picture (default), '' for data (heights, normals). / sRGB для картинки (по умолчанию), '' для данных. */
    colorSpace?: ColorSpace;
    anisotropy?: number;
}

/**
 * A texture of a bitmap read with `flipY` (load.ts: `{ read: 'bitmap', flipY: true }`), the way `TextureLoader` lays a picture: a bitmap is not flipped by three.
 * Текстура из битмапа, прочитанного с `flipY`, так, как кладёт картинку `TextureLoader`: битмап three не переворачивает.
 */
export function textureOf(bitmap: ImageBitmap, options: TextureOptions = {}): Texture {
    const t = new Texture(bitmap);
    t.flipY = false;
    t.colorSpace = options.colorSpace ?? SRGBColorSpace;
    if (options.anisotropy) t.anisotropy = options.anisotropy;
    t.needsUpdate = true;
    return t;
}

const isPicture = (v: unknown): v is Texture => {
    const t = v as (Texture & { isRenderTargetTexture?: boolean; isDepthTexture?: boolean; isFramebufferTexture?: boolean }) | null;
    // only textures with pixels of their own: a render target's is made by drawing into it / только текстуры со своими пикселями: у цели отрисовки они рисуются
    return !!t?.isTexture && !t.isRenderTargetTexture && !t.isDepthTexture && !t.isFramebufferTexture && t.source?.data != null;
};

/**
 * The textures with pictures of their own that the meshes under `root` draw with: the maps of their materials and the textures in the uniforms of shader
 * materials. For `uploadTextures` before the first frame.
 * Текстуры со своими картинками, которыми рисуют сетки под `root`: карты их материалов и текстуры в uniform-ах шейдерных материалов. Для `uploadTextures` до
 * первого кадра.
 */
export function texturesOf(root: Object3D): Set<Texture> {
    const out = new Set<Texture>();
    const take = (m: Material): void => {
        for (const v of Object.values(m)) if (isPicture(v)) out.add(v);
        const uniforms = (m as Material & { uniforms?: Record<string, { value: unknown }> }).uniforms;
        if (uniforms) for (const u of Object.values(uniforms)) if (isPicture(u?.value)) out.add(u.value);
    };
    root.traverse((o) => {
        const m = (o as Object3D & { material?: Material | Material[] }).material;
        if (Array.isArray(m)) m.forEach(take);
        else if (m) take(m);
    });
    return out;
}

/** Send the textures to the card now. / Отправить текстуры на карту сейчас. */
export function uploadTextures(renderer: WebGLRenderer, textures: Iterable<Texture>): void {
    for (const t of textures) renderer.initTexture(t);
}
