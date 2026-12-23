import { readLibraryFilters } from '@/lib/poetry/library-filters';
import type { NextRequest } from 'next/server';
import {
  resolvePoetryQuery,
  readLibraryPoem,
  searchPoetryLibrary,
} from '@/lib/server/poetry-library';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get('id');
  const query = params.get('q') ?? '';
  const collection = params.get('collection') ?? '';
  const page = Number(params.get('page') ?? 1);
  if (
    query.length > 100 ||
    collection.length > 40 ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    (id && !/^cp-[a-f0-9]{24}$/.test(id))
  ) {
    return Response.json({ error: 'INVALID_SEARCH' }, { status: 400 });
  }
  try {
    if (params.get('resolve') === '1' && query.trim())
      return Response.json({ href: await resolvePoetryQuery(query) });
    if (id) {
      const poem = await readLibraryPoem(id);
      return poem
        ? Response.json({ poem })
        : Response.json({ error: 'POEM_NOT_FOUND' }, { status: 404 });
    }
    return Response.json(
      await searchPoetryLibrary(
        query,
        collection,
        page,
        readLibraryFilters((key) => params.get(key)),
      ),
    );
  } catch {
    return Response.json({ error: 'POETRY_LIBRARY_UNAVAILABLE' }, { status: 503 });
  }
}
