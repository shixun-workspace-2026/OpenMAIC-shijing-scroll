'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { AdminNavigation } from '@/app/admin/admin-navigation';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import { POETRY_GEO_LANDMARKS } from '@/lib/poetry/geo-gazetteer';
import base from '../users/user-management.module.css';
import styles from './gallery-management.module.css';

type Gallery = {
  profile: { name: string; modernName: string; subject: string };
  revision: number;
  selectedIds: string[];
  blockedIds: string[];
  candidates: Array<{ id: string; url: string; caption: string; pageUrl: string; source: string }>;
};
const choices = [
  { name: '姑苏城', modernName: '江苏省苏州市' },
  { name: '庐山 · 香炉峰', modernName: '江西省九江市庐山香炉峰' },
  { name: '襄阳 · 鹿门山', modernName: '湖北省襄阳市鹿门山' },
  ...POETRY_GEO_LANDMARKS.map((p) => ({ name: p.name, modernName: p.modernName })),
];
export function GalleryManagement() {
  const { authVersion, ownerId } = useShijingAuth();
  return <GalleryContent key={`${authVersion}:${ownerId}`} />;
}
function GalleryContent() {
  const { loaded, user, refresh, authVersion, ownerId } = useShijingAuth();
  const gateOpen = useAccessCodeGateOpen();
  const allowed = loaded && user?.role === 'admin';
  const scope = `${authVersion}:${ownerId}`;
  const current = () =>
    `${useShijingAuth.getState().authVersion}:${useShijingAuth.getState().ownerId}` === scope;
  const [place, setPlace] = useState(0);
  const [customDraft, setCustomDraft] = useState({ name: '', modernName: '' });
  const [custom, setCustom] = useState({ name: '', modernName: '' });
  const choice = place === -1 ? custom : choices[place];
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState(false);
  const [gallery, setGallery] = useState<Gallery | null>(null);
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [blocked, setBlocked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (gateOpen && !loaded) void refresh();
  }, [gateOpen, loaded, refresh]);
  useEffect(() => {
    if (!allowed || !gateOpen) return;
    if (!choice.name.trim()) {
      setGallery(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setGallery(null);
    setError('');
    const query = new URLSearchParams({
      place: choice.name,
      modernName: choice.modernName,
      ...(search ? { search: '1' } : {}),
      ...(search ? { force: '1' } : {}),
    });
    fetch(`/api/admin/geography/photos?${query}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || '图库读取失败。');
        return data as Gallery;
      })
      .then((data) => {
        if (!controller.signal.aborted && current()) {
          setGallery(data);
          setSelected(data.selectedIds);
          setBlocked(data.blockedIds);
          setFailedPhotos([]);
        }
      })
      .catch((e) => {
        if (!controller.signal.aborted && current())
          setError(e instanceof Error ? e.message : '图库读取失败。');
      })
      .finally(() => {
        if (!controller.signal.aborted && current()) setLoading(false);
      });
    return () => controller.abort();
    // Identity changes remount GalleryContent and abort the previous request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, gateOpen, choice.name, choice.modernName, revision, search]);
  function toggle(id: string) {
    setMessage('');
    if (selected.includes(id)) setSelected(selected.filter((x) => x !== id));
    else if (selected.length < 4) {
      setSelected([...selected, id]);
      setBlocked(blocked.filter((x) => x !== id));
    } else setError('最多精选四张图片，请先取消一张。');
  }
  function move(id: string, delta: number) {
    const next = [...selected],
      index = next.indexOf(id),
      target = index + delta;
    if (index < 0 || target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setSelected(next);
  }
  async function save(mode: 'manual' | 'automatic') {
    if (!gallery || busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch('/api/admin/geography/photos', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          place: choice.name,
          modernName: choice.modernName,
          revision: gallery.revision,
          mode,
          selectedIds: mode === 'manual' ? selected : [],
          blockedIds: blocked,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '保存失败。');
      if (current()) {
        setRevision((r) => r + 1);
        setMessage(
          mode === 'manual'
            ? '精选顺序与屏蔽列表已保存，舆图立即使用新选择。'
            : '已恢复自动甄选，屏蔽列表继续生效。',
        );
      }
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : '保存失败。');
    } finally {
      if (current()) setBusy(false);
    }
  }
  async function uploadPhoto(file: File) {
    if (!gallery || uploading || busy) return;
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const form = new FormData();
      form.set('place', choice.name);
      form.set('modernName', choice.modernName);
      form.set('revision', String(gallery.revision));
      form.set('file', file);
      const response = await fetch('/api/admin/geography/photos', { method: 'POST', body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '图片上传失败。');
      setGallery((current) =>
        current
          ? {
              ...current,
              revision: data.revision,
              candidates: [...current.candidates, data.photo],
            }
          : current,
      );
      setMessage('图片已上传，请勾选后保存精选。');
    } catch (error) {
      setError(error instanceof Error ? error.message : '图片上传失败。');
    } finally {
      setUploading(false);
      if (uploadRef.current) uploadRef.current.value = '';
    }
  }
  return (
    <main className={`${base.page} shijingTokens`} lang="zh-CN">
      <header className={base.header}>
        <Link href="/" className={base.brand}>
          <span>诗</span>诗境
        </Link>
        <nav>
          <Link href="/map">诗词舆图</Link>
          <Link href="/admin/users">用户管理</Link>
          <ShijingAuthMenu compact />
        </nav>
      </header>
      {allowed && <AdminNavigation />}
      <div className={styles.intro}>
        <h1>舆图配图管理</h1>
        <p>核对真实地点和画面主体后再选入图库。第一张为封面，最多四张；未选图片不会随精选发布。</p>
      </div>
      {!loaded ? (
        <p>正在核验身份…</p>
      ) : !allowed ? (
        <p>需要管理员账号。请通过右上角登录后访问。</p>
      ) : (
        <>
          <div className={styles.tools}>
            <label htmlFor="gallery-place">选择地点</label>
            <select
              id="gallery-place"
              value={place}
              disabled={busy || loading}
              onChange={(e) => {
                setPlace(Number(e.target.value));
                setSearch(false);
                setMessage('');
              }}
            >
              {choices.map((p, i) => (
                <option key={`${p.name}:${i}`} value={i}>
                  {p.name}
                </option>
              ))}
              <option value={-1}>其他地点…</option>
            </select>
            <button
              type="button"
              disabled={loading || busy || !choice.name.trim()}
              onClick={() => {
                setSearch(true);
                setRevision((r) => r + 1);
              }}
            >
              查找候选图片
            </button>
            <input
              ref={uploadRef}
              className={styles.hiddenFile}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void uploadPhoto(file);
              }}
            />
            <button
              type="button"
              className={styles.uploadButton}
              disabled={!gallery || uploading || busy || loading}
              onClick={() => uploadRef.current?.click()}
            >
              <Upload size={15} />
              {uploading ? '正在上传…' : '上传本地图片'}
            </button>
          </div>
          {place === -1 && (
            <form
              className={styles.tools}
              onSubmit={(e) => {
                e.preventDefault();
                if (customDraft.name.trim()) {
                  setCustom({
                    name: customDraft.name.trim(),
                    modernName: customDraft.modernName.trim(),
                  });
                  setSearch(false);
                  setMessage('');
                  setRevision((r) => r + 1);
                }
              }}
            >
              <label>
                地点名称{' '}
                <input
                  value={customDraft.name}
                  required
                  maxLength={80}
                  onChange={(e) => setCustomDraft({ ...customDraft, name: e.target.value })}
                />
              </label>
              <label>
                今地位置{' '}
                <input
                  value={customDraft.modernName}
                  maxLength={160}
                  placeholder="如：浙江省绍兴市新昌县"
                  onChange={(e) => setCustomDraft({ ...customDraft, modernName: e.target.value })}
                />
              </label>
              <button type="submit" disabled={busy || loading}>
                打开地点图库
              </button>
            </form>
          )}
          {gallery && <p>选图要求：{gallery.profile.subject}</p>}
          {loading && <p role="status">正在读取候选图库…</p>}
          {error && (
            <p role="alert" className={styles.error}>
              {error}
            </p>
          )}
          {message && (
            <p role="status" className={styles.status}>
              {message}
            </p>
          )}
          {gallery && (
            <>
              <div className={styles.actions}>
                <button type="button" disabled={busy} onClick={() => void save('manual')}>
                  {busy ? '正在保存…' : `保存精选（${selected.length} 张）`}
                </button>
                <button type="button" disabled={busy} onClick={() => void save('automatic')}>
                  恢复自动甄选
                </button>
                <span>未选择图片时，该地点暂不展示实景图。</span>
              </div>
              {!gallery.candidates.length && <p>暂时没有候选图片，可点击“查找候选图片”。</p>}
              <div className={styles.grid}>
                {gallery.candidates.map((photo) => {
                  const order = selected.indexOf(photo.id);
                  const failed = failedPhotos.includes(photo.id);
                  return (
                    <article
                      key={photo.id}
                      className={styles.card}
                      data-selected={order >= 0}
                      data-blocked={blocked.includes(photo.id)}
                      data-unavailable={failed}
                    >
                      {failed ? (
                        <div
                          className={styles.imagePlaceholder}
                          role="img"
                          aria-label="图片暂不可用"
                        >
                          <span>图片暂不可用</span>
                          <small>请重新查找候选或更换图片</small>
                        </div>
                      ) : (
                        <img
                          src={photo.url}
                          alt={photo.caption}
                          loading="lazy"
                          onError={() => {
                            setFailedPhotos((current) =>
                              current.includes(photo.id) ? current : [...current, photo.id],
                            );
                            setSelected((current) => current.filter((id) => id !== photo.id));
                          }}
                        />
                      )}
                      <p>{photo.caption}</p>
                      <a
                        href={photo.pageUrl || undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        核对原始来源 ↗
                      </a>
                      <div className={styles.choice}>
                        <label>
                          <input
                            type="checkbox"
                            checked={order >= 0}
                            disabled={busy || failed}
                            onChange={() => toggle(photo.id)}
                          />{' '}
                          {order === 0 ? '封面' : order > 0 ? `精选 ${order + 1}` : '选入精选'}
                        </label>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => {
                            setSelected(selected.filter((x) => x !== photo.id));
                            setBlocked(
                              blocked.includes(photo.id)
                                ? blocked.filter((x) => x !== photo.id)
                                : [...blocked, photo.id],
                            );
                          }}
                        >
                          {blocked.includes(photo.id) ? '解除屏蔽' : '屏蔽'}
                        </button>
                      </div>
                      {order >= 0 && (
                        <div className={styles.choice}>
                          <button
                            type="button"
                            disabled={busy || order === 0}
                            aria-label={`前移${photo.caption}`}
                            onClick={() => move(photo.id, -1)}
                          >
                            前移 ↑
                          </button>
                          <button
                            type="button"
                            disabled={busy || order === selected.length - 1}
                            aria-label={`后移${photo.caption}`}
                            onClick={() => move(photo.id, 1)}
                          >
                            后移 ↓
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}
    </main>
  );
}
