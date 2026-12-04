import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolveFixtureRequest, type FixtureSite } from '../transport.js';

export interface RunningServer {
  url: string;
  server: Server;
  close(): Promise<void>;
}

/**
 * Serve a fixture over real HTTP so any crawler, browser or Playwright test can rehearse against it.
 * Requests are answered as if they arrived on `site.origin`; check them with `aliases: [site.origin]`.
 */
export function serveFixture(site: FixtureSite, options: { port?: number; host?: string } = {}): Promise<RunningServer> {
  const server = createServer((req, res) => {
    const target = new URL(req.url ?? '/', site.origin).href;
    try {
      const answer = resolveFixtureRequest(site, target);
      res.writeHead(answer.status, answer.headers);
      res.end(req.method === 'HEAD' ? undefined : (answer.body ?? ''));
    } catch (err) {
      res.writeHead(502, { 'content-type': 'text/plain' });
      res.end(err instanceof Error ? err.message : String(err));
    }
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', () => {
      const { port, address } = server.address() as AddressInfo;
      resolve({
        url: `http://${address.includes(':') ? `[${address}]` : address}:${port}`,
        server,
        close: () => new Promise((r) => server.close(() => r())),
      });
    });
  });
}
