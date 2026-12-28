'use client';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Crosshair,
  ExternalLink,
  MapPinPlus,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { AdminNavigation } from '@/app/admin/admin-navigation';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import {
  POETRY_GEO_LANDMARKS,
  type GeoCategory,
  type SceneryTheme,
} from '@/lib/poetry/geo-gazetteer';
import { PROVINCE_NAMES } from '@/lib/poetry/province-exploration';
import {
  CUSTOM_ARCHETYPE_OPTIONS,
  CUSTOM_CATEGORY_OPTIONS,
  SCENERY_THEME_OPTIONS,
  defaultThemeForCategory,
  parseAncientNamesText,
  suggestLandmarkPosition,
  type CustomLandmarkArchetype,
  type CustomLandmarkRecord,
} from '@/lib/poetry/custom-landmarks';
import { ChinaLocationPicker } from './china-location-picker';
import base from '../users/user-management.module.css';
import styles from './gallery-management.module.css';

type Gallery = {
  profile: { name: string; modernName: string; subject: string };
  revision: number;
  selectedIds: string[];
  blockedIds: string[];
  candidates: Array<{ id: string; url: string; caption: string; pageUrl: string; source: string }>;
};

interface PlaceChoice {
  readonly key: string;
  readonly name: string;
  readonly modernName: string;
  readonly custom?: CustomLandmarkRecord;
}

interface LandmarkFormState {
  name: string;
  ancientNamesText: string;
  modernName: string;
  province: string;
  region: string;
  lng: string;
  lat: string;
  category: GeoCategory;
  archetype: CustomLandmarkArchetype;
  sceneryTheme: SceneryTheme;
  landform: string;
  photoSubject: string;
}

const DEFAULT_LANDMARK_FORM: LandmarkFormState = {
  name: '',
  ancientNamesText: '',
  modernName: '',
  province: '江苏省',
  region: '江南水乡',
  lng: '120.6195',
  lat: '31.2990',
  category: 'landmark',
  archetype: 'auto',
  sceneryTheme: 'jiangnan',
  landform: '',
  photoSubject: '',
};

