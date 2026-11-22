// Copyright (c) 2026 FlyByWire Simulations
//
// SPDX-License-Identifier: GPL-3.0

import { describe, expect, it } from 'vitest';
import { LegType, PathVector, PathVectorType } from '@flybywiresim/fbw-sdk';
import { FlightPlanUtils } from './FlightPlanUtils';
import { ReadonlyFlightPlan } from './plans/ReadonlyFlightPlan';
import { ReadonlyFlightPlanElement, ReadonlyFlightPlanLeg } from './legs/ReadonlyFlightPlanLeg';

const vector = (lat: number): PathVector => ({
  type: PathVectorType.Line,
  startPoint: { lat, long: 0 },
  endPoint: { lat: lat + 1, long: 0 },
});

const leg = (path?: PathVector[], type = LegType.TF): ReadonlyFlightPlanLeg =>
  ({ isDiscontinuity: false, type, calculated: path ? { path } : undefined }) as ReadonlyFlightPlanLeg;

const plan = (
  elements: ReadonlyFlightPlanElement[],
  activeLegIndex = 0,
  firstMissedApproachLegIndex = elements.length,
) =>
  ({
    activeLegIndex,
    firstMissedApproachLegIndex,
    legCount: elements.length,
    elementAt: (index: number) => elements[index],
  }) as ReadonlyFlightPlan;

describe('FlightPlanUtils.getAllPathVectorsInFlightPlan', () => {
  it('reuses the output array and truncates stale entries on shorter and empty paths', () => {
    const first = vector(1);
    const second = vector(2);
    const out: PathVector[] = [];

    expect(FlightPlanUtils.getAllPathVectorsInFlightPlan(plan([leg([first, second])]), out)).toBe(out);
    expect(out).toEqual([first, second]);
    expect(out[0]).toBe(first);
    expect(out[1]).toBe(second);

    FlightPlanUtils.getAllPathVectorsInFlightPlan(plan([leg([second])]), out);
    expect(out).toEqual([second]);

    FlightPlanUtils.getAllPathVectorsInFlightPlan(plan([]), out);
    expect(out).toEqual([]);
  });

  it('preserves leg order while skipping past legs, discontinuities, missing paths and distant course reversals', () => {
    const first = vector(1);
    const second = vector(2);
    const out: PathVector[] = [];
    const flightPlan = plan(
      [
        leg([vector(0)]),
        leg([first]),
        leg([second], LegType.HM),
        { isDiscontinuity: true },
        leg(),
        leg([vector(3)], LegType.PI),
      ],
      1,
    );

    FlightPlanUtils.getAllPathVectorsInFlightPlan(flightPlan, out);
    expect(out).toEqual([first, second]);
  });

  it('replaces main vectors with missed-approach vectors and excludes sequenced missed legs', () => {
    const main = vector(1);
    const missed = vector(2);
    const last = vector(3);
    const out: PathVector[] = [];
    const elements = [leg([main]), leg([missed]), leg([last])];

    FlightPlanUtils.getAllPathVectorsInFlightPlan(plan(elements, 0, 1), out);
    expect(out).toEqual([main]);

    FlightPlanUtils.getAllPathVectorsInFlightPlan(plan(elements, 0, 1), out, 0, true);
    expect(out).toEqual([missed, last]);

    FlightPlanUtils.getAllPathVectorsInFlightPlan(plan(elements, 2, 1), out, 0, true);
    expect(out).toEqual([last]);
  });
});
