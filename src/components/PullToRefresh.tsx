import { useEffect, useRef, useState } from 'react';
import {
  PULL_ACTIVATE_THRESHOLD_PX,
  createPullGestureState,
  detectPullEnvironment,
  inspectDomPullTarget,
  isConflictingPullTarget,
  isEligibleForCustomPullToRefresh,
  isScrollAtTop,
  reducePullGesture,
  shouldTriggerPullRefresh,
  type PullGestureState,
} from '../lib/pullToRefresh';

interface PullToRefreshProps {
  hasUnsavedData: boolean;
  onSoftRefresh: () => void | Promise<void>;
}

function readScrollTop(): number {
  const scrolling = document.scrollingElement;
  if (scrolling) return scrolling.scrollTop;
  return window.scrollY || 0;
}

export default function PullToRefresh({ hasUnsavedData, onSoftRefresh }: PullToRefreshProps) {
  const [gesture, setGesture] = useState<PullGestureState>(createPullGestureState);
  const [confirmReload, setConfirmReload] = useState(false);
  const gestureRef = useRef(gesture);
  const unsavedRef = useRef(hasUnsavedData);
  const softRefreshRef = useRef(onSoftRefresh);
  const busyRef = useRef(false);

  useEffect(() => {
    gestureRef.current = gesture;
  }, [gesture]);
  useEffect(() => {
    unsavedRef.current = hasUnsavedData;
  }, [hasUnsavedData]);
  useEffect(() => {
    softRefreshRef.current = onSoftRefresh;
  }, [onSoftRefresh]);

  useEffect(() => {
    const env = detectPullEnvironment();
    if (!isEligibleForCustomPullToRefresh(env)) return;

    const apply = (next: PullGestureState) => {
      gestureRef.current = next;
      setGesture(next);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (busyRef.current) return;
      const touch = e.touches[0];
      apply(
        reducePullGesture(gestureRef.current, {
          type: 'start',
          x: touch?.clientX ?? 0,
          y: touch?.clientY ?? 0,
          scrollTop: readScrollTop(),
          pointerCount: e.touches.length,
          conflicting: Boolean(document.querySelector('dialog[open]')) || isConflictingPullTarget(inspectDomPullTarget(e.target)),
          zoomed: (window.visualViewport?.scale ?? 1) > 1.01,
        }),
      );
    };

    const onTouchMove = (e: TouchEvent) => {
      if (busyRef.current) return;
      const touch = e.touches[0];
      const next = reducePullGesture(gestureRef.current, {
        type: 'move',
        x: touch?.clientX ?? 0,
        y: touch?.clientY ?? 0,
        scrollTop: readScrollTop(),
        pointerCount: e.touches.length,
      });
      if (
        (next.phase === 'pulling' || next.phase === 'armed') &&
        e.cancelable &&
        isScrollAtTop(readScrollTop())
      ) {
        e.preventDefault();
      }
      apply(next);
    };

    const finishSoft = async () => {
      busyRef.current = true;
      apply({ ...gestureRef.current, phase: 'refreshing', offset: 54 });
      let waiting = false;
      try {
        await softRefreshRef.current();
      } catch {
        // A failed route refresh must not block the gesture reset.
      }
      if ('serviceWorker' in navigator) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg && navigator.onLine) {
            await Promise.race([
              reg.update().catch(() => undefined),
              new Promise((resolve) => window.setTimeout(resolve, 450)),
            ]);
          }
          waiting = Boolean(reg?.waiting);
        } catch {
          waiting = false;
        }
      }
      if (waiting) {
        if (unsavedRef.current) {
          setConfirmReload(true);
          return;
        }
        navigator.serviceWorker.getRegistration().then((reg) => {
          reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
          window.setTimeout(() => window.location.reload(), 90);
        });
        return;
      }
      busyRef.current = false;
      setConfirmReload(false);
      apply(reducePullGesture(gestureRef.current, { type: 'reset' }));
    };

    const onTouchEnd = () => {
      if (busyRef.current) return;
      const next = reducePullGesture(gestureRef.current, {
        type: 'end',
        scrollTop: readScrollTop(),
      });
      apply(next);
      if (next.phase === 'refreshing') void finishSoft();
    };

    const onTouchCancel = () => {
      if (busyRef.current) return;
      apply(reducePullGesture(gestureRef.current, { type: 'cancel' }));
    };

    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  const visible = gesture.offset > 0 || gesture.phase === 'refreshing' || confirmReload;
  if (!visible) return null;

  const progress = Math.min(1, gesture.offset / PULL_ACTIVATE_THRESHOLD_PX);
  const ready = shouldTriggerPullRefresh(gesture.offset) || gesture.phase === 'refreshing';
  const translateY = Math.min(gesture.offset - 44, 52);

  return (
    <div
      className={`ptr-indicator ${ready ? 'is-ready' : ''} ${gesture.phase === 'refreshing' ? 'is-refreshing' : ''} ${confirmReload ? 'is-confirm' : ''}`}
      style={{
        transform: `translate3d(-50%, ${translateY}px, 0)`,
        opacity: gesture.phase === 'refreshing' ? 1 : Math.min(1, progress * 1.15),
      }}
      role="status"
      aria-live="polite"
    >
      {confirmReload ? (
        <span className="ptr-confirm">
          <span>Update herlaadt de pagina. Niet-opgeslagen ritgegevens gaan verloren.</span>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              navigator.serviceWorker.getRegistration().then((reg) => {
                reg?.waiting?.postMessage({ type: 'SKIP_WAITING' });
                window.setTimeout(() => window.location.reload(), 90);
              });
            }}
          >
            Herladen
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              busyRef.current = false;
              setConfirmReload(false);
              const reset = reducePullGesture(gestureRef.current, { type: 'reset' });
              gestureRef.current = reset;
              setGesture(reset);
            }}
          >
            Annuleren
          </button>
        </span>
      ) : (
        <span className="ptr-badge">
          <svg
            className="ptr-icon"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            style={
              gesture.phase === 'refreshing'
                ? undefined
                : { transform: `rotate(${Math.round(progress * 220)}deg)` }
            }
          >
            <path
              d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </span>
      )}
    </div>
  );
}
