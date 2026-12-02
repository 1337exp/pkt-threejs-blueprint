/**
 * A SCOPE: the one place that owns everything that must be given back when a thing is done: a geometry, a material, a texture, a listener, a timer, a child scope. You put a resource in at the
 * moment you make it, and `dispose()` gives all of it back, in the reverse order, once. Whoever redraws (a text that is set again, a list of figures that is replaced) keeps a `Slot`: the
 * next scope replaces the last one and gives it back first. This is the answer to the mistakes that kept coming back by hand: a resource freed in one place and forgotten in another, a
 * listener added and never removed, an array of materials that has no `dispose`.
 * ОБЛАСТЬ: единственное место, которое владеет всем, что надо вернуть, когда вещь закончилась: геометрией, материалом, текстурой, слушателем, таймером, вложенной областью. Ресурс кладут
 * в момент создания, а `dispose()` возвращает всё, в обратном порядке, один раз. Кто перерисовывает (текст, который задают снова, список фигур, который заменяют), держит `Slot`: следующая
 * область заменяет прошлую и сначала возвращает её. Это ответ на ошибки, которые повторялись руками: ресурс освобождён в одном месте и забыт в другом, слушатель добавлен и не снят, массив
 * материалов, у которого нет `dispose`.
 */
import { disposeObject } from './dispose';
import type { Object3D } from 'three';

/** Anything with a `dispose()`: a geometry, a material, a texture, a troika text, a render target, a scope. / Всё, у чего есть `dispose()`. */
export interface Disposable {
    dispose(): void;
}

/** What `listen` needs of a target: `window`, an element, a three object. / Что нужно `listen` от цели. */
export interface ListenTarget {
    addEventListener(type: string, listener: never, options?: never): void;
    removeEventListener(type: string, listener: never, options?: never): void;
}

const hasDispose = (x: unknown): x is Disposable => typeof (x as Disposable | null)?.dispose === 'function';

export class Scope implements Disposable {
    private teardowns: (() => void)[] = [];
    private done = false;

    /** Whether it has been given back. Anything added after that is given back at once. / Возвращена ли уже. Добавленное после этого возвращается сразу. */
    get disposed(): boolean {
        return this.done;
    }

    /** Runs `teardown` when the scope is disposed. Returns it, so a caller can run it early (and only once). / Выполнит `teardown` при `dispose`. */
    add(teardown: () => void): () => void {
        let ran = false;
        const once = (): void => {
            if (ran) return;
            ran = true;
            teardown();
        };
        if (this.done) once();
        else this.teardowns.push(once);
        return once;
    }

    /** Owns a resource (anything with `dispose()`) and gives it back with the scope. Returns it. / Берёт ресурс во владение. */
    track<T extends Disposable>(resource: T): T {
        this.add(() => resource.dispose());
        return resource;
    }

    /**
     * Owns a tree of three objects: everything under `root` that has a `dispose` of its own (a troika text frees its glyphs and its materials) is disposed by it, and the rest (geometries and
     * materials, a single one or an array, each once however many meshes share it) by `disposeObject`. Textures are NOT freed unless `textures: true`: a texture is often shared. The root is
     * taken off its parent. Returns `root`.
     * Берёт во владение дерево объектов three: всё, у чего есть свой `dispose` (текст troika), освобождает оно, остальное (геометрии и материалы, одиночные и массивом, каждый один раз)
     * освобождает `disposeObject`. Текстуры НЕ освобождаются без `textures: true`: текстура часто общая. Корень отцепляется от родителя.
     */
    object<T extends Object3D>(root: T, options: { textures?: boolean } = {}): T {
        this.add(() => {
            root.removeFromParent();
            root.traverse((o) => {
                if (o !== root && hasDispose(o)) o.dispose();
            });
            if (hasDispose(root)) root.dispose();
            disposeObject(root, options);
        });
        return root;
    }

    /** Adds a listener and removes it with the scope. Returns the function that removes it earlier. / Добавляет слушатель и снимает его вместе с областью. */
    listen<E extends Event = Event>(target: ListenTarget, type: string, listener: (event: E) => void, options?: AddEventListenerOptions | boolean): () => void {
        const l = listener as never;
        // the options are copied: removal goes by `capture` as it was when the listener was added, not as the caller's object is later
        const added = (typeof options === 'object' ? { ...options } : options) as never;
        const removed = { capture: typeof options === 'object' ? !!options.capture : !!options } as never;
        target.addEventListener(type, l, added);
        return this.add(() => target.removeEventListener(type, l, removed));
    }

    /** `setTimeout` that is cancelled with the scope. / `setTimeout`, который отменяется вместе с областью. */
    timeout(fn: () => void, ms: number): () => void {
        const id = setTimeout(fn, ms);
        return this.add(() => clearTimeout(id));
    }

    /** `setInterval` that is cancelled with the scope. / `setInterval`, который отменяется вместе с областью. */
    interval(fn: () => void, ms: number): () => void {
        const id = setInterval(fn, ms);
        return this.add(() => clearInterval(id));
    }

    /** A scope inside this one: disposed with it, or earlier on its own. / Область внутри этой: освобождается с ней или раньше сама. */
    child(): Scope {
        return this.track(new Scope());
    }

    /**
     * Gives everything back, last added first, once; a second call does nothing. Every teardown runs even when one throws: the first error is rethrown after the rest have run, so a failure in one
     * resource never leaves the others held.
     * Возвращает всё, последнее добавленное первым, один раз; второй вызов ничего не делает. Каждый возврат выполняется, даже если один бросил: первая ошибка бросается после остальных.
     */
    dispose(): void {
        if (this.done) return;
        this.done = true;
        const list = this.teardowns;
        this.teardowns = [];
        let first: unknown;
        let failed = false;
        for (let i = list.length - 1; i >= 0; i--) {
            try {
                list[i]!();
            } catch (e) {
                if (!failed) {
                    failed = true;
                    first = e;
                }
            }
        }
        if (failed) throw first;
    }
}

/**
 * The scope of something that is made again and again (a set of texts, a row of figures): `next()` gives back the last scope and hands out a fresh one; `clear()` gives back and keeps none;
 * `dispose()` is the end of it all. What is built in the scope from `next()` is freed by the next `next()`, never by hand.
 * Область того, что делают снова и снова: `next()` возвращает прошлую область и выдаёт свежую; `clear()` возвращает и никакой не держит; `dispose()` конец всему. Что построено в области из
 * `next()`, освободит следующий `next()`, руками никогда.
 */
export class Slot implements Disposable {
    private current: Scope | null = null;
    private ended = false;

    next(): Scope {
        // a teardown may ask for the next scope itself: the one it was handed is replaced too, or it would be overwritten and never given back
        do this.clear();
        while (this.current);
        const scope = new Scope();
        if (this.ended) scope.dispose();
        else this.current = scope;
        return scope;
    }

    clear(): void {
        const old = this.current;
        this.current = null;
        old?.dispose();
    }

    dispose(): void {
        this.ended = true;
        this.clear();
    }
}
