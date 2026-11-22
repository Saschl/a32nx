// Copyright (c) 2023-2026 FlyByWire Simulations
// SPDX-License-Identifier: GPL-3.0

import { clampAngle } from 'msfs-geo';
import { Feature, LineString } from 'geojson';
import { ArraySubject } from '@microsoft/msfs-sdk';
import { MathUtils, OansFmsDataStore } from '@flybywiresim/fbw-sdk';
import { filterLabel, labelStyle, OancLabelFilter } from './OancLabelFilter';
import { Label, LabelStyle, LABEL_VISIBILITY_RULES, Oanc, OANC_RENDER_HEIGHT, OANC_RENDER_WIDTH } from './Oanc';
import { intersectLineWithRectangle, isPointInRectangle, midPoint, pointAngle } from './OancMapUtils';

export class OancLabelManager<T extends number> {
  constructor(public oanc: Oanc<T>) {}

  public showLabels = false;

  public currentFilter: OancLabelFilter = { type: 'null' };

  public labels: Label[] = [];

  public visibleLabels = ArraySubject.create<Label>([]);

  public visibleLabelElements = new Map<Label, HTMLDivElement>();

  private readonly renderedPositions = new WeakMap<
    HTMLDivElement,
    { x?: number; y?: number; angle?: number; style?: LabelStyle }
  >();

  private positionLabel(element: HTMLDivElement, style: LabelStyle, x: number, y: number, angle?: number) {
    let previous = this.renderedPositions.get(element);
    if (!previous) {
      previous = {};
      this.renderedPositions.set(element, previous);
    }

    const left = MathUtils.round(x, 0.1);
    const top = MathUtils.round(y, 0.1);
    if (left !== previous.x) {
      element.style.left = `${left}px`;
      previous.x = left;
    }
    if (top !== previous.y) {
      element.style.top = `${top}px`;
      previous.y = top;
    }

    const rotation = angle === undefined ? undefined : MathUtils.round(angle, 0.01);
    if (rotation === previous.angle && style === previous.style) {
      return;
    }

    if (rotation !== undefined) {
      let transform = `translate(-50%, -50%) rotate(${rotation}deg)`;
      if (style === LabelStyle.RunwayEnd || style === LabelStyle.BtvSelectedRunwayEnd) {
        transform += ' translate(0px, 50px)';
      } else if (style === LabelStyle.BtvSelectedRunwayArrow) {
        transform += ' translate(0px, -100px) rotate(-180deg)';
      } else if (style === LabelStyle.FmsSelectedRunwayEnd) {
        transform += ' translate(0px, 82.5px)';
      }
      element.style.transform = transform;
    } else if (previous.angle !== undefined) {
      element.style.transform = 'translate(-50%, -50%)';
    }
    previous.style = style;
    previous.angle = rotation;
  }

