import { useEffect, useRef, useState } from 'react';
import {
  PULL_ACTIVATE_THRESHOLD_PX,
  computeDampedPullOffset,
  detectPullEnvironment,
  inspectDomPullTarget,
  isConflictingPullTarget,
  isEligibleForCustomPullToRefresh,
  shouldTriggerPullRefresh,
} from '../lib/pullToRefresh';

interface PullToRefreshProps {
  onBeforeReload?: () => void;
}

export default function PullToRefresh({ onBeforeReload }: PullToRefreshProps) {
  const [pullOffset, setPullOffset] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const onBeforeReloadRef = useRef(onBeforeReload);
  useEffect(() => {
    onBeforeReloadRef.current = onBeforeReload;
  }, [onBeforeReload]);

  const gestureRef = useRef<{
    tracking: boolean;
    engaged: boolean;
    startX: number;
    startY: number;
    currentOffset: number;
  }>({
    tracking: false,
    engaged: false,
    startX: 0,
    startY: 0,
    currentOffset: 0,
  });

  const reloadTriggeredRef = useRef(false);

  useEffect(() => {
    const env = detectPullEnvironment();
    if (!isEligibleForCustomPullToRefresh(env)) return;

    const getScrollTop = () =>
      Math.max(
        window.scrollY || 0,
        document.documentElement?.scrollTop || 0,
        document.body?.scrollTop || 0,
      );

    const resetGesture = () => {
      gestureRef.current.tracking = false;
      gestureRef.current.engaged = false;
      gestureRef.current.currentOffset = 0;
      if (!reloadTriggeredRef.current) {
        setPullOffset(0);
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (reloadTriggeredRef.current) return;
      if (e.touches.length !== 1) {
        resetGesture();
        return;
      }
      if (getScrollTop() > 1) {
        resetGesture();
        return;
      }
      // Do not hijack gestures when viewport is pinched/zoomed in
      if (window.visualViewport && window.visualViewport.scale > 1.01) {
        resetGesture();
        return;
      }
      // Avoid conflict when text is actively selected
      const selection = window.getSelection?.();
      if (selection && !selection.isCollapsed) {
        resetGesture();
        return;
      }
      // Avoid conflict with inputs, maps, buttons, links or dropdown listboxes
      if (isConflictingPullTarget(inspectDomPullTarget(e.target))) {
        resetGesture();
        return;
      }

      const touch = e.touches[0];
      gestureRef.current = {
        tracking: true,
        engaged: false,
        startX: touch.clientX,
        startY: touch.clientY,
        currentOffset: 0,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const g = gestureRef.current;
      if (!g.tracking || reloadTriggeredRef.current) return;

      if (e.touches.length !== 1) {
        resetGesture();
        return;
      }

      const touch = e.touches[0];
      const dx = touch.clientX - g.startX;
      const dy = touch.clientY - g.startY;

      // Cancel immediately if user scrolls down the page (upward finger swipe) or swipes horizontally
      if (!g.engaged) {
        if (dy < -4 || Math.abs(dx) > Math.abs(dy) * 0.85 || getScrollTop() > 1) {
          resetGesture();
          return;
        }
      }

      const nextOffset = computeDampedPullOffset(dy);
      if (nextOffset <= 0) {
        if (g.engaged) {
          g.currentOffset = 0;
          setPullOffset(0);
        }
        return;
      }

      g.engaged = true;
      g.currentOffset = nextOffset;
      if (e.cancelable && getScrollTop() <= 1) {
        e.preventDefault();
      }
      setPullOffset(nextOffset);
    };

    const onTouchEnd = () => {
      const g = gestureRef.current;
      if (!g.tracking || reloadTriggeredRef.current) return;

      const finalOffset = g.currentOffset;
      g.tracking = false;
      g.engaged = false;
      g.currentOffset = 0;

      if (shouldTriggerPullRefresh(finalOffset) && getScrollTop() <= 2) {
        reloadTriggeredRef.current = true;
        setRefreshing(true);
        setPullOffset(54);

        try {
          onBeforeReloadRef.current?.();
        } catch {
          // Never block reload if callback throws.
        }

        const triggerReload = () => {
          window.location.reload();
        };

        // Check for a new service worker script quietly with a tight timeout and
        // promote any waiting app-shell worker before reloading (no forced loops).
        if ('serviceWorker' in navigator) {
          navigator.serviceWorker
            .getRegistration()
            .then(async (reg) => {
              if (!reg) return;
              if (navigator.onLine) {
                await Promise.race([
                  reg.update().catch(() => undefined),
                  new Promise((resolve) => window.setTimeout(resolve, 450)),
                ]);
              }
              if (reg.waiting) {
                reg.waiting.postMessage({ type: 'SKIP_WAITING' });
                await new Promise((resolve) => window.setTimeout(resolve, 90));
              }
            })
            .catch(() => {})
            .finally(() => {
              window.setTimeout(triggerReload, 100);
            });
        } else {
          window.setTimeout(triggerReload, 160);
        }
      } else {
        setPullOffset(0);
      }
    };

    const onTouchCancel = () => {
      if (reloadTriggeredRef.current) return;
      resetGesture();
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

  const visible = pullOffset > 0 || refreshing;
  if (!visible) return null;

  const progress = Math.min(1, pullOffset / PULL_ACTIVATE_THRESHOLD_PX);
  const ready = shouldTriggerPullRefresh(pullOffset) || refreshing;
  const translateY = Math.min(pullOffset - 44, 52);

  return (
    <div
      className={`ptr-indicator ${ready ? 'is-ready' : ''} ${refreshing ? 'is-refreshing' : ''}`}
      style={{
        transform: `translate3d(-50%, ${translateY}px, 0)`,
        opacity: refreshing ? 1 : Math.min(1, progress * 1.15),
      }}
      role={refreshing ? 'status' : undefined}
      aria-live={refreshing ? 'polite' : undefined}
      aria-label={refreshing ? 'Pagina vernieuwen' : undefined}
      aria-hidden={!refreshing}
    >
      <span className="ptr-badge">
        <svg
          className="ptr-icon"
          viewBox="0 0 24 24"
          width="18"
          height="18"
          style={
            refreshing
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
    </div>
  );
}
