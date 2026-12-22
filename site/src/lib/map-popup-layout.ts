// Where the map popup goes, as pure geometry.
//
// The popup is absolutely positioned inside `[data-map-stage]`, which is
// `overflow-hidden`, so a popup placed past an edge is not merely awkward —
// it is invisible, silently, with no scrollbar and no clue that anything was
// cut. Placement therefore has to know the stage's size rather than always
// offsetting down-and-right from the marker.

export interface Box {
  height: number;
  width: number;
}

export interface PopupPlacement {
  left: number;
  top: number;
}

export interface PlacePopupInput {
  /** The marker's centre, in stage pixels. */
  anchor: { x: number; y: number };
  /** Clearance from the anchor, applied to whichever side the popup lands on. */
  offset: number;
  /** The popup's own measured box. A zero box is treated as "fits". */
  popup: Box;
  /** The visible stage, which is also the clipping rectangle. */
  stage: Box;
}

/**
 * One axis, resolved in three steps: take the side the popup prefers, flip to
 * the other side of the anchor if that overruns, and if neither side fits,
 * stay on the stage anyway.
 *
 * The last case is deliberate. A popup overlapping its own marker is a
 * cosmetic problem the marker survives (an unfrozen popup is
 * `pointer-events: none`, so the marker is still hoverable through it); a
 * popup placed politely off the stage is content the visitor can never see.
 */
function placeAxis(anchor: number, size: number, stageSize: number, offset: number): number {
  const after = anchor + offset;
  // An unmeasured stage is unknown, not full: reading 0 as a boundary would
  // flip every popup to the far side of its marker before first layout.
  if (stageSize <= 0) return after;

  // Both ends, every time. A marker panned past an edge is still a rendered,
  // hoverable element with an anchor outside the stage, and for a negative
  // enough anchor the far-edge test alone is happy to put the whole popup
  // off-screen: `anchor + offset + size` can sit comfortably inside the
  // stage's height while `anchor + offset` is comfortably above its top.
  const fits = (value: number): boolean => value >= 0 && value + size <= stageSize;
  if (fits(after)) return after;
  const before = anchor - offset - size;
  if (fits(before)) return before;
  return Math.max(0, Math.min(after, stageSize - size));
}

/** Resolves both axes independently, so a bottom-right anchor flips both. */
export function placePopup({ anchor, offset, popup, stage }: PlacePopupInput): PopupPlacement {
  return {
    left: placeAxis(anchor.x, popup.width, stage.width, offset),
    top: placeAxis(anchor.y, popup.height, stage.height, offset),
  };
}
