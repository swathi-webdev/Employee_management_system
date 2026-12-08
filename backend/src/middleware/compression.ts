import zlib from 'node:zlib';
import { NextFunction, Request, Response } from 'express';

const MIN_COMPRESS_BYTES = 1024;
const COMPRESSIBLE_CONTENT_TYPE = /^(text\/|application\/(json|javascript|xml|x-javascript))/i;

/**
 * Lightweight gzip/deflate response compression middleware using Node's built-in zlib.
 * Skips Server-Sent Events (SSE) and tiny payloads so streaming stays unbuffered.
 */
export function compressionMiddleware(req: Request, res: Response, next: NextFunction) {
  if (req.method === 'HEAD' || req.path.endsWith('/notifications/stream')) {
    return next();
  }

  const acceptEncoding = req.headers['accept-encoding'];
  const encodingHeader = Array.isArray(acceptEncoding)
    ? acceptEncoding.join(',')
    : (acceptEncoding ?? '');

  const encoding: 'gzip' | 'deflate' | null = /\bgzip\b/i.test(encodingHeader)
    ? 'gzip'
    : /\bdeflate\b/i.test(encodingHeader)
      ? 'deflate'
      : null;

  if (!encoding) {
    return next();
  }

  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);
  const chunks: Buffer[] = [];
  let decided = false;
  let passthrough = false;

  const shouldBypass = (): boolean => {
    if (res.statusCode === 204 || res.statusCode === 304) return true;
    if (res.getHeader('Content-Encoding')) return true;
    const contentType = String(res.getHeader('Content-Type') ?? '');
    if (contentType.includes('text/event-stream')) return true;
    if (contentType && !COMPRESSIBLE_CONTENT_TYPE.test(contentType)) return true;
    return false;
  };

  const toBuffer = (chunk: unknown, enc?: BufferEncoding): Buffer | null => {
    if (chunk === undefined || chunk === null) return null;
    if (Buffer.isBuffer(chunk)) return chunk;
    if (chunk instanceof Uint8Array) return Buffer.from(chunk);
    if (typeof chunk === 'string') return Buffer.from(chunk, enc ?? 'utf8');
    return Buffer.from(String(chunk), enc ?? 'utf8');
  };

  res.write = function patchedWrite(
    chunk: unknown,
    encodingOrCb?: BufferEncoding | ((error?: Error | null) => void),
    cb?: (error?: Error | null) => void
  ): boolean {
    if (!decided) {
      decided = true;
      passthrough = shouldBypass();
    }
    if (passthrough) {
      return originalWrite(
        chunk as never,
        encodingOrCb as never,
        cb as never
      );
    }

    const bufEncoding = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
    const callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;
    const buf = toBuffer(chunk, bufEncoding);
    if (buf) chunks.push(buf);
    callback?.(null);
    return true;
  };

  res.end = function patchedEnd(
    chunk?: unknown,
    encodingOrCb?: BufferEncoding | (() => void),
    cb?: () => void
  ): Response {
    let dataChunk = chunk;
    let bufEncoding = typeof encodingOrCb === 'string' ? encodingOrCb : undefined;
    let callback = typeof encodingOrCb === 'function' ? encodingOrCb : cb;

    if (typeof chunk === 'function') {
      callback = chunk as () => void;
      dataChunk = undefined;
      bufEncoding = undefined;
    }

    if (!decided) {
      decided = true;
      passthrough = shouldBypass();
    }

    if (passthrough) {
      return originalEnd(chunk as never, encodingOrCb as never, cb as never);
    }

    const tail = toBuffer(dataChunk, bufEncoding);
    if (tail) chunks.push(tail);

    const payload = chunks.length === 1 ? chunks[0] : Buffer.concat(chunks);
    if (payload.length < MIN_COMPRESS_BYTES || res.headersSent) {
      return originalEnd(payload, callback);
    }

    const compressFn = encoding === 'gzip' ? zlib.gzip : zlib.deflate;
    compressFn(payload, { level: zlib.constants.Z_BEST_SPEED }, (err, compressed) => {
      if (err || res.headersSent) {
        originalEnd(payload, callback);
        return;
      }
      res.removeHeader('Content-Length');
      res.setHeader('Content-Encoding', encoding);
      res.vary('Accept-Encoding');
      originalEnd(compressed, callback);
    });

    return res;
  };

  next();
}
