export type LibraryField = 'all' | 'title' | 'author' | 'verse';

export function readLibraryFilters(read: (key: string) => string | null | undefined) {
  const field = read('field');
  const scope: LibraryField =
    field === 'title' || field === 'author' || field === 'verse' ? field : 'all';
  return {
    dynasty: (read('dynasty') ?? '').trim().slice(0, 40),
    genre: (read('genre') ?? '').trim().slice(0, 40),
    author: (read('author') ?? '').trim().slice(0, 70),
    field: scope,
  };
}

export type LibraryFilters = ReturnType<typeof readLibraryFilters>;
