// Copyright (c) 2026 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DataItemStatus, SharedDataBusHost, SharedGlobal, Subject } from '@microsoft/msfs-sdk';
import {
  Arinc429SignStatusMatrix,
  Arinc429Word,
  ArincEventBus,
  ClientState,
  EFIS_VECTORS_DATA_BUS_NAME,
  EfisVectorsData,
  EfisVectorsGroup,
  EfisVectorsPublisher,
  FailuresConsumer,
  LinePathVector,
  PathVector,
  PathVectorType,
  TawsData,
} from '@flybywiresim/fbw-sdk';
import { EfisTawsBridge } from './EfisTawsBridge';

describe('terrain path publications', () => {
  let bridge: EfisTawsBridge;
  let bus: ArincEventBus;
  let host: SharedDataBusHost;
  let publisher: EfisVectorsPublisher;
  let vector: LinePathVector;
  let vectors: PathVector[];
  const instrument = { deltaTime: 200 };

  const update = async () => {
    publisher.onUpdate();
    await bridge.onUpdate();
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal('SimVar', { ...SimVar, GetSimVarValueFastReg: vi.fn(() => 0) });
    const sharedGlobal = { instance: {}, isViewOwner: true, isDetached: Subject.create(false) };
    vi.spyOn(SharedGlobal, 'get').mockResolvedValue(sharedGlobal);
    vi.spyOn(SharedGlobal, 'await').mockResolvedValue(sharedGlobal);
    vi.spyOn(ClientState, 'getInstance').mockReturnValue({ isConnected: () => true } as ClientState);
    vi.spyOn(TawsData, 'postAircraftStatusData').mockResolvedValue(true);
    vi.spyOn(TawsData, 'postVerticalDisplayPath').mockResolvedValue(true);

    host = new SharedDataBusHost(EFIS_VECTORS_DATA_BUS_NAME);
    host.of<EfisVectorsData>().defineEquality('L', () => false);
    vector = {
      type: PathVectorType.Line,
      startPoint: { lat: 1, long: 0 },
      endPoint: { lat: 2, long: 0 },
    };
    vectors = [vector];
    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, vectors, DataItemStatus.Normal);
    bus = new ArincEventBus();
    publisher = new EfisVectorsPublisher(bus, 'L', ['vectorsActive']);
    publisher.startPublish();
    instrument.deltaTime = 200;
    bridge = new EfisTawsBridge(
      bus,
      instrument as BaseInstrument,
      {
        isActive: () => false,
        register: () => {},
      } as unknown as FailuresConsumer,
    );
    bridge.init();
    bus.pub('ir_maint_word_1', Arinc429Word.getRawWord(0, Arinc429SignStatusMatrix.NormalOperation));
    await vi.advanceTimersByTimeAsync(1);
  });

  afterEach(() => {
    bridge?.destroy();
    publisher?.destroy();
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('recomputes the terrain path when the same vector array is republished', async () => {
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledOnce();
    const original = vi.mocked(TawsData.postVerticalDisplayPath).mock.calls[0][0];

    vector.startPoint.lat = 1.5;
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledOnce();

    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, vectors, DataItemStatus.Normal);
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledTimes(2);
    expect(TawsData.postVerticalDisplayPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ waypoints: [expect.objectContaining({ latitude: 1.5 }), expect.anything()] }),
    );
    expect(original.waypoints[0].latitude).toBe(1);

    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledTimes(2);

    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, vectors, DataItemStatus.Normal);
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledTimes(3);
  });

  it('reads replacement arrays and clears unavailable paths', async () => {
    await update();
    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, [], DataItemStatus.Normal);
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenLastCalledWith(expect.objectContaining({ waypoints: [] }));

    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, vectors, DataItemStatus.Normal);
    await update();
    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, undefined, DataItemStatus.EmptyValue);
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledTimes(4);
    expect(TawsData.postVerticalDisplayPath).toHaveBeenLastCalledWith(expect.objectContaining({ waypoints: [] }));
  });

  it('reacts to track-change distance updates even if the vector reference stays the same', async () => {
    await update();
    bus.pub('a32nx_fms_vd_track_change_distance', 25);
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenLastCalledWith(
      expect.objectContaining({ trackChangesSignificantlyAtDistance: 25 }),
    );
  });

  it('retries failed requests on the next update', async () => {
    vi.mocked(TawsData.postVerticalDisplayPath).mockResolvedValueOnce(false);
    await update();
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledTimes(2);
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledTimes(2);
  });

  it('uses the existing 200 ms update throttle', async () => {
    await update();
    vector.startPoint.lat = 1.5;
    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, vectors, DataItemStatus.Normal);
    instrument.deltaTime = 0;
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledOnce();

    instrument.deltaTime = 200;
    await update();
    expect(TawsData.postVerticalDisplayPath).toHaveBeenCalledTimes(2);
  });
});
