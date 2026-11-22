// Copyright (c) 2026 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ConsumerSubject,
  DataItemStatus,
  EventBus,
  SharedDataBusHost,
  SharedGlobal,
  Subject,
  Subscription,
} from '@microsoft/msfs-sdk';
import { EfisVectorsGroup } from '../../../instruments/src/NavigationDisplay';
import {
  EFIS_VECTORS_DATA_BUS_NAME,
  EFIS_VECTORS_GROUPS,
  EfisVectorsData,
  EfisVectorsEvents,
} from '../EfisVectorsData';
import { LinePathVector, PathVector, PathVectorType } from '../PathVector';
import { EfisVectorsPublisher } from './EfisVectorsPublisher';

describe('EFIS vector publisher', () => {
  const createGlobal = () => ({ instance: {}, isViewOwner: true, isDetached: Subject.create(false) });
  let sharedGlobal: ReturnType<typeof createGlobal>;
  let bus: EventBus;
  let host: SharedDataBusHost;
  let publisher: EfisVectorsPublisher;
  let vector: LinePathVector;
  let vectors: PathVector[];

  let receivedValues: Map<keyof EfisVectorsEvents, readonly PathVector[] | undefined>;
  let subscriptions: Subscription[];

  const publishActive = () =>
    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, vectors, DataItemStatus.Normal);

  beforeEach(() => {
    vi.useFakeTimers();
    sharedGlobal = createGlobal();
    vi.spyOn(SharedGlobal, 'get').mockImplementation(async () => sharedGlobal);
    vi.spyOn(SharedGlobal, 'await').mockImplementation(async () => sharedGlobal);
    bus = new EventBus();
    receivedValues = new Map();
    subscriptions = (Object.keys(EFIS_VECTORS_GROUPS) as (keyof EfisVectorsEvents)[]).map((topic) =>
      bus
        .getSubscriber<EfisVectorsEvents>()
        .on(topic)
        .handle((value) => receivedValues.set(topic, value)),
    );
    // Subscribe before the shared host is ready, as can happen during instrument startup.
    publisher = new EfisVectorsPublisher(bus, 'L');
    host = new SharedDataBusHost(EFIS_VECTORS_DATA_BUS_NAME);
    host.of<EfisVectorsData>().defineEquality('L', () => false);
    vector = {
      type: PathVectorType.Line,
      startPoint: { lat: 1, long: 0 },
      endPoint: { lat: 2, long: 0 },
    };
    vectors = [vector];
  });

  afterEach(() => {
    publisher.destroy();
    subscriptions.forEach((subscription) => subscription.destroy());
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('delivers shared references locally without replaying them to late subscribers', async () => {
    const publish = vi.spyOn(bus, 'pub');
    publishActive();
    publisher.startPublish();
    publisher.onUpdate();
    expect(receivedValues.get('vectorsActive')).toBeUndefined();

    await vi.advanceTimersByTimeAsync(1);
    publisher.onUpdate();
    expect(publish).toHaveBeenCalledWith('vectorsActive', vectors, false, false);
    expect(receivedValues.get('vectorsActive')).toBe(vectors);
    const received = vi.fn();
    const subscription = bus.getSubscriber<EfisVectorsEvents>().on('vectorsActive').handle(received);
    publisher.onUpdate();
    expect(received).not.toHaveBeenCalled();
    publishActive();
    publisher.onUpdate();
    expect(received).toHaveBeenCalledOnce();
    expect(received.mock.calls[0][0]).toBe(vectors);
    expect(received.mock.calls[0][0][0]).toBe(vector);
    subscription.destroy();
  });

  it('notifies on reused arrays without republishing during idle frames', async () => {
    publishActive();
    await vi.advanceTimersByTimeAsync(1);
    publisher.startPublish();
    publisher.onUpdate();

    const subject = ConsumerSubject.create(
      bus.getSubscriber<EfisVectorsEvents>().on('vectorsActive'),
      undefined,
      () => false,
    );
    const received = vi.fn();
    subject.sub(received);
    const publish = vi.spyOn(bus, 'pub');
    for (let frame = 0; frame < 100; frame++) {
      publisher.onUpdate();
    }
    expect(publish).not.toHaveBeenCalled();

    vector.startPoint.lat = 3;
    publishActive();
    publisher.onUpdate();
    expect(received).toHaveBeenCalledOnce();
    expect(subject.get()).toBe(vectors);
    expect(subject.get()?.[0].startPoint.lat).toBe(3);
    expect(publish).toHaveBeenCalledOnce();
    subject.destroy();
  });

  it('routes every vector group for the selected side', async () => {
    publisher.destroy();
    publisher = new EfisVectorsPublisher(bus, 'R');
    const rightVectors = [vector];
    for (const group of Object.values(EFIS_VECTORS_GROUPS)) {
      host.of<EfisVectorsData>().publish('L', group, vectors, DataItemStatus.Normal);
      host.of<EfisVectorsData>().publish('R', group, rightVectors, DataItemStatus.Normal);
    }
    await vi.advanceTimersByTimeAsync(1);
    publisher.startPublish();
    publisher.onUpdate();
    for (const topic of Object.keys(EFIS_VECTORS_GROUPS) as (keyof EfisVectorsEvents)[]) {
      expect(receivedValues.get(topic)).toBe(rightVectors);
    }
  });

  it('preserves the distinction between empty and unavailable paths', async () => {
    vectors = [];
    publishActive();
    await vi.advanceTimersByTimeAsync(1);
    publisher.startPublish();
    publisher.onUpdate();
    expect(receivedValues.get('vectorsActive')).toBe(vectors);

    host.of<EfisVectorsData>().publish('L', EfisVectorsGroup.ACTIVE, undefined, DataItemStatus.EmptyValue);
    publisher.onUpdate();
    expect(receivedValues.get('vectorsActive')).toBeUndefined();
  });

  it('clears detached data and republishes after reconnection', async () => {
    publishActive();
    await vi.advanceTimersByTimeAsync(1);
    publisher.startPublish();
    publisher.onUpdate();
    expect(receivedValues.get('vectorsActive')).toBe(vectors);

    const detached = sharedGlobal;
    sharedGlobal = createGlobal();
    detached.isDetached.set(true);
    publisher.onUpdate();
    expect(receivedValues.get('vectorsActive')).toBeUndefined();

    host = new SharedDataBusHost(EFIS_VECTORS_DATA_BUS_NAME);
    vectors = [vector];
    publishActive();
    await vi.advanceTimersByTimeAsync(1);
    // A replacement host can have the same value ID as its predecessor.
    publisher.onUpdate();
    expect(receivedValues.get('vectorsActive')).toBe(vectors);
  });

  it('respects stop, restart, destruction and the selected topic set', async () => {
    publisher.destroy();
    publisher = new EfisVectorsPublisher(bus, 'L', ['vectorsActive']);
    publishActive();
    await vi.advanceTimersByTimeAsync(1);
    const publish = vi.spyOn(bus, 'pub');
    publisher.onUpdate();
    expect(publish).not.toHaveBeenCalled();
    publisher.startPublish();
    publisher.onUpdate();
    expect(publish).toHaveBeenCalledExactlyOnceWith('vectorsActive', vectors, false, false);

    publish.mockClear();
    publisher.stopPublish();
    vectors = [vector];
    publishActive();
    publisher.onUpdate();
    expect(publish).not.toHaveBeenCalled();
    publisher.startPublish();
    publisher.onUpdate();
    expect(publish).toHaveBeenCalledExactlyOnceWith('vectorsActive', vectors, false, false);

    publish.mockClear();
    publisher.destroy();
    publishActive();
    publisher.startPublish();
    publisher.onUpdate();
    expect(publish).not.toHaveBeenCalled();
  });
});
