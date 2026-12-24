import {createHash} from 'node:crypto';
import {readFile, stat} from 'node:fs/promises';
import {brotliCompressSync, gzipSync, constants} from 'node:zlib';

const COMPRESSIBLE = /^(text\/|application\/(json|manifest\+json|javascript))/;
const MIN_COMPRESS_BYTES = 1024;

/** Highest-preference encoding the client accepts: br, then gzip, else identity. q=0 means refused. */
export function pickEncoding(acceptEncoding) {
  const accepted = new Map();
  for (const part of String(acceptEncoding || '').split(',')) {
    const [name, ...params] = part.trim().toLowerCase().split(';');
    if (!name) continue;
    const q = params.map(p => p.trim()).find(p => p.startsWith('q='));
    accepted.set(name, q ? Number(q.slice(2)) : 1);
  }
  const allowed = name => {
    const q = accepted.has(name) ? accepted.get(name) : accepted.get('*');
    return Number.isFinite(q) && q > 0;
  };
  if (allowed('br')) return 'br';
  if (allowed('gzip')) return 'gzip';
  return 'identity';
}

/**
 * Reads dist files and keeps their compressed variants in memory until the file changes, so the
 * 1 MB bundle is compressed once per build rather than once per request over the slow Funnel path.
 */
export function createAssetCache({read = readFile, statFile = stat} = {}) {
  const entries = new Map();
  return async function load(fileUrl, contentType) {
    const key = String(fileUrl);
    const {mtimeMs, size} = await statFile(fileUrl);
    const cached = entries.get(key);
    if (cached && cached.mtimeMs === mtimeMs && cached.size === size) return cached;
    const identity = await read(fileUrl);
    const etag = '"' + createHash('sha256').update(identity).digest('base64url').slice(0, 27) + '"';
    const variants = {identity};
    if (COMPRESSIBLE.test(contentType) && identity.length >= MIN_COMPRESS_BYTES) {
      variants.br = brotliCompressSync(identity, {params: {
        [constants.BROTLI_PARAM_QUALITY]: 11,
        [constants.BROTLI_PARAM_SIZE_HINT]: identity.length,
      }});
      variants.gzip = gzipSync(identity, {level: 9});
    }
    const entry = {mtimeMs, size, etag, variants};
    entries.set(key, entry);
    return entry;
  };
}

/** Whether an If-None-Match header matches the current ETag (weak comparison, as for GET). */
export function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch) return false;
  return String(ifNoneMatch).split(',').some(tag => {
    const t = tag.trim();
    return t === '*' || t.replace(/^W\//, '') === etag;
  });
}
