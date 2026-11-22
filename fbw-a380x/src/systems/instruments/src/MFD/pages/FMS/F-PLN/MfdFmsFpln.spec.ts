// Copyright (c) 2026 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import { Subject } from '@microsoft/msfs-sdk';
import { describe, expect, it, vi } from 'vitest';
import { MfdFmsFpln } from './MfdFmsFpln';

describe('MFD flight-plan scroll bounds', () => {
  it.each([
    { activeLegIndex: 20, lineCount: 0, scrollIndex: 0, expectedIndex: 19 },
    { activeLegIndex: 20, lineCount: 3, scrollIndex: 3, expectedIndex: 19 },
    { activeLegIndex: 5, lineCount: 20, scrollIndex: 50, expectedIndex: 20 },
    { activeLegIndex: 8, lineCount: 25, scrollIndex: 2, expectedIndex: 7 },
  ])('reaches the display update with $activeLegIndex / $lineCount / $scrollIndex', (testCase) => {
    // Exercise the page's refresh and synchronous scroll subscription without mounting the UI.
    const page = Object.create(MfdFmsFpln.prototype) as MfdFmsFpln;
    const scrollIndex = Subject.create(testCase.scrollIndex);
    const update = vi.fn();
    Object.assign(page, {
      loadedFlightPlan: { activeLegIndex: testCase.activeLegIndex, version: 1 },
      loadedFlightPlanIndex: Subject.create(0),
      displayFplnFromLineIndex: scrollIndex,
      lineData: new Array(testCase.lineCount),
      props: { fmcService: {} },
      destNotLoaded: Subject.create(false),
      destButtonLabel: Subject.create(''),
      destEfob: { set: vi.fn() },
      destTime: Subject.create(null),
      destEfobAmber: Subject.create(false),
      update,
      checkScrollButtons: vi.fn(),
    });

    let notifications = 0;
    const subscription = scrollIndex.sub(() => {
      // Bound the broken case without overflowing the test runner's stack.
      if (++notifications > 10) {
        return;
      }
      page['onNewData']();
    });

    try {
      page['onNewData']();
      expect(notifications).toBeLessThanOrEqual(1);
      expect(scrollIndex.get()).toBe(testCase.expectedIndex);
      expect(update).toHaveBeenCalledExactlyOnceWith(testCase.expectedIndex, false);
    } finally {
      subscription.destroy();
    }
  });
});
