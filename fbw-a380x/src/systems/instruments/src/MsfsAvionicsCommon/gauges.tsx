// @ts-strict-ignore
import {
  DisplayComponent,
  FSComponent,
  Subscribable,
  Subject,
  VNode,
  MappedSubject,
  SubscribableUtils,
} from '@microsoft/msfs-sdk';

import { MathUtils } from '@flybywiresim/fbw-sdk';

import './gauges.scss';

export const polarToCartesian = (centerX: number, centerY: number, radius: number, angleInDegrees: number) => {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;

  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
};

/**
 * Draws an arc between startAngle and endAngle. This can start and finish anywhere on a circle
 * Note all arcs are drawn in a clockwise fashion
 *
 * @param x             x coordinate of arc centre
 * @param y             y coordinate of arc centre
 * @param radius        radius of arc
 * @param startAngle    value between 0 and 360 degrees where arc starts
 * @param endAngle      value between 0 and 360 degrees where arc finishes
 * @param sweep         value between 0 and 1 for sweep flag
 * @param largeArc      value between 0 and 1 for large arc flag
 */
export function describeArc(
  x: number,
  y: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  sweep: number = 0,
  largeArc: number = 2,
) {
  const start = polarToCartesian(x, y, radius, endAngle);
  const end = polarToCartesian(x, y, radius, startAngle);

  const arcSize = startAngle > endAngle ? 360 - endAngle + startAngle : endAngle - startAngle;
  if (largeArc === 2) {
    largeArc = arcSize <= 180 ? 0 : 1;
  }

  return ['M', start.x, start.y, 'A', radius, radius, 0, largeArc, sweep, end.x, end.y].join(' ');
}

export const splitDecimals = (value: number) => value.toFixed(1).split('.', 2);

interface GaugeMarkerComponentProps {
  value: Subscribable<number>;
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  class: string | Subscribable<string>;
  textClass?: string;
  showValue?: boolean;
  indicator?: boolean;
  outer?: boolean;
  multiplierOuter?: number;
  multiplierInner?: number;
  textNudgeX?: number;
  textNudgeY?: number;
  halfIndicator?: boolean;
  bold?: boolean;
  roundLinecap?: boolean;
  reverse?: boolean;
  overrideText?: string;
}
export class GaugeMarkerComponent extends DisplayComponent<GaugeMarkerComponentProps> {
  private startX = Subject.create(0);

  private startY = Subject.create(0);

  private endX = Subject.create(0);

  private endY = Subject.create(0);

  private textX = Subject.create(0);

  private textY = Subject.create(0);

  private text = Subject.create('');

  private value: number = 0;

  constructor(props: GaugeMarkerComponentProps) {
    super(props);

    this.props.textClass ??= 'GaugeText';
    this.props.multiplierOuter ??= 1.15;
    this.props.multiplierInner ??= 0.85;
    this.props.showValue ??= false;
    this.props.textNudgeX ??= 0;
    this.props.textNudgeY ??= 0;

    this.value = this.props.value.get();
    this.update();
  }

  onAfterRender(node: VNode): void {
    super.onAfterRender(node);

    this.props.value.sub((v) => {
      this.value = v;
      this.update();
    });
  }

  update(): void {
    const angle =
      MathUtils.gaugeAngle(this.value, this.props.min, this.props.max, this.props.startAngle, this.props.endAngle) -
      (this.props.reverse ? 0 : 90);
    const radians = angle * MathUtils.DEGREES_TO_RADIANS;

    const { x, y, radius, multiplierInner, multiplierOuter, outer, indicator, halfIndicator } = this.props;
    const radialX = Math.cos(radians) * radius;
    const radialY = Math.sin(radians) * radius;
    const innerX = x + radialX * multiplierInner;
    const innerY = y + radialY * multiplierInner;
    let startX = outer ? x + radialX : innerX;
    let startY = outer ? y + radialY : innerY;
    if (indicator && !halfIndicator) {
      startX = x;
      startY = y;
    }
    const endMultiplier = outer || indicator ? multiplierOuter : 1;
    const endX = x + radialX * endMultiplier;
    const endY = y + radialY * endMultiplier;

    if (Number.isNaN(startX)) {
      console.log(angle);
      console.log(this);
    }

    this.startX.set(startX);
    this.startY.set(startY);
    this.endX.set(endX);
    this.endY.set(endY);
    this.textX.set(innerX + this.props.textNudgeX);
    this.textY.set(innerY + this.props.textNudgeY);
    this.text.set(
      !this.props.showValue ? '' : this.props.overrideText ? this.props.overrideText : Math.abs(this.value).toString(),
    );
  }

