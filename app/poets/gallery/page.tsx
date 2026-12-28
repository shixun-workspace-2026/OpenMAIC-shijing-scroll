import type { Metadata } from 'next';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import type { CSSProperties } from 'react';
import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { readPoetryAuthorIdentities } from '@/lib/server/poetry-authors';
import { chapters, galleryPath, type GalleryPoet } from './gallery-data';
import { dynastiesByChapter } from './gallery-supplement';
import { ChapterArchive, CrossChapterMatches, chapterAuthorHref } from './chapter-archive';
import styles from './gallery.module.css';

export const metadata: Metadata = { title: '朝代诗人卷 · 诗境' };

const entrance = '/poets';
const corpus = '/poems';

function Portrait({ poet }: { poet: GalleryPoet }) {
  const image = poet.portrait;
  return (
    <figure className={styles.portrait}>
      {image ? (
        <>
          <div className={styles.imageFrame}>
            <Image
              unoptimized
              src={image.src}
              alt={image.title}
              width={image.width}
              height={image.height}
              sizes="(max-width: 600px) 220px, 630px"
              style={image.crop}
            />
          </div>
          <figcaption>
            <a
              href={image.source}
              target="_blank"
              rel="noreferrer"
              aria-label={`查看${poet.name}画像出处`}
            >
              画像出处
            </a>
          </figcaption>
        </>
      ) : (
        <>
          <div className={`${styles.imageFrame} ${styles.unavailable}`}>
            <Image
              unoptimized
              src="/poetry/poet-gallery/portraits/placeholder-poet.webp"
              alt="宋画水墨高士背影示意像"
              width={640}
              height={640}
            />
          </div>
          <figcaption>水墨遗韵 · 暂缺古像</figcaption>
        </>
      )}
    </figure>
  );
}

