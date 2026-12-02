/**
 * The leak check for tests, with no video card: it names the geometries, materials and textures a tree still holds.
 * Проверка утечек для тестов, без видеокарты: называет геометрии, материалы и текстуры, которые дерево ещё держит.
 */
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Texture } from 'three';
import { describe, expect, it } from 'vitest';
import { watchDisposal } from '../../src/three/watch-disposal';

describe('watchDisposal', () => {
    it('names what is held, and counts a shared resource once', () => {
        const root = new Group();
        const geometry = new BoxGeometry();
        const material = new MeshBasicMaterial();
        material.name = 'outline';
        root.add(new Mesh(geometry, material), new Mesh(geometry, material));
        const watch = watchDisposal(root);
        expect(watch.count).toBe(2);
        material.dispose();
        expect(watch.held()).toEqual(['BoxGeometry']);
        geometry.dispose();
        expect(watch.held()).toEqual([]);
    });
});

describe('watchDisposal, textures', () => {
    it('watches textures only when asked: a shared texture is not the tree\'s to free', () => {
        const texture = new Texture();
        const root = new Group();
        root.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: texture })));
        expect(watchDisposal(root).count).toBe(2);
        expect(watchDisposal(root, { textures: true }).count).toBe(3);
    });

    it('sees a texture held in a shader uniform too', () => {
        const root = new Group();
        const texture = new Texture();
        const material = new MeshBasicMaterial();
        (material as unknown as { uniforms: Record<string, { value: unknown }> }).uniforms = { uTex: { value: texture } };
        root.add(new Mesh(new BoxGeometry(), material));
        const watch = watchDisposal(root, { textures: true });
        material.dispose();
        expect(watch.held()).toEqual(['BoxGeometry', 'Texture']);
    });
});