  render(): VNode {
    return (
      <>
        <line
          x1={this.startX}
          y1={this.startY}
          x2={this.endX}
          y2={this.endY}
          strokeWidth={this.props.bold ? 3 : 2}
          class={this.props.class}
          strokeLinecap={this.props.roundLinecap ? 'round' : 'square'}
        />
        <text
          x={this.textX}
          y={this.textY}
          class={this.props.textClass}
          alignmentBaseline="central"
          textAnchor="middle"
        >
          {this.text}
        </text>
      </>
    );
  }
}

interface GaugeMaxComponentProps {
  value: Subscribable<number>;
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  class: string;
}
export class GaugeMaxComponent extends DisplayComponent<GaugeMaxComponentProps> {
  private rectX = Subject.create(0);

  private rectY = Subject.create(0);

  private transform = Subject.create('');

  private value: number = 0;

  constructor(props: GaugeMaxComponentProps) {
    super(props);

    this.value = this.props.value.get();
    this.update();
  }

  onAfterRender(node: VNode): void {
    super.onAfterRender(node);

    this.props.value.sub((v) => {
      this.value = v;
      this.update();
    });
  }

  update(): void {
    const angle =
      MathUtils.gaugeAngle(this.value, this.props.min, this.props.max, this.props.startAngle, this.props.endAngle) - 90;
    const radians = angle * MathUtils.DEGREES_TO_RADIANS;

    const markerX = this.props.x + Math.cos(radians) * this.props.radius;
    const markerY = this.props.y + Math.sin(radians) * this.props.radius;

    this.rectX.set(markerX);
    this.rectY.set(markerY);
    this.transform.set(`rotate(${angle} ${markerX} ${markerY})`);
  }

  render(): VNode {
    return (
      <rect x={this.rectX} y={this.rectY} width={6} height={4} class={this.props.class} transform={this.transform} />
    );
  }
}

interface ThrottlePositionDonutComponentProps {
  value: Subscribable<number>;
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  class: string;
  reverse?: boolean;
  outerMultiplier?: number;
  donutRadius?: number;
}
export class ThrottlePositionDonutComponent extends DisplayComponent<ThrottlePositionDonutComponentProps> {
  private circleX = Subject.create(0);

  private circleY = Subject.create(0);

  private value: number = 0;

  constructor(props: ThrottlePositionDonutComponentProps) {
    super(props);

    this.value = this.props.value.get();
    this.update();
  }

  onAfterRender(node: VNode): void {
    super.onAfterRender(node);

    this.props.value.sub((v) => {
      this.value = v;
      this.update();
    });
  }

  update(): void {
    const angle =
      MathUtils.gaugeAngle(this.value, this.props.min, this.props.max, this.props.startAngle, this.props.endAngle) -
      (this.props.reverse ? 0 : 90);
    const radians = angle * MathUtils.DEGREES_TO_RADIANS;

    this.circleX.set(
      MathUtils.round(this.props.x + Math.cos(radians) * this.props.radius * (this.props.outerMultiplier ?? 1.12), 0.1),
    );
    this.circleY.set(
      MathUtils.round(this.props.y + Math.sin(radians) * this.props.radius * (this.props.outerMultiplier ?? 1.12), 0.1),
    );
  }

  render(): VNode {
    return <circle cx={this.circleX} cy={this.circleY} r={this.props.donutRadius ?? 4} class={this.props.class} />;
  }
}

