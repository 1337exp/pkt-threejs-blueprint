/**
 * A LEAK CHECK for tests, with no GPU: watch the geometries, materials and textures under a tree of three objects, tear the tree down, and ask what was NOT given back. three tells it itself:
 * a geometry, a material and a texture each dispatch a `dispose` event. Used in a test as: build, `const watch = watchDisposal(root)`, tear down, `expect(watch.held()).toEqual([])`. It
 * would have caught the redraw of an outlined text that left its materials held, which was found only by a review. Textures are watched only when `textures: true` (a shared texture is
 * not the tree's to free).
 * ПРОВЕРКА УТЕЧЕК для тестов, без видеокарты: следить за геометриями, материалами и текстурами под деревом объектов three, разобрать дерево и спросить, что НЕ возвращено. Об этом говорит сам
 * three: у геометрии, материала и текстуры есть событие `dispose`. В тесте: построить, `const watch = watchDisposal(root)`, разобрать, `expect(watch.held()).toEqual([])`. Оно поймало бы
 * перерисовку текста с контуром, у которого остались материалы; её нашёл только обзор. Текстуры смотрятся только с `textures: true` (общая текстура не дело дерева).
 */
import type { BufferGeometry, Material, Object3D, Texture } from 'three';

type Resource = BufferGeometry | Material | Texture;

interface Watched {
    resource: Resource;
    freed: boolean;
}

export interface DisposalWatch {
    /** How many resources are watched. / Сколько ресурсов под наблюдением. */
    readonly count: number;
    /** The resources that have not been disposed yet, with what they are. / Ресурсы, которые ещё не возвращены, и что они. */
    held(): string[];
}

const isTexture = (v: unknown): v is Texture => typeof v === 'object' && v !== null && (v as Texture).isTexture === true;

const describe = (r: Resource): string => `${r.constructor.name}${(r as { name?: string }).name ? ` "${(r as { name?: string }).name}"` : ''}`;

export function watchDisposal(root: Object3D, options: { textures?: boolean } = {}): DisposalWatch {
    const seen = new Set<Resource>();
    const watched: Watched[] = [];
    const watch = (resource: Resource): void => {
        if (seen.has(resource)) return;
        seen.add(resource);
        const entry: Watched = { resource, freed: false };
        watched.push(entry);
        (resource as unknown as { addEventListener(t: 'dispose', f: () => void): void }).addEventListener('dispose', () => {
            entry.freed = true;
        });
    };
    root.traverse((object) => {
        const item = object as unknown as { geometry?: BufferGeometry; material?: Material | Material[] };
        if (item.geometry) watch(item.geometry);
        const materials = item.material ? (Array.isArray(item.material) ? item.material : [item.material]) : [];
        for (const material of materials) {
            watch(material);
            if (options.textures) {
                for (const value of Object.values(material)) if (isTexture(value)) watch(value);
                const uniforms = (material as { uniforms?: Record<string, { value: unknown }> }).uniforms;
                if (uniforms) for (const u of Object.values(uniforms)) if (isTexture(u.value)) watch(u.value);
            }
        }
    });
    return {
        get count() {
            return watched.length;
        },
        held: () => watched.filter((w) => !w.freed).map((w) => describe(w.resource)),
    };
}
