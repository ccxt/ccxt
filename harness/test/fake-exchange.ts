import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Engine, PAPER_LIMITS } from '../src/engine/engine';
import { mockModel, type Step } from './mock-model';

const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

/** The whole engine on a fake exchange, with a scripted AI. */
export async function wholeApp(open: { close(): unknown }[], scripts: Record<string, Step[]>, ai = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'guard-'));
  const events: [string, any][] = [];
  const engine = new Engine(dir, {}, path.join(import.meta.dirname, '../playbooks'), (e, p) => events.push([e, p]));
  const mock = await mockModel(scripts);
  open.push(engine, mock);
  if (ai) engine.rpc.saveProvider({ provider: { id: 'm', name: 'm', kind: 'openai', baseUrl: mock.url, model: 'scripted' }, secrets: { apiKey: 'k' } });
  for (const a of [...engine.settings.accounts]) await engine.rpc.removeAccount({ id: a.id });
  let price = 100;
  const feeds = new Set<(t: any) => void>();
  Object.assign(engine.markets, {
    market: async (_: string, symbol: string) => ({ symbol, base: 'BTC', quote: 'USDT', taker: 0.001, maker: 0.001, limits: {} }),
    read: async () => ({ bids: [[price * 0.999, 1000]], asks: [[price, 1000]], time: Date.now() }),
    age: () => 0, usd: async (_: string, a: string) => (a === 'USDT' ? 1 : price),
    listen: (_: any, cb: any) => { feeds.add(cb); cb({ last: price }); return () => feeds.delete(cb); },
  });
  const orders = new Map<string, any>();
  const broker: any = {
    place: async (o: any) => { const id = `x${orders.size + 1}`; orders.set(id, { ...o, exchangeId: id, status: 'open', filled: 0, feeUsd: 0, time: 1 }); return { exchangeId: id, status: 'open', filled: 0, feeUsd: 0 }; },
    cancel: async (id: string) => void (orders.get(id).status = 'canceled'),
    status: async (id: string) => { const { status, filled, average } = orders.get(id); return { exchangeId: id, status, filled, average, feeUsd: 0 }; },
    state: async () => ({ balances: [{ asset: 'USDT', total: 1000, free: 1000 }], positions: [], open: [...orders.values()].filter((o) => o.status === 'open') }), close: async () => {},
  };
  const config = { id: 'demo', name: 'Demo', exchange: 'okx', env: 'sandbox' as const, limits: PAPER_LIMITS };
  engine.settings.accounts.push(config);
  engine.orders.accounts.set('demo', { config, broker, refreshed: 0 });
  await engine.orders.refresh('demo');
  const e = engine as any;
  const tell = async (later = 5000) => { e.tellEvents(Date.now() + later); for (let i = 0; i < 300; i++) { await tick(10); if (![...e.agents.values()].some((a: any) => a.busy)) return; } throw new Error('the agent did not finish'); };
  const buy = (origin: any = { kind: 'agent', label: 'AI' }) => engine.orders.submit([{ account: 'Demo', symbol: 'BTC/USDT', side: 'buy', type: 'limit', amount: 1, price: 99 }], origin);
  const fill = async (id = 'x1') => { Object.assign(orders.get(id), { status: 'filled', filled: 1, average: 99 }); await engine.orders.refresh('demo'); };
  return { dir, engine, mock, orders, broker, tell, buy, fill, e, move: (p: number) => { price = p; for (const f of [...feeds]) f({ last: p }); }, notices: () => events.filter(([n]) => n === 'notice').map(([, p]) => p), said: () => JSON.stringify(mock.requests.at(-1)?.messages ?? '') };
}