interface GaugeComponentProps {
  x: number;
  y: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  class: string;
  visible?: Subscribable<boolean>;
  sweep?: number;
  largeArc?: number;
}
export class GaugeComponent extends DisplayComponent<GaugeComponentProps> {
  private arc = Subject.create('');

  constructor(props: GaugeComponentProps) {
    super(props);

    this.updateArc();
  }

  onAfterRender(node: VNode): void {
    super.onAfterRender(node);
  }

  updateArc(): void {
    this.arc.set(
      describeArc(
        this.props.x,
        this.props.y,
        this.props.radius,
        this.props.startAngle,
        this.props.endAngle,
        this.props.sweep,
        this.props.largeArc,
      ),
    );
  }

  render(): VNode {
    return (
      <g class="GaugeComponent" visibility={this.props.visible?.map((v) => (v ? 'inherit' : 'hidden')) ?? 'inherit'}>
        <path d={this.arc} class={this.props.class} />
        {this.props.children}
      </g>
    );
  }
}

interface GaugeMaxEGTComponentProps {
  value: Subscribable<number>;
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  class: string;
}
export class GaugeMaxEGTComponent extends DisplayComponent<GaugeMaxEGTComponentProps> {
  private angle = Subject.create(0);

  private value: number = 0;

  private path = Subject.create('');

  private pathTransform = Subject.create('');

  constructor(props: GaugeMaxEGTComponentProps) {
    super(props);
    this.value = this.props.value.get();
    this.update();
  }

  onAfterRender(node: VNode): void {
    super.onAfterRender(node);

    this.props.value.sub((v) => {
      this.value = v;
      this.update();
    });
  }

  update(): void {
    const angle =
      MathUtils.gaugeAngle(this.value, this.props.min, this.props.max, this.props.startAngle, this.props.endAngle) - 90;
    const radians = angle * MathUtils.DEGREES_TO_RADIANS;
    const x = this.props.x + Math.cos(radians) * this.props.radius;
    const y = this.props.y + Math.sin(radians) * this.props.radius;

    this.angle.set(angle);
    this.path.set(`M ${x - 6},${y} l 12,0 l 0,4 l -8,0 Z`);
    this.pathTransform.set(`rotate(${this.angle.get()} ${x} ${y})`);
  }

  render(): VNode {
    return <path d={this.path} class={this.props.class} transform={this.pathTransform} />;
  }
}

interface GaugeThrustComponentProps {
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  class: string;
  visible: Subscribable<boolean>;
  valueIdle: number | Subscribable<number>;
  valueMax: number | Subscribable<number>;
  reverse?: boolean;
}
export class GaugeThrustComponent extends DisplayComponent<GaugeThrustComponentProps> {
  constructor(props: GaugeThrustComponentProps) {
    super(props);
  }

  private readonly valueIdleSub = SubscribableUtils.toSubscribable(this.props.valueIdle, true);

  private readonly valueMaxSub = SubscribableUtils.toSubscribable(this.props.valueMax, true);

  private readonly thrustPath = MappedSubject.create(
    ([valueIdle, valueMax]) => {
      const idleAngle =
        MathUtils.gaugeAngle(valueIdle, this.props.min, this.props.max, this.props.startAngle, this.props.endAngle) -
        90;
      const idleRadians = idleAngle * MathUtils.DEGREES_TO_RADIANS;
      const idleX = this.props.x + Math.cos(idleRadians) * this.props.radius;
      const idleY = this.props.y + Math.sin(idleRadians) * this.props.radius;
      const maxAngle =
        MathUtils.gaugeAngle(valueMax, this.props.min, this.props.max, this.props.startAngle, this.props.endAngle) - 90;
      const maxRadians = maxAngle * MathUtils.DEGREES_TO_RADIANS;
      const maxX = this.props.x + Math.cos(maxRadians) * this.props.radius;
      const maxY = this.props.y + Math.sin(maxRadians) * this.props.radius;

      const diffAngle = maxAngle - idleAngle;

      return [
        `M ${this.props.x},${this.props.y} L ${idleX.toFixed(2)},${idleY.toFixed(2)}`,
        `A ${this.props.radius} ${this.props.radius} 0 ${Math.abs(diffAngle) < 180 || this.props.reverse ? '0' : '1'} 1 ${maxX.toFixed(2)} ${maxY.toFixed(2)}`,
        `M ${maxX.toFixed(2)} ${maxY.toFixed(2)} L ${this.props.x},${this.props.y}`,
      ].join(' ');
    },
    this.valueIdleSub,
    this.valueMaxSub,
  );

