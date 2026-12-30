import { readLibraryFilters } from '@/lib/poetry/library-filters';
import {
  isExplicitGenreThemeQuery,
  shouldPreferSemanticSearch,
} from '@/lib/poetry/query-denoise';
import type { NextRequest } from 'next/server';
import {
  resolvePoetryQuery,
  readLibraryPoem,
  readPoetryCollectionStats,
  searchPoetryLibrary,
} from '@/lib/server/poetry-library';
import {
  groundSemanticPlanInLibrary,
  planSemanticPoetrySearch,
} from '@/lib/server/poetry-semantic-search';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const id = params.get('id');
  const query = params.get('q') ?? '';
  const collection = params.get('collection') ?? '';
  const page = Number(params.get('page') ?? 1);
  const suggest = params.get('suggest') === '1';
  const followups = params
    .getAll('followup')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (
    query.length > 100 ||
    collection.length > 40 ||
    followups.some((item) => item.length > 80) ||
    !Number.isInteger(page) ||
    page < 1 ||
    page > 10000 ||
    (id && !/^cp-[a-f0-9]{24}$/.test(id))
  ) {
    return Response.json({ error: 'INVALID_SEARCH' }, { status: 400 });
  }
  try {
    if (params.get('resolve') === '1' && query.trim()) {
      return Response.json({
        href: await resolvePoetryQuery(query, true, { req: request, allowSemantic: true }),
      });
    }
    if (id) {
      const poem = await readLibraryPoem(id);
      return poem
        ? Response.json(
            { poem },
            { headers: { 'Cache-Control': 'public, max-age=600, stale-while-revalidate=3600' } },
          )
        : Response.json({ error: 'POEM_NOT_FOUND' }, { status: 404 });
    }
    const filters = readLibraryFilters((key) => params.get(key));

    // Multi-turn inline follow-up refinement in /poems goes directly to semantic planning
    if (followups.length > 0 && query.trim()) {
      const plan = await planSemanticPoetrySearch({
        req: request,
        query,
        followups,
        filters: { collection, ...filters },
      });
      const collections = await readPoetryCollectionStats();
      if (plan) {
        return Response.json(
          await groundSemanticPlanInLibrary(plan, { collection, followups, filters, collections }),
        );
      }
      // Never fall through to followups=[] cache when a follow-up refinement fails;
      // return an explicit empty semantic result so the user never sees stale Tang poems.
      return Response.json({
        poems: [],
        total: 0,
        libraryTotal: collections.reduce((sum, book) => sum + book.count, 0),
        collections,
        page: 1,
        pageSize: 12,
        semantic: {
          mode: 'semantic',
          intent: 'theme',
          summary: '本次细化寻诗暂时未能完成，请稍后重试或调整补充条件。',
          suggestedFollowups: [],
        },
      });
    }

    const canUseSemantic =
      !suggest &&
      followups.length === 0 &&
      page === 1 &&
      (!filters.field || filters.field === 'all');

    // Fast path for explicit genre/theme queries (e.g. "边塞诗", "山水田园诗", "豪放词"):
    // go straight to AI semantic search instead of letting an incidental footnote
    // match in the corpus hijack the result list.
    if (canUseSemantic && isExplicitGenreThemeQuery(query)) {
      const [plan, collections] = await Promise.all([
        planSemanticPoetrySearch({
          req: request,
          query,
          followups: [],
          filters: { collection, ...filters },
        }),
        readPoetryCollectionStats(),
      ]);
      if (plan) {
        const grounded = await groundSemanticPlanInLibrary(plan, {
          collection,
          filters,
          collections,
        });
        if (grounded.poems.length > 0 || grounded.semantic?.answer) {
          return Response.json(grounded);
        }
      }
    }

    const literal = await searchPoetryLibrary(query, collection, page, filters);

    // Layer 3: AI semantic search for formal searches (never typing suggestions)
    // when literal lookup returns 0 hits OR a thematic/question query only matched
    // incidental body/footnote text without a matching title or author.
    if (canUseSemantic && shouldPreferSemanticSearch(query, literal)) {
      const plan = await planSemanticPoetrySearch({
        req: request,
        query,
        followups: [],
        filters: { collection, ...filters },
      });
      if (plan) {
        const grounded = await groundSemanticPlanInLibrary(plan, {
          collection,
          filters,
          collections: literal.collections,
        });
        if (grounded.poems.length > 0 || grounded.semantic?.answer) {
          return Response.json(grounded);
        }
      }
    }

    return Response.json(literal, {
      headers: { 'Cache-Control': 'public, max-age=300, stale-while-revalidate=3600' },
    });
  } catch {
    return Response.json({ error: 'POETRY_LIBRARY_UNAVAILABLE' }, { status: 503 });
  }
}
