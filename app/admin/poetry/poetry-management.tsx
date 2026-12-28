'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  FileUp,
  LibraryBig,
  LoaderCircle,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { AdminNavigation } from '@/app/admin/admin-navigation';
import {
  BATCH_TEXT_SAMPLE,
  COMMON_DYNASTIES,
  COMMON_GENRES,
  defaultCollectionFor,
  normalizeParagraphLines,
  parseBatchPoetryInput,
  type AdminPoemRecord,
  type AdminPoetryListResult,
  type AdminPoetrySourceFilter,
} from '@/lib/poetry/admin-poetry';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import styles from '../users/user-management.module.css';
import pStyles from './poetry-management.module.css';

interface DuplicateInfo {
  readonly id: string;
  readonly title: string;
  readonly author: string;
  readonly dynasty: string;
  readonly collection: string;
  readonly sourcePath: string;
}

interface PoemFormState {
  title: string;
  author: string;
  dynasty: string;
  genre: string;
  collection: string;
  paragraphsText: string;
  authorBio: string;
  allowDuplicate: boolean;
}

const EMPTY_FORM: PoemFormState = {
  title: '',
  author: '',
  dynasty: '明',
  genre: '诗',
  collection: '',
  paragraphsText: '',
  authorBio: '',
  allowDuplicate: false,
};

