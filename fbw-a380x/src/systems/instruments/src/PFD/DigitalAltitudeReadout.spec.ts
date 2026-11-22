// Copyright (c) 2026 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import { Arinc429SignStatusMatrix, Arinc429Word, ArincEventBus } from '@flybywiresim/fbw-sdk';
import { FSComponent } from '@microsoft/msfs-sdk';
import { expect, it } from 'vitest';
import { DigitalAltitudeReadout } from './DigitalAltitudeReadout';
import { Arinc429Values } from './shared/ArincValueProvider';
import { PFDSimvars } from './shared/PFDSimvarPublisher';

it('scrolls the tens drum without rewriting digits between graduations and recolors it at minimums', () => {
  const bus = new ArincEventBus();
  const publisher = bus.getPublisher<Arinc429Values & PFDSimvars>();
  const setAltitude = (feet: number) =>
    publisher.pub(
      'altitudeAr',
      new Arinc429Word(Arinc429Word.getRawWord(feet, Arinc429SignStatusMatrix.NormalOperation)),
    );
  const host = document.createElement('div');
  const component = new DigitalAltitudeReadout({ bus });
  const node = component.render();
  FSComponent.render(node, host);
  component.onAfterRender(node);

  setAltitude(1010);
  const drum = host.querySelector('text.FontSmallest')!.parentElement!;
  const firstDigit = drum.firstElementChild!;
  const observer = new MutationObserver(() => {});
  observer.observe(drum, { attributes: true, childList: true, characterData: true, subtree: true });
  try {
    setAltitude(1010.001);
    expect(observer.takeRecords()).toHaveLength(0);
    setAltitude(1011);
    expect(observer.takeRecords().map((record) => record.target)).toEqual([drum]);
    expect(firstDigit.textContent).toBe('40');
    setAltitude(1020);
    expect(firstDigit.textContent).toBe('60');
    publisher.pub('mda', 1050);
    expect(firstDigit.classList.contains('Amber')).toBe(true);
    setAltitude(1100);
    expect(firstDigit.textContent).toBe('40');
    expect(firstDigit.classList.contains('Green')).toBe(true);
  } finally {
    observer.disconnect();
    component.destroy();
  }
});
