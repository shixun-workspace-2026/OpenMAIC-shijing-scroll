'use client';

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  ImagePlus,
  LoaderCircle,
  Lock,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { safeCopyText } from '@/lib/utils/clipboard';
import {
  CHINA_REGION_TREE,
  composeBirthdayString,
  daysInCalendarMonth,
  formatRegionPair,
  GENDER_LABELS,
  GENDER_OPTIONS,
  inferZodiacFromBirthday,
  MAX_AVATAR_UPLOAD_BYTES,
  MAX_REGION_LENGTH,
  MAX_SIGNATURE_LENGTH,
  MBTI_LABELS,
  MBTI_OPTIONS,
  parseBirthdayParts,
  parseRegionSelection,
  PRESET_AVATARS,
  ZODIAC_OPTIONS,
  type ProfileGender,
} from '@/lib/poetry/user-profile';
import { normalizeLearnerAvatar } from '@/lib/poetry/yunjian';
import type { ShijingAuthUser } from '@/lib/store/shijing-auth';
import styles from './profile-editor-modal.module.css';

interface ProfileEditorModalProps {
  readonly user: ShijingAuthUser;
  readonly onClose: () => void;
  readonly onSaved: () => Promise<void> | void;
}

type NicknameCheckState = 'idle' | 'checking' | 'available' | 'taken' | 'invalid';

