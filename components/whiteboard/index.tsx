'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Eraser, History, Minimize2, PencilLine, RotateCcw } from 'lucide-react';
import type { PPTElement } from '@openmaic/dsl';
import type { WhiteboardElementReference } from '@/lib/types/chat';
import { ElementPickOverlay } from '@/components/canvas/slide-element-pick-overlay';
import {
  getDisplayedWhiteboard,
  isWhiteboardReferenceAvailable,
} from '@/lib/whiteboard/element-reference';
import { WhiteboardCanvas } from './whiteboard-canvas';
import type { WhiteboardCanvasHandle } from './whiteboard-canvas';
import { WhiteboardHistory } from './whiteboard-history';
import { useStageStore } from '@/lib/store';
import { useCanvasStore } from '@/lib/store/canvas';
import { useWhiteboardHistoryStore } from '@/lib/store/whiteboard-history';
import { createStageAPI } from '@/lib/api/stage-api';
import { toast } from 'sonner';
import { useI18n } from '@/lib/hooks/use-i18n';
import { refreshWhiteboardRuntimeProjection } from '@/lib/whiteboard/runtime/browser-projection';

interface WhiteboardProps {
  readonly isOpen: boolean;
  readonly onClose: () => void;
  readonly elementPickActive?: boolean;
  readonly whiteboardElementReference?: WhiteboardElementReference;
  readonly onPickElement?: (element: PPTElement) => void;
  readonly onCancelElementPick?: () => void;
}

/**
 * Whiteboard component
 */
