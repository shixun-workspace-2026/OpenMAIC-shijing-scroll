import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { poetBioHref } from '@/lib/poetry/author-types';
import { searchPoetryAuthors } from '@/lib/server/poetry-authors';
import { galleryPath } from './gallery-data';
import styles from './gallery.module.css';

export function chapterAuthorHref(name: string, dynasty: string, back: string) {
  const href = poetBioHref(name, dynasty);
  if (!href) return null;
  return href + (href.includes('?') ? '&' : '?') + new URLSearchParams({ catalog: back });
}

type Props = {
  era: string;
  dynasties: readonly string[];
  variant: string;
  query: string;
  page: number;
};

export async function ChapterArchive({ era, dynasties, variant, query, page }: Props) {
  const result = await searchPoetryAuthors(query, variant || dynasties, page, 18).catch(() => null);
  const options = result?.dynasties.filter(({ name }) => dynasties.includes(name)) ?? [];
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
        {!result ? (
          <p className={styles.empty} role="alert">
            馆藏名录暂时无法读取。<ShijingLink href={current}>重试</ShijingLink>
          </p>
        ) : (
          <>
            <div className={styles.resultSummary}>
              <p role="status">{result.total.toLocaleString('zh-CN')} 条馆藏作者记录</p>
              <span>朝代沿用诗库题录</span>
            </div>
            {result.authors.length ? (
              <ol className={styles.archiveList} start={(result.page - 1) * result.pageSize + 1}>
                {result.authors.map((author) => {
                  const detail = chapterAuthorHref(author.name, author.dynasty, current);
                  return (
                    <li key={author.id} className={styles.archiveRow}>
                      <h2>{author.name}</h2>
                      <p>
                        {author.dynasty} · 收录 {author.poemCount.toLocaleString('zh-CN')} 篇
                      </p>
                      <p>{author.shortBio || '馆藏暂未录入小传。'}</p>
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
