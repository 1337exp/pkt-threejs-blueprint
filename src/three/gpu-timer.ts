/**
 * Time passes on the video card, not only on the processor: `GpuTimer` wraps `EXT_disjoint_timer_query_webgl2` so that a scene can be measured
 * pass by pass ("the snow costs 3 ms, the particles 0.2 ms") instead of by the whole frame. Results arrive a few frames late (the card
 * answers when it is done), so `poll()` is called once per frame and collects what has finished. Without the extension everything is a no-op
 * (`supported` is false) and `measure` just runs the function.
 * Время идёт на видеокарте, а не только на процессоре: `GpuTimer` оборачивает `EXT_disjoint_timer_query_webgl2`, чтобы сцену можно было
 * мерить по проходам («снег стоит 3 мс, частицы 0,2 мс»), а не целым кадром. Результаты приходят с опозданием в несколько кадров (карта
 * отвечает, когда закончит), поэтому `poll()` зовут раз за кадр, и он собирает то, что завершилось. Без расширения всё это пустые вызовы
 * (`supported` ложно), а `measure` просто запускает функцию.
 *
 * Only one section can run at a time (the extension does not nest `TIME_ELAPSED` queries): `begin` ends the running one first.
 * Одна секция за раз (расширение не вкладывает запросы `TIME_ELAPSED`): `begin` сначала закрывает идущую.
 */

/** The part of the extension object that is used. / Используемая часть объекта расширения. */
export interface TimerExtension {
    TIME_ELAPSED_EXT: number;
    GPU_DISJOINT_EXT: number;
}

/** The part of a WebGL2 context that is used (a fake one fits in tests). / Используемая часть контекста WebGL2 (в тестах подходит поддельный). */
export interface TimerGl {
    QUERY_RESULT_AVAILABLE: number;
    QUERY_RESULT: number;
    getExtension(name: string): unknown;
    getParameter(pname: number): unknown;
    createQuery(): unknown;
    deleteQuery(query: unknown): void;
    beginQuery(target: number, query: unknown): void;
    endQuery(target: number): void;
    getQueryParameter(query: unknown, pname: number): unknown;
}

/** Milliseconds of one named section. / Миллисекунды одной именованной секции. */
export interface GpuTimerStat {
    /** the latest result / последний результат */
    last: number;
    /** exponential mean: steady enough to read, quick enough to follow a change / экспоненциальное среднее: читается спокойно и успевает за переменой */
    mean: number;
    /** the largest result seen since `reset` / наибольший результат с последнего `reset` */
    max: number;
    samples: number;
}

export interface GpuTimerOptions {
    /** Weight of a new result in the mean, 0..1. Default 0.15. / Вес нового результата в среднем, 0..1. По умолчанию 0,15. */
    smoothing?: number;
    /**
     * Called with every collected result, in the order the sections were issued, with the `tag` given to `begin` / `measure` (a frame number,
     * say): the per-frame value that `stats()` only keeps as `last`. A section spoilt by a disjoint event never reports.
     * Зовётся с каждым собранным результатом в порядке выдачи секций, с `tag`, отданным `begin` / `measure` (например, номер кадра): значение
     * по кадрам, которое `stats()` хранит лишь как `last`. Секция, испорченная событием «disjoint», не сообщает о себе никогда.
     */
    onResult?: (name: string, ms: number, tag: number | undefined) => void;
}

interface Pending {
    name: string;
    query: unknown;
    tag: number | undefined;
}

export class GpuTimer {
    /** False when the card does not give the extension: every call is then a no-op. / Ложно, если карта не даёт расширения: тогда каждый вызов пустой. */
    readonly supported: boolean;
    private readonly gl: TimerGl;
    private readonly ext: TimerExtension | null;
    private readonly smoothing: number;
    private readonly onResult: GpuTimerOptions['onResult'];
    private readonly pending: Pending[] = [];
    private readonly table = new Map<string, GpuTimerStat>();
    private running: Pending | null = null;

    constructor(gl: TimerGl | WebGL2RenderingContext, options: GpuTimerOptions = {}) {
        this.gl = gl as TimerGl;
        this.smoothing = options.smoothing ?? 0.15;
        this.onResult = options.onResult;
        this.ext = (this.gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null) ?? null;
        this.supported = this.ext !== null;
    }

    /** Start a named section; ends the one that is running. `tag` comes back to `onResult`. / Начать именованную секцию; закрывает идущую. `tag` вернётся в `onResult`. */
    begin(name: string, tag?: number): void {
        if (!this.ext) return;
        this.end();
        const query = this.gl.createQuery();
        if (!query) return;
        this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
        this.running = { name, query, tag };
    }

    /** End the running section (safe to call with none running). / Закончить идущую секцию (можно звать, когда ничего не идёт). */
    end(): void {
        if (!this.ext || !this.running) return;
        this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
        this.pending.push(this.running);
        this.running = null;
    }

    /** Run `fn` as one named section and return what it returns. / Выполнить `fn` как одну именованную секцию и вернуть её результат. */
    measure<T>(name: string, fn: () => T, tag?: number): T {
        this.begin(name, tag);
        try {
            return fn();
        } finally {
            this.end();
        }
    }

    /**
     * Collect the sections that have finished (in the order they were issued). A "disjoint" event (the card was reset, the clock jumped)
     * spoils every query in flight: they are thrown away, not counted. Returns how many results were taken.
     * Собрать завершившиеся секции (в порядке выдачи). Событие «disjoint» (карту сбросили, часы прыгнули) портит все запросы в полёте: они
     * выбрасываются, а не считаются. Возвращает, сколько результатов взято.
     */
    poll(): number {
        if (!this.ext || this.pending.length === 0) return 0;
        const disjoint = !!this.gl.getParameter(this.ext.GPU_DISJOINT_EXT);
        if (disjoint) {
            for (const p of this.pending) this.gl.deleteQuery(p.query);
            this.pending.length = 0;
            return 0;
        }
        let taken = 0;
        while (this.pending.length > 0) {
            const p = this.pending[0]!;
            if (!this.gl.getQueryParameter(p.query, this.gl.QUERY_RESULT_AVAILABLE)) break; // the rest were issued later: not ready either / остальные выданы позже: тоже не готовы
            const ns = Number(this.gl.getQueryParameter(p.query, this.gl.QUERY_RESULT));
            this.gl.deleteQuery(p.query);
            this.pending.shift();
            this.record(p.name, ns / 1e6);
            this.onResult?.(p.name, ns / 1e6, p.tag);
            taken++;
        }
        return taken;
    }

    private record(name: string, ms: number): void {
        const s = this.table.get(name);
        if (!s) {
            this.table.set(name, { last: ms, mean: ms, max: ms, samples: 1 });
            return;
        }
        s.last = ms;
        s.mean += (ms - s.mean) * this.smoothing;
        if (ms > s.max) s.max = ms;
        s.samples++;
    }

    /** The results so far, by section name. / Результаты на сейчас, по имени секции. */
    stats(): ReadonlyMap<string, GpuTimerStat> {
        return this.table;
    }

    /** Forget the results (the queries in flight are still collected and counted afterwards). / Забыть результаты (запросы в полёте всё равно соберутся и посчитаются потом). */
    reset(): void {
        this.table.clear();
    }

    /** Free the queries in flight. / Освободить запросы в полёте. */
    dispose(): void {
        if (this.running) this.end();
        for (const p of this.pending) this.gl.deleteQuery(p.query);
        this.pending.length = 0;
        this.table.clear();
    }
}
