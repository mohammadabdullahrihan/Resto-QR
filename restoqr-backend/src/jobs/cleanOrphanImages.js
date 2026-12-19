import { MenuItem } from '../models/MenuItem.js';
import { Restaurant } from '../models/Restaurant.js';
import { runUnscoped } from '../utils/tenantContext.js';
import { isCloudinaryConfigured, listAssets, destroyAsset } from '../config/cloudinary.js';

// An upload is attached to a menu item / logo a moment after it lands in Cloudinary, so only assets
// older than this are judged. Everything we sign uploads for lives under `restoqr/`.
export const MIN_AGE_MS = 24 * 60 * 60 * 1000;
const PREFIX = 'restoqr/';
const CHUNK = 500;

/**
 * Delete Cloudinary images that no menu item or restaurant logo points at (uploaded, then abandoned
 * or replaced when the best-effort delete failed). The Cloudinary calls are injectable so the job is
 * testable without a network; unconfigured Cloudinary means there is nothing to do.
 */
export async function cleanOrphanImages({ now = new Date(), minAgeMs = MIN_AGE_MS, list = listAssets, destroy = destroyAsset, configured = isCloudinaryConfigured } = {}) {
  if (!configured()) return { skipped: 'cloudinary not configured', scanned: 0, deleted: 0 };

  const old = (await list(PREFIX)).filter((a) => now.getTime() - new Date(a.created_at).getTime() >= minAgeMs);
  const used = new Set();
  await runUnscoped(async () => {
    for (let i = 0; i < old.length; i += CHUNK) {
      const ids = old.slice(i, i + CHUNK).map((a) => a.public_id);
      for (const row of await MenuItem.find({ 'image.publicId': { $in: ids } }).select('image.publicId')) used.add(row.image.publicId);
      for (const row of await Restaurant.find({ 'logo.publicId': { $in: ids } }).select('logo.publicId')) used.add(row.logo.publicId);
    }
  });

  let deleted = 0;
  for (const asset of old) {
    if (used.has(asset.public_id)) continue;
    if (await destroy(asset.public_id)) deleted += 1;
  }
  return { scanned: old.length, deleted };
}
