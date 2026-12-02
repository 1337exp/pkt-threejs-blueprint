import { AxesHelper, BoxGeometry, Group, InstancedMesh, Mesh, MeshBasicMaterial, ShaderMaterial, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Scope } from '../../src/three/scope';
import { disposeObject } from '../../src/three/dispose';
import { watchDisposal } from '../../src/three/watch-disposal';

const counter = (resource: { addEventListener: Function }) => {
    let count = 0;
    resource.addEventListener('dispose', () => count++);
    return () => count;
};

describe('tree disposal ownership', () => {
    it('disposes instanced buffers, axes, and resources shared with ordinary meshes once', () => {
        const axes = new AxesHelper();
        const geometry = new BoxGeometry();
        const material = new MeshBasicMaterial();
        const instanced = new InstancedMesh(geometry, material, 1);
        const counts = [counter(instanced), counter(geometry), counter(material), counter(axes.geometry), counter(axes.material as MeshBasicMaterial)];
        const root = new Group().add(axes, instanced, new Mesh(geometry, material), new Mesh(axes.geometry, axes.material));
        const scope = new Scope();
        scope.object(root);
        const nodeCount = counter(axes);
        scope.dispose();
        expect(nodeCount()).toBe(1);
        expect(counts.map(c => c())).toEqual([1, 1, 1, 1, 1]);
    });
    it('Scope calls each node once and continues after errors, including custom resource disposal', () => {
        const shared = new BoxGeometry();
        const mat = new MeshBasicMaterial();
        const custom = new Mesh(shared, mat) as Mesh & { dispose(): void };
        const customCalls = vi.fn(() => { shared.dispose(); throw new Error('custom failure'); });
        custom.dispose = customCalls;
        const instance = new InstancedMesh(shared, mat, 1);
        const axes = new AxesHelper();
        const counts = [counter(shared), counter(mat), counter(instance), counter(axes.geometry), counter(axes.material as MeshBasicMaterial)];
        const scope = new Scope();
        scope.object(new Group().add(custom, instance, axes));
        expect(() => scope.dispose()).toThrow('custom failure');
        expect(customCalls).toHaveBeenCalledOnce();
        expect(counts.map(c => c())).toEqual([1, 1, 1, 1, 1]);
    });
    it('preserves direct disposeObject node behavior and calls overridden AxesHelper disposal in Scope', () => {
        const custom = new Group() as Group & { dispose(): void };
        custom.dispose = vi.fn();
        disposeObject(custom);
        expect(custom.dispose).not.toHaveBeenCalled();
        class ExtendedAxes extends AxesHelper {
            extra = 0;
            override dispose(): void { this.extra++; super.dispose(); }
        }
        const axes = new ExtendedAxes();
        const event = counter(axes);
        const geometry = counter(axes.geometry);
        const scope = new Scope();
        scope.object(axes);
        scope.dispose();
        expect([axes.extra, event(), geometry()]).toEqual([1, 1, 1]);
    });
    it('attempts cleanup when a removed listener throws and rethrows that first error', () => {
        const root = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
        const geometry = counter(root.geometry);
        const material = counter(root.material);
        const parent = new Group().add(root);
        root.addEventListener('removed', () => { throw new Error('removal failed'); });
        const scope = new Scope();
        scope.object(root);
        expect(() => scope.dispose()).toThrow('removal failed');
        expect(parent.children).not.toContain(root);
        expect([geometry(), material()]).toEqual([1, 1]);
    });
    it('watches and disposes deduplicated textures in uniform arrays', () => {
        const a = new Texture(); const b = new Texture();
        const calls = [counter(a), counter(b)];
        const mesh = new Mesh(new BoxGeometry(), new ShaderMaterial({ uniforms: { maps: { value: [a, b, a] }, single: { value: b } } }));
        const watch = watchDisposal(mesh, { textures: true });
        expect(watch.count).toBe(4);
        disposeObject(mesh, { textures: true });
        expect(watch.held()).toEqual([]);
        expect(calls.map(c => c())).toEqual([1, 1]);
    });
});

describe('Scope releases completed registrations', () => {
    it('removes early teardowns and expired timeouts while preserving order', () => {
        vi.useFakeTimers();
        try {
            const scope = new Scope();
            const order: string[] = [];
            scope.add(() => order.push('first'));
            const off = scope.add(() => order.push('early'));
            const cancel = scope.timeout(() => order.push('timeout'), 10);
            scope.add(() => order.push('last'));
            off(); vi.advanceTimersByTime(10); cancel();
            expect((scope as unknown as { teardowns: Set<unknown> }).teardowns.size).toBe(2);
            scope.dispose();
            expect(order).toEqual(['early', 'timeout', 'last', 'first']);
        } finally { vi.useRealTimers(); }
    });
});