  public reflowLabels(
    fmsDepRunway?: string,
    fmsLdgRunway?: string,
    btvSelectedRunway?: string,
    btvSelectedExit?: string,
  ) {
    // eslint-disable-next-line prefer-const
    let [offsetX, offsetY] = this.oanc.arpReferencedMapParams.coordinatesToXYy(this.oanc.referencePos);

    // TODO figure out how to not need this
    offsetY *= -1;

    const mapCurrentHeading = this.oanc.interpolatedMapHeading.get();

    const rotate = -mapCurrentHeading;

    const visible = this.oanc.doneDrawing && this.showLabels && LABEL_VISIBILITY_RULES[this.oanc.zoomLevelIndex.get()];
    const visibility = visible ? 'inherit' : 'hidden';
    const container = this.oanc.labelContainerRef.instance;
    if (container.style.visibility !== visibility) {
      container.style.visibility = visibility;
    }
    if (visible) {
      for (const label of this.visibleLabels.getArray()) {
        const element = this.visibleLabelElements.get(label);

        if (!element) {
          continue;
        }

        const labelVisible = filterLabel(
          label,
          this.currentFilter,
          fmsDepRunway,
          fmsLdgRunway,
          btvSelectedRunway,
          btvSelectedExit,
        );
        if (!labelVisible) {
          if (element.style.visibility !== 'hidden') {
            element.style.visibility = 'hidden';
          }
          continue;
        }

        const [labelX, labelY] = label.position;

        const hypotenuse = Math.sqrt(labelX ** 2 + labelY ** 2) * this.oanc.getZoomLevelInverseScale();
        const angle = clampAngle(Math.atan2(labelY, labelX) * MathUtils.RADIANS_TO_DEGREES);

        const rotationAdjustX = hypotenuse * Math.cos((angle - rotate) * MathUtils.DEGREES_TO_RADIANS);
        const rotationAdjustY = hypotenuse * Math.sin((angle - rotate) * MathUtils.DEGREES_TO_RADIANS);

        const scaledOffsetX = offsetX * this.oanc.getZoomLevelInverseScale();
        const scaledOffsetY = offsetY * this.oanc.getZoomLevelInverseScale();

        if (label.style !== LabelStyle.RunwayAxis && label.style !== LabelStyle.FmsSelectedRunwayAxis) {
          let labelScreenX = OANC_RENDER_WIDTH / 2 + rotationAdjustX + -scaledOffsetX + this.oanc.panOffsetX.get();
          let labelScreenY = OANC_RENDER_HEIGHT / 2 + -rotationAdjustY + scaledOffsetY + this.oanc.panOffsetY.get();

          labelScreenX += this.oanc.modeAnimationOffsetX.get();
          labelScreenY += this.oanc.modeAnimationOffsetY.get();

          if (
            labelScreenX < 0 ||
            labelScreenX > OANC_RENDER_WIDTH ||
            labelScreenY < 0 ||
            labelScreenY > OANC_RENDER_HEIGHT
          ) {
            if (element.style.visibility !== 'hidden') {
              element.style.visibility = 'hidden';
            }
            continue;
          }

          const rotatesWithMap =
            label.style === LabelStyle.RunwayEnd ||
            label.style === LabelStyle.BtvSelectedRunwayEnd ||
            label.style === LabelStyle.BtvSelectedRunwayArrow ||
            label.style === LabelStyle.FmsSelectedRunwayEnd;
          const angle = rotatesWithMap ? (label.rotation ?? 0) - mapCurrentHeading : undefined;
          this.positionLabel(element, label.style, labelScreenX, labelScreenY, angle);
        } else {
          const runway = label.associatedFeature as Feature<LineString>;

          // Get the screen coordinates of each runway end
          const [sx1, sy1] = this.oanc.projectPoint(runway.geometry.coordinates[0]);
          const [sx2, sy2] = this.oanc.projectPoint(
            runway.geometry.coordinates[runway.geometry.coordinates.length - 1],
          );

          const [lcx, lcy] = midPoint(sx1, sy1, sx2, sy2);

          const rx = 0;
          const ry = 0;
          const rw = OANC_RENDER_WIDTH;
          const rh = OANC_RENDER_HEIGHT;

          const rwyAngle = clampAngle(pointAngle(sx1, sy1, sx2, sy2) - 90);

          // Find intersections of the runway with the screen
          const intersections = intersectLineWithRectangle(sx1, sy1, sx2, sy2, rx, ry, rw, rh);

          let x: number;
          let y: number;
          if (intersections.length > 1) {
            // const s1dlc = pointDistance(intersections[0][0], intersections[0][1], lcx, lcy);
            // const s2dlc = pointDistance(intersections[1][0], intersections[1][1], lcx, lcy);

            // const offset = s2dlc - s1dlc;

            // Line screen center

            const lscx = intersections[0][0] + (intersections[1][0] - intersections[0][0]) / 2;
            const lscy = intersections[0][1] + (intersections[1][1] - intersections[0][1]) / 2;

            // const lscd = pointDistance(lscx, lscy, lcx, lcy);

            const lsci = intersectLineWithRectangle(lscx, lscy, lcx, lcy, rx, ry, rw, rh);

            if (lsci.length > 0) {
              x = intersections[0][0];
              y = intersections[0][1];
            } else {
              x = lcx;
              y = lcy;
            }

            // console.log(`${label.text}: ${lscd.toFixed(1)}, ${lsci.map((it) => it.join(', ')).join('; ')}`);

            // const ox = s1dlc * Math.cos(screenAngle * MathUtils.DEGREES_TO_RADIANS);
            // const oy = s1dlc * Math.sin(screenAngle * MathUtils.DEGREES_TO_RADIANS);

            // x = (intersections[0][0]) - ox;
            // y = (intersections[0][1]) - oy;
          } else if (intersections.length > 0) {
            const [px, py] = isPointInRectangle(sx1, sy1, rx, ry, rw, rh) ? [sx1, sy1] : [sx2, sy2];

            const xLength = intersections[0][0] - px;
            const yLength = intersections[0][1] - py;

            const hypotenuse = Math.sqrt(xLength ** 2 + yLength ** 2);
            const newHypotenuse = hypotenuse - 50;
            const angle = Math.atan2(yLength, xLength);

            x = px + Math.cos(angle) * newHypotenuse;
            y = py + Math.sin(angle) * newHypotenuse;

            // x = intersections[0][0];
            // y = intersections[0][1];
          } else {
            x = -1000;
            y = -1000;
          }

          x += this.oanc.modeAnimationOffsetX.get();
          y += this.oanc.modeAnimationOffsetY.get();

          this.positionLabel(element, label.style, x, y, rwyAngle + (rwyAngle > 180 ? 90 : -90));
        }
        if (element.style.visibility !== 'inherit') {
          element.style.visibility = 'inherit';
        }
      }
    }
  }

  public updateLabelClasses(
    fmsDataStore: OansFmsDataStore,
    isFmsOrigin: boolean,
    isFmsDestination: boolean,
    btvSelectedRunway?: string,
    btvSelectedExit?: string,
  ) {
    this.visibleLabelElements.forEach((val, key) => {
      const newLabelStyle = labelStyle(
        key,
        fmsDataStore,
        isFmsOrigin,
        isFmsDestination,
        btvSelectedRunway,
        btvSelectedExit,
      );
      val.classList.remove(`oanc-label-style-${key.style}`);
      val.classList.add(`oanc-label-style-${newLabelStyle}`);
      key.style = newLabelStyle;
    });
  }

  public clearLabels() {
    this.labels.length = 0;
    this.visibleLabels.clear();

    for (const label of this.visibleLabelElements.values()) {
      label.remove();
    }

    this.visibleLabelElements.clear();
  }
}
