'use client';

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Copy,
  FileSearch,
  FolderOpen,
  LoaderCircle,
  RefreshCw,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { toast } from 'sonner';
import remarkCjkFriendly from 'remark-cjk-friendly';
import { defaultRemarkPlugins, Streamdown } from 'streamdown';
import { useAccessCodeGateOpen } from '@/components/access-code-guard';
import { ShijingAuthMenu } from '@/components/poetry/auth-menu';
import { AdminNavigation } from '@/app/admin/admin-navigation';
import {
  AI_CHAT_AGENT_LABELS,
  AI_CHAT_STATUS_LABELS,
  type AiChatAgent,
  type AiChatLogListResult,
  type AiChatLogOwner,
  type AiChatLogOwnerListResult,
  type AiChatLogStatus,
} from '@/lib/poetry/ai-chat-logs';
import { useShijingAuth } from '@/lib/store/shijing-auth';
import styles from '../users/user-management.module.css';
import logStyles from './ai-logs.module.css';

const markdownPlugins = [defaultRemarkPlugins.gfm, remarkCjkFriendly];
const blockedMarkdownElements = ['img', 'iframe', 'script', 'style', 'object', 'embed'];

export function AiLogAnswer({ text }: { text: string }) {
  return (
    <Streamdown
      mode="static"
      className={`${logStyles.textBox} ${logStyles.markdown}`}
      remarkPlugins={markdownPlugins}
      skipHtml
      disallowedElements={blockedMarkdownElements}
      controls={false}
    >
      {text}
    </Streamdown>
  );
}

const formatTime = (value: string) => new Date(value).toLocaleString('zh-CN', { hour12: false });

