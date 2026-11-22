// Copyright (c) 2026 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import { FSComponent, Subject, VNode } from '@microsoft/msfs-sdk';
import { expect, it } from 'vitest';
import { ThrottlePositionDonutComponent, ThrustTransientComponent } from './gauges';

const geometry = { x: 100, y: 100, min: 0, max: 10, radius: 60, startAngle: 220, endAngle: 70, class: 'Gauge' };

function mount(component: { render(): VNode; onAfterRender(node: VNode): void }): HTMLDivElement {
  const host = document.createElement('div');
  const node = component.render();
  FSComponent.render(node, host);
  component.onAfterRender(node);
  return host;
}

it.each([false, true])('suppresses subpixel TLA writes and follows lever movement (reverse=%s)', (reverse) => {
  const value = Subject.create(5);
  const host = mount(new ThrottlePositionDonutComponent({ ...geometry, value, reverse }));
  const donut = host.querySelector('circle')!;
  const observer = new MutationObserver(() => {});
  observer.observe(donut, { attributes: true });

  value.set(5.000001);
  expect(observer.takeRecords()).toHaveLength(0);
  value.set(6);
  expect(
    observer
      .takeRecords()
      .map((mutation) => mutation.attributeName)
      .sort(),
  ).toEqual(['cx', 'cy']);
  observer.disconnect();
});

it('refreshes the thrust transient with the latest actual and target values on reveal', () => {
  const visible = Subject.create(true);
  const thrustActual = Subject.create(2);
  const thrustTarget = Subject.create(4);
  const component = new ThrustTransientComponent({ ...geometry, visible, thrustActual, thrustTarget });
  const host = mount(component);
  const paths = () => Array.from(host.querySelectorAll('path'), (path) => path.getAttribute('d'));
  const initial = paths();
  expect(initial).toHaveLength(5);
  visible.set(false);
  thrustActual.set(3);
  thrustTarget.set(6);
  expect(paths()).toEqual(initial);
  visible.set(true);
  const updated = paths();
  expect(updated.every((path, index) => path !== initial[index])).toBe(true);
  thrustActual.set(2);
  thrustTarget.set(4);
  expect(paths()).toEqual(initial);
  component.destroy();
});
