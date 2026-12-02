import type { Object3D } from 'three';
import { disposeTree } from './dispose-internal.js';

export interface DisposeOptions {
    /** Dispose material textures, including textures in uniform arrays. Default false because textures may be shared outside the tree. / Освобождать текстуры материалов, включая массивы uniform; по умолчанию false. */
    textures?: boolean;
}

/**
 * Dispose geometries, materials and (optionally) textures once per tree, including shared resources. Also disposes
 * InstancedMesh instance buffers, but does not call arbitrary node disposers. Attempts remaining work after an error,
 * then rethrows the first error. Does not detach the root.
 * Освобождает геометрии, материалы и, по желанию, текстуры по разу на дерево, а также буферы InstancedMesh.
 * Не вызывает произвольные dispose узлов. После ошибки продолжает работу и бросает первую ошибку. Корень не отцепляет.
 */
export function disposeObject(root: Object3D, options: DisposeOptions = {}): void {
    disposeTree(root, options, false);
}
