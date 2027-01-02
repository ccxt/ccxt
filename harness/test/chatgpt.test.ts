import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import http from 'node:http';
import { after, before, test } from 'node:test';
import { explain } from '../src/engine/agent/agent';
import { ChatGPT, type Tokens } from '../src/engine/agent/chatgpt';
import { makeProvider, type Message } from '../src/engine/agent/providers';
import type { ChatGPTAccount } from '../src/shared/types';

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
const jwt = (claims: object, key = privateKey) => {
  const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64(claims)}`;
  return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
};
let at: any;
/** What the pretend OpenAI answers, and what it was sent. */
const openai = { claims: {} as object, key: privateKey, scope: 'openid chatgpt.tokens.use.direct', refresh: [200, {}] as [number, object], forms: [] as Record<string, string>[], bodies: [] as any[], events: [] as object[] };
const server = http.createServer(async (req, res) => {
  let body = '';
  for await (const c of req) body += c;
  const json = (status: number, v: unknown) => res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(v));
  if (req.url === '/keys') return json(200, { keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'k1' }] });
  if (req.url === '/api/models') return json(200, { models: [{ slug: 'gpt-a', display_name: 'GPT A', visibility: 'list' }, { slug: 'old', visibility: 'hide' }], auth: req.headers.authorization });
  if (req.url === '/api/responses') {
    openai.bodies.push({ ...JSON.parse(body), auth: req.headers.authorization });
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    for (const e of openai.events) res.write(`event: ${(e as any).type}\ndata: ${JSON.stringify(e)}\n\n`);
    return void res.end();
  }
  const form = Object.fromEntries(new URLSearchParams(body));
  openai.forms.push(form);
  if (req.url === '/revoke') return json(200, {});
  if (form.grant_type === 'refresh_token') return json(...openai.refresh);
  json(200, { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600, scope: openai.scope, id_token: jwt(openai.claims, openai.key) });
});
before(async () => {
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as any).port}`;
  at = { issuer: 'https://issuer', authorize: `${base}/authorize`, token: `${base}/token`, revoke: `${base}/revoke`, keys: `${base}/keys`, api: `${base}/api` };
});
after(() => void server.close());

const make = (account?: ChatGPTAccount, tokens?: Tokens) => {
  const saved = { account, tokens };
  return { saved, gpt: new ChatGPT({ account: () => saved.account, tokens: () => saved.tokens, host: () => 'urn:uuid:h', save: (a, t) => Object.assign(saved, { account: a, tokens: t }) }, at) };
};
/** Plays the browser: reads the address and comes back to the app. */
const visit = async (gpt: ChatGPT, change: Record<string, string> = {}, claims: object = {}) => {
  const url = new URL(await gpt.start());
  const q = Object.fromEntries(url.searchParams);
  openai.claims = { iss: 'https://issuer', aud: 'oaiapp_1', sub: 'user-1', email: 'a@b.c', exp: Date.now() / 1000 + 600, nonce: q.nonce, ...claims };
  const back = new URL(q.redirect_uri);
  for (const [k, v] of Object.entries({ code: 'c', state: q.state, client_id: 'oaiapp_1', ...change })) if (v) back.searchParams.set(k, v);
  const res = await fetch(back);
  return { q, status: res.status };
};

test('ChatGPT sign-in registers, checks who answered, and keeps the tokens', async () => {
  const { gpt, saved } = make();
  const { q } = await visit(gpt);
  await gpt.finished();
  assert.equal(q.client_id, 'dynamic_agent_client');
  assert.match(q.redirect_uri, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/);
  const form = openai.forms.at(-1)!;
  assert.equal(form.client_id, 'oaiapp_1');
  assert.equal(crypto.createHash('sha256').update(form.code_verifier).digest('base64url'), q.code_challenge);
  assert.deepEqual(saved.account, { clientId: 'oaiapp_1', sub: 'user-1', email: 'a@b.c' });
  assert.equal(await gpt.token(), 'access-1');
  // Later sign-ins use the registration again.
  const again = await visit(gpt, { client_id: '' });
  await gpt.finished();
  assert.deepEqual([again.q.client_id, again.q.agent_name_hint], ['oaiapp_1', undefined]);
});

test('ChatGPT sign-in refuses anything that is not the answer it waits for', async () => {
  const refuse = async (why: RegExp, change?: Record<string, string>, claims?: object) => {
    const { gpt, saved } = make();
    await visit(gpt, change, claims);
    await assert.rejects(gpt.finished(), why);
    assert.equal(saved.tokens, undefined);
  };
  await refuse(/nonce/, {}, { nonce: 'other' });
  await refuse(/audience/, {}, { aud: 'other' });
  await refuse(/issuer/, {}, { iss: 'https://evil' });
  await refuse(/expired/, {}, { exp: 1 });
  await refuse(/did not come from OpenAI/, { iss: 'https://evil' });
  await refuse(/did not allow/, { error: 'access_denied', code: '' });
  await refuse(/registration/, { client_id: '' });
  openai.key = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey;
  await refuse(/signature/);
  openai.key = privateKey;
  openai.scope = 'openid';
  await refuse(/does not include/);
  openai.scope = 'openid chatgpt.tokens.use.direct';
  const { gpt } = make();
  assert.equal((await visit(gpt, { state: 'guess' })).status, 400, 'another page cannot answer');
  gpt.cancel();
  await assert.rejects(gpt.finished(), /cancelled/);
});

