// PrePenny's site as a phone on a slow 4G signal reaches it, for the speed
// tests (step 4p, D719).
//
// **Over HTTP/2, as Cloudflare serves the live site.** Wrangler serves the
// files on this computer over HTTP/1.1, where a browser fetches at most 6
// files from a site at a time; Cloudflare serves every site over HTTP/2,
// where it asks for all of them at once over one connection. So the speed
// tests put this in front of Wrangler: the same files and headers, passed on
// unchanged, compressed as Wrangler compresses them. HTTP/2 in a browser
// needs https, so the front has a certificate of its own, made with openssl
// for 127.0.0.1 when it starts and thrown away after; the test browser is
// told to accept it.
//
// **Slow 4G, as one link.** With `slow4g` on, everything the phone downloads
// goes over one link with Lighthouse's own figures for slow 4G: 150 ms there
// and back, 1.6 Mbps down and 750 kbps up ("roughly the bottom 25% of 4G
// connections", Lighthouse's docs/throttling.md). Lighthouse's docs call
// Chrome's own setting, which delays each request on its own by 562.5 ms,
// the least accurate way; it also treats the page, the engine's worker and
// the offline helper as three separate connections, so they never compete
// for the signal as they do on a real phone, and it made the offline
// helper's 300 small files 7 times slower than the link itself allows. Here
// a new connection waits for its handshakes (2 round trips, as TCP and TLS
// 1.3 take), each request reaches the site half a round trip after it's
// sent, and every byte coming back shares one 1.6 Mbps link, half a round
// trip on its way.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { Agent, request } from 'node:http';
import {
  constants,
  createSecureServer,
  type Http2SecureServer,
  type IncomingHttpHeaders,
  type ServerHttp2Session,
  type ServerHttp2Stream,
} from 'node:http2';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Lighthouse's slow 4G: there and back, in milliseconds. */
export const SLOW_4G_ROUND_TRIP_MS = 150;
/** Lighthouse's slow 4G: 1.6 Mbps down, in bytes a millisecond. */
export const SLOW_4G_DOWN_BYTES_PER_MS = (1.6 * 1000 * 1000) / 8 / 1000;
/** Lighthouse's slow 4G: 750 kbps up, in bytes a millisecond. */
export const SLOW_4G_UP_BYTES_PER_MS = (750 * 1000) / 8 / 1000;

/** Headers HTTP/2 doesn't allow, which only make sense on one HTTP/1.1 connection. */
const ONE_CONNECTION_ONLY = new Set([
  'connection',
  'keep-alive',
  'proxy-connection',
  'transfer-encoding',
  'upgrade',
  'host',
]);

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * One link down to the phone: bytes leave in the order they're given, no
 * faster than the link carries them, and arrive half a round trip later.
 */
class Link {
  private freeAt = 0;
  private readonly bytesPerMs: number;
  private readonly delayMs: number;

  constructor(bytesPerMs: number, delayMs: number) {
    this.bytesPerMs = bytesPerMs;
    this.delayMs = delayMs;
  }

  /** When `bytes` given now will have arrived, in Date.now() time. */
  arrival(bytes: number): number {
    const now = Date.now();
    const leaves = Math.max(now, this.freeAt) + bytes / this.bytesPerMs;
    this.freeAt = leaves;
    return leaves + this.delayMs;
  }
}

export class Http2Front {
  readonly origin: string;
  /** Whether the phone's downloads go over slow 4G; switched between openings. */
  slow4g = false;
  private readonly server: Http2SecureServer;
  private readonly agent = new Agent({ keepAlive: true, maxSockets: 64 });
  private readonly folder: string;
  private down = new Link(SLOW_4G_DOWN_BYTES_PER_MS, SLOW_4G_ROUND_TRIP_MS / 2);
  private up = new Link(SLOW_4G_UP_BYTES_PER_MS, SLOW_4G_ROUND_TRIP_MS / 2);
  /** Each connection, once its handshakes are done. */
  private readonly ready = new WeakMap<ServerHttp2Session, Promise<void>>();
  private readonly sessions = new Set<ServerHttp2Session>();

  private constructor(server: Http2SecureServer, port: number, folder: string) {
    this.server = server;
    this.origin = `https://127.0.0.1:${port}`;
    this.folder = folder;
  }

