import type { BufferGeometry, Material, Object3D, Texture } from 'three';
import type { DisposeOptions } from './dispose.js';

type Resource = BufferGeometry | Material | Texture;
type Item = Object3D & { geometry?: BufferGeometry; material?: Material | Material[]; isInstancedMesh?: boolean; dispose?: () => void };
const isTexture = (value: unknown): value is Texture => typeof value === 'object' && value !== null && (value as Texture).isTexture === true;

/** Collect direct texture slots and textures in (possibly nested) uniform arrays. / Собрать текстуры в слотах и массивах uniform. */
export function materialTextures(material: Material): Set<Texture> {
    const result = new Set<Texture>();
    for (const value of Object.values(material)) if (isTexture(value)) result.add(value);
    const visited = new Set<unknown[]>();
    const add = (value: unknown): void => {
        if (isTexture(value)) result.add(value);
        else if (Array.isArray(value) && !visited.has(value)) {
            visited.add(value);
            for (const entry of value) add(entry);
        }
    };
    const uniforms = (material as { uniforms?: Record<string, { value: unknown }> }).uniforms;
    if (uniforms) for (const uniform of Object.values(uniforms)) add(uniform.value);
    return result;
}

export function disposeTree(root: Object3D, options: DisposeOptions, customNodes: boolean): void {
    const geometries = new Set<BufferGeometry>();
    const materials = new Set<Material>();
    const nodes: Item[] = [];
    root.traverse((object) => {
        const item = object as Item;
        if (item.geometry) geometries.add(item.geometry);
        if (item.material) for (const material of Array.isArray(item.material) ? item.material : [item.material]) materials.add(material);
        if (typeof item.dispose === 'function' && (customNodes || item.isInstancedMesh)) nodes.push(item);
    });
    const textures = new Set<Texture>();
    if (options.textures) for (const material of materials) for (const texture of materialTextures(material)) textures.add(texture);
    const resources: Resource[] = [...geometries, ...materials, ...textures];
    const disposed = new Set<Resource>();
    const listeners = new Map<Resource, () => void>();
    for (const resource of resources) {
        const listener = () => { disposed.add(resource); };
        listeners.set(resource, listener);
        resource.addEventListener('dispose', listener);
    }
    let failed = false;
    let first: unknown;
    const attempt = (fn: () => void): void => {
        try { fn(); } catch (error) { if (!failed) { failed = true; first = error; } }
    };
    try {
        for (const node of nodes) attempt(() => node.dispose!());
        for (const resource of resources) if (!disposed.has(resource)) attempt(() => resource.dispose());
    } finally {
        for (const [resource, listener] of listeners) resource.removeEventListener('dispose', listener);
    }
    if (failed) throw first;
}
