import { signUpload } from './api.js';

// Menu image pipeline (02 A2): pick -> resize in the browser -> server signs -> browser uploads straight to
// Cloudinary with progress -> the caller saves { publicId, url, width, height, version } on the item.

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const ACCEPT_ATTR = ACCEPTED_TYPES.join(',');
/** Phone photos are large: refuse only what would freeze the tab. The resized file is what gets uploaded. */
export const MAX_INPUT_BYTES = 20 * 1024 * 1024;
/** Cloudinary preset limit (04 §6): checked on the resized file. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const RESIZE = { maxSizeMB: 1, maxWidthOrHeight: 1600 };
/** The restaurant logo (A9): small, it is shown at about 64 px high. */
export const LOGO_RESIZE = { maxSizeMB: 0.5, maxWidthOrHeight: 512 };

/** Client-only failure with a stable code (TYPE, TOO_BIG, COMPRESS, CONFIG, NETWORK, CLOUD, ABORT). */
export class UploadError extends Error {
  constructor(code) {
    super(code);
    this.name = 'UploadError';
    this.code = code;
  }
}

/** Returns an error code for a file we will not even try, or null. */
export function checkFile(file) {
  if (!ACCEPTED_TYPES.includes(file.type)) return 'TYPE';
  if (file.size > MAX_INPUT_BYTES) return 'TOO_BIG';
  return null;
}

/** Downscale to <= 1600 px and about 1 MB (or the given `resize`). The library is loaded on demand: it stays out of every other bundle. */
export async function prepareImage(file, resize = RESIZE) {
  let out;
  try {
    const { default: imageCompression } = await import('browser-image-compression');
    // No web worker: the library would fetch its worker script from a CDN, which the production CSP blocks.
    out = await imageCompression(file, { ...resize, useWebWorker: false });
  } catch {
    throw new UploadError('COMPRESS');
  }
  if (out.size > MAX_UPLOAD_BYTES) throw new UploadError('TOO_BIG');
  return out;
}

/** POST the file to Cloudinary with the signed params (XHR: fetch cannot report upload progress). */
export function uploadToCloudinary({ file, sign, onProgress, signal }) {
  return new Promise((resolve, reject) => {
    const cloudName = sign.cloudName || import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
    if (!cloudName) return reject(new UploadError('CONFIG'));
    if (signal?.aborted) return reject(new UploadError('ABORT'));

    const xhr = new XMLHttpRequest();
    xhr.open('POST', `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`);
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100));
    xhr.onload = () => {
      let body = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // handled below as a CLOUD failure
      }
      if (xhr.status >= 200 && xhr.status < 300 && body?.public_id && body?.secure_url) {
        resolve({ publicId: body.public_id, url: body.secure_url, width: body.width, height: body.height, version: body.version });
      } else {
        reject(new UploadError('CLOUD'));
      }
    };
    xhr.onerror = () => reject(new UploadError('NETWORK'));
    xhr.onabort = () => reject(new UploadError('ABORT'));
    signal?.addEventListener('abort', () => xhr.abort(), { once: true });

    const form = new FormData();
    form.append('file', file);
    form.append('api_key', sign.apiKey);
    form.append('timestamp', String(sign.timestamp));
    form.append('signature', sign.signature);
    form.append('folder', sign.folder);
    if (sign.uploadPreset) form.append('upload_preset', sign.uploadPreset);
    xhr.send(form);
  });
}

/**
 * The whole pipeline. `onPhase('preparing' | 'uploading')` and `onProgress(0-100)` drive the UI.
 * `kind` picks the signed folder ('menu' | 'logo', the server decides the path) and `resize` the target size.
 * Throws UploadError, or the ApiError of the sign call (UPLOADS_NOT_CONFIGURED, NETWORK, ...).
 */
export async function uploadImage(file, { kind = 'menu', resize = RESIZE, onPhase, onProgress, signal } = {}) {
  const early = checkFile(file);
  if (early) throw new UploadError(early);
  onPhase?.('preparing');
  const resized = await prepareImage(file, resize);
  if (signal?.aborted) throw new UploadError('ABORT');
  const sign = await signUpload(kind); // fetched after resizing so the signature is fresh
  onPhase?.('uploading');
  onProgress?.(0);
  return uploadToCloudinary({ file: resized, sign, onProgress, signal });
}

export const uploadMenuImage = (file, opts = {}) => uploadImage(file, { ...opts, kind: 'menu', resize: RESIZE });
/** The logo: signed into the restaurant's `logo` folder (owner only) and shrunk to 512 px. */
export const uploadLogoImage = (file, opts = {}) => uploadImage(file, { ...opts, kind: 'logo', resize: LOGO_RESIZE });

/**
 * Smaller copy for lists and previews (`crop` 'fill' crops to a square, 'fit' keeps the whole picture, e.g. a logo). Falls back to the original when the URL is not a Cloudinary delivery URL;
 * callers also fall back on load error (transformations can be restricted on the account).
 */
export function thumbnailUrl(url, size = 128, crop = 'fill') {
  return typeof url === 'string' && url.includes('/image/upload/') ? url.replace('/image/upload/', `/image/upload/c_${crop},w_${size},h_${size},f_auto,q_auto/`) : url;
}
