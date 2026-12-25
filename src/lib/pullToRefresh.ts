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