export function PoetryManagement() {
  const gateOpen = useAccessCodeGateOpen();
  const { loaded, mode, user, authVersion } = useShijingAuth();
  const allowed = mode === 'user' && user?.role === 'admin';

  const [draftQuery, setDraftQuery] = useState('');
  const [query, setQuery] = useState('');
  const [dynasty, setDynasty] = useState('');
  const [genre, setGenre] = useState('');
  const [source, setSource] = useState<AdminPoetrySourceFilter>('all');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);

  const [data, setData] = useState<AdminPoetryListResult | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [error, setError] = useState('');
  const [denied, setDenied] = useState(false);

  // Create / Edit modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPoem, setEditingPoem] = useState<AdminPoemRecord | null>(null);
  const [form, setForm] = useState<PoemFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [checkingDup, setCheckingDup] = useState(false);
  const [dupResult, setDupResult] = useState<{ checked: boolean; match: DuplicateInfo | null }>({
    checked: false,
    match: null,
  });

  // Batch import modal state
  const [batchOpen, setBatchOpen] = useState(false);
  const [batchText, setBatchText] = useState('');
  const [batchMode, setBatchMode] = useState<'skip' | 'overwrite'>('skip');
  const [importing, setImporting] = useState(false);

  const [deletingId, setDeletingId] = useState<string | null>(null);

  const requestKey = `${authVersion}:${query}:${dynasty}:${genre}:${source}:${page}:${revision}`;
  const loading = Boolean(gateOpen && loaded && allowed && loadedKey !== requestKey);

  useEffect(() => {
    if (!gateOpen || !loaded || !allowed) return;
    const controller = new AbortController();
    const params = new URLSearchParams({
      q: query,
      dynasty,
      genre,
      source,
      page: String(page),
      pageSize: '15',
    });

    fetch(`/api/admin/poetry?${params.toString()}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json().catch(() => ({}))) as AdminPoetryListResult & {
          error?: string;
        };
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) setDenied(true);
          throw new Error(body.error || '加载诗词库失败。');
        }
        setDenied(false);
        setError('');
        setData(body);
        setLoadedKey(requestKey);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : '加载诗词库失败。');
        setLoadedKey(requestKey);
      });

    return () => controller.abort();
  }, [gateOpen, loaded, allowed, query, dynasty, genre, source, page, requestKey]);

  const parsedBatch = useMemo(
    () => (batchText.trim() ? parseBatchPoetryInput(batchText) : { items: [], errors: [] }),
    [batchText],
  );

  const dynastyOptions = useMemo(() => {
    const names = new Set<string>(COMMON_DYNASTIES);
    for (const item of data?.stats.dynasties ?? []) {
      if (item.name) names.add(item.name);
    }
    return [...names];
  }, [data?.stats.dynasties]);

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(draftQuery.trim());
  };

  const openCreateModal = () => {
    setEditingPoem(null);
    setForm({ ...EMPTY_FORM, dynasty: dynasty || '明' });
    setDupResult({ checked: false, match: null });
    setEditorOpen(true);
  };

  const openEditModal = (poem: AdminPoemRecord) => {
    setEditingPoem(poem);
    setForm({
      title: poem.title,
      author: poem.author,
      dynasty: poem.dynasty,
      genre: poem.genre,
      collection: poem.collection,
      paragraphsText: poem.paragraphs.join('\n'),
      authorBio: '',
      allowDuplicate: true,
    });
    setDupResult({ checked: false, match: null });
    setEditorOpen(true);
  };

  const runDuplicateCheck = async () => {
    if (!form.title.trim() || !form.author.trim()) {
      toast.error('请先填写诗题与作者再查重');
      return;
    }
    setCheckingDup(true);
    try {
      const res = await fetch('/api/admin/poetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'check-duplicate',
          title: form.title.trim(),
          author: form.author.trim(),
          excludeId: editingPoem?.id,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        duplicate?: DuplicateInfo | null;
        error?: string;
      };
      if (!res.ok) throw new Error(body.error || '查重失败');
      setDupResult({ checked: true, match: body.duplicate ?? null });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '查重失败');
    } finally {
      setCheckingDup(false);
    }
  };

  const handleSavePoem = async (event: FormEvent) => {
    event.preventDefault();
    const paragraphs = normalizeParagraphLines(form.paragraphsText);
    if (!form.title.trim() || !form.author.trim() || !form.dynasty.trim()) {
      toast.error('请完整填写诗题、作者和朝代');
      return;
    }
    if (paragraphs.length === 0) {
      toast.error('请至少填写一句正文');
      return;
    }

    const payload = {
      title: form.title.trim(),
      author: form.author.trim(),
      dynasty: form.dynasty.trim(),
      genre: form.genre.trim() || '诗',
      collection:
        form.collection.trim() || defaultCollectionFor(form.dynasty.trim(), form.genre.trim() || '诗'),
      paragraphs,
      ...(form.authorBio.trim() ? { authorBio: form.authorBio.trim() } : {}),
    };

    setSaving(true);
    try {
      const res = editingPoem
        ? await fetch(`/api/admin/poetry/${encodeURIComponent(editingPoem.id)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/admin/poetry', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action: 'create',
              allowDuplicate: form.allowDuplicate,
              poem: payload,
            }),
          });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || '保存失败');

      toast.success(
        editingPoem
          ? `已更新《${payload.title}》并刷新全站索引`
          : `已录入 ${payload.dynasty} · ${payload.author}《${payload.title}》，全站即时可搜`,
      );
      setEditorOpen(false);
      setRevision((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePoem = async (poem: AdminPoemRecord) => {
    const tip = poem.isManual
      ? `确定删除管理员录入的 ${poem.author}《${poem.title}》吗？`
      : `注意：${poem.author}《${poem.title}》属于原始古籍库词条（${poem.collection}），删除后不可自动恢复。确认删除？`;
    if (!window.confirm(tip)) return;

    setDeletingId(poem.id);
    try {
      const res = await fetch(`/api/admin/poetry/${encodeURIComponent(poem.id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(body.error || '删除失败');
      toast.success(`已删除《${poem.title}》`);
      setRevision((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeletingId(null);
    }
  };

  const handleBatchImport = async () => {
    if (parsedBatch.items.length === 0) {
      toast.error(parsedBatch.errors[0] || '未解析出有效诗词');
      return;
    }
    setImporting(true);
    try {
      const res = await fetch('/api/admin/poetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'batch',
          mode: batchMode,
          items: parsedBatch.items,
        }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        summary?: { createdCount: number; updatedCount: number; skippedCount: number };
        error?: string;
      };
      if (!res.ok) throw new Error(body.error || '批量导入失败');
      const s = body.summary;
      toast.success(
        `批量导入完成：新增 ${s?.createdCount ?? 0} 首，覆盖 ${s?.updatedCount ?? 0} 首，跳过重复 ${s?.skippedCount ?? 0} 首`,
      );
      setBatchOpen(false);
      setBatchText('');
      setSource('manual');
      setPage(1);
      setRevision((v) => v + 1);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '批量导入失败');
    } finally {
      setImporting(false);
    }
  };

  const pages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.pageSize ?? 15)));

  return (
    <main className={`${styles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            <BookOpen size={17} />
          </span>
          诗境
        </Link>
        <div className={pStyles.headerActions}>
          <Link href="/" className={pStyles.backLink}>
            <ArrowLeft size={15} />
            返回首页
          </Link>
          <ShijingAuthMenu compact />
        </div>
      </header>

      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>诗境 · 典籍馆藏维护</p>
          <h1>
            <LibraryBig size={28} />
            诗词库管理
          </h1>
          <p className={styles.muted}>
            补录明清、魏晋等缺失朝代诗词，或修订现有典籍词条；保存后自动同步诗人名录与全站检索索引。
          </p>
        </div>
        {allowed && (
          <div className={pStyles.headingActions}>
            <button type="button" className={pStyles.primaryBtn} onClick={openCreateModal}>
              <Plus size={16} />
              新增诗词
            </button>
            <button
              type="button"
              className={pStyles.secondaryBtn}
              onClick={() => setBatchOpen(true)}
            >
              <FileUp size={16} />
              批量导入
            </button>
            <button
              type="button"
              className={pStyles.secondaryBtn}
              onClick={() => setRevision((v) => v + 1)}
            >
              <RefreshCw size={15} />
              刷新
            </button>
          </div>
        )}
      </div>

      {allowed && <AdminNavigation />}

      {!loaded ? (
        <p className={styles.empty}>
          <LoaderCircle className={styles.spin} />
          正在确认登录状态…
        </p>
      ) : !allowed || denied ? (
        <section className={styles.empty}>
          <ShieldCheck size={36} />
          <h2>{user ? '需要管理员权限' : '请先登录管理员账号'}</h2>
          <p className={styles.muted}>{error || '仅管理员可增删或批量导入全站诗词典籍。'}</p>
        </section>
      ) : (
        <>
          <section className={styles.stats} aria-label="馆藏统计">
            <div>
              <span>全库诗词总数</span>
              <strong>{(data?.stats.total ?? 0).toLocaleString('zh-CN')}</strong>
            </div>
            <div>
              <span>覆盖朝代数</span>
              <strong>{data?.stats.dynastyCount ?? 0}</strong>
            </div>
            <div>
              <span>管理员补录数</span>
              <strong>{(data?.stats.manualCount ?? 0).toLocaleString('zh-CN')}</strong>
            </div>
          </section>

          {data && data.stats.dynasties.length > 0 && (
            <div className={pStyles.dynastyStrip}>
              <span className={pStyles.stripLabel}>朝代馆藏：</span>
              <button
                type="button"
                className={pStyles.dynastyChip}
                data-active={dynasty === ''}
                onClick={() => {
                  setDynasty('');
                  setPage(1);
                }}
              >
                全部
              </button>
              {data.stats.dynasties.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  className={pStyles.dynastyChip}
                  data-active={dynasty === item.name}
                  onClick={() => {
                    setDynasty((prev) => (prev === item.name ? '' : item.name));
                    setPage(1);
                  }}
                >
                  {item.name}
                  <small>{item.count.toLocaleString('zh-CN')}</small>
                </button>
              ))}
            </div>
          )}

          <section className={styles.panel}>
            <form className={pStyles.toolbar} onSubmit={handleSearch}>
              <label className={pStyles.searchBox}>
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  value={draftQuery}
                  onChange={(e) => setDraftQuery(e.target.value)}
                  placeholder="搜诗题、作者、朝代或名句（如：石灰吟、于谦、明）…"
                />
              </label>

              <select
                aria-label="按朝代筛选"
                value={dynasty}
                onChange={(e) => {
                  setDynasty(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">全部朝代</option>
                {dynastyOptions.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                aria-label="按体裁筛选"
                value={genre}
                onChange={(e) => {
                  setGenre(e.target.value);
                  setPage(1);
                }}
              >
                <option value="">全部体裁</option>
                {COMMON_GENRES.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>

              <select
                aria-label="按来源筛选"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value as AdminPoetrySourceFilter);
                  setPage(1);
                }}
              >
                <option value="all">全部来源</option>
                <option value="manual">仅管理员补录</option>
                <option value="corpus">仅原始古籍库</option>
              </select>

              <button type="submit" className={pStyles.secondaryBtn}>
                检索
              </button>
            </form>

            {error && <p className={pStyles.dupBanner}>{error}</p>}

            {loading ? (
              <p className={styles.empty}>
                <LoaderCircle className={styles.spin} />
                正在检索诗词馆藏…
              </p>
            ) : !data || data.items.length === 0 ? (
              <div className={styles.empty}>
                <p>当前筛选条件下暂无诗词。</p>
                <button type="button" className={pStyles.primaryBtn} onClick={openCreateModal}>
                  <Plus size={16} />
                  立即补录一首
                </button>
              </div>
            ) : (
              <>
                <div className={pStyles.list}>
                  {data.items.map((poem) => (
                    <article key={poem.id} className={pStyles.poemCard}>
                      <div className={pStyles.poemMain}>
                        <div className={pStyles.poemHead}>
                          <h3 className={pStyles.poemTitle}>《{poem.title}》</h3>
                          <span className={pStyles.badge}>{poem.dynasty || '年代未详'}</span>
                          <span className={pStyles.badge}>{poem.genre}</span>
                          <span
                            className={`${pStyles.badge} ${poem.isManual ? pStyles.manualBadge : pStyles.corpusBadge}`}
                          >
                            {poem.isManual ? '管理员补录' : poem.collection || '原始古籍库'}
                          </span>
                        </div>
                        <div className={pStyles.poemMeta}>
                          作者：{poem.author} · 部类：{poem.collection || '未分类'} · 编号：{poem.id}
                        </div>
                        <p className={pStyles.poemVerses}>
                          {poem.paragraphs.slice(0, 4).join('\n')}
                          {poem.paragraphs.length > 4
                            ? `\n……（共 ${poem.paragraphs.length} 句/段）`
                            : ''}
                        </p>
                      </div>
                      <div className={pStyles.poemActions}>
                        <Link
                          href={`/read?id=${encodeURIComponent(poem.id)}`}
                          className={pStyles.actionBtn}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <ExternalLink size={14} />
                          读诗
                        </Link>
                        <button
                          type="button"
                          className={pStyles.actionBtn}
                          onClick={() => openEditModal(poem)}
                        >
                          <Pencil size={14} />
                          编辑
                        </button>
                        <button
                          type="button"
                          className={pStyles.dangerBtn}
                          disabled={deletingId === poem.id}
                          onClick={() => void handleDeletePoem(poem)}
                        >
                          <Trash2 size={14} />
                          {deletingId === poem.id ? '删除中' : '删除'}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>

                <div className={pStyles.pager}>
                  <span>
                    共 {data.total.toLocaleString('zh-CN')} 首 · 第 {data.page} / {pages} 页
                  </span>
                  <div className={pStyles.pagerButtons}>
                    <button
                      type="button"
                      className={pStyles.secondaryBtn}
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      <ChevronLeft size={15} />
                      上一页
                    </button>
                    <button
                      type="button"
                      className={pStyles.secondaryBtn}
                      disabled={page >= pages}
                      onClick={() => setPage((p) => Math.min(pages, p + 1))}
                    >
                      下一页
                      <ChevronRight size={15} />
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>
        </>
      )}

      {editorOpen && (
        <div
          className={pStyles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label={editingPoem ? '编辑诗词' : '新增诗词'}
        >
          <div className={pStyles.modalCard}>
            <div className={pStyles.modalHeader}>
              <h2>{editingPoem ? `编辑《${editingPoem.title}》` : '新增诗词'}</h2>
              <button
                type="button"
                className={pStyles.actionBtn}
                onClick={() => setEditorOpen(false)}
                aria-label="关闭弹窗"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSavePoem}>
              <div className={pStyles.formGrid}>
                <div className={pStyles.field}>
                  <label htmlFor="poem-title">诗题 / 词牌名 *</label>
                  <input
                    id="poem-title"
                    required
                    value={form.title}
                    onChange={(e) => {
                      setForm((f) => ({ ...f, title: e.target.value }));
                      setDupResult({ checked: false, match: null });
                    }}
                    placeholder="例如：石灰吟、临江仙·滚滚长江东逝水"
                  />
                </div>

                <div className={pStyles.field}>
                  <label htmlFor="poem-author">作者 *</label>
                  <input
                    id="poem-author"
                    required
                    value={form.author}
                    onChange={(e) => {
                      setForm((f) => ({ ...f, author: e.target.value }));
                      setDupResult({ checked: false, match: null });
                    }}
                    placeholder="例如：于谦、杨慎、陶渊明"
                  />
                </div>

                <div className={pStyles.field}>
                  <label htmlFor="poem-dynasty">朝代 *（可直接输入自定义朝代）</label>
                  <input
                    id="poem-dynasty"
                    list="common-dynasties-list"
                    required
                    value={form.dynasty}
                    onChange={(e) => setForm((f) => ({ ...f, dynasty: e.target.value }))}
                    placeholder="例如：明、清、魏晋"
                  />
                  <datalist id="common-dynasties-list">
                    {COMMON_DYNASTIES.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                </div>

                <div className={pStyles.field}>
                  <label htmlFor="poem-genre">体裁 *</label>
                  <select
                    id="poem-genre"
                    value={form.genre}
                    onChange={(e) => setForm((f) => ({ ...f, genre: e.target.value }))}
                  >
                    {COMMON_GENRES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={`${pStyles.field} ${pStyles.fieldFull}`}>
                  <label htmlFor="poem-collection">
                    部类 / 集别（留空自动生成「{defaultCollectionFor(form.dynasty, form.genre)}」）
                  </label>
                  <input
                    id="poem-collection"
                    value={form.collection}
                    onChange={(e) => setForm((f) => ({ ...f, collection: e.target.value }))}
                    placeholder={defaultCollectionFor(form.dynasty, form.genre)}
                  />
                </div>

                <div className={`${pStyles.field} ${pStyles.fieldFull}`}>
                  <label htmlFor="poem-paragraphs">正文 *（每行一句或一段，自动拆分为诗句数组）</label>
                  <textarea
                    id="poem-paragraphs"
                    required
                    value={form.paragraphsText}
                    onChange={(e) => setForm((f) => ({ ...f, paragraphsText: e.target.value }))}
                    placeholder={'千锤万凿出深山，烈火焚烧若等闲。\n粉骨碎身浑不怕，要留清白在人间。'}
                  />
                </div>

                <div className={`${pStyles.field} ${pStyles.fieldFull}`}>
                  <label htmlFor="poem-author-bio">
                    诗人简介（选填：若诗人库尚未收录该诗人，将自动同步建档）
                  </label>
                  <textarea
                    id="poem-author-bio"
                    style={{ minHeight: 74 }}
                    value={form.authorBio}
                    onChange={(e) => setForm((f) => ({ ...f, authorBio: e.target.value }))}
                    placeholder="例如：于谦（1398—1457），字廷益，号节庵，明代名臣、民族英雄、诗人。"
                  />
                </div>
              </div>

              {dupResult.checked && dupResult.match && (
                <div className={pStyles.dupBanner}>
                  <span>
                    已检测到同名同作者作品：{dupResult.match.author}《{dupResult.match.title}》（
                    {dupResult.match.dynasty} · {dupResult.match.collection}）
                  </span>
                  {!editingPoem && (
                    <label className={pStyles.checkboxRow}>
                      <input
                        type="checkbox"
                        checked={form.allowDuplicate}
                        onChange={(e) =>
                          setForm((f) => ({ ...f, allowDuplicate: e.target.checked }))
                        }
                      />
                      仍作为异本/新条目允许重名录入
                    </label>
                  )}
                </div>
              )}

              {dupResult.checked && !dupResult.match && (
                <div className={pStyles.okBanner}>
                  <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 6 }} />
                  未发现重复，可直接入库。
                </div>
              )}

              <div className={pStyles.modalFooter}>
                <button
                  type="button"
                  className={pStyles.secondaryBtn}
                  disabled={checkingDup}
                  onClick={() => void runDuplicateCheck()}
                >
                  {checkingDup ? '查重中…' : '一键查重'}
                </button>
                <div className={pStyles.footerRight}>
                  <button
                    type="button"
                    className={pStyles.secondaryBtn}
                    onClick={() => setEditorOpen(false)}
                  >
                    取消
                  </button>
                  <button type="submit" className={pStyles.primaryBtn} disabled={saving}>
                    {saving ? '保存中…' : editingPoem ? '保存修改' : '确认录入'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {batchOpen && (
        <div
          className={pStyles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label="批量导入诗词"
        >
          <div className={pStyles.modalCard}>
            <div className={pStyles.modalHeader}>
              <h2>批量导入诗词（文本 / JSON）</h2>
              <button
                type="button"
                className={pStyles.actionBtn}
                onClick={() => setBatchOpen(false)}
                aria-label="关闭弹窗"
              >
                <X size={16} />
              </button>
            </div>

            <div className={pStyles.field}>
              <label htmlFor="batch-poetry-input">
                支持粘贴 JSON 数组，或用 `---` 分隔的简易文本块（单次最多 200 首）
              </label>
              <textarea
                id="batch-poetry-input"
                style={{ minHeight: 220 }}
                value={batchText}
                onChange={(e) => setBatchText(e.target.value)}
                placeholder={BATCH_TEXT_SAMPLE}
              />
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12, gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className={pStyles.actionBtn}
                onClick={() => setBatchText(BATCH_TEXT_SAMPLE)}
              >
                填入明朝诗词示例
              </button>
              <label style={{ fontSize: 13, color: 'var(--color-muted)' }}>
                遇到同名同作者时：
                <select
                  value={batchMode}
                  onChange={(e) => setBatchMode(e.target.value as 'skip' | 'overwrite')}
                  style={{ marginLeft: 6, padding: '5px 8px' }}
                >
                  <option value="skip">跳过重复（推荐）</option>
                  <option value="overwrite">覆盖更新原条目</option>
                </select>
              </label>
            </div>

            {parsedBatch.errors.length > 0 && (
              <div className={pStyles.dupBanner}>
                {parsedBatch.errors.slice(0, 5).map((errText, idx) => (
                  <span key={idx}>{errText}</span>
                ))}
              </div>
            )}

            {parsedBatch.items.length > 0 && (
              <div className={pStyles.previewList}>
                <strong>已解析 {parsedBatch.items.length} 首待导入：</strong>
                {parsedBatch.items.slice(0, 20).map((item, idx) => (
                  <div key={idx} className={pStyles.previewItem}>
                    {idx + 1}. [{item.dynasty} · {item.genre}] {item.author}《{item.title}》—{' '}
                    {item.paragraphs[0]}
                  </div>
                ))}
                {parsedBatch.items.length > 20 && (
                  <div className={pStyles.previewItem}>
                    ……其余 {parsedBatch.items.length - 20} 首已就绪
                  </div>
                )}
              </div>
            )}

            <div className={pStyles.modalFooter}>
              <span style={{ fontSize: 13, color: 'var(--color-muted)' }}>
                导入后将自动同步诗人表并刷新全站检索
              </span>
              <div className={pStyles.footerRight}>
                <button
                  type="button"
                  className={pStyles.secondaryBtn}
                  onClick={() => setBatchOpen(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className={pStyles.primaryBtn}
                  disabled={importing || parsedBatch.items.length === 0}
                  onClick={() => void handleBatchImport()}
                >
                  {importing ? '导入中…' : `确认导入（${parsedBatch.items.length} 首）`}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
