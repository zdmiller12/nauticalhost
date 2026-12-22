import { describe, it, expect } from 'vitest';
import { placePopup } from '../src/lib/map-popup-layout';

const stage = { height: 448, width: 768 };
const popup = { height: 240, width: 224 };

describe('placePopup', () => {
  it('places the popup below and right of the anchor when it fits there', () => {
    expect(placePopup({ anchor: { x: 100, y: 100 }, offset: 34, popup, stage })).toEqual({
      left: 134,
      top: 134,
    });
  });

  it('flips to the left of the anchor when the popup would overrun the right edge', () => {
    // 700 + 34 + 224 = 958, past the stage's 768.
    expect(placePopup({ anchor: { x: 700, y: 100 }, offset: 34, popup, stage })).toEqual({
      left: 700 - 34 - 224,
      top: 134,
    });
  });

  it('flips above the anchor when the popup would overrun the bottom edge', () => {
    expect(placePopup({ anchor: { x: 100, y: 400 }, offset: 34, popup, stage })).toEqual({
      left: 134,
      top: 400 - 34 - 240,
    });
  });

  it('flips both axes at once for a bottom-right anchor', () => {
    expect(placePopup({ anchor: { x: 700, y: 400 }, offset: 34, popup, stage })).toEqual({
      left: 700 - 34 - 224,
      top: 400 - 34 - 240,
    });
  });

  it('clamps to the stage when neither side of the anchor has room', () => {
    // A tall popup anchored mid-stage: 300 + 34 + 400 overruns the bottom, and
    // 300 - 34 - 400 is off the top. Staying on the stage wins over politeness.
    expect(placePopup({ anchor: { x: 100, y: 300 }, offset: 34, popup: { height: 400, width: 224 }, stage })).toEqual(
      { left: 134, top: 48 }
    );
  });

  it('pins to the stage origin when the popup is larger than the stage', () => {
    expect(
      placePopup({ anchor: { x: 100, y: 100 }, offset: 34, popup: { height: 900, width: 1000 }, stage })
    ).toEqual({ left: 0, top: 0 });
  });

  it('keeps the popup on the stage when the anchor itself is off it', () => {
    // A marker panned past the top edge is still a rendered element, and the
    // naive arithmetic likes it: anchor + offset + height is comfortably
    // inside the stage's height, and comfortably above its top edge. Both
    // ends of the axis have to be checked, not just the far one.
    expect(placePopup({ anchor: { x: -173, y: -173 }, offset: 34, popup, stage })).toEqual({
      left: 0,
      top: 0,
    });
  });

  it('ignores an unmeasured stage, which constrains nothing', () => {
    // happy-dom reports 0 for clientWidth/clientHeight, and so does a stage
    // that has not been laid out yet. Zero is "unknown", not "no room":
    // reading it as a boundary would flip every popup to the far side of its
    // marker in every unit test and in the first frame after mount.
    expect(placePopup({ anchor: { x: 700, y: 400 }, offset: 34, popup, stage: { height: 0, width: 0 } })).toEqual({
      left: 734,
      top: 434,
    });
  });

  it('treats an unmeasured popup as fitting, so placement degrades to the plain offset', () => {
    // happy-dom reports 0 for offsetWidth/offsetHeight, and a server-rendered
    // popup has no box until it is unhidden: both must land on the anchor
    // offset rather than being flipped by a zero-size measurement.
    expect(placePopup({ anchor: { x: 700, y: 400 }, offset: 34, popup: { height: 0, width: 0 }, stage })).toEqual({
      left: 734,
      top: 434,
    });
  });
});
