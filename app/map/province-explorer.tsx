'use client';

import { useEffect, useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import {
  PROVINCE_NAMES,
  provinceLandmarks,
  shortProvinceName,
  type ProvinceExplorationResult,
  type ProvincePoem,
} from '@/lib/poetry/province-exploration';
import type { GeoLandmarkEntry } from '@/lib/poetry/geo-gazetteer';
import styles from './province-explorer.module.css';

interface Props {
  province: string | null;
  extraLandmarks?: readonly GeoLandmarkEntry[];
  onSelectProvince: (name: string) => void;
  onSelectLandmark: (place: GeoLandmarkEntry) => void;
  onSelectPoem: (poem: ProvincePoem) => void;
}

export function ProvinceExplorer({
  province,
  extraLandmarks = [],
  onSelectProvince,
  onSelectLandmark,
  onSelectPoem,
}: Props) {
  const [data, setData] = useState<ProvinceExplorationResult | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [moreStatus, setMoreStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [retry, setRetry] = useState(0);
  const [landmarkLimit, setLandmarkLimit] = useState(6);
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]);
  const cache = useRef(new Map<string, ProvinceExplorationResult>());
  const requestRef = useRef<AbortController | null>(null);
  const currentProvince = useRef(province);
  currentProvince.current = province;

  useEffect(() => {
    requestRef.current?.abort();
    setLandmarkLimit(6);
    setMoreStatus('idle');
    if (!province) return;
    const cached = cache.current.get(province);
    if (cached && !retry) {
      setData(cached);
      setStatus('ready');
      return;
    }
    const controller = new AbortController();
    requestRef.current = controller;
    setStatus('loading');
    void fetch(`/api/poetry/geography/province?${new URLSearchParams({ province })}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Province lookup failed');
        const result = (await res.json()) as ProvinceExplorationResult;
        if (result.province !== province || !Array.isArray(result.poems))
          throw new Error('Invalid province result');
        if (controller.signal.aborted) return;
        cache.current.set(province, result);
        setData(result);
        setStatus('ready');
      })
      .catch(() => {
        if (!controller.signal.aborted) setStatus('error');
      });
    return () => controller.abort();
  }, [province, retry]);

  useEffect(() => () => requestRef.current?.abort(), []);
  const result = data?.province === province ? data : null;
  const places = province ? provinceLandmarks(province, extraLandmarks) : [];

  const loadMore = async () => {
    if (!province || !result || result.nextOffset === null || moreStatus === 'loading') return;
    const controller = new AbortController();
    requestRef.current = controller;
    setMoreStatus('loading');
    try {
      const params = new URLSearchParams({ province, offset: String(result.nextOffset) });
      const response = await fetch(`/api/poetry/geography/province?${params}`, {
        signal: controller.signal,
      });
      if (!response.ok) throw new Error('Province page failed');
      const next = (await response.json()) as ProvinceExplorationResult;
      if (next.province !== province || !Array.isArray(next.poems))
        throw new Error('Invalid province page');
      if (controller.signal.aborted || currentProvince.current !== province) return;
      const seen = new Set(result.poems.map((poem) => poem.id));
      const combined = {
        ...result,
        nextOffset: next.nextOffset,
        poems: [...result.poems, ...next.poems.filter((poem) => !seen.has(poem.id))],
      };
      cache.current.set(province, combined);
      setData(combined);
      setMoreStatus('idle');
    } catch {
      if (!controller.signal.aborted && currentProvince.current === province)
        setMoreStatus('error');
    }
  };

  return (
    <section className={styles.panel} aria-label="省域诗词与景点">
      <label className={styles.selector}>
        <span>选择省份</span>
        <select value={province ?? ''} onChange={(event) => onSelectProvince(event.target.value)}>
          <option value="" disabled>
            点击地图或在此选择
          </option>
          {PROVINCE_NAMES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {!province ? (
        <p className={styles.note}>点击地图上的省份，探索当地的诗词与山水名胜。</p>
      ) : (
        <>
          <header className={styles.intro}>
            <span>当地诗词与山水</span>
            <h2>{province}</h2>
            <p>
              以现今{province}为范围，从{places.length ? `${places.length}处已收录诗词地标` : '山水风物'}
              出发，寻访古地名与相关作品。
            </p>
            <small>按现今省域组织；地名关联不等同于作品创作地点。</small>
          </header>
          <section className={styles.section} aria-label={`${province}诗词景点`}>
            <h3>
              诗词景点 <small>{places.length}处已收录</small>
            </h3>
            <div className={styles.places}>
              {places.slice(0, landmarkLimit).map((place) => {
                const photo = result?.photos?.[place.id];
                return (
                  <button
                    key={place.id}
                    type="button"
                    className={styles.place}
                    onClick={() => onSelectLandmark(place)}
                  >
                    {photo && !failedPhotos.includes(photo.url) && (
                      <img
                        src={photo.url}
                        alt={photo.caption}
                        loading="lazy"
                        onError={() => setFailedPhotos((previous) => [...previous, photo.url])}
                      />
                    )}
                    <span className={styles.placeBody}>
                      <strong>
                        <MapPin size={14} aria-hidden="true" />
                        {place.name}
                      </strong>
                      <span>{place.modernName}</span>
                      {place.landform && <small>{place.landform}</small>}
                    </span>
                  </button>
                );
              })}
            </div>
            {!places.length && (
              <p className={styles.note}>
                这里的诗词地标还在补充，可以继续查看关联作品或向云间先生请教。
              </p>
            )}
            {places.length > landmarkLimit && (
              <button
                type="button"
                className={styles.more}
                onClick={() => setLandmarkLimit((value) => value + 6)}
              >
                展开更多景点
              </button>
            )}
          </section>
          <section
            className={styles.section}
            aria-label={`${province}相关诗词`}
            aria-busy={status === 'loading'}
          >
            <h3>相关诗词</h3>
            {status === 'loading' && !result && (
              <p role="status" className={styles.note}>
                正在查找{shortProvinceName(province)}地名及其古称关联的诗词…
              </p>
            )}
            {status === 'error' && (
              <p role="alert" className={styles.note}>
                相关诗词暂时未能加载。
                <button
                  type="button"
                  className={styles.more}
                  onClick={() => setRetry((value) => value + 1)}
                >
                  重试
                </button>
              </p>
            )}
            {result?.poems.map((poem) => (
              <button
                type="button"
                key={poem.id}
                className={styles.poem}
                onClick={() => onSelectPoem(poem)}
              >
                <strong>
                  《{poem.title}》
                  <span>
                    {poem.dynasty || poem.collection} · {poem.author}
                  </span>
                </strong>
                <span>{poem.preview}</span>
                <small>
                  {shortProvinceName(province)} · {poem.placeName} · 地名关联
                </small>
              </button>
            ))}
            {status === 'ready' && !result?.poems.length && (
              <p className={styles.note}>暂未检索到已收录地名关联的作品，省内其他诗词仍在补充。</p>
            )}
            {result?.nextOffset !== null && result && (
              <button
                type="button"
                className={styles.more}
                disabled={moreStatus === 'loading'}
                onClick={() => void loadMore()}
              >
                {moreStatus === 'loading'
                  ? '正在加载…'
                  : moreStatus === 'error'
                    ? '加载失败，重试'
                    : '查看更多诗词'}
              </button>
            )}
          </section>
        </>
      )}
    </section>
  );
}
