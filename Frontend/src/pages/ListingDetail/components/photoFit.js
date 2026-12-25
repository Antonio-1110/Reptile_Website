// The most of a photo that may be hidden to fill its frame. A 4:3 photo on a laptop loses less than this.
export const MAX_CROP = 0.25;

/** The share of a photo (0 to 1) that is cut off when it covers a frame. Ratios are width / height. */
export function cropToFill(photoRatio, frameRatio) {
  return 1 - Math.min(photoRatio / frameRatio, frameRatio / photoRatio);
}
