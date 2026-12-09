import { describe, expect, it } from 'vitest';
import { NoColorSpace, OrthographicCamera, Texture, Vector2, Vector3 } from 'three';
import { alphaMask } from '../../src/core/alpha-mask';
import { Sprite2D, fitOrtho, spriteTexture } from '../../src/three/sprite';

const texture = (width: number, height: number): Texture => new Texture({ width, height } as unknown as HTMLImageElement);

describe('spriteTexture', () => {
    it('an image that is not a bitmap is flipped and premultiplied by WebGL; colour stays display values; mipmaps on', () => {
        const t = spriteTexture({ width: 4, height: 4 } as unknown as HTMLCanvasElement);
        expect([t.flipY, t.premultiplyAlpha, t.colorSpace, t.generateMipmaps]).toEqual([true, true, NoColorSpace, true]);
    });
});

describe('Sprite2D', () => {
    it('sizes from height, width or pixels per unit, keeping the aspect', () => {
        expect(new Sprite2D(texture(200, 100), { height: 2 }).size).toEqual({ width: 4, height: 2 });
        expect(new Sprite2D(texture(200, 100), { width: 1 }).size).toEqual({ width: 1, height: 0.5 });
        expect(new Sprite2D(texture(200, 100)).size).toEqual({ width: 2, height: 1 });
    });

    it('the pivot is at the origin: feet by default, the centre when asked', () => {
        const feet = new Sprite2D(texture(200, 100), { pixelsPerUnit: 100 });
        feet.geometry.computeBoundingBox();
        expect(feet.geometry.boundingBox!.min.toArray()).toEqual([-1, 0, 0]);
        expect(feet.geometry.boundingBox!.max.toArray()).toEqual([1, 1, 0]);
        const centre = new Sprite2D(texture(200, 100), { anchor: { x: 0.5, y: 0.5 } });
        centre.geometry.computeBoundingBox();
        expect(centre.geometry.boundingBox!.min.toArray()).toEqual([-1, -0.5, 0]);
        const corner = new Sprite2D(texture(200, 100), { anchor: { x: 0, y: 1 } });
        corner.geometry.computeBoundingBox();
        expect(corner.geometry.boundingBox!.min.toArray()).toEqual([0, -1, 0]);
        expect(corner.uvOf(new Vector3(0, 0, 0))!.toArray()).toEqual([0, 1]);
    });

    it('an outline grows the quad by the pad, and its UVs run past 0..1 over the pad only', () => {
        const s = new Sprite2D(texture(100, 100), { outline: 9 });
        s.geometry.computeBoundingBox();
        // pad = 10 px = 0.1 units on each side / поле 10 px = 0.1 единицы с каждой стороны
        expect(s.geometry.boundingBox!.min.x).toBeCloseTo(-0.6, 6);
        expect(s.geometry.boundingBox!.max.y).toBeCloseTo(1.1, 6);
        const us = Array.from({ length: 4 }, (_, i) => s.geometry.attributes.uv!.getX(i));
        expect(Math.min(...us)).toBeCloseTo(-0.1, 6);
        expect(Math.max(...us)).toBeCloseTo(1.1, 6);
        expect((s.material.uniforms.outlineWidth!.value as Vector2).x).toBeCloseTo(0.09, 6);
    });

    it('the outline is clamped to the pad (it would be cut by the quad)', () => {
        const s = new Sprite2D(texture(100, 100), { pad: 4 });
        s.setOutline(20);
        expect((s.material.uniforms.outlineWidth!.value as Vector2).x).toBeCloseTo(0.04, 6);
    });

    it('the outline has an opacity and a softness, both 0..1 (defaults: opaque and hard, as before)', () => {
        const plain = new Sprite2D(texture(100, 100), { outline: 4 });
        expect([plain.material.outlineOpacity, plain.material.outlineSoftness]).toEqual([1, 0]);
        const soft = new Sprite2D(texture(100, 100), { outline: 4, outlineOpacity: 0.4, outlineSoftness: 0.7 });
        expect(soft.material.uniforms.outlineOpacity!.value).toBe(0.4);
        expect(soft.material.uniforms.outlineSoftness!.value).toBe(0.7);
        soft.material.outlineOpacity = 3;
        soft.material.outlineSoftness = -1;
        expect([soft.material.outlineOpacity, soft.material.outlineSoftness]).toEqual([1, 0]);
    });

    it('uvOf follows position, scale and the pivot', () => {
        const s = new Sprite2D(texture(200, 100), { pixelsPerUnit: 100 });
        s.position.set(10, 5, 0);
        s.scale.set(2, 2, 1);
        expect(s.uvOf(new Vector3(10, 5, 0))!.toArray()).toEqual([0.5, 0]);
        expect(s.uvOf(new Vector3(12, 7, 0))!.toArray()).toEqual([1, 1]);
        s.scale.set(0, 0, 1);
        expect(s.uvOf(new Vector3(10, 5, 0))).toBeNull();
    });

    it('hits by the mask: an empty corner of the picture does not grab', () => {
        // solid left half only / плотная только левая половина
        const rgba = new Uint8Array(2 * 1 * 4);
        rgba[3] = 255;
        const s = new Sprite2D(texture(200, 100), { pixelsPerUnit: 100, mask: alphaMask(rgba, 2, 1) });
        expect(s.hits(new Vector3(-0.5, 0.5, 0))).toBe(true);
        expect(s.hits(new Vector3(0.5, 0.5, 0))).toBe(false);
        s.mask = undefined;
        expect(s.hits(new Vector3(0.5, 0.5, 0))).toBe(true);
        expect(s.hits(new Vector3(1.5, 0.5, 0))).toBe(false);
        s.visible = false;
        expect(s.hits(new Vector3(-0.5, 0.5, 0))).toBe(false);
    });

    it('refuses a texture without an image size', () => {
        expect(() => new Sprite2D(new Texture())).toThrow(/no image size/);
    });

    it('dispose frees its geometry and material, not the shared texture', () => {
        const t = texture(10, 10);
        const s = new Sprite2D(t);
        const freed: string[] = [];
        s.geometry.addEventListener('dispose', () => freed.push('geometry'));
        s.material.addEventListener('dispose', () => freed.push('material'));
        t.addEventListener('dispose', () => freed.push('texture'));
        s.dispose();
        expect(freed).toEqual(['geometry', 'material']);
    });
});

describe('fitOrtho', () => {
    it('sets the frustum to the part of the world seen', () => {
        const c = new OrthographicCamera();
        const seen = fitOrtho(c, { width: 390, height: 844 }, { width: 941, height: 1672 });
        expect([c.left, c.right]).toEqual([-470.5, 470.5]);
        expect(c.top).toBeCloseTo(seen.height / 2, 9);
        expect(c.bottom).toBeCloseTo(-seen.height / 2, 9);
    });
});
