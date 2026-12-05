import { request } from 'node:http';
import { connect } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { start } from '../server/dev';
import { validateOutbound } from '../src/validate';

let srv: Awaited<ReturnType<typeof start>>;
beforeAll(async () => { srv = await start(0); });
afterAll(() => srv.close());

const raw = (method: string, path: string, body = '') => new Promise<{ status: number; text: string }>((ok, fail) => {
  const r = request({ host: '127.0.0.1', port: srv.port, method, path, headers: { 'content-type': 'application/json' } }, (res) => {
    let text = ''; res.on('data', (c) => (text += c)); res.on('end', () => ok({ status: res.statusCode!, text }));
  });
  r.on('error', fail); r.end(body);
});
const good = JSON.stringify({ dtiBand: '<18%', incomeBand: '55-85k', ageBand: '31-39', loanBand: '4-7L', tenureBand: '<=20y' });

describe('server trust boundary (regressions from the Dec 2026 audit)', () => {
  it("a long letter run cannot make validation quadratic (was 10 s for 80 KB)", () => {
    const t = performance.now();
    // 40 KB: linear code takes ~1 ms, the quadratic baseline ~2.5 s, so a regression fails here instead of hanging.
    expect(validateOutbound('/api/derived', { x: 'a'.repeat(40_000) }).ok).toBe(false);
    expect(performance.now() - t).toBeLessThan(200);
  });
  it('oversized bodies get 413 before being parsed', async () => {
    expect((await raw('POST', '/api/derived', 'x'.repeat(5000))).status).toBe(413);
  });
  it('non-POST gets 405, same as the Vercel functions', async () => {
    expect((await raw('GET', '/api/derived')).status).toBe(405);
    expect((await raw('GET', '/api/encrypted')).status).toBe(405);
  });
  it('a client that aborts mid-body does not take the server down', async () => {
    await new Promise<void>((done) => {
      const s = connect(srv.port, '127.0.0.1', () => {
        s.write('POST /api/derived HTTP/1.1\r\nHost: x\r\nContent-Type: application/json\r\nContent-Length: 1000\r\n\r\n{"dtiBand"');
        setTimeout(() => { s.destroy(); setTimeout(done, 50); }, 20);
      });
    });
    expect((await raw('POST', '/api/derived', good)).status).toBe(200);
  });
  it('static serving cannot escape dist/', async () => {
    expect((await raw('GET', '/%2e%2e/package.json')).status).toBe(404);
    expect((await raw('GET', '/../package.json')).status).toBe(404);
  });
});

describe('response headers', () => {
  it('the dev server sends the production security headers from vercel.json', async () => {
    const res = await new Promise<import('node:http').IncomingMessage>((ok) => request({ host: '127.0.0.1', port: srv.port, path: '/nope' }, ok).end());
    expect(res.headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(res.headers['content-security-policy']).toContain("connect-src 'self'");
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['strict-transport-security']).toMatch(/max-age=\d+/);
    res.resume();
  });
});
