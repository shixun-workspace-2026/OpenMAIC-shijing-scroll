export type AccountRole = 'user' | 'admin';
export type AccountStatus = 'active' | 'disabled';

export interface AccountUser {
  id: string;
  username: string;
  displayName: string;
  poetryCode: string;
  avatar: string;
  signature: string;
  gender: string;
  birthday: string;
  zodiac: string;
  mbti: string;
  region: string;
  createdAt: string;
  role: AccountRole;
  status: AccountStatus;
  lastLoginAt: string | null;
}

export interface AdminUser extends AccountUser {
  courseCount: number;
}
export interface PageResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
export interface AdminUserList {
  users: AdminUser[];
  total: number;
  page: number;
  pageSize: number;
  stats: { total: number; active: number; disabled: number };
}
export interface AdminWork {
  id: string;
  name: string;
  description: string | null;
  createdAt: number;
  updatedAt: number;
  sceneCount: number;
  isPublic: boolean;
  generationComplete: boolean;
}
export interface AdminRun {
  id: string;
  title: string;
  state: string;
  stageId: string | null;
  scenesTotal: number;
  scenesCompleted: number;
  createdAt: string;
  updatedAt: string;
}
export interface AdminUserDetail {
  user: AccountUser;
  works: PageResult<AdminWork>;
  runs: PageResult<AdminRun>;
}
export interface AdminWorkPreviewSpeech {
  text: string;
  audioRef?: string;
}
export interface AdminWorkPreview {
  work: AdminWork;
  scenes: {
    id: string;
    title: string;
    type: string;
    texts: string[];
    slideTexts?: string[];
    speeches?: AdminWorkPreviewSpeech[];
    media: { kind: 'image' | 'video' | 'audio'; ref: string }[];
  }[];
}
