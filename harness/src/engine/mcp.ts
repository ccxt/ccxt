import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { EventsClientExtension } from '@modelcontextprotocol/client/ext/events';
import type { McpServerConfig, McpView } from '../shared/types';

interface Connection {
  config: McpServerConfig;
  client?: Client;
  events?: EventsClientExtension;
  eventNames: string[];
  tools: any[];
  status: McpView['status'];
  error?: string;
}

/** Servers start with a short list of variables, never the whole environment, which may hold the user's other secrets. */
const childEnv = () =>
  Object.fromEntries(
    ['PATH', 'HOME', 'USER', 'LANG', 'TMPDIR', 'TEMP', 'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'SystemRoot', 'HTTPS_PROXY', 'HTTP_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE'].flatMap((k) =>
      process.env[k] ? [[k, process.env[k]!]] : [],
    ),
  );

const proxyEnv = (url: string | undefined): Record<string, string> => (url ? { HTTPS_PROXY: url, HTTP_PROXY: url, NO_PROXY: 'localhost,127.0.0.1,::1' } : {});

export class Mcp {
  private connections = new Map<string, Connection>();

  constructor(private changed: () => void, private secrets: (id: string) => Record<string, string>, private proxy: () => string | undefined = () => undefined) {}

  async sync(configs: McpServerConfig[]) {
    for (const [id, c] of this.connections) {
      const next = configs.find((x) => x.id === id);
      if (next && JSON.stringify(next) === JSON.stringify(c.config)) continue;
      this.connections.delete(id);
      void c.client?.close().catch(() => {});
    }
    await Promise.all(configs.filter((c) => !this.connections.has(c.id)).map((c) => this.connect(c)));
  }

  /** Programs read the proxy when they start, so they start again. Addresses pick it up by themselves. */
  async restartPrograms(configs: McpServerConfig[]) {
    await this.sync(configs.filter((c) => !c.command));
    await this.sync(configs);
  }

  private async connect(config: McpServerConfig) {
    const c: Connection = { config, tools: [], eventNames: [], status: 'connecting' };
    this.connections.set(config.id, c);
    this.changed();
    try {
      const events = new EventsClientExtension();
      const client = new Client({ name: 'ccxt-harness', version: '0.1.0' }, { extensions: [events] } as any);
      const secrets = this.secrets(config.id);
      const transport = config.url
        ? new StreamableHTTPClientTransport(new URL(config.url), { requestInit: { headers: secrets } })
        : new StdioClientTransport({ command: config.command!, args: config.args ?? [], env: { ...childEnv(), ...proxyEnv(this.proxy()), ...secrets }, stderr: 'ignore' });
      await client.connect(transport, { timeout: 60_000 });
      c.client = client;
      let cursor: string | undefined;
      do {
        const page: any = await client.listTools(cursor ? { cursor } : undefined);
        c.tools.push(...page.tools);
        cursor = page.nextCursor;
      } while (cursor);
      if (events.supported) {
        c.events = events;
        c.eventNames = (await events.list()).events.map((e: any) => e.name);
      }
      c.status = 'ready';
      client.onclose = () => {
        c.status = 'error';
        c.error = 'The server closed the connection';
        this.changed();
      };
    } catch (e: any) {
      c.status = 'error';
      c.error = String(e.message).slice(0, 300);
    }
    this.changed();
  }

  private get(name: string) {
    const c = this.connections.get(name) ?? [...this.connections.values()].find((x) => x.config.name.toLowerCase() === name.toLowerCase());
    if (!c) throw new Error(`No MCP server "${name}". Connected: ${[...this.connections.values()].map((x) => x.config.name).join(', ') || 'none'}`);
    if (c.status !== 'ready') throw new Error(`${c.config.name} is not ready: ${c.error ?? c.status}`);
    return c;
  }

  tools(server: string, query = '') {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return this.get(server).tools.filter((t) => !words.length || words.some((w) => `${t.name} ${t.description}`.toLowerCase().includes(w)));
  }

  tool(server: string, name: string) {
    const t = this.get(server).tools.find((x) => x.name === name);
    if (!t) throw new Error(`${server} has no tool "${name}"`);
    return t;
  }

  async call(server: string, name: string, args: Record<string, unknown>) {
    const result: any = await this.get(server).client!.callTool({ name, arguments: args }, { timeout: 120_000 });
    const text = (result.content ?? []).map((c: any) => (c.type === 'text' ? c.text : `[${c.type}]`)).join('\n');
    if (result.isError) throw new Error(text.slice(0, 2000));
    return text || (result.structuredContent ? JSON.stringify(result.structuredContent) : '');
  }

  async subscribe(server: string, event: string, args: Record<string, unknown> | undefined, onEvent: (text: string) => void) {
    const c = this.get(server);
    if (!c.events) throw new Error(`${c.config.name} does not offer MCP events`);
    const sub = await c.events.subscribe({ name: event, arguments: args });
    void (async () => {
      for await (const e of sub) onEvent(`${c.config.name} event ${event}: ${JSON.stringify(e.data).slice(0, 2000)}`);
    })().catch(() => {});
    return () => void sub.cancel().catch(() => {});
  }

  views(): McpView[] {
    return [...this.connections.values()].map((c) => ({ ...c.config, status: c.status, error: c.error, tools: c.tools.length, events: c.eventNames }));
  }

  async close() {
    await Promise.allSettled([...this.connections.values()].map((c) => c.client?.close()));
  }
}
