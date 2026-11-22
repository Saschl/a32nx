// Copyright (c) 2026 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import { ClockEvents, EventBus, FSComponent, Subject } from '@microsoft/msfs-sdk';
import { afterAll, expect, it, vi } from 'vitest';
import { NDControlEvents } from '../../NDControlEvents';
import { CanvasMap } from './CanvasMap';

vi.hoisted(() => {
  vi.stubGlobal('Path2D', class {});
});

afterAll(() => {
  vi.unstubAllGlobals();
});

it('paints the first visible frame after a map recomputation and skips hidden frames', () => {
  const bus = new EventBus();
  const publisher = bus.getPublisher<NDControlEvents & ClockEvents>();
  const x = Subject.create(384);
  const map = new CanvasMap({ bus, x, y: Subject.create(384) });
  const host = document.createElement('div');
  const node = map.render()!;
  FSComponent.render(node, host);
  const canvas = host.querySelector('canvas')!;
  const context = { clearRect: vi.fn(), clip: vi.fn(), resetTransform: vi.fn(), setLineDash: vi.fn() };
  Object.defineProperty(canvas, 'getContext', { value: () => context });
  map.onAfterRender(node);
  try {
    publisher.pub('simTime', 10);
    publisher.pub('set_show_map', true);
    publisher.pub('simTime', 20);
    expect(context.clearRect).toHaveBeenCalledTimes(1);
    expect(canvas.style.visibility).toBe('visible');

    publisher.pub('set_map_recomputing', true);
    x.set(400);
    publisher.pub('simTime', 30);
    expect(context.clearRect).toHaveBeenCalledTimes(1);
    expect(canvas.style.visibility).toBe('hidden');
    publisher.pub('set_map_recomputing', false);
    expect(canvas.style.visibility).toBe('hidden');
    publisher.pub('simTime', 40);
    expect(context.clearRect).toHaveBeenCalledTimes(2);
    expect(canvas.style.visibility).toBe('visible');
  } finally {
    map.destroy();
  }
});
