/**
 * LATEST WINS: for work that answers later (a picture that loads, a text that is laid out in a worker, a file that is read). Each `next()` starts a new try and gives a `Ticket`; asked after the
 * answer has come, the ticket says whether this try is still the newest. A try that is not goes quietly: it writes nothing and frees what it made. One of these replaces a counter kept by hand
 * (`++generation`, `if (generation !== this.generation) return`), which was written four times in the project and is the easiest thing to forget on one of the paths.
 * ПОСЛЕДНИЙ ПОБЕЖДАЕТ: для работы, которая отвечает позже (картинка грузится, текст раскладывается в воркере, файл читается). Каждый `next()` начинает новую попытку и даёт `Ticket`; спрошенный
 * после ответа, он говорит, остаётся ли эта попытка самой новой. Попытка, которая не новая, уходит тихо: ничего не пишет и освобождает, что сделала. Это замена счётчика, который вели
 * руками (`++generation`, `if (generation !== this.generation) return`): в проекте он был написан четыре раза, и его легче всего забыть на одном из путей.
 */

/** Asked after an answer: is this try still the newest (and not cancelled)? / Спрашивают после ответа: эта попытка ещё самая новая (и не отменена)? */
export type Ticket = () => boolean;

export interface Latest {
    /** Starts a new try: every earlier ticket now says no. / Начинает новую попытку: все прежние билеты теперь говорят нет. */
    next(): Ticket;
    /** Cancels every try so far (a thing that is gone): all tickets say no. / Отменяет все попытки (вещи больше нет): все билеты говорят нет. */
    cancel(): void;
}

export function latest(): Latest {
    let current = 0;
    return {
        next(): Ticket {
            const mine = ++current;
            return () => mine === current;
        },
        cancel(): void {
            current++;
        },
    };
}
