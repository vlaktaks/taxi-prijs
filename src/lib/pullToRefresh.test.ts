import { describe, expect, it } from 'vitest';
import {
  PULL_ACTIVATE_THRESHOLD_PX,
  PULL_MAX_OFFSET_PX,
  computeDampedPullOffset,
  createPullGestureState,
  isConflictingPullTarget,
  isEligibleForCustomPullToRefresh,
  isScrollAtTop,
  reducePullGesture,
  shouldTriggerPullRefresh,
} from './pullToRefresh';

async function loadIndexCss(): Promise<string> {
  const fsMod = 'node:' + 'fs';
  const fs = (await import(/* @vite-ignore */ fsMod)) as {
    readFileSync: (p: URL, enc: string) => string;
  };
  return fs.readFileSync(new URL('../index.css', import.meta.url), 'utf8');
}

describe('iOS WebKit focus-zoom & horizontal overflow CSS invariants', () => {
  it('guarantees >= 16px font-size on all editable form controls to prevent iOS WebKit auto-zoom', async () => {
    const css = await loadIndexCss();
    const addrBlock = css.match(/\.address-input\s*\{[^}]*\}/)?.[0] ?? '';
    const textBlock = css.match(/\.text-input\s*\{[^}]*\}/)?.[0] ?? '';
    const paxBlock = css.match(/\.passenger-count-input\s*\{[^}]*\}/)?.[0] ?? '';
    const selectBlock = css.match(/\.select-input\s*\{[^}]*\}/)?.[0] ?? '';

    expect(addrBlock).toMatch(/font-size:\s*(?:16px|1rem)/);
    expect(textBlock).toMatch(/font-size:\s*(?:16px|1rem)/);
    expect(paxBlock).toMatch(/font-size:\s*(?:16px|1rem)/);
    expect(selectBlock).toMatch(/font-size:\s*(?:16px|1rem)/);
  });

  it('uses overflow-x: clip (with hidden fallback) on html and body and never uses 100vw', async () => {
    const css = await loadIndexCss();
    expect(css).toContain('overflow-x: clip');
    expect(css).not.toMatch(/\b100vw\b/);
  });

  it('constrains native iOS date/time inputs and long suggestion strings within container bounds', async () => {
    const css = await loadIndexCss();
    expect(css).toContain('overflow-wrap: anywhere');
    expect(css).toMatch(/input\[type=['"]date['"]\]/);
  });
});

describe('pull-to-refresh state & gesture guards', () => {
  it('activates only in touch/standalone web contexts and never inside Tauri desktop', () => {
    expect(
      isEligibleForCustomPullToRefresh({
        isTauriDesktop: true,
        hasTouch: true,
        isStandalonePwa: true,
        isIosWebKit: true,
      }),
    ).toBe(false);

    expect(
      isEligibleForCustomPullToRefresh({
        isTauriDesktop: false,
        hasTouch: false,
        isStandalonePwa: false,
        isIosWebKit: false,
      }),
    ).toBe(false);

    expect(
      isEligibleForCustomPullToRefresh({
        isTauriDesktop: false,
        hasTouch: true,
        isStandalonePwa: true,
        isIosWebKit: false,
      }),
    ).toBe(true);

    expect(
      isEligibleForCustomPullToRefresh({
        isTauriDesktop: false,
        hasTouch: true,
        isStandalonePwa: false,
        isIosWebKit: true,
      }),
    ).toBe(true);

    expect(
      isEligibleForCustomPullToRefresh({
        isTauriDesktop: false,
        hasTouch: true,
        isStandalonePwa: false,
        isIosWebKit: false,
      }),
    ).toBe(false);
  });

  it('applies natural rubber-band resistance capped at PULL_MAX_OFFSET_PX and activates at threshold', () => {
    expect(computeDampedPullOffset(-20)).toBe(0);
    expect(computeDampedPullOffset(0)).toBe(0);

    const small = computeDampedPullOffset(40);
    expect(small).toBeGreaterThan(10);
    expect(small).toBeLessThan(PULL_ACTIVATE_THRESHOLD_PX);
    expect(shouldTriggerPullRefresh(small)).toBe(false);

    const strong = computeDampedPullOffset(210);
    expect(strong).toBeGreaterThanOrEqual(PULL_ACTIVATE_THRESHOLD_PX);
    expect(strong).toBeLessThanOrEqual(PULL_MAX_OFFSET_PX);
    expect(shouldTriggerPullRefresh(strong)).toBe(true);
  });

  it('rejects pull gestures originating on maps, inputs, buttons, or scrollable dropdowns', () => {
    expect(
      isConflictingPullTarget({
        tagName: 'INPUT',
        insideMap: false,
        insideListbox: false,
        insideInteractive: true,
      }),
    ).toBe(true);
    expect(
      isConflictingPullTarget({
        tagName: 'DIV',
        insideMap: true,
        insideListbox: false,
        insideInteractive: false,
      }),
    ).toBe(true);
    expect(
      isConflictingPullTarget({
        tagName: 'LI',
        insideMap: false,
        insideListbox: true,
        insideInteractive: false,
      }),
    ).toBe(true);
    expect(
      isConflictingPullTarget({
        tagName: 'DIV',
        insideMap: false,
        insideListbox: false,
        insideInteractive: false,
      }),
    ).toBe(false);
  });
});

describe('pull-to-refresh gesture state machine', () => {
  const start = {
    type: 'start' as const,
    x: 100,
    y: 40,
    scrollTop: 0,
    pointerCount: 1,
    conflicting: false,
    zoomed: false,
  };

  function pull(times: number, from = createPullGestureState(), y0 = 40, scrollTop = 0) {
    let state = reducePullGesture(from, { ...start, y: y0, scrollTop });
    for (let i = 0; i < times; i += 1) {
      state = reducePullGesture(state, {
        type: 'move',
        x: 100,
        y: y0 + 220,
        scrollTop,
        pointerCount: 1,
      });
    }
    return state;
  }

  it('arms a downward pull from the top, including fractional and negative scroll', () => {
    expect(isScrollAtTop(0)).toBe(true);
    expect(isScrollAtTop(0.4)).toBe(true);
    expect(isScrollAtTop(-12)).toBe(true);
    expect(isScrollAtTop(8)).toBe(false);
    for (const scrollTop of [0, 0.4, -12]) {
      const armed = pull(4, createPullGestureState(), 40, scrollTop);
      expect(armed.phase).toBe('armed');
      const done = reducePullGesture(armed, { type: 'end', scrollTop });
      expect(done.phase).toBe('refreshing');
    }
  });

  it('does not refresh a short pull, a diagonal swipe, or a cancelled gesture', () => {
    const short = reducePullGesture(reducePullGesture(createPullGestureState(), start), {
      type: 'move',
      x: 100,
      y: 55,
      scrollTop: 0,
      pointerCount: 1,
    });
    expect(reducePullGesture(short, { type: 'end', scrollTop: 0 }).phase).not.toBe('refreshing');

    const diagonal = reducePullGesture(reducePullGesture(createPullGestureState(), start), {
      type: 'move',
      x: 180,
      y: 50,
      scrollTop: 0,
      pointerCount: 1,
    });
    expect(diagonal.phase).toBe('idle');
    expect(reducePullGesture(pull(2), { type: 'cancel' }).phase).toBe('idle');
  });

  it('can start below the top and arm only after the page reaches the top', () => {
    let state = reducePullGesture(createPullGestureState(), { ...start, scrollTop: 240, y: 400 });
    state = reducePullGesture(state, {
      type: 'move',
      x: 100,
      y: 200,
      scrollTop: 40,
      pointerCount: 1,
    });
    expect(state.phase).toBe('tracking');
    state = reducePullGesture(state, {
      type: 'move',
      x: 100,
      y: 200,
      scrollTop: 0,
      pointerCount: 1,
    });
    state = reducePullGesture(state, {
      type: 'move',
      x: 100,
      y: 480,
      scrollTop: 0,
      pointerCount: 1,
    });
    expect(state.phase).toBe('armed');
  });

  it('ignores a second pull while refreshing and allows another after reset', () => {
    const refreshing = reducePullGesture(pull(4), { type: 'end', scrollTop: 0 });
    const ignored = reducePullGesture(refreshing, start);
    expect(ignored.phase).toBe('refreshing');
    const reset = reducePullGesture(refreshing, { type: 'reset' });
    expect(reducePullGesture(pull(4, reset), { type: 'end', scrollTop: 0 }).phase).toBe('refreshing');
  });
});
