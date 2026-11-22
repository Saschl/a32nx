import React, { FC, memo } from 'react';

import { MathUtils } from '@flybywiresim/fbw-sdk';

import './gauges.scss';

function polarToCartesian(centerX: number, centerY: number, radius: number, angleInDegrees: number) {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180.0;

  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
}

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

export type GaugeMarkerComponentType = {
  value: number;
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  className: string;
  textClassName?: string;
  showValue?: boolean;
  indicator?: boolean;
  outer?: boolean;
  multiplierOuter?: number;
  multiplierInner?: number;
  textNudgeX?: number;
  textNudgeY?: number;
  halfIndicator?: boolean;
  bold?: boolean;
  reverse?: boolean;
};

export const GaugeMarkerComponent: React.FC<GaugeMarkerComponentType> = ({
  value,
  x,
  y,
  min,
  max,
  radius,
  startAngle,
  endAngle,
  className,
  textClassName = 'GaugeText',
  showValue,
  indicator,
  outer,
  multiplierOuter = 1.15,
  multiplierInner = 0.85,
  textNudgeX = 0,
  textNudgeY = 0,
  bold,
  halfIndicator = false,
  reverse = false,
}) => {
  const angle = MathUtils.gaugeAngle(value, min, max, startAngle, endAngle) - (reverse ? 0 : 90);
  const radians = angle * MathUtils.DEGREES_TO_RADIANS;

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

  const textValue = !showValue ? '' : Math.abs(value).toString();

  return (
    <>
      <line x1={startX} y1={startY} x2={endX} y2={endY} strokeWidth={bold ? 2 : undefined} className={className} />
      <text
        x={innerX + textNudgeX}
        y={innerY + textNudgeY}
        className={textClassName}
        alignmentBaseline="central"
        textAnchor="middle"
      >
        {textValue}
      </text>
    </>
  );
};

export type GaugeComponentProps = {
  x: number;
  y: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  className: string;
  visible?: boolean;
  sweep?: number;
  largeArc?: number;
};

export const GaugeComponent: FC<GaugeComponentProps> = memo(
  ({ x, y, radius, startAngle, endAngle, className, children, visible, sweep, largeArc }) => {
    const d = describeArc(x, y, radius, startAngle, endAngle, sweep, largeArc);

    return (
      <>
        <g className="GaugeComponent">
          <g className={visible ? 'Show' : 'Hide'}>
            <path d={d} className={className} />
            <>{children}</>
          </g>
        </g>
      </>
    );
  },
);

type ThrottlePositionDonutComponentType = {
  value: number;
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  className: string;
  reverse?: boolean;
  outerMultiplier?: number;
  donutRadius?: number;
};

export const ThrottlePositionDonutComponent: FC<ThrottlePositionDonutComponentType> = memo(
  ({
    value,
    x,
    y,
    min,
    max,
    radius,
    startAngle,
    endAngle,
    className,
    reverse = false,
    outerMultiplier = 1.12,
    donutRadius = 4,
  }) => {
    const angle = MathUtils.gaugeAngle(value, min, max, startAngle, endAngle) - (reverse ? 0 : 90);
    const radians = angle * MathUtils.DEGREES_TO_RADIANS;

    x += Math.cos(radians) * radius * outerMultiplier;
    y += Math.sin(radians) * radius * outerMultiplier;

    return (
      <>
        <circle cx={x} cy={y} r={donutRadius} className={className} />
      </>
    );
  },
);

type GaugeMaxComponentType = {
  value: number;
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  className: string;
};

export const GaugeMaxComponent: FC<GaugeMaxComponentType> = memo(
  ({ value, x, y, min, max, radius, startAngle, endAngle, className }) => {
    const angle = MathUtils.gaugeAngle(value, min, max, startAngle, endAngle) - 90;
    const radians = angle * MathUtils.DEGREES_TO_RADIANS;

    const markerX = x + Math.cos(radians) * radius;
    const markerY = y + Math.sin(radians) * radius;

    return (
      <>
        <rect
          x={markerX}
          y={markerY}
          width={6}
          height={4}
          className={className}
          transform={`rotate(${angle} ${markerX} ${markerY})`}
        />
      </>
    );
  },
);

export const GaugeMaxEGTComponent: FC<GaugeMaxComponentType> = memo(
  ({ value, x, y, min, max, radius, startAngle, endAngle, className }) => {
    const angle = MathUtils.gaugeAngle(value, min, max, startAngle, endAngle) - 90;
    const radians = angle * MathUtils.DEGREES_TO_RADIANS;

    const markerX = x + Math.cos(radians) * radius;
    const markerY = y + Math.sin(radians) * radius;

    return (
      <>
        <path
          d={`M ${markerX - 6},${markerY} l 12,0 l 0,4 l -8,0 Z`}
          className={className}
          transform={`rotate(${angle} ${markerX} ${markerY})`}
        />
      </>
    );
  },
);

export type GaugeThrustComponentProps = {
  x: number;
  y: number;
  min: number;
  max: number;
  radius: number;
  startAngle: number;
  endAngle: number;
  className: string;
  visible?: boolean;
  valueIdle: number;
  valueMax: number;
  reverse?: boolean;
};

export const GaugeThrustComponent: FC<GaugeThrustComponentProps> = memo(
  ({ x, y, radius, min, max, startAngle, endAngle, className, visible, valueIdle, valueMax, reverse = false }) => {
    const idleAngle = MathUtils.gaugeAngle(valueIdle, min, max, startAngle, endAngle) - 90;
    const idleRadians = idleAngle * MathUtils.DEGREES_TO_RADIANS;
    const idleX = x + Math.cos(idleRadians) * radius;
    const idleY = y + Math.sin(idleRadians) * radius;
    const maxAngle = MathUtils.gaugeAngle(valueMax, min, max, startAngle, endAngle) - 90;
    const maxRadians = maxAngle * MathUtils.DEGREES_TO_RADIANS;
    const maxX = x + Math.cos(maxRadians) * radius;
    const maxY = y + Math.sin(maxRadians) * radius;

    const ThrustPath = [
      `M ${x},${y} L ${idleX},${idleY}`,
      `A ${radius} ${radius} 0 ${reverse ? '0' : '1'} 1 ${maxX} ${maxY}`,
      `M ${maxX} ${maxY} L ${x},${y}`,
    ].join(' ');

    return (
      <>
        <g className="GaugeComponent">
          <g className={visible ? 'Show' : 'Hide'}>
            <path d={ThrustPath} className={className} />
          </g>
        </g>
      </>
    );
  },
);