export function Whiteboard({
  isOpen,
  onClose,
  elementPickActive,
  whiteboardElementReference,
  onPickElement,
  onCancelElementPick,
}: WhiteboardProps) {
  const { t } = useI18n();
  const stage = useStageStore.use.stage();
  const isClearing = useCanvasStore.use.whiteboardClearing();
  const clearingRef = useRef(false);
  const previousStageIdRef = useRef<string | undefined>(undefined);
  const wasOpenRef = useRef(isOpen);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewModified, setViewModified] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<WhiteboardCanvasHandle>(null);
  const snapshotCount = useWhiteboardHistoryStore((s) => s.snapshots.length);
  const runtimeProjection = useCanvasStore.use.runtimeWhiteboardProjection();

  // Get element count for indicator
  const { source, whiteboard } = getDisplayedWhiteboard(stage, runtimeProjection);
  const runtimeAuthoritative = source === 'runtime_store';
  const selectedElementId =
    whiteboardElementReference &&
    isWhiteboardReferenceAvailable(whiteboardElementReference, stage, runtimeProjection)
      ? whiteboardElementReference.elementId
      : undefined;
  const elementCount = whiteboard?.elements?.length || 0;

  useEffect(() => {
    const stageId = stage?.id;
    const stageChanged = previousStageIdRef.current !== stageId;
    const opened = !wasOpenRef.current && isOpen;
    previousStageIdRef.current = stageId;
    wasOpenRef.current = isOpen;

    if (!stageId) {
      useCanvasStore.getState().clearRuntimeWhiteboardProjection();
      return;
    }
    if (stageChanged || opened) {
      void refreshWhiteboardRuntimeProjection(stageId);
    }
  }, [isOpen, stage?.id]);

  useEffect(() => {
    if (runtimeAuthoritative) setHistoryOpen(false);
  }, [runtimeAuthoritative]);

  const stageAPI = createStageAPI(useStageStore);

  const handleClear = async () => {
    if (!whiteboard || elementCount === 0 || clearingRef.current) return;
    clearingRef.current = true;

    // Save snapshot before clearing
    if (whiteboard.elements && whiteboard.elements.length > 0) {
      useWhiteboardHistoryStore.getState().pushSnapshot(whiteboard.elements);
    }

    // Trigger cascade exit animation
    useCanvasStore.getState().setWhiteboardClearing(true);

    // Wait for cascade: base 380ms + 55ms per element, capped at 1400ms
    const animMs = Math.min(380 + elementCount * 55, 1400);
    await new Promise((resolve) => setTimeout(resolve, animMs));

    // Actually remove elements
    const result = stageAPI.whiteboard.delete(whiteboard.id);
    useCanvasStore.getState().setWhiteboardClearing(false);
    clearingRef.current = false;

    if (result.success) {
      toast.success(t('whiteboard.clearSuccess'));
    } else {
      toast.error(t('whiteboard.clearError') + result.error);
    }
  };

  return (
    <>
      {/* Main Whiteboard Overlay */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 30 }}
            animate={{
              opacity: 1,
              scale: 1,
              y: 0,
              transition: {
                type: 'spring',
                stiffness: 120,
                damping: 18,
                mass: 1.2,
              },
            }}
            exit={{
              opacity: 0,
              scale: 0.95,
              y: 16,
              transition: { duration: 0.5, ease: [0.4, 0, 0.2, 1] },
            }}
            className="absolute inset-4 pointer-events-auto bg-[#fbf8f1]/96 dark:bg-[#1e2421]/95 backdrop-blur-xl rounded-2xl shadow-[0_24px_60px_-18px_rgba(40,53,47,0.22)] border border-[#d6cfc0] dark:border-[#394540] flex flex-col overflow-hidden z-[120] ring-1 ring-inset ring-[#fffdf8]/90 dark:ring-white/5"
          >
            {/* Header */}
            <div className="h-13 px-5 border-b border-[#dfd8c8] dark:border-[#38433e] flex items-center justify-between shrink-0 bg-[#f4efe4]/85 dark:bg-[#232b27]/85">
              <div className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="inline-flex items-center justify-center w-6 h-6 rounded-[5px] bg-[#9c3426] text-[#fdfaf2] text-xs font-serif font-semibold shadow-sm"
                >
                  书
                </span>
                <span className="font-serif font-semibold text-[15px] text-[#26322c] dark:text-[#ece6d9] tracking-wider">
                  {t('whiteboard.title')}
                </span>
                <PencilLine
                  className="w-3.5 h-3.5 text-[#315246]/70 dark:text-[#98b8a8]"
                  aria-hidden="true"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <AnimatePresence>
                  {viewModified && (
                    <motion.button
                      type="button"
                      initial={{ opacity: 0, scale: 0.8 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.8 }}
                      transition={{ duration: 0.15 }}
                      onClick={() => canvasRef.current?.resetView()}
                      whileTap={{ scale: 0.9 }}
                      className="p-2 text-[#69746e] dark:text-gray-400 hover:text-[#2f5e47] dark:hover:text-[#9fc4b0] hover:bg-[#edf2ec] dark:hover:bg-[#2f5e47]/20 rounded-lg transition-colors"
                      title={t('whiteboard.resetView')}
                    >
                      <RotateCcw className="w-4 h-4" />
                    </motion.button>
                  )}
                </AnimatePresence>
                {!runtimeAuthoritative && (
                  <>
                    <motion.button
                      type="button"
                      onClick={handleClear}
                      disabled={isClearing || elementCount === 0}
                      whileTap={{ scale: 0.9 }}
                      className="p-2 text-[#69746e] dark:text-gray-400 hover:text-[#9c3426] dark:hover:text-[#e38b7d] hover:bg-[#f7ece8] dark:hover:bg-[#9c3426]/20 rounded-lg transition-colors disabled:opacity-35 disabled:pointer-events-none"
                      title={t('whiteboard.clear')}
                    >
                      <motion.div
                        animate={isClearing ? { rotate: [0, -15, 15, -10, 10, 0] } : { rotate: 0 }}
                        transition={
                          isClearing ? { duration: 0.5, ease: 'easeInOut' } : { duration: 0.2 }
                        }
                      >
                        <Eraser className="w-4 h-4" />
                      </motion.div>
                    </motion.button>
                    <div className="relative">
                      <motion.button
                        type="button"
                        onClick={() => setHistoryOpen(!historyOpen)}
                        whileTap={{ scale: 0.9 }}
                        className="relative p-2 text-[#69746e] dark:text-gray-400 hover:text-[#2f5e47] dark:hover:text-[#9fc4b0] hover:bg-[#edf2ec] dark:hover:bg-[#2f5e47]/20 rounded-lg transition-colors"
                        title={t('whiteboard.history')}
                      >
                        <History className="w-4 h-4" />
                        {snapshotCount > 0 && (
                          <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#2f5e47] text-[#fdfaf2] text-[10px] font-bold flex items-center justify-center">
                            {snapshotCount}
                          </span>
                        )}
                      </motion.button>
                      <WhiteboardHistory
                        isOpen={historyOpen}
                        onClose={() => setHistoryOpen(false)}
                      />
                    </div>
                  </>
                )}
                <div className="w-px h-4 bg-[#d9d2c2] dark:bg-[#38433e] mx-1" />
                <button
                  type="button"
                  onClick={onClose}
                  className="p-2 text-[#69746e] dark:text-gray-400 hover:text-[#26322c] dark:hover:text-[#ece6d9] hover:bg-[#eae3d4] dark:hover:bg-[#323d38] rounded-lg transition-colors"
                  title={t('whiteboard.minimize')}
                >
                  <Minimize2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Whiteboard Content Area */}
            <div
              ref={contentRef}
              className="flex-1 relative bg-[#f4efe3] dark:bg-[#191f1c] bg-[radial-gradient(#d8d0bf_1px,transparent_1px)] dark:bg-[radial-gradient(#2d3833_1px,transparent_1px)] [background-size:24px_24px] overflow-hidden"
            >
              <WhiteboardCanvas
                ref={canvasRef}
                whiteboard={whiteboard}
                onViewModifiedChange={setViewModified}
              />
              {(elementPickActive || selectedElementId) &&
                !runtimeAuthoritative &&
                !isClearing &&
                whiteboard &&
                onPickElement &&
                onCancelElementPick && (
                  <ElementPickOverlay
                    key={elementPickActive ? 'picking' : 'selected'}
                    elements={whiteboard.elements}
                    picking={Boolean(elementPickActive)}
                    selectedElementId={selectedElementId}
                    scopeRef={contentRef}
                    onPick={onPickElement}
                    onCancel={onCancelElementPick}
                    testId="whiteboard-element-pick-overlay"
                  />
                )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
