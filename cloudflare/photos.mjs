const partBytes = 1024 * 1024;
const photoKey = /^[a-f0-9-]{36}\/[1-3]$/;
const photoTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

export function d1PhotoStore(db) {
  return {
    async put(key, bytes, { httpMetadata }) {
      if (!photoKey.test(key) || !photoTypes.has(httpMetadata?.contentType)
          || !(bytes instanceof ArrayBuffer) || !bytes.byteLength || bytes.byteLength > 2 * partBytes) {
        throw new Error('Invalid trade-in attachment');
      }
      const inserts = [];
      for (let offset = 0; offset < bytes.byteLength; offset += partBytes) {
        inserts.push(db.prepare(
          'INSERT INTO trade_photo_parts (photo_key, part, mime_type, body) VALUES (?, ?, ?, ?)'
        ).bind(key, offset / partBytes, httpMetadata.contentType, bytes.slice(offset, offset + partBytes)));
      }
      await db.batch(inserts);
    },

    async get(key) {
      if (!photoKey.test(key)) return null;
      const { results } = await db.prepare(
        'SELECT mime_type, body FROM trade_photo_parts WHERE photo_key = ? ORDER BY part'
      ).bind(key).all();
      if (!results.length) return null;
      return {
        body: new Blob(results.map(({ body }) => Uint8Array.from(body))),
        httpMetadata: { contentType: results[0].mime_type },
      };
    },

    async delete(keys) {
      if (!keys.length) return;
      await db.batch(keys.map((key) => db.prepare(
        'DELETE FROM trade_photo_parts WHERE photo_key = ?'
      ).bind(key)));
    },
  };
}
