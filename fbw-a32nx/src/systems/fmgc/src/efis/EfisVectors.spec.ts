// Copyright (c) 2026 FlyByWire Simulations
//
// SPDX-License-Identifier: GPL-3.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataItemStatus, EventBus, SharedDataBusClient, SharedGlobal, Subject } from '@microsoft/msfs-sdk';
import { EFIS_VECTORS_DATA_BUS_NAME, EfisVectorsData, EfisVectorsGroup } from '@flybywiresim/fbw-sdk';
import { FlightPlanIndex } from '@fmgc/flightplanning/FlightPlanManager';
import { FlightPlanService } from '@fmgc/flightplanning/FlightPlanService';
import { FlightPlanUtils } from '@fmgc/flightplanning/FlightPlanUtils';
import { ReadonlyFlightPlan } from '@fmgc/flightplanning/plans/ReadonlyFlightPlan';
import { GuidanceController } from '@fmgc/guidance/GuidanceController';
import { LinePathVector, PathVector, PathVectorType } from '@fmgc/guidance/lnav/PathVector';
import { EfisInterface } from './EfisInterface';
import { EfisVectors } from './EfisVectors';

describe('EFIS vector data bus', () => {
  let producer: EfisVectors;
  let client: SharedDataBusClient;
  let plans: Map<FlightPlanIndex, ReadonlyFlightPlan>;
  let active: LinePathVector;
  let eosid: PathVector[];
  let alternate: PathVector[];

  const createPlan = (index: FlightPlanIndex) => ({ index, version: 1, activeLegIndex: 0 }) as ReadonlyFlightPlan;
  const createLine = (latitude: number): LinePathVector => ({
    type: PathVectorType.Line,
    startPoint: { lat: latitude, long: 0 },
    endPoint: { lat: latitude + 1, long: 0 },
  });

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal('SimVar', { ...SimVar, GetSimVarValueFastReg: vi.fn(() => 0) });
    const sharedGlobal = { instance: {}, isViewOwner: true, isDetached: Subject.create(false) };
    vi.spyOn(SharedGlobal, 'get').mockResolvedValue(sharedGlobal);
    vi.spyOn(SharedGlobal, 'await').mockResolvedValue(sharedGlobal);

    active = createLine(1);
    eosid = [createLine(2)];
    alternate = [createLine(3)];
    plans = new Map([[FlightPlanIndex.Active, createPlan(FlightPlanIndex.Active)]]);
    const flightPlanService = {
      has: (index: FlightPlanIndex) => plans.has(index),
      get: (index: FlightPlanIndex) => plans.get(index),
    } as unknown as FlightPlanService;
    const guidanceController = {
      hasGeometryForFlightPlan: () => true,
      getGeometryForFlightPlan: () => ({ getAllPathVectors: () => alternate }),
      efisStateForSide: { L: {}, R: {} },
    } as unknown as GuidanceController;
    const createInterface = () =>
      ({
        version: 0,
        numSecondaryFlightPlans: 1,
        shouldTransmitAnySecondary: () => false,
        shouldTransmitMissed: () => false,
        shouldTransmitEosid: () => true,
        shouldTransmitAlternate: () => true,
        shouldTransmitAlternateMissed: () => false,
      }) as unknown as EfisInterface;
    vi.spyOn(FlightPlanUtils, 'getAllPathVectorsInFlightPlan').mockImplementation((_plan, out) => {
      out[0] = active;
      out.length = 1;
      return out;
    });
    vi.spyOn(FlightPlanUtils, 'getEngineOutVectorsInFlightPlan').mockImplementation((_plan, out) => {
      out.length = 0;
      out.push(...eosid);
      return out;
    });

    // Exercise a client that subscribes before the producer's shared global is ready.
    client = new SharedDataBusClient(EFIS_VECTORS_DATA_BUS_NAME);
    client.of<EfisVectorsData>().getSubscribable('L', EfisVectorsGroup.ACTIVE);
    producer = new EfisVectors(new EventBus(), flightPlanService, guidanceController, {
      L: createInterface(),
      R: createInterface(),
    });
    await vi.advanceTimersByTimeAsync(1);
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('provides the current vectors to both sides and late subscribers', () => {
    producer.update(0);
    client.update();

    for (const side of ['L', 'R'] as const) {
      const listener = vi.fn();
      const subscription = client
        .of<EfisVectorsData>()
        .getSubscribable(side, EfisVectorsGroup.ACTIVE)
        .sub(listener, true);
      expect(listener).toHaveBeenCalledWith({ status: DataItemStatus.Normal, value: [active] });
      subscription.destroy();
    }
  });

  it('clears removed plans while preserving the distinction between absent and empty active paths', () => {
    producer.update(0);
    const vectors = client.of<EfisVectorsData>().getSubscribable('L', EfisVectorsGroup.ACTIVE);
    expect(vectors.get().status).toBe(DataItemStatus.Normal);

    vi.mocked(FlightPlanUtils.getAllPathVectorsInFlightPlan).mockImplementation((_plan, out) => {
      out.length = 0;
      return out;
    });
    producer.forceUpdate();
    producer.update(0);
    expect(vectors.get()).toEqual({ status: DataItemStatus.Normal, value: [] });

    plans.clear();
    producer.update(0);
    expect(vectors.get()).toEqual({ status: DataItemStatus.EmptyValue, value: undefined });
    expect(client.of<EfisVectorsData>().getSubscribable('R', EfisVectorsGroup.ACTIVE_EOSID).get().status).toBe(
      DataItemStatus.EmptyValue,
    );
  });

  it.each(['L', 'R'] as const)('notifies side %s when the EOSID array is republished without copying', (side) => {
    producer.update(0);
    const vectors = client.of<EfisVectorsData>().getSubscribable('L', EfisVectorsGroup.ACTIVE);
    const engineOut = client.of<EfisVectorsData>().getSubscribable(side, EfisVectorsGroup.ACTIVE_EOSID);
    const previousActive = vectors.get().value!;
    const previousEngineOut = engineOut.get().value!;
    expect(previousActive[0]).toBe(active);
    client.update();
    const listener = vi.fn();
    const subscription = engineOut.sub(listener);

    active.startPoint.lat = 10;
    eosid = [createLine(20)];
    producer.forceUpdate();
    producer.update(0);
    client.update();

    expect(previousActive[0].startPoint.lat).toBe(10);
    expect(engineOut.get().value).toBe(previousEngineOut);
    expect(previousEngineOut[0]).toBe(eosid[0]);
    expect(vectors.get().value![0].startPoint.lat).toBe(10);
    expect(listener).toHaveBeenCalledOnce();
    expect(engineOut.get().value).toEqual(eosid);

    producer.forceUpdate();
    producer.update(0);
    client.update();
    expect(listener).toHaveBeenCalledTimes(2);
    subscription.destroy();
  });

  it('includes alternate vectors in the published temporary plan', () => {
    plans.set(FlightPlanIndex.Temporary, createPlan(FlightPlanIndex.Temporary));
    producer.update(0);

    expect(client.of<EfisVectorsData>().getSubscribable('L', EfisVectorsGroup.TEMPORARY).get().value).toEqual([
      active,
      ...alternate,
    ]);
    expect(client.of<EfisVectorsData>().getSubscribable('L', EfisVectorsGroup.ACTIVE).get().value).toEqual([active]);
  });
});
