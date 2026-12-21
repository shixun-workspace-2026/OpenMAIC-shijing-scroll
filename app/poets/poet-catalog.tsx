import { CatalogForm } from './catalog-form';
import { ArrowLeft, ArrowRight, Search, X } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { poetBioHref, type PoetAuthorSearchResult } from '@/lib/poetry/author-types';
import type { PoetrySearchResult } from '@/lib/poetry/library-types';
import styles from './poets.module.css';
import catalog from './poet-catalog.module.css';

type Filters = {
  mode: 'people' | 'works';
  q: string;
  author: string;
  dynasty: string;
  genre: string;
  collection: string;
  field: string;
  page: number;
};
type Results =
  | { mode: 'people'; people: PoetAuthorSearchResult }
  | { mode: 'works'; works: PoetrySearchResult; facets: { dynasties: string[]; genres: string[] } };

export function PoetCatalog({ filters, result, alias }: { filters: Filters; result: Results | null; alias?: string }) {
  const { mode, q, author, dynasty, genre, collection, field, page } = filters;
  const works = result?.mode === 'works' ? result.works : null;
  const people = result?.mode === 'people' ? result.people : null;
  const dynasties =
    result?.mode === 'works'
      ? result.facets.dynasties
      : (people?.dynasties.map((item) => item.name) ?? []);
  const genres = result?.mode === 'works' ? result.facets.genres : [];
  const total = works?.total ?? people?.total ?? 0;
  const size = works?.pageSize ?? people?.pageSize ?? 12;
  const totalPages = Math.max(1, Math.ceil(total / size));
  function href(nextMode = mode, nextPage = 1) {
    const p = new URLSearchParams({ mode: nextMode });
    if (q) p.set('q', q);
    if (dynasty) p.set('dynasty', dynasty);
    if (nextMode === 'works' && mode === 'works') {
      if (author) p.set('author', author);
      if (genre) p.set('genre', genre);
      if (collection) p.set('collection', collection);
      if (field !== 'all') p.set('field', field);
    }
    if (nextPage > 1) p.set('page', String(nextPage));
    return `/poets?${p}`;
  }

  const applied: [string, string, string][] = [
    ['q', '关键词', q],
    ['dynasty', '朝代', dynasty],
    ...(mode === 'works'
      ? ([
          ['author', '作者', author],
          ['genre', '体裁', genre],
          ['collection', '作品集', collection],
          [
            'field',
            '范围',
            field === 'title'
              ? '篇名'
              : field === 'author'
                ? '作者'
                : field === 'verse'
                  ? '诗句'
                  : '',
          ],
        ] as [string, string, string][])
      : []),
  ];
  const selectedFilters = applied.filter(([, , value]) => value);
  const removeFilter = (name: string) => {
    const query = new URLSearchParams(href().split('?')[1]);
    query.delete(name);
    return '/poets?' + query + '#matches';
  };
  function matchText(text: string) {
    const tokens = q
      .split(/[\s，。、！？；：,;!?]+/u)
      .filter(Boolean)
      .sort((a, b) => b.length - a.length);
    if (!tokens.length) return text;
    const parts: React.ReactNode[] = [];
    let start = 0;
    while (start < text.length) {
      let pos = text.length;
      let word = '';
      for (const token of tokens) {
        const n = text.indexOf(token, start);
        if (n >= 0 && n < pos) {
          pos = n;
          word = token;
        }
      }
      if (pos > start) parts.push(text.slice(start, pos));
      if (!word) break;
      parts.push(<mark key={pos}>{word}</mark>);
      start = pos + word.length;
    }
    return parts;
  }

  const back = encodeURIComponent(href(mode, page));
  const bio = (name: string, era: string) => {
    const url = poetBioHref(name, era);
    return url
      ? url + (url.includes('?') ? '&' : '?') + 'catalog=' + back
      : '/poets?mode=works&author=' + encodeURIComponent(name);
  };
  const shownFrom = (page - 1) * size + 1;
  return (
    <main className={`${styles.page} ${catalog.paper} shijingTokens`}>
      <header className={catalog.masthead}>
        <div>
          <h1>诗人列传</h1>
          <p>循名读小传，拾句寻全篇。</p>
        </div>
      </header>
      <div className={catalog.content}>
        <section
          id="filter-form"
          tabIndex={-1}
          className={catalog.query}
          aria-label="诗人和诗作检索"
        >
          <nav className={catalog.tabs} aria-label="检索对象">
            <ShijingLink
              href={href('people')}
              aria-current={mode === 'people' ? 'page' : undefined}
            >
              查诗人
            </ShijingLink>
            <ShijingLink href={href('works')} aria-current={mode === 'works' ? 'page' : undefined}>
              查诗作
            </ShijingLink>
            <ShijingLink className={catalog.reset} href={`/poets?mode=${mode}`}>
              重置
            </ShijingLink>
          </nav>
          <CatalogForm key={href(mode, page)} className={catalog.form}>
            <input type="hidden" name="mode" value={mode} />
            <label className={catalog.queryText}>
              <span>{mode === 'people' ? '姓名、字号或籍贯' : '诗名、作者或诗句'}</span>
              <input
                type="search"
                name="q"
                defaultValue={q}
                maxLength={100}
                placeholder={mode === 'people' ? '例如 李白' : '可用空格组合，如 李白 明月'}
              />
            </label>
            {mode === 'works' && (
              <>
                <label>
                  限定作者
                  <input
                    type="search"
                    name="author"
                    defaultValue={author}
                    placeholder="完整姓名"
                    maxLength={40}
                  />
                </label>
                <label>
                  检索范围
                  <select name="field" defaultValue={field}>
                    <option value="all">不限</option>
                    <option value="title">篇名</option>
                    <option value="author">作者</option>
                    <option value="verse">诗句</option>
                  </select>
                </label>
              </>
            )}
            <label>
              朝代
              <select name="dynasty" defaultValue={dynasty}>
                <option value="">不限</option>
                {[...new Set([...dynasties, dynasty].filter(Boolean))].map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            {mode === 'works' && (
              <>
                <label>
                  体裁
                  <select name="genre" defaultValue={genre}>
                    <option value="">不限</option>
                    {[...new Set([...genres, genre].filter(Boolean))].map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <label>
                  作品集
                  <select name="collection" defaultValue={collection}>
                    <option value="">不限</option>
                    {(works?.collections ?? []).map((item) => (
                      <option key={item.name}>{item.name}</option>
                    ))}
                  </select>
                </label>
              </>
            )}
            <button type="submit">
              <Search size={17} /> 检索
            </button>
          </CatalogForm>
          {alias && q && (
            <div className={catalog.examples}>
              <span>按「{alias}」查找诗人 {q}</span>
              <ShijingLink href={"/poets?" + new URLSearchParams({ mode: "works", q: alias })}>
                查看含「{alias}」的诗作
              </ShijingLink>
            </div>
          )}
          <div className={catalog.examples}>
            <span>试一试</span>
            <ShijingLink href="/poets?mode=people&q=东坡">东坡</ShijingLink>
            <ShijingLink href="/poets?mode=works&field=verse&q=月落乌啼">月落乌啼</ShijingLink>
            <ShijingLink href="/poets?mode=works&dynasty=宋&genre=词&author=苏轼">
              苏轼 · 宋词
            </ShijingLink>
            <ShijingLink href="/poets?mode=works&genre=曲&dynasty=元">元曲</ShijingLink>
          </div>
        </section>
        {!result ? (
          <p role="alert" className={catalog.empty}>
            诗库暂时无法读取。<ShijingLink href={href(mode, page)}>重试</ShijingLink>
          </p>
        ) : (
          <section aria-label="检索结果" id="matches" tabIndex={-1} className={catalog.matches}>
            <div className={catalog.resultHead}>
              <h2>{mode === 'people' ? '诗人' : '诗作'}</h2>
              <span>
                {total > 0 && `${shownFrom}–${Math.min(page * size, total)} / `}
                {total.toLocaleString('zh-CN')} 条匹配
              </span>
            </div>
            {selectedFilters.length > 0 && (
              <nav className={catalog.chips} aria-label="已选筛选条件">
                {selectedFilters.map(([name, label, value]) => (
                  <ShijingLink
                    key={name}
                    href={removeFilter(name)}
                    aria-label={'移除' + label + '：' + value}
                  >
                    <span>
                      {label} · {value}
                    </span>
                    <X size={14} aria-hidden="true" />
                  </ShijingLink>
                ))}
                <a href="#filter-form" className={catalog.revise}>
                  调整筛选
                </a>
              </nav>
            )}
            {!total ? (
              <p className={catalog.empty}>
                {page > 1 ? (
                  <ShijingLink href={href()}>此页已无记录，回到第一页</ShijingLink>
                ) : (
                  <>
                    没有找到符合条件的{mode === 'people' ? '诗人' : '诗作'}。
                    {q && (
                      <ShijingLink href={href(mode === 'works' ? 'people' : 'works')}>
                        {mode === 'works' ? '改查诗人' : '改查诗作'}
                      </ShijingLink>
                    )}
                  </>
                )}
                <ShijingLink href={`/poets?mode=${mode}`}>清除筛选</ShijingLink>
                <ShijingLink href={'/poems?' + new URLSearchParams({ manual: '1', q })}>
                  手动录入
                </ShijingLink>
              </p>
            ) : (
              <div className={styles.grid}>
                {people?.authors.map((person) => (
                  <ShijingLink
                    className={styles.card}
                    key={person.id}
                    href={bio(person.name, person.dynasty)}
                  >
                    <div className={catalog.identity}>
                      <span className={styles.dynastySeal}>{person.dynasty || '历代'}</span>
                      <h3 className={styles.poetName}>{matchText(person.name)}</h3>
                    </div>
                    <p className={styles.cardBio}>
                      {person.shortBio || `查看 ${person.poemCount} 首收录诗作`}
                    </p>
                    <span className={styles.cardArrow}>
                      <span>
                        {person.poemCount > 0
                          ? `收录 ${person.poemCount.toLocaleString('zh-CN')} 篇`
                          : '馆藏人物'}
                      </span>
                      读小传 <ArrowRight size={15} />
                    </span>
                  </ShijingLink>
                ))}
                {works?.poems.map((poem) => (
                  <ShijingLink
                    className={styles.card}
                    key={poem.id}
                    href={`/poems/${encodeURIComponent(poem.id)}?catalog=${back}&neighbors=${works!.poems.map((p) => p.id).join(',')}`}
                  >
                    <span className={catalog.byline}>
                      {matchText(
                        [poem.dynasty, poem.author, poem.genre, poem.collection]
                          .filter(Boolean)
                          .join(' · '),
                      )}
                    </span>
                    <h3 className={styles.poetName}>{matchText(poem.title)}</h3>
                    <p className={styles.cardBio}>{matchText(poem.matchedLine || poem.preview)}</p>
                    <span className={styles.cardArrow}>
                      <small className={catalog.source} title={poem.sourcePath}>
                        馆藏号 {poem.id.slice(-8)}
                      </small>
                      读原诗 <ArrowRight size={15} />
                    </span>
                  </ShijingLink>
                ))}
              </div>
            )}
            {(page > 1 || totalPages > 1) && (
              <nav className={styles.pagination} aria-label="结果分页">
                {page > 1 && (
                  <ShijingLink className={styles.pageBtn} href={href(mode, page - 1) + '#matches'}>
                    <ArrowLeft size={15} /> 上一页
                  </ShijingLink>
                )}
                <CatalogForm className={catalog.jump}>
                  {Array.from(new URL(href(), 'https://local.invalid').searchParams).map(
                    ([name, value]) => (
                      <input key={name} type="hidden" name={name} value={value} />
                    ),
                  )}
                  <input
                    type="number"
                    aria-label="页码"
                    name="page"
                    min={1}
                    max={totalPages}
                    defaultValue={page}
                    key={page}
                    required
                  />{' '}
                  / {totalPages}
                  <button type="submit">跳转</button>
                </CatalogForm>
                {page < totalPages && (
                  <ShijingLink className={styles.pageBtn} href={href(mode, page + 1) + '#matches'}>
                    下一页 <ArrowRight size={15} />
                  </ShijingLink>
                )}
              </nav>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
