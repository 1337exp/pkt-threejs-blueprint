import { defineComponent, h, onBeforeUnmount, shallowRef, watch, type PropType, type VNode } from 'vue';
import { headingOf, type Knob, type Tuning } from '../../core/tuning.js';

/**
 * The "tweak it live" panel for Vue: draws the schema of a `Tuning` (groups of sliders), shows what differs from the defaults,
 * and offers "copy as code" and "reset". It owns no state: every change goes through `tuning.set`, so saving and the live object
 * stay the core's business. Written with `defineComponent` and render functions, not a `.vue` file, so plain `tsc` builds it.
 * Панель «покрутить вживую» для Vue: рисует схему `Tuning` (группы ползунков), показывает, что отличается от умолчаний,
 * и даёт «скопировать как код» и «сбросить». Своего состояния не держит: любое изменение идёт через `tuning.set`, поэтому
 * сохранение и живой объект остаются делом ядра. Написана на `defineComponent` и функциях отрисовки, а не в `.vue`, чтобы её собирал обычный `tsc`.
 */

/** Texts of the panel. Defaults are English; pass your own for another language. / Тексты панели. По умолчанию английские; передай свои для другого языка. */
export interface TuningPanelLabels {
    copy: string;
    reset: string;
    copied: string;
    copyFailed: string;
    search: string;
}

const DEFAULT_LABELS: TuningPanelLabels = { copy: 'Copy', reset: 'Reset', copied: 'Copied', copyFailed: 'Clipboard unavailable', search: 'Search…' };

/**
 * A value for the label next to a slider: as many decimals as the step needs, plus the unit.
 * Значение для подписи рядом с ползунком: столько знаков, сколько нужно шагу, и единица.
 */
export function formatKnobValue(value: number, step: number, unit = ''): string {
    const text = value.toFixed(step < 0.01 ? 3 : step < 1 ? 2 : 0);
    return unit ? `${text} ${unit}` : text;
}

/**
 * The look. Every colour, radius and gap is a CSS variable with a fallback, so an app restyles the panel by setting `--tbp-*`
 * anywhere above it. The fallbacks are the values of our dark theme (TaoUI), copied, not imported.
 * Вид. Каждый цвет, радиус и отступ это CSS-переменная с запасным значением, поэтому приложение перекрашивает панель, задав `--tbp-*`
 * где угодно выше неё. Запасные значения это значения нашей тёмной темы (TaoUI), скопированные, а не подключённые.
 */
const CSS = `
.tbp-panel {
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    gap: var(--tbp-space-3, 12px);
    padding: var(--tbp-space-3, 12px);
    background: var(--tbp-bg, #151515);
    border: 1px solid var(--tbp-border, rgb(51 51 51 / 0.4));
    border-radius: var(--tbp-radius, 8px);
    color: var(--tbp-text, #bfbfbf);
    font: var(--tbp-font-size, 12px) / 1.4 var(--tbp-font, system-ui, sans-serif);
}
.tbp-panel--floating {
    position: absolute;
    top: var(--tbp-space-4, 16px);
    right: var(--tbp-space-4, 16px);
    bottom: var(--tbp-space-4, 16px);
    width: 280px;
    max-height: calc(100% - 2 * var(--tbp-space-4, 16px));
}
.tbp-scroll { flex: 1; min-height: 0; overflow-y: auto; padding-right: var(--tbp-space-1, 4px); }
.tbp-group + .tbp-group { margin-top: var(--tbp-space-3, 12px); }
.tbp-title { margin-bottom: var(--tbp-space-2, 8px); color: var(--tbp-text-bright, #fff); font-weight: 600; font-size: var(--tbp-font-size-title, 13px); }
.tbp-subtitle { display: flex; align-items: center; gap: var(--tbp-space-2, 8px); margin: var(--tbp-space-3, 12px) 0 var(--tbp-space-2, 8px); color: var(--tbp-text-muted, #8a8a8a); font-size: var(--tbp-font-size-subtitle, 11px); text-transform: uppercase; letter-spacing: 0.06em; }
.tbp-subtitle::after { content: ''; flex: 1; height: 1px; background: var(--tbp-border, rgb(51 51 51 / 0.4)); }
.tbp-knob { display: block; margin-bottom: var(--tbp-space-2, 8px); }
.tbp-head { display: flex; justify-content: space-between; margin-bottom: var(--tbp-space-1, 4px); color: var(--tbp-text-muted, #8a8a8a); }
.tbp-value { color: var(--tbp-text-bright, #fff); font-weight: 500; font-variant-numeric: tabular-nums; }
.tbp-value--changed { color: var(--tbp-accent, #ffc04a); }
.tbp-range { display: block; width: 100%; margin: 0; accent-color: var(--tbp-accent, #ffc04a); }
.tbp-tools { display: flex; gap: var(--tbp-space-2, 8px); }
.tbp-search {
    flex: 1;
    min-width: 0;
    padding: var(--tbp-space-2, 8px) var(--tbp-space-3, 12px);
    background: var(--tbp-field, rgb(51 51 51 / 0.2));
    border: 1px solid var(--tbp-border, rgb(51 51 51 / 0.4));
    border-radius: var(--tbp-radius-sm, 4px);
    color: var(--tbp-text-bright, #fff);
    font: inherit;
}
.tbp-lang { flex: none; padding-inline: var(--tbp-space-3, 12px); }
.tbp-actions { display: flex; gap: var(--tbp-space-2, 8px); }
.tbp-btn {
    flex: 1;
    padding: var(--tbp-space-2, 8px) var(--tbp-space-3, 12px);
    background: var(--tbp-field, rgb(51 51 51 / 0.2));
    border: 1px solid var(--tbp-border, rgb(51 51 51 / 0.4));
    border-radius: var(--tbp-radius-sm, 4px);
    color: var(--tbp-text, #bfbfbf);
    font: inherit;
    cursor: pointer;
}
.tbp-btn:hover { background: var(--tbp-hover, #262626); color: var(--tbp-text-bright, #fff); }
.tbp-btn--primary { background: var(--tbp-accent, #ffc04a); border-color: transparent; color: var(--tbp-on-accent, #0d0d0d); font-weight: 600; }
.tbp-btn--primary:hover { background: var(--tbp-accent-hover, #ffb40b); color: var(--tbp-on-accent, #0d0d0d); }
`;

