import http from 'node:http';
import net from 'node:net';

/** An HTTP proxy that asks for a password and writes down where it was asked to go. `to` sends every host to one local port. */
export async function proxyServer(login?: string, to?: number) {
  const seen: string[] = [];
  const sockets = new Set<net.Socket>();
  const allowed = (h: http.IncomingHttpHeaders) => !login || h['proxy-authorization'] === `Basic ${Buffer.from(login).toString('base64')}`;
  const server = http.createServer((req, res) => {
    const url = new URL(req.url!);
    if (!allowed(req.headers)) return void res.writeHead(407).end();
    seen.push(url.host);
    req.pipe(http.request({ host: to ? '127.0.0.1' : url.hostname, port: to ?? (url.port || 80), path: url.pathname + url.search, method: req.method, headers: req.headers }, (r) => r.pipe(res.writeHead(r.statusCode!, r.headers))));
  });
  server.on('connect', (req, socket: net.Socket, head) => {
    socket.on('error', () => {});
    if (!allowed(req.headers)) return void socket.end('HTTP/1.1 407 Proxy Authentication Required\r\n\r\n');
    seen.push(req.url!);
    const at = req.url!.lastIndexOf(':');
    const out = net.connect(to ?? Number(req.url!.slice(at + 1)), to ? '127.0.0.1' : req.url!.slice(0, at), () => {
      socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      out.write(head);
      out.pipe(socket).pipe(out);
    });
    out.on('error', () => socket.destroy());
    socket.on('close', () => out.destroy());
  });
  server.on('connection', (s) => { sockets.add(s); s.on('close', () => sockets.delete(s)); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { seen, port: (server.address() as net.AddressInfo).port, close: () => new Promise<void>((r) => { server.close(() => r()); for (const s of sockets) s.destroy(); }) };
}
