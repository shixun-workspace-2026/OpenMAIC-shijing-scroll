/**
 * Structured include/exclude dynasty & genre constraints for multi-turn poetry search.
 * Pure isomorphic module shared between client filter UI (`app/poems/poetry-picker.tsx`)
 * and server semantic search grounding (`lib/server/poetry-semantic-search.ts`).
 */

export interface ScopeRule {
  readonly dynasty?: string;
  readonly genre?: string;
}

export interface FollowupConstraints {
  readonly include: {
    readonly dynasty: string;
    readonly genre: string;
  };
  readonly exclude: readonly ScopeRule[];
  readonly clearDynasty: boolean;
  readonly clearGenre: boolean;
  /** Convenience aliases mirroring `include.dynasty` / `include.genre` */
  readonly dynasty: string;
  readonly genre: string;
}

export function normalizeDynastyName(raw: string): string {
  const trimmed = raw.trim().replace(/[代朝]$/u, '');
  if (!trimmed) return '';
  if (trimmed === '北宋' || trimmed === '南宋') return '宋';
  if (trimmed === '盛唐' || trimmed === '初唐' || trimmed === '中唐' || trimmed === '晚唐') {
    return '唐';
  }
  if (trimmed === '西汉' || trimmed === '东汉' || trimmed === '两汉') return '汉';
  return trimmed;
}

const DYNASTY_TOKEN_RE =
  /(先秦|两汉|西汉|东汉|汉代|汉朝|魏晋|南北朝|五代|初唐|盛唐|中唐|晚唐|唐代|唐朝|北宋|南宋|宋代|宋朝|元代|元朝|明代|明朝|清代|清朝)/u;

const PURE_DYNASTY_MODIFIER_RE =
  /^(?:先秦|两汉|西汉|东汉|汉代|汉朝|魏晋|南北朝|五代|初唐|盛唐|中唐|晚唐|唐代|唐朝|北宋|南宋|宋代|宋朝|元代|元朝|明代|明朝|清代|清朝)$/u;

const AMBIGUOUS_ACCEPTANCE_RE =
  /(?:也不是不行|并非不行|也不是不可以|也行|也可以|未尝不可|都可以|无所谓)/u;

const NEGATION_PREFIX_RE =
  /^(?:不要|别要|别找|别看|别选|别推|别来|不想看|不看|不找|不选|排除|去掉|去除|剔除|除了|非|不是|别|莫要|勿要)/u;

const NEGATION_INNER_RE = /(?:不要|别要|不想看|排除|去掉|去除|剔除|除了|不是)/u;

/** Mood/style-qualified negation such as "不要悲伤的宋词" excludes only a mood subset, never all Song ci. */
const QUALIFIED_MODIFIER_NEGATION_RE =
  /(?:不要|别要|别看|别找|不想看|排除|去掉|不是)([\u4e00-\u9fff]{1,8})的(?:宋词|唐诗|宋诗|元曲|诗经|楚辞|清词|唐词|[\u4e00-\u9fff]{0,2}[诗词曲])/u;

function isQualifiedModifierNegation(clause: string): boolean {
  const match = clause.match(QUALIFIED_MODIFIER_NEGATION_RE);
  if (!match?.[1]) return false;
  // "不要宋代的词" / "不要唐朝的诗" is a true dynasty+genre negation, not a mood modifier.
  return !PURE_DYNASTY_MODIFIER_RE.test(match[1]);
}

function parseScopeFromClause(clause: string): ScopeRule {
  if (/宋词/u.test(clause)) return { dynasty: '宋', genre: '词' };
  if (/唐诗/u.test(clause)) return { dynasty: '唐', genre: '诗' };
  if (/宋诗/u.test(clause)) return { dynasty: '宋', genre: '诗' };
  if (/元曲/u.test(clause)) return { dynasty: '元', genre: '曲' };
  if (/清词/u.test(clause)) return { dynasty: '清', genre: '词' };
  if (/唐词/u.test(clause)) return { dynasty: '唐', genre: '词' };
  if (/诗经/u.test(clause)) return { dynasty: '先秦', genre: '诗' };
  if (/楚辞/u.test(clause)) return { dynasty: '先秦' };

  const dMatch = clause.match(DYNASTY_TOKEN_RE);
  const dynasty = dMatch?.[1] ? normalizeDynastyName(dMatch[1]) : undefined;

  let genre: string | undefined;
  if (
    /(?:词作|词牌|(?:换成|只要|改为|改成|只看|只找|选|而是|不要|别要|排除|去掉|不是)[^，。]*词|^词$)/u.test(
      clause,
    )
  ) {
    genre = '词';
  } else if (
    /(?:曲作|散曲|(?:换成|只要|改为|改成|只看|只找|选|而是|不要|别要|排除|去掉|不是)[^，。]*曲|^曲$)/u.test(
      clause,
    )
  ) {
    genre = '曲';
  } else if (
    /(?:诗作|(?:换成|只要|改为|改成|只看|只找|选|而是|不要|别要|排除|去掉|不是)[^，。]*诗|^诗$)/u.test(
      clause,
    )
  ) {
    genre = '诗';
  }

  return { ...(dynasty ? { dynasty } : {}), ...(genre ? { genre } : {}) };
}