export function AiLogOwnerFolders({ items }: { items: readonly AiChatLogOwner[] }) {
  return (
    <div className={logStyles.folderList}>
      {items.map((item) => (
        <Link
          key={item.ownerId || 'unassigned'}
          className={logStyles.folderCard}
          href={`/admin/ai-logs?${new URLSearchParams(item.ownerId ? { ownerId: item.ownerId, ownerName: item.ownerName } : { unassigned: 'true' })}`}
        >
          <FolderOpen className={logStyles.folderIcon} size={30} aria-hidden="true" />
          <div className={logStyles.folderContent}>
            <strong className={logStyles.folderTitle}>{item.ownerName}</strong>
            <span className={logStyles.folderIdentity}>
              {item.ownerId.startsWith('user:') ? '注册用户' : item.ownerId ? '游客' : '身份未记录'}
              {item.ownerId && ` · ${item.ownerId}`}
            </span>
            <span className={logStyles.folderAgents}>
              {item.agents.map((agent) => AI_CHAT_AGENT_LABELS[agent]).join(' · ')}
            </span>
            <span className={logStyles.folderPreview}>最近提问：{item.lastInput}</span>
          </div>
          <div className={logStyles.folderSummary}>
            <strong>{item.logCount} 条对话</strong>
            <span>{formatTime(item.lastActiveAt)}</span>
            <span className={logStyles.folderAction}>
              打开用户目录 <ChevronRight size={15} />
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}

export function AiLogsManagement({
  ownerId = '',
  ownerName = '',
  unassigned = false,
}: {
  ownerId?: string;
  ownerName?: string;
  unassigned?: boolean;
}) {
  const folderMode = !ownerId && !unassigned;
  const gateOpen = useAccessCodeGateOpen();
  const { loaded, mode, user, authVersion } = useShijingAuth();
  const allowed = mode === 'user' && user?.role === 'admin';

  const [agent, setAgent] = useState<AiChatAgent | ''>('');
  const [status, setStatus] = useState<AiChatLogStatus | ''>('');
  const [draft, setDraft] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);

  const [list, setList] = useState<AiChatLogListResult | null>(null);
  const [directories, setDirectories] = useState<AiChatLogOwnerListResult | null>(null);
  const [loadedKey, setLoadedKey] = useState('');
  const [denied, setDenied] = useState(false);
  const [error, setError] = useState('');

  const requestKey = `${authVersion}:${ownerId}:${unassigned}:${agent}:${status}:${query}:${page}:${revision}`;
  const loading = Boolean(gateOpen && loaded && allowed && loadedKey !== requestKey);

  useEffect(() => {
    if (!gateOpen || !loaded || !allowed) return;
    let active = true;
    const controller = new AbortController();

    const params = new URLSearchParams({
      agent,
      status,
      q: query,
      ownerId,
      unassigned: String(unassigned),
      view: folderMode ? 'owners' : 'logs',
      page: String(page),
      pageSize: '20',
    });
    void fetch(`/api/admin/ai-logs?${params}`, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (response) => {
        const data = await response.json().catch(() => null);
        if (!response.ok) {
          if (response.status === 401 || response.status === 403) {
            if (active) {
              setDenied(true);
              setError(typeof data?.error === 'string' ? data.error : '需要管理员权限。');
            }
            return null;
          }
          throw new Error(typeof data?.error === 'string' ? data.error : '加载对话日志失败。');
        }
        return data as AiChatLogListResult | AiChatLogOwnerListResult;
      })
      .then((data) => {
        if (active && data) {
          setDenied(false);
          setError('');
          if (folderMode) setDirectories(data as AiChatLogOwnerListResult);
          else setList(data as AiChatLogListResult);
        }
      })
      .catch((cause) => {
        if (active && !(cause instanceof DOMException && cause.name === 'AbortError')) {
          setError(cause instanceof Error ? cause.message : '加载对话日志失败。');
        }
      })
      .finally(() => {
        if (active) setLoadedKey(requestKey);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [
    gateOpen,
    loaded,
    allowed,
    agent,
    status,
    query,
    ownerId,
    unassigned,
    folderMode,
    page,
    requestKey,
  ]);

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    setPage(1);
    setQuery(draft.trim());
  };

  const copyPrompt = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success('已复制该条输入，可直接重新提交');
    } catch {
      toast.error('复制失败，请手动选中复制');
    }
  };

  const currentList = folderMode ? directories : list;
  const pages = Math.max(1, Math.ceil((currentList?.total ?? 0) / (currentList?.pageSize ?? 20)));

  return (
    <main className={`${styles.page} ${logStyles.page} shijingTokens`} lang="zh-CN">
      <header className={styles.header}>
        <Link href="/" className={styles.brand}>
          <span className={styles.brandMark} aria-hidden="true">
            <BookOpen size={17} />
          </span>
          诗境
        </Link>
        <div className={logStyles.headerActions}>
          <Link href="/" className={logStyles.backLink}>
            <ArrowLeft size={15} />
            返回首页
          </Link>
          <ShijingAuthMenu compact />
        </div>
      </header>

      <div className={styles.heading}>
        <div>
          <p className={styles.eyebrow}>诗境 · 智能体可观测台</p>
          <h1>
            <FileSearch size={28} />
            AI 对话日志与回答依据
          </h1>
          <p className={styles.muted}>
            按用户归档与云间先生、墨团及诗人的全部对话。打开用户目录，查看问答、回答依据和模型运行记录。
          </p>
        </div>
        {allowed && (
          <button
            type="button"
            className={styles.secondary}
            onClick={() => setRevision((value) => value + 1)}
          >
            <RefreshCw size={16} />
            刷新
          </button>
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
          <p className={styles.muted}>
            {error || '仅管理员可查阅全站 AI 对话审计日志与知识库依据片段。'}
          </p>
          <ShijingAuthMenu triggerLabel="登录 / 切换账号" />
          <Link href="/">返回首页</Link>
        </section>
      ) : (
        <>
          {error && (
            <div className={styles.error} role="alert">
              {error}
              <button type="button" onClick={() => setRevision((value) => value + 1)}>
                重试
              </button>
            </div>
          )}

          {!folderMode && (
            <div className={logStyles.ownerFilter}>
              <span>
                用户目录 /{' '}
                <strong>
                  {unassigned ? '未关联身份' : ownerName || list?.items[0]?.ownerName || ownerId}
                </strong>
              </span>
              <Link href="/admin/ai-logs" className={styles.secondary}>
                <ArrowLeft size={15} /> 返回用户目录
              </Link>
            </div>
          )}
          <section className={logStyles.stats} aria-label="当前筛选的对话日志概况">
            {[
              ['符合条件的记录', currentList?.stats.total],
              ['正常回答', currentList?.stats.okCount],
              ['边界拒答 / 引导', currentList?.stats.refusedCount],
              ['模型异常', currentList?.stats.errorCount],
              ['平均耗时 (ms)', currentList?.stats.avgLatencyMs],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value ?? '—'}</strong>
              </div>
            ))}
          </section>

          <section className={styles.panel}>
            {folderMode && (
              <div className={logStyles.directoryHeading}>
                <h2>
                  <FolderOpen size={20} /> 用户对话目录
                </h2>
                <span>{directories ? `${directories.total} 个用户目录` : '正在加载…'}</span>
              </div>
            )}
            <form
              className={`${logStyles.toolbar} ${folderMode ? logStyles.directoryToolbar : ''}`}
              onSubmit={handleSearch}
            >
              <label className={logStyles.searchBox}>
                <Search size={16} aria-hidden="true" />
                <input
                  value={draft}
                  aria-label="搜索对话日志"
                  onChange={(event) => setDraft(event.target.value)}
                  placeholder={
                    folderMode
                      ? '搜索用户昵称、账号或用户标识…'
                      : '搜索此用户的课堂、问题或回答内容…'
                  }
                />
              </label>
              {!folderMode && (
                <>
                  <select
                    aria-label="筛选智能体角色"
                    value={agent}
                    onChange={(event) => {
                      setAgent(event.target.value as AiChatAgent | '');
                      setPage(1);
                    }}
                  >
                    <option value="">全部智能体</option>
                    <option value="yunjian">{AI_CHAT_AGENT_LABELS.yunjian}</option>
                    <option value="poet">{AI_CHAT_AGENT_LABELS.poet}</option>
                    <option value="motuan">{AI_CHAT_AGENT_LABELS.motuan}</option>
                    <option value="classroom">{AI_CHAT_AGENT_LABELS.classroom}</option>
                  </select>
                  <select
                    aria-label="筛选回答状态"
                    value={status}
                    onChange={(event) => {
                      setStatus(event.target.value as AiChatLogStatus | '');
                      setPage(1);
                    }}
                  >
                    <option value="">全部状态</option>
                    <option value="ok">{AI_CHAT_STATUS_LABELS.ok}</option>
                    <option value="refused">{AI_CHAT_STATUS_LABELS.refused}</option>
                    <option value="error">{AI_CHAT_STATUS_LABELS.error}</option>
                  </select>
                </>
              )}
              <button type="submit" className={styles.primary}>
                查询
              </button>
            </form>

            {loading ? (
              <p className={styles.empty}>
                <LoaderCircle className={styles.spin} />
                正在加载日志…
              </p>
            ) : folderMode ? (
              directories?.items.length ? (
                <AiLogOwnerFolders items={directories.items} />
              ) : (
                <p className={styles.empty}>
                  暂无符合条件的用户目录。有对话记录的用户会自动归档到这里。
                </p>
              )
            ) : !list?.items.length ? (
              <p className={styles.empty}>
                暂无符合条件的 AI 对话日志，可通过课堂问答、云间问诗、墨团或诗人对话产生记录。
              </p>
            ) : (
              <div className={logStyles.logList}>
                {list.items.map((item) => {
                  const statusClass =
                    item.status === 'ok'
                      ? logStyles.badgeOk
                      : item.status === 'refused'
                        ? logStyles.badgeRefused
                        : logStyles.badgeError;
                  return (
                    <details key={item.id} className={logStyles.logCard}>
                      <summary className={logStyles.logSummary}>
                        <div className={logStyles.ownerColumn}>
                          <span className={logStyles.ownerLabel}>所属用户</span>
                          {item.ownerId ? (
                            <Link
                              className={`${logStyles.ownerLink} ${logStyles.ownerName}`}
                              href={`/admin/ai-logs?${new URLSearchParams({ ownerId: item.ownerId, ownerName: item.ownerName })}`}
                            >
                              {item.ownerName}
                            </Link>
                          ) : (
                            <strong>{item.ownerName}</strong>
                          )}
                          {item.ownerId && (
                            <span className={logStyles.ownerHint}>点击查看该用户日志</span>
                          )}
                        </div>
                        <div className={logStyles.previewCol}>
                          <div className={logStyles.badgeRow}>
                            <span className={logStyles.agentPill}>{item.agentLabel}</span>
                            <span className={`${logStyles.badge} ${statusClass}`}>
                              {AI_CHAT_STATUS_LABELS[item.status]}
                            </span>
                          </div>
                          <p className={logStyles.previewInput}>{item.userInput}</p>
                          <div className={logStyles.previewMeta}>
                            {item.stageTitle && <span>课堂：{item.stageTitle}</span>}
                            {item.sessionType === 'discussion' && <span>课堂讨论</span>}
                            <span>依据：{item.evidence.length} 条</span>
                            <span>模型：{item.model || '默认'}</span>
                            <span>耗时：{item.latencyMs} ms</span>
                            <span>{formatTime(item.createdAt)}</span>
                          </div>
                        </div>
                        <code className={logStyles.traceCode}>#{item.traceId}</code>
                      </summary>

                      <div className={logStyles.detailBody}>
                        <div className={logStyles.ownerDetails}>
                          <span>
                            所属用户：<strong>{item.ownerName}</strong>
                          </span>
                          <span className={styles.muted}>用户标识：{item.ownerId || '未记录'}</span>
                          {item.ownerId && (
                            <Link
                              className={logStyles.ownerLink}
                              href={`/admin/ai-logs?${new URLSearchParams({ ownerId: item.ownerId, ownerName: item.ownerName })}`}
                            >
                              查看该用户全部日志
                            </Link>
                          )}
                          {item.traceId && (
                            <Link
                              className={logStyles.ownerLink}
                              href={`/admin/observability?${new URLSearchParams({ traceId: item.traceId })}`}
                            >
                              查看链路与 Token 详情 ↗
                            </Link>
                          )}
                        </div>
                        <div>
                          <div className={logStyles.blockHeader}>
                            <span className={logStyles.blockLabel}>用户输入</span>
                            <button
                              type="button"
                              className={logStyles.copyBtn}
                              onClick={() => void copyPrompt(item.userInput)}
                            >
                              <Copy size={12} />
                              复制复现输入
                            </button>
                          </div>
                          <p className={logStyles.textBox}>{item.userInput}</p>
                        </div>

                        <div>
                          <div className={logStyles.blockHeader}>
                            <span className={logStyles.blockLabel}>
                              命中的知识库 / 课件依据（{item.evidence.length} 条）
                            </span>
                          </div>
                          {item.evidence.length > 0 ? (
                            <div className={logStyles.evidenceGrid}>
                              {item.evidence.map((ev, index) => (
                                <div
                                  key={`${ev.source}-${index}`}
                                  className={logStyles.evidenceCard}
                                >
                                  <div className={logStyles.evidenceHead}>
                                    <span className={logStyles.evidenceSource}>{ev.source}</span>
                                    <strong>{ev.title}</strong>
                                  </div>
                                  <p className={logStyles.evidenceSnippet}>{ev.snippet}</p>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <p className={styles.muted}>无附加检索依据</p>
                          )}
                        </div>

                        <div>
                          <div className={logStyles.blockHeader}>
                            <span className={logStyles.blockLabel}>模型输出</span>
                          </div>
                          <AiLogAnswer text={item.assistantOutput} />
                        </div>
                      </div>
                    </details>
                  );
                })}
              </div>
            )}

            {currentList && currentList.total > 0 && (
              <div className={styles.pager}>
                <span>
                  共 {currentList.total} {folderMode ? '个用户目录' : '条对话'} · 第{' '}
                  {currentList.page} / {pages} 页
                </span>
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((value) => Math.max(1, value - 1))}
                >
                  <ChevronLeft size={16} />
                  上一页
                </button>
                <button
                  type="button"
                  disabled={page >= pages}
                  onClick={() => setPage((value) => Math.min(pages, value + 1))}
                >
                  下一页
                  <ChevronRight size={16} />
                </button>
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
}
