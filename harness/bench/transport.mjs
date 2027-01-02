// Compares calling CCXT inside our own process with calling it through the ccxt-mcp server over stdio.
// Order books come from the network either way, so the local overhead is measured on a cached call
// (market search), and the payload the model has to read is measured on both.
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import ccxt from 'ccxt';
import path from 'node:path';

const med = (a) => a.slice ().sort ((x, y) => x - y)[Math.floor (a.length / 2)];
const p95 = (a) => a.slice ().sort ((x, y) => x - y)[Math.floor (a.length * 0.95)];
const time = async (n, f) => { const out = []; for (let i = 0; i < n; i++) { const s = performance.now (); await f (); out.push (performance.now () - s); } return out; };
const row = (name, a) => console.log (`${name.padEnd (44)} median ${med (a).toFixed (3).padStart (9)} ms   p95 ${p95 (a).toFixed (3).padStart (9)} ms   n=${a.length}`);

const ex = new ccxt.okx ();
await ex.loadMarkets ();
const server = path.resolve ('node_modules/ccxt-mcp/js/server.js');
const t0 = performance.now ();
const client = new Client ({ name: 'bench', version: '1' });
await client.connect (new StdioClientTransport ({ command: process.execPath, args: [ server ], stderr: 'ignore', env: process.env }));
console.log (`ccxt-mcp start-up: ${(performance.now () - t0).toFixed (0)} ms`);
const { tools } = await client.listTools ();
console.log (`ccxt-mcp tool definitions: ${tools.length} tools, ${JSON.stringify (tools).length} characters (about ${Math.round (JSON.stringify (tools).length / 4)} tokens on every model call, before caching)`);
const call = async (name, args) => { const r = await client.callTool ({ name, arguments: args }, { timeout: 60000 }); if (r.isError) throw new Error (JSON.stringify (r.content).slice (0, 400)); return r; };
await call ('search_markets', { exchange: 'okx', query: 'BTC/USDT', limit: 5 });
row ('market lookup, in process', await time (300, async () => ex.market ('BTC/USDT')));
row ('market lookup, through ccxt-mcp', await time (300, () => call ('search_markets', { exchange: 'okx', query: 'BTC/USDT', limit: 5 })));
// ccxt-mcp caches books for a moment, so every request asks for a different market
const symbols = Object.values (ex.markets).filter ((m) => m.spot && m.active && m.quote === 'USDT').slice (0, 40).map ((m) => m.symbol);
let i = 0;
row ('order book from OKX, in process', await time (20, () => ex.fetchOrderBook (symbols[i++], 5)));
row ('order book from OKX, through ccxt-mcp', await time (20, () => call ('get_orderbook', { exchange: 'okx', symbol: symbols[i++], limit: 5 })));
const pro = new ccxt.pro.okx ();
await pro.watchOrderBook ('BTC/USDT');
row ('order book already streaming, in process', await time (1000, async () => pro.orderbooks['BTC/USDT'].asks[0]));
await pro.close ();
await client.close ();
process.exit ();