function scopeRuleMatches(target: ScopeRule, rule: ScopeRule): boolean {
  if (!rule.dynasty && !rule.genre) return false;
  if (rule.dynasty && target.dynasty !== rule.dynasty) return false;
  if (rule.genre && target.genre !== rule.genre) return false;
  return true;
}

function sameScopeRule(a: ScopeRule, b: ScopeRule): boolean {
  return (a.dynasty ?? '') === (b.dynasty ?? '') && (a.genre ?? '') === (b.genre ?? '');
}

export function formatScopeRuleLabel(rule: ScopeRule): string {
  if (rule.dynasty && rule.genre) return `${rule.dynasty}代${rule.genre}`;
  if (rule.dynasty) return `${rule.dynasty}代作品`;
  if (rule.genre) return `${rule.genre}作`;
  return '';
}

function collectionMatchesRule(collection: string, rule: ScopeRule): boolean {
  if (!collection) return false;
  const colScope = parseScopeFromClause(collection);
  return scopeRuleMatches(colScope, rule);
}

/**
 * Extract structured include/exclude dynasty & genre constraints from multi-turn follow-ups:
 * - "不要宋词，只要唐诗" -> include { dynasty: '唐', genre: '诗' }, exclude [{ dynasty: '宋', genre: '词' }]
 * - "只要宋词" -> "不要宋词了" -> revokes old include & records compound exclude { dynasty: '宋', genre: '词' }
 * - "不要悲伤的宋词" / "宋词也不是不行" -> left to AI without hard scope exclusion
 * - "不限朝代" -> clears dynasty include & overrides stale UI dynasty filters
 */
export function extractFollowupConstraints(followups: readonly string[]): FollowupConstraints {
  let includeDynasty = '';
  let includeGenre = '';
  let clearDynasty = false;
  let clearGenre = false;
  const exclude: ScopeRule[] = [];

  for (const raw of followups) {
    const text = raw.trim();
    if (!text) continue;

    const clauses = text
      .split(/[，。；！？、]+|(?=(?:而是|但是|不过|只要|换成|改为|改成|只看|只找|只选))/u)
      .map((part) => part.trim())
      .filter(Boolean);

    for (const clause of clauses) {
      if (AMBIGUOUS_ACCEPTANCE_RE.test(clause)) continue;

      const clearsDynasty =
        /(?:不限朝代|不限制朝代|不限年代|任何朝代|所有朝代|什么朝代都行|任意朝代)/u.test(clause);
      const clearsGenre =
        /(?:不限体裁|不限制体裁|不限文体|任何体裁|什么体裁都行|诗词都行)/u.test(clause);
      if (clearsDynasty || clearsGenre || /^不限$/u.test(clause)) {
        if (clearsDynasty || /^不限$/u.test(clause)) {
          includeDynasty = '';
          clearDynasty = true;
          for (let i = exclude.length - 1; i >= 0; i--) {
            if (exclude[i]!.dynasty && !exclude[i]!.genre) exclude.splice(i, 1);
          }
        }
        if (clearsGenre || /^不限$/u.test(clause)) {
          includeGenre = '';
          clearGenre = true;
          for (let i = exclude.length - 1; i >= 0; i--) {
            if (exclude[i]!.genre && !exclude[i]!.dynasty) exclude.splice(i, 1);
          }
        }
        continue;
      }

      if (isQualifiedModifierNegation(clause)) {
        continue;
      }

      const isNegative = NEGATION_PREFIX_RE.test(clause) || NEGATION_INNER_RE.test(clause);
      const scope = parseScopeFromClause(clause);
      if (!scope.dynasty && !scope.genre) continue;

      if (isNegative) {
        if (!exclude.some((item) => sameScopeRule(item, scope))) {
          exclude.push(scope);
        }
        if (scope.dynasty && scope.genre) {
          if (includeDynasty === scope.dynasty && includeGenre === scope.genre) {
            includeDynasty = '';
            includeGenre = '';
            clearDynasty = true;
            clearGenre = true;
          }
        } else if (scope.dynasty && includeDynasty === scope.dynasty) {
          includeDynasty = '';
          clearDynasty = true;
        } else if (scope.genre && includeGenre === scope.genre) {
          includeGenre = '';
          clearGenre = true;
        }
      } else {
        if (scope.dynasty) {
          includeDynasty = scope.dynasty;
          clearDynasty = false;
        }
        if (scope.genre) {
          includeGenre = scope.genre;
          clearGenre = false;
        }
        const currentInclude: ScopeRule = {
          ...(includeDynasty ? { dynasty: includeDynasty } : {}),
          ...(includeGenre ? { genre: includeGenre } : {}),
        };
        for (let i = exclude.length - 1; i >= 0; i--) {
          if (scopeRuleMatches(currentInclude, exclude[i]!)) {
            exclude.splice(i, 1);
          }
        }
      }
    }
  }

  return {
    include: { dynasty: includeDynasty, genre: includeGenre },
    exclude,
    clearDynasty,
    clearGenre,
    dynasty: includeDynasty,
    genre: includeGenre,
  };
}

