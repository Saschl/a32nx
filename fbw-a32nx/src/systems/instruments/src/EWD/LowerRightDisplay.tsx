// @ts-strict-ignore
// Copyright (c) 2021-2026 FlyByWire Simulations
//
// SPDX-License-Identifier: GPL-3.0

import {
  ClockEvents,
  EventBus,
  DisplayComponent,
  FSComponent,
  Subject,
  Subscription,
  VNode,
} from '@microsoft/msfs-sdk';
import { formatEwdMessages } from '@shared/EwdMessages';
import { EwdSimvars } from './shared/EwdSimvarPublisher';
import { FormattedFwcText } from '../MsfsAvionicsCommon/FormattedFwcText';

import './style.scss';

const padEWDCode = (code: number) => code.toString().padStart(9, '0');

interface LowerRightDisplayProps {
  bus: EventBus;
}
export class LowerRightDisplay extends DisplayComponent<LowerRightDisplayProps> {
  private readonly lines: string[] = Array(7).fill('');

  private readonly subscriptions: Subscription[] = [];

  private dirty = true;

  private message = Subject.create('');

  onAfterRender(node: VNode): void {
    super.onAfterRender(node);

    const sub = this.props.bus.getSubscriber<ClockEvents & EwdSimvars>();

    for (const line of [1, 2, 3, 4, 5, 6, 7] as const) {
      this.subscriptions.push(
        sub
          .on(`ewdLowerRight${line}`)
          .whenChanged()
          .handle((code) => {
            this.lines[line - 1] = padEWDCode(code);
            this.dirty = true;
          }),
      );
    }

    this.subscriptions.push(
      sub
        .on('realTime')
        .atFrequency(2)
        .handle(() => {
          if (this.dirty) {
            this.dirty = false;
            this.message.set(formatEwdMessages(this.lines).join('\r'));
          }
        }),
    );
  }

  public destroy(): void {
    this.subscriptions.forEach((subscription) => subscription.destroy());
    super.destroy();
  }

  render(): VNode {
    return <FormattedFwcText bus={this.props.bus} message={this.message} x={520} y={554} />;
  }
}
