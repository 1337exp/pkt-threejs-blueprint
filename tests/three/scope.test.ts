/**
 * Scope and Slot: the scope gives back everything once and in order, a slot replaces what it holds. `watchDisposal` is the witness that nothing stays held.
 * Область и слот: область возвращает всё один раз и по порядку, слот заменяет то, что держит. `watchDisposal` свидетель того, что ничего не осталось.
 */
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Texture } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Scope, Slot } from '../../src/three/scope';
import { watchDisposal } from '../../src/three/watch-disposal';

describe('Scope', () => {
    it('gives back everything it owns, last added first, and only once', () => {
        const order: string[] = [];
        const s = new Scope();
        s.add(() => order.push('a'));
        s.track({ dispose: () => order.push('b') });
        s.add(() => order.push('c'));
        s.dispose();
        s.dispose();
        expect(order).toEqual(['c', 'b', 'a']);
        expect(s.disposed).toBe(true);
    });

    it('runs every teardown even when one throws, then rethrows the first error', () => {
        const ran: string[] = [];
        const s = new Scope();
        s.add(() => ran.push('first-added'));
        s.add(() => {
            throw new Error('boom');
        });
        s.add(() => ran.push('last-added'));
        expect(() => s.dispose()).toThrow('boom');
        expect(ran).toEqual(['last-added', 'first-added']);
    });

    it('gives back at once what is added after it is disposed', () => {
        const s = new Scope();
        s.dispose();
        const fn = vi.fn();
        s.add(fn);
        expect(fn).toHaveBeenCalledOnce();
    });

    it('lets a caller run a teardown early, and it still runs only once', () => {
        const s = new Scope();
        const fn = vi.fn();
        const off = s.add(fn);
        off();
        off();
        s.dispose();
        expect(fn).toHaveBeenCalledOnce();
    });

    it('removes the listeners it added, and the timers', () => {
        vi.useFakeTimers();
        const target = new EventTarget();
        const seen = vi.fn();
        const tick = vi.fn();
        const s = new Scope();
        s.listen(target, 'ping', seen);
        s.interval(tick, 10);
        target.dispatchEvent(new Event('ping'));
        vi.advanceTimersByTime(25);
        s.dispose();
        target.dispatchEvent(new Event('ping'));
        vi.advanceTimersByTime(100);
        vi.useRealTimers();
        expect(seen).toHaveBeenCalledOnce();
        expect(tick).toHaveBeenCalledTimes(2);
    });

    it('disposes a child scope with its parent, or earlier on its own', () => {
        const parent = new Scope();
        const a = vi.fn();
        const b = vi.fn();
        const child = parent.child();
        child.add(a);
        const early = parent.child();
        early.add(b);
        early.dispose();
        expect(b).toHaveBeenCalledOnce();
        parent.dispose();
        expect(a).toHaveBeenCalledOnce();
        expect(b).toHaveBeenCalledOnce();
    });

    it('frees a tree of three objects: every geometry and material once, an ARRAY of materials too, and calls the own dispose of a node', () => {
        const root = new Group();
        const shared = new BoxGeometry();
        const outline = new MeshBasicMaterial();
        const fill = new MeshBasicMaterial();
        root.add(new Mesh(shared, [outline, fill]), new Mesh(shared, new MeshBasicMaterial()));
        const own = vi.fn();
        const custom = new Group();
        (custom as unknown as { dispose: () => void }).dispose = own;
        root.add(custom);
        const watch = watchDisposal(root);
        const s = new Scope();
        s.object(root);
        expect(watch.held().length).toBe(watch.count);
        s.dispose();
        expect(watch.held()).toEqual([]);
        expect(own).toHaveBeenCalledOnce();
        expect(root.parent).toBeNull();
    });

    it('does not free the textures of a tree unless asked', () => {
        const texture = new Texture();
        const material = new MeshBasicMaterial({ map: texture });
        const root = new Group();
        root.add(new Mesh(new BoxGeometry(), material));
        const kept = watchDisposal(root, { textures: true });
        const s = new Scope();
        s.object(root);
        s.dispose();
        expect(kept.held()).toEqual(['Texture']);
        const s2 = new Scope();
        const root2 = new Group();
        root2.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial({ map: texture })));
        const freed = watchDisposal(root2, { textures: true });
        s2.object(root2, { textures: true });
        s2.dispose();
        expect(freed.held()).toEqual([]);
    });
});

describe('Slot', () => {
    it('gives back the last scope when the next one is asked for, and the last one at the end', () => {
        const slot = new Slot();
        const first = vi.fn();
        const second = vi.fn();
        slot.next().add(first);
        expect(first).not.toHaveBeenCalled();
        slot.next().add(second);
        expect(first).toHaveBeenCalledOnce();
        expect(second).not.toHaveBeenCalled();
        slot.dispose();
        expect(second).toHaveBeenCalledOnce();
    });

    it('hands out a scope that is already given back once the slot has ended', () => {
        const slot = new Slot();
        slot.dispose();
        const fn = vi.fn();
        slot.next().add(fn);
        expect(fn).toHaveBeenCalledOnce();
    });

    it('clears without ending: the next scope is still handed out', () => {
        const slot = new Slot();
        const a = vi.fn();
        slot.next().add(a);
        slot.clear();
        expect(a).toHaveBeenCalledOnce();
        const b = vi.fn();
        slot.next().add(b);
        expect(b).not.toHaveBeenCalled();
    });
});

describe('Scope and Slot, the edges', () => {
    it('a teardown that asks the slot for the next scope does not leave that scope held: it is replaced too', () => {
        const slot = new Slot();
        let inner: Scope | null = null;
        slot.next().add(() => {
            inner = slot.next();
        });
        const outer = slot.next();
        expect(inner).not.toBeNull();
        expect(inner!.disposed).toBe(true);
        expect(outer.disposed).toBe(false);
        slot.dispose();
        expect(outer.disposed).toBe(true);
    });

    it('a listener is removed as it was added even when the caller changes the options object afterwards', () => {
        const target = new EventTarget();
        const seen = vi.fn();
        const options = { capture: true };
        const s = new Scope();
        s.listen(target, 'ping', seen, options);
        options.capture = false;
        s.dispose();
        target.dispatchEvent(new Event('ping'));
        expect(seen).not.toHaveBeenCalled();
    });
});