test('ChatGPT tokens renew once at a time, and end only when OpenAI says so', async () => {
  const old = { access: 'old', refresh: 'r1', expires: new Date(Date.now() + 60_000).toISOString() };
  const account = { clientId: 'oaiapp_1', sub: 'user-1' };
  let { gpt, saved } = make(account, old);
  openai.refresh = [500, {}];
  assert.equal(await gpt.token(), 'old', 'a passing fault keeps the token that still works');
  openai.refresh = [200, { access_token: 'new', refresh_token: 'r2', expires_in: 3600 }];
  const n = openai.forms.length;
  assert.deepEqual(await Promise.all([gpt.token(), gpt.token()]), ['new', 'new']);
  assert.equal(openai.forms.length, n + 1);
  assert.equal(saved.tokens!.refresh, 'r2');
  assert.equal(await gpt.signOut(), true);
  assert.equal(openai.forms.at(-1)!.token, 'r2');
  assert.deepEqual([saved.account, saved.tokens], [account, undefined]);
  ({ gpt, saved } = make(account, old));
  openai.refresh = [400, { error: 'invalid_grant' }];
  await assert.rejects(gpt.token(), /sign in again/);
  assert.equal(saved.tokens, undefined);
});

test('the ChatGPT plan runs tools, and gets its own thinking back', async () => {
  const provider = makeProvider({ id: 'chatgpt', name: '', kind: 'chatgpt', model: 'gpt-a' }, async () => 'access-1', at.api);
  assert.deepEqual(await provider.models(), [{ id: 'gpt-a', name: 'GPT A' }]);
  const items = [{ type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'x' }, { type: 'function_call', id: 'fc_1', status: 'completed', call_id: 'call_1', namespace: 'desk', name: 'price', arguments: '{"a":1}' }];
  openai.events = [...items.map((item, output_index) => ({ type: 'response.output_item.done', output_index, item })), { type: 'response.completed', response: { status: 'completed', output: [], usage: { input_tokens: 9, output_tokens: 2, input_tokens_details: { cached_tokens: 4 } } } }];
  const ask = (messages: Message[], onText = (_: string) => {}) => provider.run({ system: 'S', messages, tools: [{ name: 'price', description: 'd', schema: { type: 'object' } }], signal: new AbortController().signal, onText });
  const picture = { name: 'p.png', type: 'image/png', data: 'AA' };
  const first: Message[] = [{ role: 'user', text: 'hi', files: [picture as any] }];
  const reply = await ask(first);
  assert.deepEqual([reply.stop, reply.message.calls, reply.usage], ['tools', [{ id: 'call_1', name: 'price', args: { a: 1 } }], { input: 9, output: 2, cached: 4 }]);
  const sent = openai.bodies[0];
  assert.deepEqual([sent.store, sent.stream, sent.instructions, sent.auth, sent.tools[0].type, sent.tools[0].tools[0].name], [false, true, 'S', 'Bearer access-1', 'namespace', 'price']);
  assert.deepEqual(sent.input[0].content.map((c: any) => c.type), ['input_text', 'input_image']);
  for (const no of ['max_output_tokens', 'temperature', 'previous_response_id', 'metadata', 'user', 'truncation']) assert.ok(!(no in sent), no);
  openai.events = [{ type: 'response.output_text.delta', delta: 'done' }, { type: 'response.output_item.done', output_index: 0, item: { type: 'message', id: 'm', role: 'assistant', content: [{ type: 'output_text', text: 'done' }] } }, { type: 'response.completed', response: { status: 'completed' } }];
  let shown = '';
  const second = await ask([...first, reply.message, { role: 'tool', results: [{ id: 'call_1', text: '5' }] }], (d) => (shown += d));
  assert.deepEqual([shown, second.message.text, second.stop], ['done', 'done', 'end']);
  assert.deepEqual(openai.bodies[1].input.slice(1), [items[0], { type: 'function_call', call_id: 'call_1', namespace: 'desk', name: 'price', arguments: '{"a":1}' }, { type: 'function_call_output', call_id: 'call_1', output: '5' }]);
  // A conversation started with another provider goes on.
  await ask([{ role: 'user', text: 'x' }, { role: 'assistant', text: 'y', calls: [{ id: 'c', name: 'price', args: {} }], raw: { kind: 'anthropic', value: [] } }, { role: 'tool', results: [{ id: 'c', text: '' }] }]);
  assert.deepEqual(openai.bodies[2].input.map((i: any) => i.type ?? i.role), ['user', 'assistant', 'function_call', 'function_call_output']);
  openai.events = [{ type: 'response.failed', response: { error: { code: 'subscription_sharing_usage_limit_exceeded', message: 'm' } } }];
  await assert.rejects(ask(first), (e) => /usage limit/.test(explain(e)));
  openai.events = [{ type: 'response.output_text.delta', delta: 'ha' }];
  await assert.rejects(ask(first), /before it was complete/);
});
