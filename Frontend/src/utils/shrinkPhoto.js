// Phone cameras take 3–12 MB photos: over the 5 MB upload limit, and slow on mobile data. Shrinking
// them in the browser before upload keeps the quick listing flow under a minute. The server still
// checks type and size itself (ListingPhotoUploadSerializer) and strips location data.

export const MAX_PHOTO_EDGE = 1600;
const QUALITY = 0.85;

function canvasToBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
}

// A JPEG no larger than MAX_PHOTO_EDGE on its long side; the original file when it is already small
// enough or the browser can't decode it here (the server then decides).
export async function shrinkPhoto(file, { maxEdge = MAX_PHOTO_EDGE, smallEnoughBytes = 600 * 1024 } = {}) {
  if (!file?.type?.startsWith("image/") || typeof createImageBitmap !== "function") return file;
  let bitmap;
  try {
    // imageOrientation: photos taken in portrait stay upright once redrawn.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size <= smallEnoughBytes) {
    bitmap.close?.();
    return file;
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close?.();
    return file;
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  const blob = await canvasToBlob(canvas);
  if (!blob || blob.size >= file.size) return file;
  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg", lastModified: Date.now() });
}