  render(): VNode {
    return (
      <g class="GaugeComponent">
        <g class={this.props.visible.map((it) => (it ? 'Show' : 'Hide'))}>
          <path d={this.thrustPath} class={this.props.class} />
        </g>
      </g>
    );
  }
}

interface ThrustTransientComponentProps {
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  class: string;
  visible: Subscribable<boolean>;
  thrustActual: Subscribable<number>;
  thrustTarget: Subscribable<number>;
}
export class ThrustTransientComponent extends DisplayComponent<ThrustTransientComponentProps> {
  private readonly inputs = MappedSubject.create(this.props.visible, this.props.thrustActual, this.props.thrustTarget);

  private sweep1 = Subject.create('');
  private sweep2 = Subject.create('');
  private sweep3 = Subject.create('');
  private sweep4 = Subject.create('');

  private endPath = Subject.create('');

  onAfterRender(node: VNode): void {
    super.onAfterRender(node);
    this.inputs.sub(([visible, actual, target]) => {
      if (visible) {
        this.update(actual, target);
      }
    }, true);
  }

  private update(actual: number, target: number): void {
    const { x, y, radius, min, max, startAngle, endAngle } = this.props;
    const actualAngle = MathUtils.gaugeAngle(actual, min, max, startAngle, endAngle) - 90;
    const actualRadians = actualAngle * MathUtils.DEGREES_TO_RADIANS;
    const targetAngle = MathUtils.gaugeAngle(target, min, max, startAngle, endAngle) - 90;
    const targetRadians = targetAngle * MathUtils.DEGREES_TO_RADIANS;
    const actualX = Math.cos(actualRadians);
    const actualY = Math.sin(actualRadians);
    const targetX = Math.cos(targetRadians);
    const targetY = Math.sin(targetRadians);
    const diffAngle = targetAngle - actualAngle;
    const arcFlags = `${Math.abs(diffAngle) > 180 ? 1 : 0} ${diffAngle < 0 ? 0 : 1}`;

    const sweep = (r: number) => {
      const x1 = (x + actualX * r).toFixed(2);
      const y1 = (y + actualY * r).toFixed(2);
      const x2 = (x + targetX * r).toFixed(2);
      const y2 = (y + targetY * r).toFixed(2);
      return `M ${x1},${y1} A ${r} ${r} 0 ${arcFlags} ${x2} ${y2}`;
    };

    const outerRadius = 0.8 * radius;
    this.endPath.set(
      `M ${x} ${y} L ${(x + targetX * outerRadius).toFixed(2)} ${(y + targetY * outerRadius).toFixed(2)}`,
    );
    this.sweep1.set(sweep(outerRadius));
    this.sweep2.set(sweep(0.65 * radius));
    this.sweep3.set(sweep(0.5 * radius));
    this.sweep4.set(sweep(0.35 * radius));
  }

  destroy(): void {
    this.inputs.destroy();
    super.destroy();
  }

  render(): VNode {
    return (
      <>
        <g class="GaugeComponent">
          <g class={this.props.visible.map((it) => (it ? 'Show' : 'Hide'))}>
            <path d={this.sweep1} class={this.props.class} />
            <path d={this.sweep2} class={this.props.class} />
            <path d={this.sweep3} class={this.props.class} />
            <path d={this.sweep4} class={this.props.class} />
            <path d={this.endPath} class={this.props.class} />
          </g>
        </g>
      </>
    );
  }
}
