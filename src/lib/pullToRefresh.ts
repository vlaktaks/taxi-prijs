import { isTauri } from '@tauri-apps/api/core';

export const PULL_ACTIVATE_THRESHOLD_PX = 76;
export const PULL_MAX_OFFSET_PX = 124;
export const PULL_DEADZONE_PX = 10;

export interface PullEnvironmentInfo {
  isTauriDesktop: boolean;
  hasTouch: boolean;
  isStandalonePwa: boolean;
  isIosWebKit: boolean;
}

export interface PullTargetFlags {
  tagName: string;
  insideMap: boolean;
  insideListbox: boolean;
  insideInteractive: boolean;
}

export function detectPullEnvironment(): PullEnvironmentInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      isTauriDesktop: false,
      hasTouch: false,
      isStandalonePwa: false,
      isIosWebKit: false,
    };
  }

  const isTauriDesktop = isTauri();
  const hasTouch =
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia?.('(pointer: coarse)').matches === true;

  const navStandalone =
    'standalone' in navigator &&
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const displayStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches === true;
  const isStandalonePwa = navStandalone || displayStandalone;

  const ua = navigator.userAgent || '';
  const isIosDevice =
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIosWebKit = isIosDevice && /AppleWebKit/i.test(ua);

  return {
    isTauriDesktop,
    hasTouch,
    isStandalonePwa,
    isIosWebKit,
  };
}

/**
 * Custom pull-to-refresh should be active in:
 * - Standalone installed PWAs on touch devices (iOS & Android standalone PWAs
 *   disable or lack reliable browser chrome pull-to-refresh), and
 * - iOS WebKit browsers/PWAs where standalone WebKit provides no pull-to-refresh.
 *
 * It is deliberately NOT enabled in:
 * - Tauri desktop apps (`isTauriDesktop === true`),
 * - Non-touch desktop browsers,
 * - Regular non-standalone Android Chromium tabs (which already provide native
 *   browser pull-to-refresh, avoiding double-refresh).
 */
export function isEligibleForCustomPullToRefresh(env: PullEnvironmentInfo): boolean {
  if (env.isTauriDesktop || !env.hasTouch) return false;
  return env.isStandalonePwa || env.isIosWebKit;
}

/**
 * Smooth rubber-band damping curve:
 * - Ignores micro-movements inside `PULL_DEADZONE_PX`.
 * - Applies progressive resistance and asymptotes cleanly at `PULL_MAX_OFFSET_PX`.
 */
export function computeDampedPullOffset(rawDeltaY: number): number {
  if (!Number.isFinite(rawDeltaY) || rawDeltaY <= PULL_DEADZONE_PX) return 0;
  const effective = rawDeltaY - PULL_DEADZONE_PX;
  const damped =
    PULL_MAX_OFFSET_PX * (1 - Math.exp((-effective * 0.65) / PULL_MAX_OFFSET_PX));
  return Math.min(PULL_MAX_OFFSET_PX, Math.round(damped * 10) / 10);
}

export function shouldTriggerPullRefresh(dampedOffsetPx: number): boolean {
  return Number.isFinite(dampedOffsetPx) && dampedOffsetPx >= PULL_ACTIVATE_THRESHOLD_PX;
}

export function isConflictingPullTarget(flags: PullTargetFlags): boolean {
  const tag = flags.tagName.toUpperCase();
  if (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    tag === 'BUTTON' ||
    tag === 'A' ||
    tag === 'LABEL'
  ) {
    return true;
  }
  return flags.insideMap || flags.insideListbox || flags.insideInteractive;
}

export const SCROLL_TOP_TOLERANCE_PX = 2;

export function isScrollAtTop(scrollTop: number): boolean {
  return Number.isFinite(scrollTop) && scrollTop <= SCROLL_TOP_TOLERANCE_PX;
}

export type PullPhase = 'idle' | 'tracking' | 'pulling' | 'armed' | 'refreshing' | 'cancelled';

export interface PullGestureState {
  phase: PullPhase;
  anchorX: number;
  anchorY: number;
  offset: number;
}

export function createPullGestureState(): PullGestureState {
  return { phase: 'idle', anchorX: 0, anchorY: 0, offset: 0 };
}

export type PullGestureEvent =
  | {
      type: 'start';
      x: number;
      y: number;
      scrollTop: number;
      pointerCount: number;
      conflicting: boolean;
      zoomed: boolean;
    }
  | { type: 'move'; x: number; y: number; scrollTop: number; pointerCount: number }
  | { type: 'end'; scrollTop: number }
  | { type: 'cancel' }
  | { type: 'reset' };

export function reducePullGesture(state: PullGestureState, event: PullGestureEvent): PullGestureState {
  if (state.phase === 'refreshing' && event.type !== 'reset') return state;
  if (event.type === 'reset' || event.type === 'cancel') return createPullGestureState();

  if (event.type === 'start') {
    if (event.pointerCount !== 1 || event.conflicting || event.zoomed) return createPullGestureState();
    return {
      phase: 'tracking',
      anchorX: event.x,
      anchorY: event.y,
      offset: 0,
    };
  }

  if (state.phase === 'idle' || state.phase === 'cancelled') return state;

  if (event.type === 'end') {
    if (
      (state.phase === 'armed' || shouldTriggerPullRefresh(state.offset)) &&
      isScrollAtTop(event.scrollTop)
    ) {
      return { ...state, phase: 'refreshing' };
    }
    return createPullGestureState();
  }

  if (event.pointerCount !== 1) return createPullGestureState();

  if (!isScrollAtTop(event.scrollTop)) {
    return {
      phase: 'tracking',
      anchorX: event.x,
      anchorY: event.y,
      offset: 0,
    };
  }

  const dx = event.x - state.anchorX;
  const dy = event.y - state.anchorY;
  if (state.phase === 'tracking') {
    if (dy < -8) return createPullGestureState();
    if (Math.abs(dx) > 18 && Math.abs(dx) > Math.abs(dy) * 1.15) return createPullGestureState();
  }

  const offset = computeDampedPullOffset(dy);
  if (offset <= 0) {
    return { ...state, phase: 'tracking', offset: 0 };
  }
  return {
    ...state,
    phase: shouldTriggerPullRefresh(offset) ? 'armed' : 'pulling',
    offset,
  };
}

export function inspectDomPullTarget(target: EventTarget | null): PullTargetFlags {
  if (!(target instanceof Element)) {
    return {
      tagName: '',
      insideMap: false,
      insideListbox: false,
      insideInteractive: false,
    };
  }
  return {
    tagName: target.tagName,
    insideMap: Boolean(target.closest('.map-shell, .leaflet-container')),
    insideListbox: Boolean(target.closest('.suggestions-list, [role="listbox"]')),
    insideInteractive: Boolean(
      target.closest(
        'input, textarea, select, button, a, [role="combobox"], [contenteditable="true"]',
      ),
    ),
  };
}
