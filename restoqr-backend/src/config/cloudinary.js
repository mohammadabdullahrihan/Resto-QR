import { v2 as cloudinary } from 'cloudinary';
import { env } from './env.js';
import { logger } from '../utils/logger.js';

export const isCloudinaryConfigured = () => !!(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);

if (isCloudinaryConfigured()) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/** Cloudinary folder for a restaurant's assets. `kind` is a closed set chosen by the server. */
export const uploadFolder = (restaurantId, kind) => `restoqr/${restaurantId}/${kind}`;

/**
 * Parameters for a browser → Cloudinary direct upload. Only the whitelisted params are signed
 * (folder, timestamp, optional preset); the API secret never leaves the server.
 */
export function signUpload(folder, now = Date.now()) {
  const timestamp = Math.floor(now / 1000);
  const params = { folder, timestamp, ...(env.CLOUDINARY_UPLOAD_PRESET && { upload_preset: env.CLOUDINARY_UPLOAD_PRESET }) };
  return {
    timestamp,
    signature: cloudinary.utils.api_sign_request(params, env.CLOUDINARY_API_SECRET),
    apiKey: env.CLOUDINARY_API_KEY,
    cloudName: env.CLOUDINARY_CLOUD_NAME,
    folder,
    ...(env.CLOUDINARY_UPLOAD_PRESET && { uploadPreset: env.CLOUDINARY_UPLOAD_PRESET }),
  };
}

/** Best-effort delete of an uploaded asset (replaced/removed image). Never throws. */
export async function destroyAsset(publicId) {
  if (!publicId || !isCloudinaryConfigured()) return false;
  try {
    const res = await cloudinary.uploader.destroy(publicId, { invalidate: true });
    return res?.result === 'ok';
  } catch (err) {
    logger.warn({ err: err.message, publicId }, 'cloudinary destroy failed');
    return false;
  }
}

/**
 * Every uploaded asset under a folder prefix (`{public_id, created_at}`), following Cloudinary's
 * pagination. Capped so a runaway account cannot make the job run forever. Throws on API errors:
 * the cleanup job must not guess what exists.
 */
export async function listAssets(prefix, { maxPages = 20 } = {}) {
  const found = [];
  let cursor;
  for (let page = 0; page < maxPages; page++) {
    const res = await cloudinary.api.resources({ type: 'upload', prefix, max_results: 500, next_cursor: cursor });
    found.push(...res.resources.map((r) => ({ public_id: r.public_id, created_at: r.created_at })));
    cursor = res.next_cursor;
    if (!cursor) break;
  }
  return found;
}

export { cloudinary };
