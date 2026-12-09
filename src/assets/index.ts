/**
 * Resources of a game: the formats by their first bytes, pictures as pixels or bitmaps, loading a set of files at once with progress and one error for
 * all that failed. Knows nothing of a game: which files, from where and when is the game's. No `three` here: textures are `./assets/texture`;
 * source pictures → webp by ffmpeg is `./assets/convert` (Node only).
 * Ресурсы игры: форматы по первым байтам, картинки пикселями или битмапами, загрузка набора файлов разом с прогрессом и одной ошибкой на все неудачи.
 * Ничего не знает об игре: какие файлы, откуда и когда, решает игра. Здесь нет `three`: текстуры в `./assets/texture`; исходные картинки → webp через
 * ffmpeg в `./assets/convert` (только Node).
 */
export * from './formats.js';
export * from './picture.js';
export * from './png.js';
export * from './load.js';
