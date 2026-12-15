import {createServer} from 'node:http';
import {parseArgs} from 'node:util';
import {brotliCompressSync, gzipSync, constants as zc} from 'node:zlib';
import worker from '../dist/server/index.js';

const {values} = parseArgs({options:{host:{type:'string'},port:{type:'string'},strictPort:{type:'boolean'}}});
const port = Number(values.port || process.env.PORT || 3000);
const host = values.host || process.env.HOST || '127.0.0.1';

// Cache kompresi in-memory per (path + etag) agar aset teks (JS/CSS/HTML) ~70% lebih kecil tanpa overhead CPU ulang.
const compressedCache = new Map();
const isCompressible = ct => /^(?:text\/|application\/manifest\+json|application\/json)/i.test(String(ct || ''));

function negotiateBody(cacheKey, rawBuf, acceptEncoding) {
  const ae = String(acceptEncoding || '').toLowerCase();
  const mode = ae.includes('br') ? 'br' : ae.includes('gzip') ? 'gzip' : 'identity';
  if (mode === 'identity' || rawBuf.byteLength < 512) return { encoding: null, body: rawBuf };
  const fullKey = `${cacheKey}:${mode}`;
  if (compressedCache.has(fullKey)) return { encoding: mode, body: compressedCache.get(fullKey) };
  const out = mode === 'br'
    ? brotliCompressSync(rawBuf, { params: { [zc.BROTLI_PARAM_QUALITY]: 4 } })
    : gzipSync(rawBuf, { level: 6 });
  if (compressedCache.size > 120) compressedCache.clear();
  compressedCache.set(fullKey, out);
  return { encoding: mode, body: out };
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    // Portable installations authenticate owners directly with Supabase.
    if (url.pathname.startsWith('/api/') || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(404, {'Content-Type':'application/json'});
      res.end(JSON.stringify({error:'Gunakan login Google untuk membuka studio daring.'}));
      return;
    }
    const reqHeaders = req.headers['if-none-match'] ? {'if-none-match': String(req.headers['if-none-match'])} : {};
    const response = await worker.fetch(new Request(url, {method:req.method, headers:reqHeaders}), {});
    const outHeaders = Object.fromEntries(response.headers);
    if (response.status === 304 || req.method === 'HEAD') {
      res.writeHead(response.status, outHeaders);
      res.end();
      return;
    }
    const rawBuf = Buffer.from(await response.arrayBuffer());
    if (response.status === 200 && isCompressible(outHeaders['content-type'])) {
      const { encoding, body } = negotiateBody(url.pathname + ':' + (outHeaders.etag || ''), rawBuf, req.headers['accept-encoding']);
      outHeaders.vary = outHeaders.vary ? `${outHeaders.vary}, Accept-Encoding` : 'Accept-Encoding';
      if (encoding) {
        outHeaders['content-encoding'] = encoding;
        outHeaders['content-length'] = String(body.byteLength);
        res.writeHead(response.status, outHeaders);
        res.end(body);
        return;
      }
    }
    res.writeHead(response.status, outHeaders);
    res.end(rawBuf);
  } catch {
    res.writeHead(400);
    res.end();
  }
});
server.listen(port, host, () => console.log('Ruang Muse tersedia di http://' + host + ':' + server.address().port));