export default async function PoetGalleryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = await searchParams;
  const chapter = chapters.find(({ id }) => id === filters.era);
  if (!chapter) redirect(entrance);

  const query = typeof filters.q === 'string' ? filters.q.trim().slice(0, 80) : '';
  const archive = filters.collection === 'archive';
  const eraDynasties = dynastiesByChapter[chapter.id];
  const variant =
    typeof filters.dynasty === 'string' &&
    (filters.dynasty === 'all' || eraDynasties.includes(filters.dynasty))
      ? filters.dynasty
      : '';
  const page =
    typeof filters.page === 'string'
      ? Math.min(10000, Math.max(1, Number.parseInt(filters.page, 10) || 1))
      : 1;
  const sort = filters.sort === 'early' || filters.sort === 'late' ? filters.sort : 'default';
  const view = filters.view === 'dynasty' || filters.view === 'portrait' ? filters.view : 'all';
  const people = chapter.poets.filter(
    (poet) =>
      (view !== 'portrait' || poet.portrait) &&
      [poet.name, poet.alias, poet.dynasty, poet.works].some((value) => value.includes(query)),
  );
  if (sort !== 'default') {
    people.sort((left, right) => {
      if (left.born === null) return right.born === null ? 0 : 1;
      if (right.born === null) return -1;
      return sort === 'early' ? left.born - right.born : right.born - left.born;
    });
  }
  const groups = view === 'dynasty' ? [...new Set(people.map((poet) => poet.dynasty))] : [''];
  const chapterIndex = chapters.indexOf(chapter);
  const previous = chapters[chapterIndex - 1];
  const next = chapters[chapterIndex + 1];
  const back = `${galleryPath}?${new URLSearchParams({ era: chapter.id, q: query, sort, view })}`;
  const params = new URLSearchParams({ era: chapter.id });
  if (query) params.set('q', query);
  const featuredHref = `${galleryPath}?${params}`;
  params.set('collection', 'archive');
  const archiveHref = `${galleryPath}?${params}`;
  const authors = archive
    ? []
    : await readPoetryAuthorIdentities(people.map(({ name }) => name)).catch(() => []);
  let index = 0;

  return (
    <main key={chapter.id} className={styles.shell} data-era={chapter.id} lang="zh-CN">
      <header className={styles.chapter}>
        <div className={styles.container}>
          <nav className={styles.breadcrumb} aria-label="列传导航">
            <ShijingLink href={entrance}>
              <ArrowLeft size={16} /> 飞天总卷
            </ShijingLink>
            <ShijingLink href={corpus}>
              去选诗 <ArrowRight size={16} />
            </ShijingLink>
          </nav>
          <h1 className={chapter.id === 'weijin' ? styles.longTitle : undefined}>{chapter.name}</h1>
          <p>{chapter.intro}</p>
          <nav className={styles.collectionNav} aria-label="本卷浏览方式">
            <ShijingLink href={featuredHref} aria-current={archive ? undefined : 'page'}>
              代表诗人
            </ShijingLink>
            <ShijingLink href={archiveHref} aria-current={archive ? 'page' : undefined}>
              本卷馆藏名录
            </ShijingLink>
          </nav>
        </div>
      </header>
      {archive ? (
        <ChapterArchive
          era={chapter.id}
          dynasties={eraDynasties}
          variant={variant}
          query={query}
          page={page}
        />
      ) : (
        <>
          <form
            key={back}
            className={styles.toolbar}
            action={`${galleryPath}#gallery-results`}
            method="get"
            role="search"
            aria-label="卷内寻人"
          >
            <div className={`${styles.container} ${styles.fields}`}>
              <input type="hidden" name="era" value={chapter.id} />
              <input
                type="search"
                name="q"
                defaultValue={query}
                maxLength={80}
                aria-label="搜索本卷诗人"
                placeholder="搜本卷姓名、字号或代表作"
              />
              <label>
                排序
                <select name="sort" defaultValue={sort}>
                  <option value="default">卷内顺序</option>
                  <option value="early">生年早至晚</option>
                  <option value="late">生年晚至早</option>
                </select>
              </label>
              <label>
                整理
                <select name="view" defaultValue={view}>
                  <option value="all">全部诗人</option>
                  <option value="dynasty">按子朝代分段</option>
                  <option value="portrait">仅看有画像</option>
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
            aria-label="本卷诗人"
          >
            <div className={styles.resultSummary}>
              <p role="status">{people.length} 位代表诗人</p>
              {(query || sort !== 'default' || view !== 'all') && (
                <ShijingLink href={`${galleryPath}?era=${chapter.id}`}>清除筛选</ShijingLink>
              )}
            </div>
            {query && !people.some((poet) => poet.name.includes(query)) && (
              <CrossChapterMatches
                query={query}
                currentEra={chapter.id}
                currentDynasties={eraDynasties}
                backHref={back}
              />
            )}
            {!people.length && (
              <p className={styles.empty}>
                代表诗人中没有匹配项。
                <ShijingLink href={archiveHref}>在本卷馆藏名录继续查找</ShijingLink>
              </p>
            )}
            {groups.map((group) => (
              <div key={group}>
                {group && <h2 className={styles.subgroup}>{group}</h2>}
                {(group ? people.filter((poet) => poet.dynasty === group) : people).map((poet) => {
                  const cardOrder = index;
                  const orientation = index++ % 2 ? 'right' : 'left';
                  const matches = authors.filter(({ name }) => name === poet.name);
                  // Never fall back to a homonymous author from another dynasty (e.g. Eastern Han Zhang Heng -> Song Zhang Heng).
                  const author = matches.find(({ dynasty }) => eraDynasties.includes(dynasty));
                  const detailLink = author && chapterAuthorHref(author.name, author.dynasty, back);
                  const Heading = group ? 'h3' : 'h2';
                  return (
                    <article
                      key={poet.name}
                      className={styles.person}
                      data-orientation={orientation}
                      style={{ '--card-order': Math.min(cardOrder, 7) } as CSSProperties}
                    >
                      <Portrait poet={poet} />
                      <div className={styles.personCopy}>
                        <p className={styles.identity}>
                          {[poet.dynasty, poet.alias].filter(Boolean).join(' · ')}
                        </p>
                        <div className={styles.personTitle}>
                          <Heading>{poet.name}</Heading>
                          <span>{poet.years}</span>
                        </div>
                        <p>{poet.bio}</p>
                        {poet.quote && (
                          <blockquote>
                            {poet.quote[0]}
                            <cite>{poet.quote[1]}</cite>
                          </blockquote>
                        )}
                        <p className={styles.works}>代表作　{poet.works}</p>
                        <div className={styles.personLinks}>
                          {detailLink && (
                            <ShijingLink
                              href={detailLink}
                              className={styles.bioLink}
                              aria-label={`读${poet.name}小传与诗作`}
                            >
                              读小传与诗作 <ArrowRight size={16} />
                            </ShijingLink>
                          )}
                          {poet.source && (
                            <a
                              href={poet.source.href}
                              className={styles.bioLink}
                              target="_blank"
                              rel="noreferrer"
                              title={poet.source.name}
                            >
                              资料出处<span className="sr-only"> · {poet.source.name}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ))}
          </section>
        </>
      )}
      <nav className={`${styles.container} ${styles.nextChapter}`} aria-label="相邻朝代">
        {previous ? (
          <ShijingLink href={`${galleryPath}?era=${previous.id}`}>
            <ArrowLeft size={16} /> {previous.name}
          </ShijingLink>
        ) : (
          <ShijingLink href={entrance}>飞天总卷</ShijingLink>
        )}
        {next ? (
          <ShijingLink href={`${galleryPath}?era=${next.id}`}>
            {next.name} <ArrowRight size={16} />
          </ShijingLink>
        ) : (
          <ShijingLink href={corpus}>去选诗</ShijingLink>
        )}
      </nav>
    </main>
  );
}
