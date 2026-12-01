/** Browser-only image intake: validates, verifies and re-encodes uploads. */
import { LIMITS } from "./config.js";
import { AppError, isSafePhoto } from "./utils.js";
import { validateImageMeta, sniffImageType } from "./validators.js";

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new AppError("Could not read that image. Try a different file.", "BAD_IMAGE"));
    img.src = url;
  });
}

/**
 * Turn a user-selected file into a small, safe JPEG data-URL.
 * 1) type/size check  2) magic-byte check  3) decode + re-encode on a canvas,
 * which strips EXIF location data and any hidden payload.
 * @param {File|undefined} file
 * @returns {Promise<string>} data URL, or "" when no file was chosen
 */
export async function readImage(file) {
  if (!file) return "";
  const meta = validateImageMeta(file);
  if (!meta.valid) throw new AppError(meta.error, "BAD_IMAGE");
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!sniffImageType(head)) throw new AppError("That file is not a genuine JPG, PNG or WEBP image.", "BAD_IMAGE");

  const url = URL.createObjectURL(file);
  try {
    const img = await loadImage(url);
    const scale = Math.min(1, LIMITS.imageMaxDimension / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    if (!isSafePhoto(dataUrl)) throw new AppError("That photo is too detailed to store. Please choose a smaller one.", "BAD_IMAGE");
    return dataUrl;
  } finally {
    URL.revokeObjectURL(url);
  }
}