const BUILTIN_CHOICES: readonly PlaceChoice[] = [
  { key: 'builtin:姑苏城', name: '姑苏城', modernName: '江苏省苏州市' },
  { key: 'builtin:庐山 · 香炉峰', name: '庐山 · 香炉峰', modernName: '江西省九江市庐山香炉峰' },
  { key: 'builtin:襄阳 · 鹿门山', name: '襄阳 · 鹿门山', modernName: '湖北省襄阳市鹿门山' },
  ...POETRY_GEO_LANDMARKS.map((p) => ({
    key: `builtin:${p.id}`,
    name: p.name,
    modernName: p.modernName,
  })),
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

  const [customLandmarks, setCustomLandmarks] = useState<CustomLandmarkRecord[]>([]);
  const [landmarksRevision, setLandmarksRevision] = useState(0);

  const choices = useMemo<readonly PlaceChoice[]>(
    () => [
      ...customLandmarks.map((item) => ({
        key: `custom:${item.id}`,
        name: item.name,
        modernName: item.modernName,
        custom: item,
      })),
      ...BUILTIN_CHOICES,
    ],
    [customLandmarks],
  );

  const [selectedKey, setSelectedKey] = useState<string>(BUILTIN_CHOICES[0].key);
  const [customDraft, setCustomDraft] = useState({ name: '', modernName: '' });
  const [custom, setCustom] = useState({ name: '', modernName: '' });

  const selectedChoice =
    selectedKey === '__other__'
      ? { key: '__other__', name: custom.name, modernName: custom.modernName }
      : choices.find((item) => item.key === selectedKey) ?? choices[0];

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

  // Add / Edit custom landmark modal state
  const [placeModalOpen, setPlaceModalOpen] = useState(false);
  const [editingLandmark, setEditingLandmark] = useState<CustomLandmarkRecord | null>(null);
  const [placeForm, setPlaceForm] = useState<LandmarkFormState>(DEFAULT_LANDMARK_FORM);
  const [placeFormHint, setPlaceFormHint] = useState('');
  const [placeFormError, setPlaceFormError] = useState('');
  const [savingPlace, setSavingPlace] = useState(false);

  useEffect(() => {
    if (gateOpen && !loaded) void refresh();
  }, [gateOpen, loaded, refresh]);

  // Load admin-created custom map landmarks
  useEffect(() => {
    if (!allowed || !gateOpen) return;
    const controller = new AbortController();
    fetch('/api/admin/geography/landmarks', {
      signal: controller.signal,
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!res.ok) return;
        const data = (await res.json()) as { landmarks?: CustomLandmarkRecord[] };
        if (!controller.signal.aborted && current() && Array.isArray(data.landmarks)) {
          setCustomLandmarks(data.landmarks);
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allowed, gateOpen, landmarksRevision]);

  useEffect(() => {
    if (!allowed || !gateOpen) return;
    if (!selectedChoice.name.trim()) {
      setGallery(null);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setGallery(null);
    setError('');
    const query = new URLSearchParams({
      place: selectedChoice.name,
      modernName: selectedChoice.modernName,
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
  }, [allowed, gateOpen, selectedChoice.name, selectedChoice.modernName, revision, search]);

  function openAddPlaceModal() {
    setEditingLandmark(null);
    setPlaceForm(DEFAULT_LANDMARK_FORM);
    setPlaceFormHint('填写地名或今地名后点「自动匹配位置」，也可直接在下方中国舆图点击落点。');
    setPlaceFormError('');
    setPlaceModalOpen(true);
  }

  function openEditPlaceModal(record: CustomLandmarkRecord) {
    setEditingLandmark(record);
    setPlaceForm({
      name: record.name,
      ancientNamesText: record.ancientNames.filter((n) => n !== record.name).join('、'),
      modernName: record.modernName,
      province: record.province,
      region: record.region,
      lng: String(record.lng),
      lat: String(record.lat),
      category: record.category,
      archetype: record.archetype,
      sceneryTheme: record.sceneryTheme,
      landform: record.landform,
      photoSubject: record.photoSubject ?? '',
    });
    setPlaceFormHint('可直接拖拽红点或修改坐标微调该地点在 3D 舆图上的位置。');
    setPlaceFormError('');
    setPlaceModalOpen(true);
  }

  function handleAutoLocate() {
    setPlaceFormError('');
    const matched = suggestLandmarkPosition({
      name: placeForm.name,
      modernName: placeForm.modernName,
      province: placeForm.province,
      category: placeForm.category,
    });
    if (!matched) {
      setPlaceFormHint('未在省市库里自动匹配到坐标，请直接在下方中国舆图上点击落点或手动填经纬度。');
      return;
    }
    setPlaceForm((prev) => ({
      ...prev,
      lng: String(matched.lng),
      lat: String(matched.lat),
      province: matched.province || prev.province,
      region: matched.region || prev.region,
      sceneryTheme: matched.sceneryTheme || prev.sceneryTheme,
    }));
    setPlaceFormHint(
      `已按「${matched.matchedLabel}」定位到 ${matched.lng}°E, ${matched.lat}°N（${matched.province}），可在下方小地图直接微调。`,
    );
  }

  async function handleSaveLandmark(event: FormEvent) {
    event.preventDefault();
    if (savingPlace) return;
    setPlaceFormError('');

    const lngNum = Number(placeForm.lng);
    const latNum = Number(placeForm.lat);
    if (!placeForm.name.trim() || !placeForm.modernName.trim()) {
      setPlaceFormError('请填写地点名称与今地名。');
      return;
    }
    if (!Number.isFinite(lngNum) || !Number.isFinite(latNum)) {
      setPlaceFormError('请填写有效的经纬度坐标。');
      return;
    }

    const payload = {
      name: placeForm.name.trim(),
      ancientNames: parseAncientNamesText(placeForm.ancientNamesText),
      modernName: placeForm.modernName.trim(),
      province: placeForm.province.trim(),
      region: placeForm.region.trim(),
      lng: lngNum,
      lat: latNum,
      category: placeForm.category,
      archetype: placeForm.archetype,
      sceneryTheme: placeForm.sceneryTheme,
      landform: placeForm.landform.trim(),
      photoSubject: placeForm.photoSubject.trim(),
    };

    setSavingPlace(true);
    try {
      const res = editingLandmark
        ? await fetch(`/api/admin/geography/landmarks/${encodeURIComponent(editingLandmark.id)}`, {
            method: 'PATCH',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          })
        : await fetch('/api/admin/geography/landmarks', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(payload),
          });
      const data = (await res.json().catch(() => ({}))) as {
        landmark?: CustomLandmarkRecord;
        error?: string;
      };
      if (!res.ok || !data.landmark) {
        throw new Error(data.error || '保存地点失败。');
      }
      if (current()) {
        const saved = data.landmark;
        setCustomLandmarks((prev) => {
          const rest = prev.filter((item) => item.id !== saved.id);
          return [saved, ...rest];
        });
        setSelectedKey(`custom:${saved.id}`);
        setSearch(false);
        setPlaceModalOpen(false);
        setLandmarksRevision((v) => v + 1);
        setRevision((v) => v + 1);
        setMessage(
          editingLandmark
            ? `已更新地点「${saved.name}」的舆图位置与模型配置。`
            : `已新增舆图地点「${saved.name}」（${saved.lng}°E, ${saved.lat}°N），现已同步至 3D 舆图与寻地搜索，可直接为其配图。`,
        );
      }
    } catch (e) {
      if (current()) {
        setPlaceFormError(e instanceof Error ? e.message : '保存地点失败。');
      }
    } finally {
      if (current()) setSavingPlace(false);
    }
  }

  async function handleDeleteLandmark(record: CustomLandmarkRecord) {
    if (!window.confirm(`确定删除自定义舆图地点「${record.name}」吗？（不会影响已上传图库记录）`)) {
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const res = await fetch(`/api/admin/geography/landmarks/${encodeURIComponent(record.id)}`, {
        method: 'DELETE',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(data.error || '删除地点失败。');
      if (current()) {
        setCustomLandmarks((prev) => prev.filter((item) => item.id !== record.id));
        setSelectedKey(BUILTIN_CHOICES[0].key);
        setLandmarksRevision((v) => v + 1);
        setMessage(`已删除自定义地点「${record.name}」。`);
      }
    } catch (e) {
      if (current()) setError(e instanceof Error ? e.message : '删除地点失败。');
    } finally {
      if (current()) setBusy(false);
    }
  }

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
          place: selectedChoice.name,
          modernName: selectedChoice.modernName,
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
      form.set('place', selectedChoice.name);
      form.set('modernName', selectedChoice.modernName);
      form.set('revision', String(gallery.revision));
      form.set('file', file);
      const response = await fetch('/api/admin/geography/photos', { method: 'POST', body: form });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '图片上传失败。');
      setGallery((currentGallery) =>
        currentGallery
          ? {
              ...currentGallery,
              revision: data.revision,
              candidates: [...currentGallery.candidates, data.photo],
            }
          : currentGallery,
      );
      setMessage('图片已上传，请勾选后保存精选。');
    } catch (error) {
      setError(error instanceof Error ? error.message : '图片上传失败。');
    } finally {
      setUploading(false);
      if (uploadRef.current) uploadRef.current.value = '';
    }
  }

  const pickerLng = Number.isFinite(Number(placeForm.lng)) ? Number(placeForm.lng) : 116.4;
  const pickerLat = Number.isFinite(Number(placeForm.lat)) ? Number(placeForm.lat) : 34.2;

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
        <h1>舆图配图与地点管理</h1>
        <p>
          支持新增自定义舆图地点并精准落点到 3D 地图，同时核对真实地点实景图。第一张为封面，最多四张；未选图片不会随精选发布。
        </p>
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
              value={selectedKey}
              disabled={busy || loading}
              onChange={(e) => {
                setSelectedKey(e.target.value);
                setSearch(false);
                setMessage('');
              }}
            >
              {customLandmarks.length > 0 && (
                <optgroup label={`管理员新增地点（${customLandmarks.length}）`}>
                  {customLandmarks.map((item) => (
                    <option key={item.id} value={`custom:${item.id}`}>
                      ★ {item.name}（{item.province || item.modernName}）
                    </option>
                  ))}
                </optgroup>
              )}
              <optgroup label="内置诗词名胜">
                {BUILTIN_CHOICES.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.name}
                  </option>
                ))}
              </optgroup>
              <option value="__other__">临时查询其他地点…</option>
            </select>
            <button
              type="button"
              className={styles.addPlaceButton}
              disabled={busy}
              onClick={openAddPlaceModal}
            >
              <MapPinPlus size={15} />
              新增舆图地点
            </button>
            <button
              type="button"
              disabled={loading || busy || !selectedChoice.name.trim()}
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

          {selectedChoice.custom && (
            <div className={styles.customPlaceBar}>
              <div className={styles.customPlaceMeta}>
                <span className={styles.customTag}>自定义舆图地点</span>
                <strong>{selectedChoice.custom.name}</strong>
                <span>今 {selectedChoice.custom.modernName}</span>
                <span>
                  坐标：{selectedChoice.custom.lng.toFixed(4)}°E,{' '}
                  {selectedChoice.custom.lat.toFixed(4)}°N
                </span>
                <span>
                  3D 模型：
                  {CUSTOM_ARCHETYPE_OPTIONS.find(
                    (opt) => opt.value === selectedChoice.custom?.archetype,
                  )?.label ?? '自动匹配'}
                </span>
              </div>
              <div className={styles.customPlaceActions}>
                <Link
                  href={`/map?place=${encodeURIComponent(selectedChoice.custom.id)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <ExternalLink size={14} />
                  在 3D 舆图查看
                </Link>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => openEditPlaceModal(selectedChoice.custom!)}
                >
                  <Pencil size={14} />
                  编辑位置
                </button>
                <button
                  type="button"
                  className={styles.dangerInlineBtn}
                  disabled={busy}
                  onClick={() => void handleDeleteLandmark(selectedChoice.custom!)}
                >
                  <Trash2 size={14} />
                  删除地点
                </button>
              </div>
            </div>
          )}

          {selectedKey === '__other__' && (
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
                            setFailedPhotos((prev) =>
                              prev.includes(photo.id) ? prev : [...prev, photo.id],
                            );
                            setSelected((prev) => prev.filter((id) => id !== photo.id));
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

      {placeModalOpen && (
        <div
          className={styles.modalBackdrop}
          role="dialog"
          aria-modal="true"
          aria-label={editingLandmark ? '编辑舆图地点' : '新增舆图地点'}
        >
          <div className={styles.modalCard}>
            <div className={styles.modalHeader}>
              <h2>{editingLandmark ? `编辑地点：${editingLandmark.name}` : '新增舆图地点'}</h2>
              <button
                type="button"
                className={styles.modalCloseBtn}
                onClick={() => setPlaceModalOpen(false)}
                aria-label="关闭弹窗"
              >
                <X size={16} />
              </button>
            </div>

            <form onSubmit={handleSaveLandmark}>
              <div className={styles.formGrid}>
                <div className={styles.field}>
                  <label htmlFor="lm-name">地点名称 *</label>
                  <input
                    id="lm-name"
                    required
                    value={placeForm.name}
                    onChange={(e) => setPlaceForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="例如：桃花庵、醉翁亭、云冈石窟"
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="lm-aliases">古称 / 别名（逗号分隔，搜古称也能直飞）</label>
                  <input
                    id="lm-aliases"
                    value={placeForm.ancientNamesText}
                    onChange={(e) =>
                      setPlaceForm((f) => ({ ...f, ancientNamesText: e.target.value }))
                    }
                    placeholder="例如：桃花坞、平城"
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="lm-modern">今地名 *</label>
                  <input
                    id="lm-modern"
                    required
                    value={placeForm.modernName}
                    onChange={(e) => setPlaceForm((f) => ({ ...f, modernName: e.target.value }))}
                    placeholder="例如：江苏省苏州市姑苏区桃花坞"
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="lm-province">所属省份</label>
                  <select
                    id="lm-province"
                    value={placeForm.province}
                    onChange={(e) => setPlaceForm((f) => ({ ...f, province: e.target.value }))}
                  >
                    <option value="">请选择省份</option>
                    {PROVINCE_NAMES.map((prov) => (
                      <option key={prov} value={prov}>
                        {prov}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="lm-category">地点类型</label>
                  <select
                    id="lm-category"
                    value={placeForm.category}
                    onChange={(e) => {
                      const nextCat = e.target.value as GeoCategory;
                      setPlaceForm((f) => ({
                        ...f,
                        category: nextCat,
                        sceneryTheme: defaultThemeForCategory(nextCat),
                      }));
                    }}
                  >
                    {CUSTOM_CATEGORY_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="lm-archetype">3D 地图模型样式</label>
                  <select
                    id="lm-archetype"
                    value={placeForm.archetype}
                    onChange={(e) =>
                      setPlaceForm((f) => ({
                        ...f,
                        archetype: e.target.value as CustomLandmarkArchetype,
                      }))
                    }
                  >
                    {CUSTOM_ARCHETYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className={styles.field}>
                  <label htmlFor="lm-region">风物分区</label>
                  <input
                    id="lm-region"
                    value={placeForm.region}
                    onChange={(e) => setPlaceForm((f) => ({ ...f, region: e.target.value }))}
                    placeholder="例如：江南水乡、皖南山水、关中平原"
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="lm-theme">景致画风</label>
                  <select
                    id="lm-theme"
                    value={placeForm.sceneryTheme}
                    onChange={(e) =>
                      setPlaceForm((f) => ({
                        ...f,
                        sceneryTheme: e.target.value as SceneryTheme,
                      }))
                    }
                  >
                    {SCENERY_THEME_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={styles.locateRow}>
                <button type="button" className={styles.locateBtn} onClick={handleAutoLocate}>
                  <Crosshair size={15} />
                  自动匹配地图位置
                </button>
                <span className={styles.locateHint}>{placeFormHint}</span>
              </div>

              <ChinaLocationPicker
                lng={pickerLng}
                lat={pickerLat}
                label={placeForm.name.trim() || '新地点'}
                onChange={({ lng, lat }) =>
                  setPlaceForm((f) => ({ ...f, lng: String(lng), lat: String(lat) }))
                }
              />

              <div className={styles.formGrid} style={{ marginTop: 12 }}>
                <div className={styles.field}>
                  <label htmlFor="lm-lng">经度（WGS84，72–136）*</label>
                  <input
                    id="lm-lng"
                    type="number"
                    step="0.0001"
                    min={72}
                    max={136}
                    required
                    value={placeForm.lng}
                    onChange={(e) => setPlaceForm((f) => ({ ...f, lng: e.target.value }))}
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="lm-lat">纬度（WGS84，16–55）*</label>
                  <input
                    id="lm-lat"
                    type="number"
                    step="0.0001"
                    min={16}
                    max={55}
                    required
                    value={placeForm.lat}
                    onChange={(e) => setPlaceForm((f) => ({ ...f, lat: e.target.value }))}
                  />
                </div>

                <div className={`${styles.field} ${styles.fieldFull}`}>
                  <label htmlFor="lm-landform">风物地貌说明（选填，展示在舆图卡片中）</label>
                  <input
                    id="lm-landform"
                    value={placeForm.landform}
                    onChange={(e) => setPlaceForm((f) => ({ ...f, landform: e.target.value }))}
                    placeholder="例如：江南水网古巷，唐寅隐居作《桃花庵歌》处"
                  />
                </div>

                <div className={`${styles.field} ${styles.fieldFull}`}>
                  <label htmlFor="lm-subject">配图选图要求（选填，用于实景图筛选提示）</label>
                  <input
                    id="lm-subject"
                    value={placeForm.photoSubject}
                    onChange={(e) => setPlaceForm((f) => ({ ...f, photoSubject: e.target.value }))}
                    placeholder="例如：桃花坞粉墙黛瓦、庭院古树与江南园林实景"
                  />
                </div>
              </div>

              {placeFormError && (
                <p role="alert" className={styles.error} style={{ marginTop: 10 }}>
                  {placeFormError}
                </p>
              )}

              <div className={styles.modalFooter}>
                <button
                  type="button"
                  className={styles.secondaryCancelBtn}
                  onClick={() => setPlaceModalOpen(false)}
                >
                  取消
                </button>
                <button type="submit" className={styles.primarySaveBtn} disabled={savingPlace}>
                  {savingPlace ? '保存中…' : editingLandmark ? '保存地点修改' : '确认新增并落点到舆图'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
