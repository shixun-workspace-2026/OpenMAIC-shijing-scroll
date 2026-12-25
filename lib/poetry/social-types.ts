export type CallMode = 'audio' | 'video';
export type CallStatus = 'ringing' | 'accepted';
export interface ChatPerson {
  id: string;
  username: string;
  displayName: string;
  poetryCode?: string;
  avatar?: string;
  signature?: string;
  gender?: string;
  birthday?: string;
  zodiac?: string;
  mbti?: string;
  region?: string;
}
export interface ChatContact extends ChatPerson {
  preview?: string;
  activity?: string;
  lastSender?: string;
  lastId?: string;
  remark?: string;
  pinned?: boolean;
  unreadCount?: number;
  state: 'accepted' | 'incoming' | 'outgoing';
}
export interface ChatMessage {
  id: string;
  author: ChatPerson;
  text: string;
  recalled?: boolean;
  createdAt: string;
}
export interface ChatCall {
  id: string;
  mode: CallMode;
  status: CallStatus;
  mine: boolean;
  person: ChatPerson;
  offer?: RTCSessionDescriptionInit;
  answer?: RTCSessionDescriptionInit;
}
export interface SocialSnapshot {
  viewerId?: string;
  groupLatest?: ChatMessage | null;
  groupUnreadCount?: number;
  hasMore?: boolean;
  contacts: ChatContact[];
  messages: ChatMessage[];
  call: ChatCall | null;
  mutedUntil: string | null;
}
export interface ChatReport {
  id: string;
  message: ChatMessage;
  reason: string;
  reporter: ChatPerson;
  private: boolean;
}
export interface ChatModeration {
  publicMessages: ChatMessage[];
  reports: ChatReport[];
  mutes: Array<{ person: ChatPerson; until: string }>;
}
