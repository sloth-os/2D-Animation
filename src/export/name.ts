/** A film's name as a file's name on every system. */
export const fileName = (film: string, ext: string) => `${film.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'film'}${ext}`;