const STYLE_ID = 'tbp-styles';

/** Put the stylesheet into the page once. Does nothing without a `document` (server rendering, tests in node). / Положить стили на страницу один раз. Ничего не делает без `document` (серверная отрисовка, тесты в node). */
function ensureStyles(): void {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = CSS;
    document.head.appendChild(style);
}

/**
 * Does a knob match what was typed? Every word must be found in the key, any label or the title of its group (case does not matter).
 * Подходит ли ручка под набранное? Каждое слово должно найтись в ключе, любой подписи или заголовке группы (регистр не важен).
 */
export function knobMatches(knob: Knob, groupTitles: string[], query: string): boolean {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length === 0) return true;
    const hay = [knob.key, knob.label, ...Object.values(knob.labels ?? {}), ...groupTitles].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
}

export const TuningPanel = defineComponent({
    name: 'TbpTuningPanel',
    props: {
        /** The store to draw. May be swapped at runtime (the panel rebinds). / Хранилище, которое рисуем. Можно менять на лету (панель переподключится). */
        tuning: { type: Object as PropType<Tuning<any>>, required: true },
        /** Pin to the right edge of a positioned parent. Off: an ordinary block you place yourself. / Прижать к правому краю позиционированного родителя. Выключено: обычный блок, ставь сам. */
        floating: { type: Boolean, default: false },
        labels: { type: Object as PropType<Partial<TuningPanelLabels>>, default: () => ({}) },
        /** The name in "copy as code": `export const <name> = { … }`. / Имя в «скопировать как код»: `export const <name> = { … }`. */
        sourceName: { type: String, default: 'tuning' },
        /** Show a search box above the sliders. / Показать строку поиска над ползунками. */
        search: { type: Boolean, default: true },
        /** Locale codes for the language switch, the first being the default (`knob.label`): `['en', 'ru']`. Empty: no switch. / Коды языков для переключателя, первый — основной (`knob.label`): `['en', 'ru']`. Пусто: переключателя нет. */
        locales: { type: Array as PropType<string[]>, default: () => [] },
    },
    emits: {
        /** After every change and reset made through the panel or anywhere else through the same store. / После каждого изменения и сброса, из панели или откуда угодно через то же хранилище. */
        change: () => true,
    },
    setup(props, { emit, slots }) {
        ensureStyles();

        // The store's values are a plain object, not reactive: bump a counter to redraw after the store says it changed.
        // Значения хранилища это обычный объект, не реактивный: после оповещения хранилища увеличиваем счётчик, чтобы перерисоваться.
        const version = shallowRef(0);
        const copyState = shallowRef<'idle' | 'copied' | 'failed'>('idle');
        const query = shallowRef('');
        const localeKey = 'tbp-locale';
        const readLocale = (): string | null => {
            try {
                return localStorage.getItem(localeKey);
            } catch {
                return null;
            }
        };
        const locale = shallowRef<string | null>(readLocale());
        function nextLocale(): void {
            const list = props.locales;
            if (list.length < 2) return;
            const at = Math.max(0, list.indexOf(locale.value ?? list[0] ?? ''));
            const next = list[(at + 1) % list.length] ?? '';
            locale.value = next;
            try {
                localStorage.setItem(localeKey, next);
            } catch {
                /* storage may be unavailable / хранилище может быть недоступно */
            }
        }
        let unsubscribe: () => void = () => {};
        let timer: ReturnType<typeof setTimeout> | undefined;

        watch(
            () => props.tuning,
            (tuning) => {
                unsubscribe();
                unsubscribe = tuning.subscribe(() => {
                    version.value++;
                    emit('change');
                });
                version.value++;
            },
            { immediate: true },
        );
        onBeforeUnmount(() => {
            unsubscribe();
            clearTimeout(timer);
        });

        async function copy(): Promise<void> {
            try {
                await navigator.clipboard.writeText(props.tuning.toSource(props.sourceName));
                copyState.value = 'copied';
            } catch {
                copyState.value = 'failed';
            }
            clearTimeout(timer);
            timer = setTimeout(() => (copyState.value = 'idle'), 1600);
        }

        return () => {
            void version.value;
            const { tuning } = props;
            const labels = { ...DEFAULT_LABELS, ...props.labels };
            const copyLabel = copyState.value === 'copied' ? labels.copied : copyState.value === 'failed' ? labels.copyFailed : labels.copy;

            const lang = locale.value && props.locales.includes(locale.value) ? locale.value : (props.locales[0] ?? '');
            const labelOf = (knob: Knob): string => (lang && knob.labels?.[lang]) || knob.label;
            const knobRow = (knob: Knob): VNode => {
                const value = tuning.values[knob.key] as number;
                const changed = value !== tuning.defaults[knob.key];
                return h('label', { class: 'tbp-knob', key: knob.key }, [
                    h('span', { class: 'tbp-head' }, [
                        h('span', labelOf(knob)),
                        h('b', { class: ['tbp-value', { 'tbp-value--changed': changed }] }, formatKnobValue(value, knob.step, knob.unit)),
                    ]),
                    h('input', {
                        class: 'tbp-range',
                        type: 'range',
                        min: knob.min,
                        max: knob.max,
                        step: knob.step,
                        value,
                        'aria-label': labelOf(knob),
                        onInput: (event: Event) => tuning.set(knob.key, Number((event.target as HTMLInputElement).value)),
                    }),
                ]);
            };
            const groups: VNode[] = tuning.groups.flatMap((group) => {
                const titles = [group.title, ...Object.values(group.titles ?? {})];
                // a knob is found by the subheading of its run too; a subheading is drawn over the first knob of its run that is shown
                // ручку находит и подзаголовок её ряда; подзаголовок рисуется над первой показанной ручкой своего ряда
                const runOf = group.knobs.map((_, i) => headingOf(group.knobs, i));
                const headingTexts = (k: Knob | null): string[] => (k ? [k.heading!, ...Object.values(k.headings ?? {})] : []);
                const shown = group.knobs.flatMap((knob, i) => (knobMatches(knob, [...titles, ...headingTexts(runOf[i] ?? null)], query.value) ? [{ knob, run: runOf[i] ?? null }] : []));
                if (shown.length === 0) return [];
                return [
                h('section', { class: 'tbp-group', key: group.title }, [
                    h('div', { class: 'tbp-title' }, (lang && group.titles?.[lang]) || group.title),
                    ...shown.flatMap(({ knob, run }, i) => {
                        const head = run && (i === 0 || shown[i - 1]!.run !== run) ? [h('div', { class: 'tbp-subtitle', key: `heading:${run.key}` }, (lang && run.headings?.[lang]) || run.heading!)] : [];
                        return [...head, knobRow(knob)];
                    }),
                ]),
                ];
            });

            return h('div', { class: ['tbp-panel', { 'tbp-panel--floating': props.floating }] }, [
                props.search || props.locales.length > 1
                    ? h('div', { class: 'tbp-tools' }, [
                          props.search
                              ? h('input', {
                                    class: 'tbp-search',
                                    type: 'search',
                                    placeholder: labels.search,
                                    value: query.value,
                                    'aria-label': labels.search,
                                    onInput: (event: Event) => (query.value = (event.target as HTMLInputElement).value),
                                })
                              : null,
                          props.locales.length > 1 ? h('button', { class: 'tbp-btn tbp-lang', type: 'button', onClick: nextLocale }, lang.toUpperCase()) : null,
                      ])
                    : null,
                h('div', { class: 'tbp-scroll' }, [slots.before?.(), ...groups]),
                h('div', { class: 'tbp-actions' }, [
                    h('button', { class: 'tbp-btn tbp-btn--primary', type: 'button', onClick: copy }, copyLabel),
                    h('button', { class: 'tbp-btn', type: 'button', onClick: () => tuning.reset() }, labels.reset),
                ]),
            ]);
        };
    },
});
