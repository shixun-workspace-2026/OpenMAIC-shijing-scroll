import { ArrowLeft, ArrowRight, Compass, Search } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { poetBioHref } from '@/lib/poetry/author-types';
import { searchPoetryAuthors } from '@/lib/server/poetry-authors';
import { chapters, galleryPath } from './gallery-data';
import { dynastiesByChapter } from './gallery-supplement';
import styles from './gallery.module.css';

export function chapterAuthorHref(name: string, dynasty: string, back: string) {
  const href = poetBioHref(name, dynasty);
  if (!href) return null;
  return href + (href.includes('?') ? '&' : '?') + new URLSearchParams({ catalog: back });
}

function normalizeQueryText(value: string): string {
  return value.replace(/[\s·・•《》「」『』]/g, '').trim();
}

function findChapterForDynasty(dynasty: string) {
  const entry = Object.entries(dynastiesByChapter).find(([, list]) => list.includes(dynasty));
  if (!entry) return null;
  return chapters.find((chapter) => chapter.id === entry[0]) ?? null;
}

export async function CrossChapterMatches({
  query,
  currentEra,
  currentDynasties,
  backHref,
}: {
  query: string;
  currentEra: string;
  currentDynasties: readonly string[];
  backHref: string;
}) {
  const normalized = normalizeQueryText(query);
  if (!normalized || normalized.length > 16) return null;

  const globalResult = await searchPoetryAuthors(query, '', 1, 8).catch(() => null);
  if (!globalResult?.authors.length) return null;

  const outsideMatches = globalResult.authors
    .filter((author) => {
      if (currentDynasties.includes(author.dynasty)) return false;
      const authorNorm = normalizeQueryText(author.name);
      return authorNorm === normalized || authorNorm.includes(normalized);
    })
    .slice(0, 3);

  if (!outsideMatches.length) return null;

  return (
    <aside className={styles.crossChapterBanner} aria-label="其他朝代卷匹配提示">
      <div className={styles.crossChapterHead}>
        <Compass size={15} aria-hidden="true" />
        <span>
          本卷未见名为「{query}」的诗人，以下收录在其他朝代卷：
        </span>
      </div>
      <ul className={styles.crossChapterList}>
        {outsideMatches.map((author) => {
          const targetChapter = findChapterForDynasty(author.dynasty);
          const bioHref = chapterAuthorHref(author.name, author.dynasty, backHref);
          const chapterHref =
            targetChapter && targetChapter.id !== currentEra
              ? `${galleryPath}?${new URLSearchParams({ era: targetChapter.id, collection: 'archive', q: author.name })}`
              : null;
          return (
            <li key={author.id} className={styles.crossChapterItem}>
              <div className={styles.crossChapterInfo}>
                <strong>{author.name}</strong>
                <span>
                  {author.dynasty}
                  {targetChapter ? ` · ${targetChapter.name}卷` : ''}
                  {author.poemCount > 0
                    ? ` · 收录 ${author.poemCount.toLocaleString('zh-CN')} 篇`
                    : ''}
                </span>
              </div>
              <div className={styles.crossChapterActions}>
                {bioHref && (
                  <ShijingLink className={styles.crossChapterPrimary} href={bioHref}>
                    查看传记 <ArrowRight size={14} />
                  </ShijingLink>
                )}
                {chapterHref && targetChapter && (
                  <ShijingLink className={styles.crossChapterSecondary} href={chapterHref}>
                    前往{targetChapter.name}卷
                  </ShijingLink>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

type Props = {
  era: string;
  dynasties: readonly string[];
  variant: string;
  query: string;
  page: number;
};

export async function ChapterArchive({ era, dynasties, variant, query, page }: Props) {
  const searchScope = variant === 'all' ? '' : variant || dynasties;
  const result = await searchPoetryAuthors(query, searchScope, page, 18).catch(() => null);
  const options = result?.dynasties.filter(({ name }) => dynasties.includes(name)) ?? [];
  const normalizedQuery = normalizeQueryText(query);
  const hasDirectNameMatch = Boolean(
    normalizedQuery &&
      result?.authors.some((author) => normalizeQueryText(author.name).includes(normalizedQuery)),
  );
  function href(nextPage: number) {
    const params = new URLSearchParams({ era, collection: 'archive' });
    if (query) params.set('q', query);
    if (variant) params.set('dynasty', variant);
    if (nextPage > 1) params.set('page', String(nextPage));
    return `${galleryPath}?${params}`;
  }
  const current = href(page);
  return (
    <>
      <form
        key={current}
        className={styles.toolbar}
        action={`${galleryPath}#gallery-results`}
        role="search"
        aria-label="馆藏名录检索"
      >
        <div className={`${styles.container} ${styles.fields} ${styles.archiveFields}`}>
          <input type="hidden" name="era" value={era} />
          <input type="hidden" name="collection" value="archive" />
          <input
            type="search"
            name="q"
            defaultValue={query}
            maxLength={80}
            aria-label="搜索馆藏名录"
            placeholder="搜索姓名或馆藏小传中的关键词"
          />
          <label>
            馆藏朝代
            <select name="dynasty" defaultValue={variant}>
              <option value="">本卷各朝</option>
              <option value="all">全部朝代</option>
              {options.map(({ name, count }) => (
                <option key={name} value={name}>
                  {name}（{count.toLocaleString('zh-CN')}）
                </option>
              ))}
            </select>
          </label>
          <button type="submit">
            <Search size={16} /> 寻人
          </button>
        </div>
      </form>
      <section
        id="gallery-results"
        className={`${styles.container} ${styles.entries}`}
        aria-label="本卷馆藏名录"
      >
        {query && variant !== 'all' && !hasDirectNameMatch && (
          <CrossChapterMatches
            query={query}
            currentEra={era}
            currentDynasties={dynasties}
            backHref={current}
          />
        )}
        {!result ? (
          <p className={styles.empty} role="alert">
            馆藏名录暂时无法读取。<ShijingLink href={current}>重试</ShijingLink>
          </p>
        ) : (
          <>
            <div className={styles.resultSummary}>
              <p role="status">
                {result.total.toLocaleString('zh-CN')} 条{variant === 'all' ? '全库' : '本卷'}
                馆藏作者记录
              </p>
              <span>朝代沿用诗库题录</span>
            </div>
            {result.authors.length ? (
              <ol className={styles.archiveList} start={(result.page - 1) * result.pageSize + 1}>
                {result.authors.map((author) => {
                  const detail = chapterAuthorHref(author.name, author.dynasty, current);
                  const matchedViaBio = Boolean(
                    normalizedQuery && !normalizeQueryText(author.name).includes(normalizedQuery),
                  );
                  return (
                    <li key={author.id} className={styles.archiveRow}>
                      <h2>{author.name}</h2>
                      <p>
                        {author.dynasty} ·{' '}
                        {author.poemCount > 0
                          ? `收录 ${author.poemCount.toLocaleString('zh-CN')} 篇`
                          : '馆藏人物档案'}
                      </p>
                      <p className={styles.archiveBioCell}>
                        {matchedViaBio && (
                          <span className={styles.mentionTag}>小传提及「{query}」</span>
                        )}
                        <span>{author.shortBio || '馆藏暂未录入小传。'}</span>
                      </p>
                      {detail && (
                        <ShijingLink
                          className={styles.bioLink}
                          href={detail}
                          aria-label={`查看${author.name}馆藏记录`}
                        >
                          查看 <ArrowRight size={15} />
                        </ShijingLink>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className={styles.empty}>
                这一页没有馆藏匹配记录。
                <ShijingLink href={page > 1 ? href(1) : `${galleryPath}?era=${era}`}>
                  {page > 1 ? '回到第一页' : '查看本卷代表诗人'}
                </ShijingLink>
              </p>
            )}
            {(page > 1 || result.total > page * result.pageSize) && (
              <nav className={styles.archivePages} aria-label="馆藏翻页">
                {page > 1 && (
                  <ShijingLink
                    className={styles.bioLink}
                    href={href(page - 1) + '#gallery-results'}
                  >
                    <ArrowLeft size={15} /> 上一页
                  </ShijingLink>
                )}
                <span>第 {page} 页</span>
                {result.total > page * result.pageSize && (
                  <ShijingLink
                    className={styles.bioLink}
                    href={href(page + 1) + '#gallery-results'}
                  >
                    下一页 <ArrowRight size={15} />
                  </ShijingLink>
                )}
              </nav>
            )}
          </>
        )}
      </section>
    </>
  );
}
