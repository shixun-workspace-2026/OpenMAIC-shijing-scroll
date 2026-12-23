import type { Metadata } from 'next';
import type { CSSProperties } from 'react';
import Image from 'next/image';
import { ArrowLeft, ArrowRight, Search } from 'lucide-react';
import { ShijingLink } from '@/components/poetry/shijing-link';
import { poetBioHref } from '@/lib/poetry/author-types';
import { chapters, galleryPath, type GalleryPoet } from './gallery/gallery-data';
import styles from './gallery/gallery.module.css';

export const metadata: Metadata = {
  title: '诗人列传 · 诗境',
  description: '沿敦煌飞天朝代总卷入画，按朝代阅历代诗人小传与代表作。',
};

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
        <div className={`${styles.imageFrame} ${styles.unavailable}`}>画像待核</div>
      )}
    </figure>
  );
}

export default async function PoetsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const filters = await searchParams;
  const eraParam = Array.isArray(filters.era) ? filters.era[0] : filters.era;
  const chapter = chapters.find(({ id }) => id === eraParam);

  if (!chapter) {
    return (
      <main className={styles.shell} lang="zh-CN">
        <h1 className="sr-only">飞天朝代总卷 · 诗人列传</h1>
        <div className={styles.mural}>
          <Image
            unoptimized
            src="/poetry/poet-gallery/apsara.webp"
            alt="暖宣纸色敦煌飞天，长带环绕云纹"
            fill
            loading="eager"
            sizes="100vw"
            className={styles.muralArt}
          />
          <ShijingLink href={corpus} className={styles.catalogJump}>
            全库寻诗 <ArrowRight size={16} />
          </ShijingLink>
          <nav aria-label="画中朝代">
            {chapters.map((era) => (
              <ShijingLink
                key={era.id}
                href={`${galleryPath}?era=${era.id}`}
                className={`${styles.label} ${era.id === 'weijin' ? styles.longLabel : ''}`}
                style={
                  {
                    '--x': `${era.desktop[0]}%`,
                    '--y': `${era.desktop[1]}%`,
                    '--phone-x': `${era.phone[0]}%`,
                    '--phone-y': `${era.phone[1]}%`,
                  } as CSSProperties
                }
              >
                {era.name}
              </ShijingLink>
            ))}
          </nav>
        </div>
      </main>
    );
  }

  const query = typeof filters.q === 'string' ? filters.q.trim().slice(0, 80) : '';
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
  let index = 0;

  return (
    <main className={styles.shell} lang="zh-CN">
      <header className={styles.chapter}>
        <div className={styles.container}>
          <nav className={styles.breadcrumb} aria-label="列传导航">
            <ShijingLink href={galleryPath}>
              <ArrowLeft size={16} /> 飞天总卷
            </ShijingLink>
            <ShijingLink href={corpus}>
              全库寻诗 <ArrowRight size={16} />
            </ShijingLink>
          </nav>
          <h1 className={chapter.id === 'weijin' ? styles.longTitle : undefined}>{chapter.name}</h1>
          <p>{chapter.intro}</p>
        </div>
      </header>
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
      <section id="gallery-results" className={`${styles.container} ${styles.entries}`} aria-label="本卷诗人">
        <div className={styles.resultSummary}>
          <p role="status">{people.length} 位诗人</p>
          {(query || sort !== 'default' || view !== 'all') && (
            <ShijingLink href={`${galleryPath}?era=${chapter.id}`}>清除筛选</ShijingLink>
          )}
        </div>
        {!people.length && (
          <p className={styles.empty}>
            本卷没有匹配的诗人。<ShijingLink href={corpus}>去全库寻诗</ShijingLink>
          </p>
        )}
        {groups.map((group) => (
          <div key={group}>
            {group && <h2 className={styles.subgroup}>{group}</h2>}
            {(group ? people.filter((poet) => poet.dynasty === group) : people).map((poet) => {
              const orientation = index++ % 2 ? 'right' : 'left';
              const detail = poetBioHref(poet.name);
              const detailLink = detail
                ? `${detail}?${new URLSearchParams({ catalog: back })}`
                : corpus;
              const Heading = group ? 'h3' : 'h2';
              return (
                <article key={poet.name} className={styles.person} data-orientation={orientation}>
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
                    <ShijingLink
                      href={detailLink}
                      className={styles.bioLink}
                      aria-label={`读${poet.name}小传与诗作`}
                    >
                      读小传与诗作 <ArrowRight size={16} />
                    </ShijingLink>
                  </div>
                </article>
              );
            })}
          </div>
        ))}
        <nav className={styles.nextChapter} aria-label="相邻朝代">
          {previous ? (
            <ShijingLink href={`${galleryPath}?era=${previous.id}`}>
              <ArrowLeft size={16} /> {previous.name}
            </ShijingLink>
          ) : (
            <ShijingLink href={galleryPath}>飞天总卷</ShijingLink>
          )}
          {next ? (
            <ShijingLink href={`${galleryPath}?era=${next.id}`}>
              {next.name} <ArrowRight size={16} />
            </ShijingLink>
          ) : (
            <ShijingLink href={corpus}>全库寻诗</ShijingLink>
          )}
        </nav>
      </section>
    </main>
  );
}
