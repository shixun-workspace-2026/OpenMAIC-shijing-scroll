/** Browser entry: HTTP and device stores, without PostgreSQL or Node dependencies. */
export type * from './index.js';

export { assertKVScope, DEFAULT_KV_SCOPE, KVScopeViolationError } from './kv/types.js';
export { BrowserKVStore } from './kv/browser.js';
export { HttpAccountKV, HttpKVStore, HttpKVStoreError } from './kv/http.js';
export { BrowserAssetStore } from './asset/browser-store.js';
export { HttpAssetStore, HttpAssetStoreError } from './asset/http.js';
export { newAssetId, toAssetId } from './asset/id.js';
export {
  ASSET_DESCRIPTOR_MEDIA_TYPE,
  AssetNotFoundError,
  AssetQuotaExceededError,
  AssetImmutableError,
  AssetRootedError,
  DEFAULT_RENDERABLE_TYPES,
  EXCLUDED_RENDERABLE_TYPES,
} from './asset/types.js';
export { kvPersistStorage } from './zustand/persist.js';
export { StorageBusyError, isStorageBusyError } from './store-errors.js';
export {
  DocumentFolderLimitError,
  DocumentNotFoundError,
  DocumentVersionError,
  DocumentWriteRefusedError,
  isDocumentWriteRefusedError,
} from './document/types.js';
export { BrowserDocumentStore } from './document/browser.js';
export { HttpDocumentStore, HttpDocumentStoreError } from './document/http.js';
export {
  RuntimeAppendConflictError,
  RuntimeSessionExistsError,
  RuntimeStageNotFoundError,
} from './runtime/types.js';
export { BrowserRuntimeStore } from './runtime/browser.js';
export {
  AGENT_SESSION_LIFECYCLE,
  AGENT_SESSION_STATUSES,
  AGENT_SESSION_URL_SOURCES,
  OWNER_SESSION_EVENT_TYPES,
  AgentSessionAccessError,
  AgentSessionEntryTreeError,
  AgentSessionLeaseLostError,
  extractObservedUrls,
  normalizeObservedUrl,
} from './agent-session/types.js';
export {
  USER_SKILL_EDITABLE_PATHS,
  USER_SKILL_LIMIT,
  USER_SKILL_CONTENT_MAX_BYTES,
  USER_SKILL_NAME_PATTERN,
  UserSkillError,
  applyOpsOnce,
  applyUserSkillPatchOps,
  hasUnpairedSurrogate,
  normalizeUserSkillFields,
  validateUserSkillFields,
  validateUserSkillInput,
} from './skill/types.js';
