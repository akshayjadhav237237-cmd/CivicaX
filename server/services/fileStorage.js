/**
 * fileStorage.js — where uploaded report photos live.
 *
 * With SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY set, photos go to a public Supabase Storage
 * bucket, so they survive restarts on hosts whose disk is wiped (Render's free plan, containers).
 * Without them, photos are written to ./uploads and served by Express at /uploads (local dev).
 *
 * Routes use `imageUpload` (multer, in memory) and then `saveImages(req.files, folder)`, which
 * returns the URLs to store on the record.
 */
const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const multer = require('multer');
const logger = require('../config/logger');

const BUCKET = process.env.SUPABASE_STORAGE_BUCKET || 'civicax-uploads';
const MAX_BYTES = 8 * 1024 * 1024;
const EXT = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/heic': '.heic', 'image/heif': '.heif' };

const supabaseUrl = () => (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const supabaseKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const usingSupabase = () => Boolean(supabaseUrl() && supabaseKey());

/** Legacy JWT keys go in Authorization too; the newer sb_secret_ keys only in `apikey`. */
function authHeaders() {
  const key = supabaseKey();
  return key.startsWith('eyJ') ? { apikey: key, Authorization: `Bearer ${key}` } : { apikey: key };
}

/** Multer in memory; images only, 8 MB each. */
const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES },
  fileFilter: (_req, file, cb) => {
    if (EXT[file.mimetype]) cb(null, true);
    else cb(Object.assign(new Error('Only JPEG, PNG, WebP, GIF or HEIC images are allowed'), { code: 'INVALID_FILE' }));
  },
});

let bucketReady = null;
/** Create the public bucket once if it does not exist. */
function ensureBucket() {
  if (!bucketReady) {
    bucketReady = (async () => {
      const res = await fetch(`${supabaseUrl()}/storage/v1/bucket`, {
        method: 'POST',
        headers: { ...authHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: BUCKET, name: BUCKET, public: true, file_size_limit: MAX_BYTES }),
      });
      if (!res.ok) {
        const body = await res.text();
        // 400/409 "already exists" is the normal case after the first boot.
        if (!/exist/i.test(body)) throw new Error(`bucket setup failed (${res.status}): ${body.slice(0, 200)}`);
      } else {
        logger.info(`[Storage] Created public Supabase bucket "${BUCKET}"`);
      }
    })().catch((err) => { bucketReady = null; throw err; });
  }
  return bucketReady;
}

async function saveToSupabase(file, folder) {
  await ensureBucket();
  const key = `${folder}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}${EXT[file.mimetype]}`;
  const res = await fetch(`${supabaseUrl()}/storage/v1/object/${BUCKET}/${key}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': file.mimetype, 'Cache-Control': '31536000', 'x-upsert': 'false' },
    body: file.buffer,
  });
  if (!res.ok) throw new Error(`upload failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
  return `${supabaseUrl()}/storage/v1/object/public/${BUCKET}/${key}`;
}

async function saveToDisk(file, folder) {
  const dir = path.join(__dirname, '..', 'uploads', folder);
  await fs.mkdir(dir, { recursive: true });
  const name = `${randomUUID()}${EXT[file.mimetype]}`;
  await fs.writeFile(path.join(dir, name), file.buffer);
  return `/uploads/${folder}/${name}`;
}

/**
 * Store uploaded images and return their URLs (absolute for Supabase, /uploads/... locally).
 * @param {Array<{buffer: Buffer, mimetype: string}>} files
 * @param {'civic'|'safety'|'grievances'} folder
 */
async function saveImages(files, folder) {
  if (!files?.length) return [];
  const save = usingSupabase() ? saveToSupabase : saveToDisk;
  try {
    return await Promise.all(files.map((f) => save(f, folder)));
  } catch (err) {
    logger.error(`[Storage] ${err.message}`);
    const e = new Error('Could not store the photos. Try again, or submit without them.');
    e.status = 502;
    throw e;
  }
}

module.exports = { imageUpload, saveImages, usingSupabase, BUCKET };