  /** An HTTP/2 front at `port`, passing every request on to `upstream` (an http:// origin). */
  static async start(port: number, upstream: string): Promise<Http2Front> {
    const folder = mkdtempSync(join(tmpdir(), 'prepenny-http2-'));
    const key = join(folder, 'key.pem');
    const cert = join(folder, 'cert.pem');
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'ec',
        '-pkeyopt',
        'ec_paramgen_curve:prime256v1',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=127.0.0.1',
        '-addext',
        'subjectAltName=IP:127.0.0.1',
        '-keyout',
        key,
        '-out',
        cert,
      ],
      { stdio: 'ignore' },
    );
    const server = createSecureServer({
      key: readFileSync(key),
      cert: readFileSync(cert),
      allowHTTP1: false,
    });
    const front = new Http2Front(server, port, folder);
    const target = new URL(upstream);
    server.on('session', (session) => {
      front.sessions.add(session);
      session.on('close', () => front.sessions.delete(session));
      // A new connection's handshakes: TCP's, then TLS 1.3's, a round trip each.
      front.ready.set(session, front.slow4g ? wait(2 * SLOW_4G_ROUND_TRIP_MS) : Promise.resolve());
    });
    server.on('stream', (stream, headers) => void front.pass(stream, headers, target));
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => resolve());
    });
    return front;
  }

  /** Starts the link afresh, as after the phone has been off: nothing still on its way. */
  freshLink(): void {
    this.down = new Link(SLOW_4G_DOWN_BYTES_PER_MS, SLOW_4G_ROUND_TRIP_MS / 2);
    this.up = new Link(SLOW_4G_UP_BYTES_PER_MS, SLOW_4G_ROUND_TRIP_MS / 2);
  }

  private async pass(stream: ServerHttp2Stream, headers: IncomingHttpHeaders, target: URL) {
    const slow = this.slow4g;
    // From the start: the browser can call a download off while it waits on
    // the slow link, and its request to the site goes with it.
    let upstream: ReturnType<typeof request> | null = null;
    stream.on('error', () => upstream?.destroy());
    stream.on('close', () => upstream?.destroy());
    if (slow) {
      await this.ready.get(stream.session as ServerHttp2Session);
      // The request on its way up: about 500 bytes of headers.
      await wait(this.up.arrival(500) - Date.now());
    }
    const asked: Record<string, string | string[]> = {};
    for (const [name, value] of Object.entries(headers)) {
      if (name.startsWith(':') || ONE_CONNECTION_ONLY.has(name) || value === undefined) continue;
      asked[name] = value;
    }
    if (stream.destroyed || stream.closed) return;
    upstream = request(
      {
        host: target.hostname,
        port: target.port,
        method: headers[constants.HTTP2_HEADER_METHOD] as string,
        path: headers[constants.HTTP2_HEADER_PATH] as string,
        headers: { ...asked, host: target.host },
        agent: this.agent,
      },
      (answer) => {
        const back: Record<string, string | string[] | number> = {
          [constants.HTTP2_HEADER_STATUS]: answer.statusCode ?? 502,
        };
        for (const [name, value] of Object.entries(answer.headers)) {
          if (ONE_CONNECTION_ONLY.has(name) || value === undefined) continue;
          back[name] = value;
        }
        if (!slow) {
          if (stream.destroyed) return;
          stream.respond(back);
          answer.pipe(stream);
          return;
        }
        // The headers, then each piece of the body, down the one link in turn.
        const headersArrive = this.down.arrival(300);
        let sent = Promise.resolve(wait(headersArrive - Date.now())).then(() => {
          if (!stream.destroyed) stream.respond(back);
        });
        answer.on('data', (piece: Buffer) => {
          // A download called off takes no more of the link.
          if (stream.destroyed || stream.closed) return;
          const arrives = this.down.arrival(piece.length);
          sent = sent.then(async () => {
            await wait(arrives - Date.now());
            if (!stream.destroyed) stream.write(piece);
          });
        });
        answer.on('end', () => {
          sent = sent.then(() => {
            if (!stream.destroyed) stream.end();
          });
        });
      },
    );
    upstream.on('error', () => {
      if (stream.destroyed) return;
      if (!stream.headersSent) stream.respond({ ':status': 502 });
      stream.end();
    });
    stream.pipe(upstream);
  }

  async stop(): Promise<void> {
    for (const session of this.sessions) session.destroy();
    await new Promise<void>((resolve) => this.server.close(() => resolve()));
    this.agent.destroy();
    rmSync(this.folder, { recursive: true, force: true });
  }
}
