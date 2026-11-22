// Copyright (c) 2026 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import { FSComponent, Subject } from '@microsoft/msfs-sdk';
import { expect, it } from 'vitest';
import { VerticalTape } from './VerticalTape';

it('scrolls the tape between graduations and relabels the ticks on crossing a graduation', () => {
  const speed = Subject.create(130);
  const host = document.createElement('div');
  const component = new VerticalTape({
    type: 'speed',
    tapeValue: speed,
    displayRange: 48,
    valueSpacing: 10,
    distanceSpacing: 10,
    lowerLimit: 30,
    upperLimit: 660,
  });
  const node = component.render();
  FSComponent.render(node, host);
  component.onAfterRender(node);
  const tape = host.querySelector('g')!;
  const tick = tape.querySelector('g')!;
  const observer = new MutationObserver(() => {});
  observer.observe(tape, { subtree: true, attributes: true });

  speed.set(130.001);
  expect(observer.takeRecords()).toHaveLength(0);
  speed.set(131);
  expect(observer.takeRecords().map((mutation) => mutation.target)).toEqual([tape]);
  speed.set(140);
  expect(tick.getAttribute('transform')).toBe('translate(0 -100)');
  expect(tick.textContent).toBe('100');
  observer.disconnect();
});