/**
 * Merge UI filters with multi-turn follow-up constraints so later follow-ups
 * cleanly override stale UI dynasty/genre/collection filters instead of conflicting.
 */
export function resolveEffectiveSearchScope(
  filters: { collection?: string; dynasty?: string; genre?: string },
  followupConstraints: FollowupConstraints,
  planScope?: { dynasty?: string; genre?: string; enforce?: boolean },
): {
  collection: string;
  dynasty: string;
  genre: string;
  exclude: readonly ScopeRule[];
} {
  let dynasty = followupConstraints.clearDynasty
    ? ''
    : followupConstraints.include.dynasty || (filters.dynasty ?? '');
  let genre = followupConstraints.clearGenre
    ? ''
    : followupConstraints.include.genre || (filters.genre ?? '');

  for (const rule of followupConstraints.exclude) {
    if (rule.dynasty && rule.genre) {
      if (dynasty === rule.dynasty && genre === rule.genre) {
        dynasty = '';
        genre = '';
      }
    } else if (rule.dynasty && dynasty === rule.dynasty) {
      dynasty = '';
    } else if (rule.genre && genre === rule.genre) {
      genre = '';
    }
  }

  if (!dynasty && planScope?.enforce && planScope.dynasty) {
    const candidateDynasty = normalizeDynastyName(planScope.dynasty);
    const blocked = followupConstraints.exclude.some(
      (rule) =>
        rule.dynasty === candidateDynasty &&
        (!rule.genre || rule.genre === (genre || planScope.genre)),
    );
    if (!blocked && !followupConstraints.clearDynasty) {
      dynasty = candidateDynasty;
    }
  }
  if (!genre && planScope?.enforce && planScope.genre) {
    const blocked = followupConstraints.exclude.some(
      (rule) => rule.genre === planScope.genre && (!rule.dynasty || rule.dynasty === dynasty),
    );
    if (!blocked && !followupConstraints.clearGenre) {
      genre = planScope.genre;
    }
  }

  let collection = filters.collection ?? '';
  if (collection) {
    const colScope = parseScopeFromClause(collection);
    const conflictsWithInclude =
      (dynasty && colScope.dynasty && colScope.dynasty !== dynasty) ||
      (genre && colScope.genre && colScope.genre !== genre);
    const conflictsWithClear =
      (followupConstraints.clearDynasty && Boolean(colScope.dynasty)) ||
      (followupConstraints.clearGenre && Boolean(colScope.genre));
    const conflictsWithExclude = followupConstraints.exclude.some((rule) =>
      collectionMatchesRule(collection, rule),
    );
    if (conflictsWithInclude || conflictsWithClear || conflictsWithExclude) {
      collection = '';
    }
  }

  return {
    collection,
    dynasty,
    genre,
    exclude: followupConstraints.exclude,
  };
}

export function rowMatchesExcludedScope(
  row: { dynasty?: string; genre?: string },
  excludes: readonly ScopeRule[],
): boolean {
  if (!excludes.length) return false;
  const rowDynasty = normalizeDynastyName(row.dynasty ?? '');
  const rowGenre = (row.genre ?? '').trim();
  return excludes.some((rule) => scopeRuleMatches({ dynasty: rowDynasty, genre: rowGenre }, rule));
}