export function ProfileEditorModal({ user, onClose, onSaved }: ProfileEditorModalProps) {
  const initialAvatar = normalizeLearnerAvatar(user.avatar);
  const initialBirthday = parseBirthdayParts(user.birthday ?? '');
  const initialRegion = parseRegionSelection(user.region ?? '');

  const [displayName, setDisplayName] = useState(user.displayName);
  const [avatar, setAvatar] = useState(initialAvatar);
  const [stagedFile, setStagedFile] = useState<File | null>(null);
  const [stagedPreviewUrl, setStagedPreviewUrl] = useState<string | null>(null);
  const [avatarDrawerOpen, setAvatarDrawerOpen] = useState(false);
  const [avatarTab, setAvatarTab] = useState<'preset' | 'upload'>('preset');

  const [signature, setSignature] = useState(user.signature ?? '');
  const [gender, setGender] = useState<ProfileGender>(
    (GENDER_OPTIONS as readonly string[]).includes(user.gender ?? '')
      ? ((user.gender ?? '') as ProfileGender)
      : '',
  );

  const [birthYear, setBirthYear] = useState(initialBirthday.year);
  const [birthMonth, setBirthMonth] = useState(initialBirthday.month);
  const [birthDay, setBirthDay] = useState(initialBirthday.day);
  const [zodiac, setZodiac] = useState(user.zodiac ?? '');
  const [mbti, setMbti] = useState(user.mbti ?? '');

  const [province, setProvince] = useState(initialRegion.province);
  const [city, setCity] = useState(initialRegion.city);
  const [regionText, setRegionText] = useState(user.region ?? '');

  const [nameCheck, setNameCheck] = useState<NicknameCheckState>('idle');
  const [nameCheckMessage, setNameCheckMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentYear = new Date().getFullYear();
  const yearOptions = useMemo(() => {
    const years: string[] = [];
    for (let y = currentYear; y >= 1940; y -= 1) years.push(String(y));
    return years;
  }, [currentYear]);

  const monthOptions = useMemo(() => Array.from({ length: 12 }, (_, i) => String(i + 1)), []);
  const maxDays = daysInCalendarMonth(Number(birthYear) || 2000, Number(birthMonth) || 1);
  const dayOptions = useMemo(
    () => Array.from({ length: maxDays }, (_, i) => String(i + 1)),
    [maxDays],
  );

  const computedBirthday = composeBirthdayString(birthYear, birthMonth, birthDay);
  const previewAvatarSrc = stagedPreviewUrl ?? avatar;

  const selectedProvinceItem = useMemo(
    () => CHINA_REGION_TREE.find((item) => item.province === province) ?? null,
    [province],
  );

  const hasChanges =
    displayName.trim() !== user.displayName.trim() ||
    Boolean(stagedFile) ||
    avatar !== initialAvatar ||
    signature.trim() !== (user.signature ?? '').trim() ||
    gender !== ((user.gender ?? '') as ProfileGender) ||
    computedBirthday !== (user.birthday ?? '') ||
    zodiac !== (user.zodiac ?? '') ||
    mbti !== (user.mbti ?? '') ||
    regionText.trim() !== (user.region ?? '').trim();

  // Revoke staged object URL on unmount / replacement
  useEffect(() => {
    return () => {
      if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    };
  }, [stagedPreviewUrl]);

  // Lock background page scroll (both html & body) while modal is open
  useEffect(() => {
    const prevBody = document.body.style.overflow;
    const prevHtml = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBody;
      document.documentElement.style.overflow = prevHtml;
    };
  }, []);

  // Escape key closes modal only when not interacting with a native select dropdown
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || saving) return;
      if (document.activeElement instanceof HTMLSelectElement) return;
      onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  // Real-time debounced nickname uniqueness check (WeChat-style instant feedback)
  useEffect(() => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      setNameCheck('invalid');
      setNameCheckMessage('昵称不能为空');
      return;
    }
    if (trimmed.toLowerCase() === user.displayName.trim().toLowerCase()) {
      setNameCheck('idle');
      setNameCheckMessage('');
      return;
    }
    const controller = new AbortController();
    setNameCheck('checking');
    setNameCheckMessage('检查昵称是否可用…');
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/auth/me?checkNickname=${encodeURIComponent(trimmed)}`, {
          cache: 'no-store',
          signal: controller.signal,
        });
        const data = (await res.json().catch(() => null)) as {
          available?: boolean;
          reason?: string;
        } | null;
        if (controller.signal.aborted) return;
        if (data?.available) {
          setNameCheck('available');
          setNameCheckMessage('该昵称可用');
        } else {
          setNameCheck('taken');
          setNameCheckMessage(data?.reason || '该昵称已被其他诗友使用');
        }
      } catch {
        if (!controller.signal.aborted) {
          setNameCheck('idle');
          setNameCheckMessage('');
        }
      }
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [displayName, user.displayName]);

  async function handleCopyPoetryCode() {
    if (!user.poetryCode) return;
    if (await safeCopyText(user.poetryCode)) {
      setCopiedCode(true);
      toast.success(`已复制唯一诗号 ${user.poetryCode}`);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } else {
      toast.info(`你的唯一诗号：${user.poetryCode}`);
    }
  }

  function handleSelectLocalAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_AVATAR_UPLOAD_BYTES) {
      setError('头像图片不能超过 2MB，请换一张小一点的图片。');
      return;
    }
    setError('');
    if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    setStagedFile(file);
    setStagedPreviewUrl(URL.createObjectURL(file));
    setAvatarTab('upload');
  }

  function handlePickPresetAvatar(src: string) {
    if (stagedPreviewUrl) URL.revokeObjectURL(stagedPreviewUrl);
    setStagedFile(null);
    setStagedPreviewUrl(null);
    setAvatar(src);
  }

  function updateBirthday(nextY: string, nextM: string, nextD: string) {
    const cappedD =
      nextY && nextM && nextD
        ? String(Math.min(Number(nextD), daysInCalendarMonth(Number(nextY), Number(nextM))))
        : nextD;
    setBirthYear(nextY);
    setBirthMonth(nextM);
    setBirthDay(cappedD);
    const full = composeBirthdayString(nextY, nextM, cappedD);
    if (full) {
      const inferred = inferZodiacFromBirthday(full);
      if (inferred) setZodiac(inferred);
    }
  }

  function clearBirthday() {
    setBirthYear('');
    setBirthMonth('');
    setBirthDay('');
  }

  function handleProvinceChange(nextProvince: string) {
    setProvince(nextProvince);
    const entry = CHINA_REGION_TREE.find((item) => item.province === nextProvince);
    const firstCity = entry?.cities[0] ?? '';
    setCity(firstCity);
    setRegionText(nextProvince ? formatRegionPair(nextProvince, firstCity) : '');
  }

  function handleCityChange(nextCity: string) {
    setCity(nextCity);
    setRegionText(formatRegionPair(province, nextCity));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    const trimmedName = displayName.trim();
    if (!trimmedName) {
      setError('请输入学子昵称。');
      return;
    }
    if (nameCheck === 'taken') {
      setError(nameCheckMessage || '该昵称已被其他诗友使用，请换一个昵称。');
      return;
    }
    if ((birthYear || birthMonth || birthDay) && !computedBirthday) {
      setError('请完整选择生日的年、月、日，或点击「清空」留空。');
      return;
    }

    setError('');
    setSaving(true);
    try {
      let finalAvatar = avatar;
      if (stagedFile) {
        const formData = new FormData();
        formData.append('file', stagedFile);
        const uploadRes = await fetch('/api/auth/avatar', {
          method: 'POST',
          body: formData,
        });
        const uploadData = (await uploadRes.json().catch(() => null)) as {
          avatarUrl?: string;
          error?: string;
        } | null;
        if (!uploadRes.ok || !uploadData?.avatarUrl) {
          throw new Error(uploadData?.error || '头像上传失败，请更换图片后重试。');
        }
        finalAvatar = uploadData.avatarUrl;
      }

      const response = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          displayName: trimmedName,
          avatar: finalAvatar,
          signature: signature.trim(),
          gender,
          birthday: computedBirthday,
          zodiac,
          mbti,
          region: regionText.trim(),
        }),
      });
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        throw new Error(data?.error || '保存资料失败，请稍后重试。');
      }
      await onSaved();
      toast.success('个人资料已更新');
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '保存失败，请稍后重试。');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={styles.backdrop}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-editor-title"
        lang="zh-CN"
      >
        <header className={styles.header}>
          <div className={styles.titleWrap}>
            <span className={styles.seal} aria-hidden="true">
              籍
            </span>
            <div>
              <h2 id="profile-editor-title">个人信息</h2>
              <p>所有修改在点击「保存」后统一生效，取消不会改动原资料。</p>
            </div>
          </div>
          <button
            type="button"
            className={styles.closeBtn}
            aria-label="关闭个人信息窗口"
            disabled={saving}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        <form className={styles.form} onSubmit={(event) => void handleSubmit(event)}>
          <div className={styles.body}>
            {/* Group 1: WeChat-style clean identity settings list */}
            <div className={styles.groupCard}>
              {/* Row 1: Avatar */}
              <div className={styles.listRowClickable}>
                <button
                  type="button"
                  className={styles.avatarRowBtn}
                  onClick={() => setAvatarDrawerOpen((prev) => !prev)}
                  aria-expanded={avatarDrawerOpen}
                >
                  <span className={styles.rowLabel}>头像</span>
                  <span className={styles.avatarRowRight}>
                    <img src={previewAvatarSrc} alt="当前头像预览" className={styles.rowAvatar} />
                    <span className={styles.rowActionHint}>
                      {stagedFile ? '已选新图（待保存）' : '更换头像'}
                    </span>
                    {avatarDrawerOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                  </span>
                </button>

                {avatarDrawerOpen && (
                  <div className={styles.avatarDrawer}>
                    <div className={styles.avatarDrawerTabs} role="tablist" aria-label="头像来源">
                      <button
                        type="button"
                        role="tab"
                        aria-selected={avatarTab === 'preset'}
                        data-active={avatarTab === 'preset'}
                        onClick={() => setAvatarTab('preset')}
                      >
                        <Sparkles size={13} />
                        水墨雅像（12款）
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={avatarTab === 'upload'}
                        data-active={avatarTab === 'upload'}
                        onClick={() => setAvatarTab('upload')}
                      >
                        <Camera size={13} />
                        上传本地照片
                      </button>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      className={styles.hiddenInput}
                      onChange={handleSelectLocalAvatar}
                    />

                    {avatarTab === 'preset' ? (
                      <div className={styles.presetGrid}>
                        {PRESET_AVATARS.map((option) => {
                          const selected = !stagedFile && avatar === option.src;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              className={styles.presetItem}
                              data-selected={selected}
                              aria-pressed={selected}
                              disabled={saving}
                              onClick={() => handlePickPresetAvatar(option.src)}
                            >
                              <img src={option.src} alt={option.label} className={styles.presetImg} />
                              <span className={styles.presetName}>{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className={styles.uploadPanel}>
                        <img
                          src={previewAvatarSrc}
                          alt="头像裁剪预览"
                          className={styles.uploadPreviewCircle}
                        />
                        <div className={styles.uploadPanelCopy}>
                          <p>
                            {stagedFile
                              ? `已选中：${stagedFile.name}（自动居中裁成圆形头像）`
                              : '支持 JPG、PNG、WebP 或 GIF，不超过 2MB，系统将自动居中裁剪为高清圆形头像。'}
                          </p>
                          <div className={styles.uploadPanelBtns}>
                            <button
                              type="button"
                              className={styles.uploadPickBtn}
                              disabled={saving}
                              onClick={() => fileInputRef.current?.click()}
                            >
                              <ImagePlus size={14} />
                              {stagedFile ? '重新选择图片' : '从本地相册选择'}
                            </button>
                            {stagedFile && (
                              <button
                                type="button"
                                className={styles.uploadResetBtn}
                                disabled={saving}
                                onClick={() => handlePickPresetAvatar(initialAvatar)}
                              >
                                <RotateCcw size={13} />
                                恢复原头像
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Row 2: Unique Nickname with live check */}
              <label className={styles.listRow}>
                <span className={styles.rowLabel}>昵称</span>
                <span className={styles.rowControl}>
                  <input
                    type="text"
                    required
                    maxLength={32}
                    value={displayName}
                    disabled={saving}
                    onChange={(event) => setDisplayName(event.target.value)}
                    placeholder="输入唯一昵称"
                    className={styles.inlineInput}
                  />
                  {nameCheck !== 'idle' && (
                    <span className={styles.checkStatus} data-state={nameCheck}>
                      {nameCheck === 'checking' && <LoaderCircle size={12} className={styles.spin} />}
                      {nameCheck === 'available' && <Check size={12} />}
                      {nameCheckMessage}
                    </span>
                  )}
                </span>
              </label>

              {/* Row 3: Immutable Poetry Code */}
              <div className={styles.listRow}>
                <span className={styles.rowLabel}>
                  诗号
                  <small className={styles.lockSub}>
                    <Lock size={11} /> 永久唯一
                  </small>
                </span>
                <div className={styles.codeRowValue}>
                  <code className={styles.codeText}>{user.poetryCode}</code>
                  <button
                    type="button"
                    className={styles.miniCopyBtn}
                    onClick={() => void handleCopyPoetryCode()}
                  >
                    {copiedCode ? <Check size={12} /> : <Copy size={12} />}
                    {copiedCode ? '已复制' : '复制'}
                  </button>
                </div>
              </div>

              {/* Row 4: Signature */}
              <div className={styles.listRowStack}>
                <div className={styles.stackHead}>
                  <span className={styles.rowLabel}>个性签名</span>
                  <span className={styles.charCount}>
                    {signature.trim().length} / {MAX_SIGNATURE_LENGTH}
                    {signature && (
                      <button
                        type="button"
                        className={styles.clearLink}
                        onClick={() => setSignature('')}
                      >
                        清空
                      </button>
                    )}
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={MAX_SIGNATURE_LENGTH}
                  value={signature}
                  disabled={saving}
                  onChange={(event) => setSignature(event.target.value)}
                  placeholder="写一句常伴案头的诗心或自我介绍（选填）"
                  className={styles.textarea}
                />
              </div>
            </div>

            {/* Group 2: Optional social profile attributes */}
            <div className={styles.groupHeading}>更多诗友档案（均为选填）</div>
            <div className={styles.groupCard}>
              {/* Gender */}
              <div className={styles.listRow}>
                <span className={styles.rowLabel}>性别</span>
                <div className={styles.genderGroup} role="radiogroup" aria-label="性别">
                  {GENDER_OPTIONS.map((item) => (
                    <button
                      key={item || 'secret'}
                      type="button"
                      role="radio"
                      aria-checked={gender === item}
                      data-active={gender === item}
                      className={styles.genderPill}
                      disabled={saving}
                      onClick={() => setGender(item)}
                    >
                      {GENDER_LABELS[item]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Birthday: Smooth Year / Month / Day dropdowns */}
              <div className={styles.listRowStack}>
                <div className={styles.stackHead}>
                  <span className={styles.rowLabel}>生日</span>
                  <span className={styles.charCount}>
                    选好后自动推算星座
                    {(birthYear || birthMonth || birthDay) && (
                      <button type="button" className={styles.clearLink} onClick={clearBirthday}>
                        清空
                      </button>
                    )}
                  </span>
                </div>
                <div className={styles.tripleSelect}>
                  <select
                    aria-label="出生年份"
                    value={birthYear}
                    disabled={saving}
                    onChange={(event) => updateBirthday(event.target.value, birthMonth, birthDay)}
                    className={styles.select}
                  >
                    <option value="">年份</option>
                    {yearOptions.map((y) => (
                      <option key={y} value={y}>
                        {y}年
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="出生月份"
                    value={birthMonth}
                    disabled={saving}
                    onChange={(event) => updateBirthday(birthYear, event.target.value, birthDay)}
                    className={styles.select}
                  >
                    <option value="">月份</option>
                    {monthOptions.map((m) => (
                      <option key={m} value={m}>
                        {m}月
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="出生日期"
                    value={birthDay}
                    disabled={saving}
                    onChange={(event) => updateBirthday(birthYear, birthMonth, event.target.value)}
                    className={styles.select}
                  >
                    <option value="">日期</option>
                    {dayOptions.map((d) => (
                      <option key={d} value={d}>
                        {d}日
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Zodiac + MBTI side by side */}
              <div className={styles.listRowSplit}>
                <label className={styles.splitField}>
                  <span className={styles.rowLabel}>星座</span>
                  <select
                    aria-label="星座"
                    value={zodiac}
                    disabled={saving}
                    onChange={(event) => setZodiac(event.target.value)}
                    className={styles.select}
                  >
                    <option value="">暂不填写</option>
                    {ZODIAC_OPTIONS.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <label className={styles.splitField}>
                  <span className={styles.rowLabel}>MBTI</span>
                  <select
                    aria-label="MBTI"
                    value={mbti}
                    disabled={saving}
                    onChange={(event) => setMbti(event.target.value)}
                    className={styles.select}
                  >
                    <option value="">暂不填写</option>
                    {MBTI_OPTIONS.map((item) => (
                      <option key={item} value={item}>
                        {MBTI_LABELS[item]}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Region: Province + City cascade + custom text */}
              <div className={styles.listRowStack}>
                <div className={styles.stackHead}>
                  <span className={styles.rowLabel}>所在地区</span>
                  <span className={styles.charCount}>
                    可级联点选，也可直接输入
                    {regionText && (
                      <button
                        type="button"
                        className={styles.clearLink}
                        onClick={() => {
                          setProvince('');
                          setCity('');
                          setRegionText('');
                        }}
                      >
                        清空
                      </button>
                    )}
                  </span>
                </div>
                <div className={styles.regionCascade}>
                  <select
                    aria-label="选择省份或地区"
                    value={province}
                    disabled={saving}
                    onChange={(event) => handleProvinceChange(event.target.value)}
                    className={styles.select}
                  >
                    <option value="">选省 / 直辖市</option>
                    {CHINA_REGION_TREE.map((item) => (
                      <option key={item.province} value={item.province}>
                        {item.province}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="选择城市"
                    value={city}
                    disabled={saving || !selectedProvinceItem}
                    onChange={(event) => handleCityChange(event.target.value)}
                    className={styles.select}
                  >
                    <option value="">{selectedProvinceItem ? '选城市 / 区域' : '请先选省'}</option>
                    {selectedProvinceItem?.cities.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    aria-label="自定义地区"
                    maxLength={MAX_REGION_LENGTH}
                    value={regionText}
                    disabled={saving}
                    onChange={(event) => {
                      setRegionText(event.target.value);
                      const parsed = parseRegionSelection(event.target.value);
                      setProvince(parsed.province);
                      setCity(parsed.city);
                    }}
                    placeholder="或手写地区，如：浙江 · 杭州"
                    className={styles.input}
                  />
                </div>
              </div>
            </div>

            {error && (
              <p className={styles.errorBox} role="alert">
                {error}
              </p>
            )}
          </div>

          <footer className={styles.footer}>
            <span className={styles.dirtyHint}>
              {hasChanges ? '有未保存的改动' : '当前资料已是最新'}
            </span>
            <div className={styles.footerBtns}>
              <button
                type="button"
                className={styles.cancelBtn}
                disabled={saving}
                onClick={onClose}
              >
                取消
              </button>
              <button
                type="submit"
                className={styles.saveBtn}
                disabled={
                  saving ||
                  !hasChanges ||
                  !displayName.trim() ||
                  nameCheck === 'taken' ||
                  nameCheck === 'checking'
                }
              >
                {saving ? <LoaderCircle size={15} className={styles.spin} /> : <Check size={15} />}
                {saving ? '正在保存…' : '保存修改'}
              </button>
            </div>
          </footer>
        </form>
      </section>
    </div>
  );
}
