'use client';

import type { ChatSession, SessionStatus } from '@/lib/types/chat';
import { cn } from '@/lib/utils';
import { useI18n } from '@/lib/hooks/use-i18n';
import { ChevronDown, Circle, CheckCircle, Clock, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { ChatSessionComponent } from './chat-session';

interface SessionListProps {
  sessions: ChatSession[];
  expandedSessionIds: Set<string>;
  isStreaming: boolean;
  activeBubbleId?: string | null;
  onToggleExpand: (sessionId: string) => void;
  onEndSession: (sessionId: string) => Promise<void>;
  onContinueSession: (sessionId: string) => boolean;
}

const sessionBadgeStyles = {
  qa: 'bg-[#e7efe9] text-[#2f5e47]',
  discussion: 'bg-[#f4ebdc] text-[#8b5a2b]',
  lecture: 'bg-[#f1ebe0] text-[#6a5b4b]',
  companion: 'bg-[#f5e9e4] text-[#8c3b2b]',
};

// Labels are provided via i18n in the component

function getStatusIcon(status: SessionStatus) {
  switch (status) {
    case 'active':
      return <Circle className="size-2.5 fill-[#2f5e47] text-[#2f5e47]" />;
    case 'soft-closing':
      return <Circle className="size-2.5 fill-[#a66d34] text-[#a66d34] animate-pulse" />;
    case 'interrupted':
      return <Clock className="size-2.5 text-[#a66d34]" />;
    case 'completed':
      return <CheckCircle className="size-2.5 text-[#9b9182]" />;
    case 'error':
      return <AlertCircle className="size-2.5 text-[#8c3b2b]" />;
    case 'idle':
    default:
      return <Circle className="size-2.5 text-[#cbc2b0]" />;
  }
}

export function SessionList({
  sessions,
  expandedSessionIds,
  isStreaming,
  activeBubbleId,
  onToggleExpand,
  onEndSession,
  onContinueSession,
}: SessionListProps) {
  const { t } = useI18n();
  return (
    <>
      {sessions.map((session) => {
        const isExpanded = expandedSessionIds.has(session.id);
        const isActive = session.status === 'active' || session.status === 'soft-closing';
        const dotColor =
          session.type === 'companion'
            ? 'bg-[#8c3b2b]'
            : session.type === 'qa'
              ? 'bg-[#2f5e47]'
              : session.type === 'discussion'
                ? 'bg-[#a66d34]'
                : 'bg-[#6e6152]';

        return (
          <div
            key={session.id}
            className={cn(
              'rounded-xl border transition-all duration-300 overflow-hidden',
              isActive
                ? 'border-[#c5d4c8] bg-[#f4f7f2] shadow-[0_2px_10px_rgba(47,94,71,0.06)]'
                : 'border-[#e4ddcd] bg-[#fcfaf4]',
            )}
          >
            {/* Session Header */}
            <button
              onClick={() => onToggleExpand(session.id)}
              className="w-full flex items-center gap-1.5 px-3 py-2 text-left hover:bg-[#f1ece0]/70 transition-colors"
            >
              <span className="relative flex h-2.5 w-2.5 shrink-0">
                <span className={cn(dotColor, 'relative inline-flex rounded-full h-2.5 w-2.5')} />
                {isActive && (
                  <span
                    className={cn(
                      dotColor,
                      'animate-ping absolute inline-flex h-full w-full rounded-full opacity-60',
                    )}
                  />
                )}
              </span>
              <span
                className={cn(
                  'text-[9px] font-bold tracking-wider px-1.5 py-px rounded shrink-0',
                  sessionBadgeStyles[session.type],
                )}
              >
                {session.type === 'companion' ? '云间' : t(`chat.badge.${session.type}`)}
              </span>
              <span className="flex-1 text-[11px] font-semibold text-[#2d2721] truncate">
                {session.title}
              </span>
              <div className="flex items-center gap-1 text-[9px] text-[#8a8072]">
                {getStatusIcon(session.status)}
              </div>
              <span className="text-[9px] text-[#8a8072] font-medium tabular-nums shrink-0">
                {session.messages.length}
              </span>
              <ChevronDown
                className={cn(
                  'w-3.5 h-3.5 text-[#8a8072] transition-transform duration-200 shrink-0',
                  !isExpanded && '-rotate-90',
                )}
              />
            </button>

            {/* Messages */}
            <AnimatePresence initial={false}>
              {isExpanded && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.2, ease: 'easeInOut' }}
                  className="overflow-hidden border-t border-[#e7e0d0]"
                >
                  <div className="px-2 pb-2 pt-1">
                    <ChatSessionComponent
                      session={session}
                      isActive={isActive}
                      isStreaming={isStreaming && isActive}
                      activeBubbleId={activeBubbleId}
                      onEndSession={onEndSession}
                      onContinueSession={onContinueSession}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        );
      })}
    </>
  );
}
