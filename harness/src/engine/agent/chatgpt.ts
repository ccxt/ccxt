import crypto from 'node:crypto';
import http from 'node:http';
import type { ChatGPTAccount } from '../../shared/types';

/**
 * Sign in with ChatGPT, OpenAI's own flow for open-source apps that run on the user's computer.
 * It lets the app use the ChatGPT plan, and nothing else in the account.
 * https://developers.openai.com/siwc/token-sharing-open-source
 */
export const CHATGPT = {
  issuer: 'https://auth.openai.com',
  authorize: 'https://auth.openai.com/api/accounts/authorize',
  token: 'https://auth.openai.com/api/accounts/oauth/token',
  revoke: 'https://auth.openai.com/api/accounts/oauth/revoke',
  keys: 'https://auth.openai.com/.well-known/jwks.json',
  api: 'https://api.openai.com/v1',
};
export type Endpoints = typeof CHATGPT;

const PLAN = 'chatgpt.tokens.use.direct';
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN}`;
const SIGN_IN_AGAIN = 'Your ChatGPT sign-in has ended. Open Settings, AI, and sign in again.';
/** Codes that mean a refresh token will never work again. Anything else may be a passing fault. */
const ENDED = /invalid_grant|invalid_refresh_token|token_expired|refresh_token_(expired|invalidated|reused)/;

/** Kept encrypted with the other keys. Dates are text, like everything there. */
export type Tokens = Record<'access' | 'refresh' | 'expires', string>;

export class SignInEnded extends Error {
  constructor() {
    super(SIGN_IN_AGAIN);
  }
}

const random = () => crypto.randomBytes(32).toString('base64url');
const part = (jwt: string, i: number) => JSON.parse(Buffer.from(jwt.split('.')[i] ?? '', 'base64url').toString());

export interface ChatGPTHooks {
  account(): ChatGPTAccount | undefined;
  tokens(): Tokens | undefined;
  /** Saves both, or clears the tokens when they are undefined. */
  save(account: ChatGPTAccount, tokens: Tokens | undefined): void;
  /** One lasting random name for this computer, which OpenAI asks for. It says nothing about the user. */
  host(): string;
}

export class ChatGPT {
  private pending?: { cancel(): void; done: Promise<void> };
  private refreshing?: Promise<string>;

  constructor(private hooks: ChatGPTHooks, private at: Endpoints = CHATGPT) {}

  /** Starts a sign-in and gives the address to open in the browser. `finished` waits for the user to come back. */
  async start() {
    this.pending?.cancel();
    const known = this.hooks.account();
    const [state, nonce, verifier] = [random(), random(), random()];
    let settle!: { resolve(q: URLSearchParams): void; reject(e: Error): void };
    const answer = new Promise<URLSearchParams>((resolve, reject) => (settle = { resolve, reject }));
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      // Any page in the browser can call this address, so only the answer that carries our secret state counts.
      const ours = url.pathname === '/auth/callback' && url.searchParams.get('state') === state;
      const text = !ours ? 'This is not a sign-in that CCXT Harness started.' : url.searchParams.get('error') ? 'ChatGPT was not connected. You can close this page and go back to CCXT Harness.' : 'Done. You can close this page and go back to CCXT Harness.';
      res.writeHead(ours ? 200 : 400, { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'referrer-policy': 'no-referrer', connection: 'close' }).end(`<!doctype html><title>CCXT Harness</title><body style="font:18px system-ui;margin:20vh auto;max-width:28em;padding:0 1em"><p>${text}</p>`);
      if (ours) settle.resolve(url.searchParams);
    });
    await new Promise<void>((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const redirect = `http://127.0.0.1:${(server.address() as any).port}/auth/callback`;
    const timer = setTimeout(() => settle.reject(new Error('The sign-in took too long. Try again.')), 10 * 60_000);
    const done = answer.finally(() => {
      clearTimeout(timer);
      server.close();
    }).then((q) => this.finish(q, { known, nonce, verifier, redirect }));
    done.catch(() => {}); // reported by finished()
    this.pending = { done, cancel: () => settle.reject(new Error('The sign-in was cancelled.')) };
    const query = new URLSearchParams({
      client_id: known?.clientId ?? 'dynamic_agent_client', ...(!known && { agent_name_hint: 'CCXT Harness' }), ext_agent_host_id: this.hooks.host(),
      ...(known?.email && { login_hint: known.email }),
      response_type: 'code', redirect_uri: redirect, scope: SCOPES, resource: this.at.api, state, nonce,
      code_challenge_method: 'S256', code_challenge: crypto.createHash('sha256').update(verifier).digest('base64url'),
    });
    return `${this.at.authorize}?${query}`;
  }

  async finished() {
    if (!this.pending) throw new Error('No sign-in is waiting.');
    const { pending } = this;
    try {
      await pending.done;
    } finally {
      if (this.pending === pending) this.pending = undefined;
    }
  }

  cancel() {
    this.pending?.cancel();
  }

  private async finish(q: URLSearchParams, t: { known?: ChatGPTAccount; nonce: string; verifier: string; redirect: string }) {
    if (q.get('iss') && q.get('iss') !== this.at.issuer) throw new Error('The sign-in answer did not come from OpenAI.');
    if (q.get('error')) throw new Error(q.get('error') === 'access_denied' ? 'You did not allow the use of your ChatGPT plan, so nothing was connected.' : `ChatGPT refused the sign-in: ${String(q.get('error_description') ?? q.get('error')).slice(0, 200)}`);
    const issued = q.get('client_id') ?? undefined;
    if (t.known && issued && issued !== t.known.clientId) throw new Error('The answer belongs to another sign-in, so it was refused. Try again.');
    const clientId = t.known?.clientId ?? issued;
    const code = q.get('code');
    if (!clientId || clientId === 'dynamic_agent_client' || !code) throw new Error('OpenAI did not finish the registration. Try again.');
    const r = await this.post(this.at.token, { grant_type: 'authorization_code', client_id: clientId, code, code_verifier: t.verifier, redirect_uri: t.redirect, resource: this.at.api });
    const who = await this.verify(r.id_token, clientId, t.nonce);
    if (t.known && who.sub !== t.known.sub) throw new Error('You signed in with a different account. Sign out first to change accounts.');
    if (!String(r.scope ?? '').split(' ').includes(PLAN)) throw new Error('This sign-in does not include the use of your ChatGPT plan. Try again and allow it, or use an API key.');
    this.hooks.save({ clientId, sub: who.sub, email: who.email }, this.read(r));
  }

  private read(r: any, old?: Tokens): Tokens {
    if (!r.access_token) throw new Error('OpenAI sent no access token');
    return { access: r.access_token, refresh: r.refresh_token ?? old?.refresh ?? '', expires: new Date(Date.now() + (Number(r.expires_in) || 3600) * 1000).toISOString() };
  }

  private async verify(jwt: string, clientId: string, nonce: string) {
    const bad = (why: string) => new Error(`The sign-in could not be verified (${why}), so it was refused.`);
    if (typeof jwt !== 'string' || jwt.split('.').length !== 3) throw bad('no identity');
    const { alg, kid } = part(jwt, 0);
    if (alg !== 'RS256') throw bad('signature type');
    const { keys } = await (await fetch(this.at.keys, { signal: AbortSignal.timeout(20_000) })).json();
    const jwk = keys.find((k: any) => k.kid === kid && k.kty === 'RSA');
    const [head, body, signature] = jwt.split('.');
    if (!jwk || !crypto.verify('RSA-SHA256', Buffer.from(`${head}.${body}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(signature, 'base64url'))) throw bad('signature');
    const claims = part(jwt, 1);
    if (claims.iss !== this.at.issuer) throw bad('issuer');
    if (![claims.aud].flat().includes(clientId)) throw bad('audience');
    if (!(claims.exp * 1000 > Date.now() - 30_000)) throw bad('expired');
    if (claims.nonce !== nonce) throw bad('nonce');
    if (!claims.sub) throw bad('no account');
    return claims as { sub: string; email?: string };
  }

  private async post(url: string, form: Record<string, string>) {
    const res = await fetch(url, { method: 'POST', body: new URLSearchParams(form), signal: AbortSignal.timeout(30_000), redirect: 'error' });
    const text = await res.text();
    if (res.ok) return text ? JSON.parse(text) : {};
    let code = '';
    try {
      const b = JSON.parse(text);
      code = String(b.error?.code ?? b.error ?? b.code ?? '');
    } catch {
      // Not JSON. The status has to do.
    }
    throw Object.assign(new Error(`OpenAI refused the sign-in (${code || res.status})`), { code });
  }

  /** A token that is good for at least five minutes. Refreshes one at a time, because each refresh token works once. */
  async token(): Promise<string> {
    const now = this.hooks.tokens();
    if (!now?.access) throw new SignInEnded();
    if (Date.parse(now.expires) - Date.now() > 5 * 60_000) return now.access;
    this.refreshing ??= this.refresh(now).finally(() => (this.refreshing = undefined));
    return this.refreshing;
  }

  private async refresh(old: Tokens) {
    const account = this.hooks.account()!;
    try {
      const next = this.read(await this.post(this.at.token, { grant_type: 'refresh_token', client_id: account.clientId, refresh_token: old.refresh, resource: this.at.api }), old);
      if (this.hooks.tokens()?.refresh !== old.refresh) throw new SignInEnded(); // signed out meanwhile
      this.hooks.save(account, next);
      return next.access;
    } catch (e: any) {
      if (ENDED.test(e.code ?? '')) {
        if (this.hooks.tokens()?.refresh === old.refresh) this.hooks.save(account, undefined);
        throw new SignInEnded();
      }
      if (!(e instanceof SignInEnded) && Date.parse(old.expires) > Date.now() + 10_000) return old.access; // still good for a moment
      throw e;
    }
  }

  /** Ends the session at OpenAI too. Returns false when that could not be confirmed. */
  async signOut() {
    const [account, tokens] = [this.hooks.account(), this.hooks.tokens()];
    if (!account) return true;
    this.hooks.save(account, undefined);
    if (!tokens?.refresh) return true;
    for (let i = 0; i < 3; i++) {
      try {
        await this.post(this.at.revoke, { token: tokens.refresh, token_type_hint: 'refresh_token', client_id: account.clientId });
        return true;
      } catch {
        await new Promise((r) => setTimeout(r, 500 * 2 ** i));
      }
    }
    return false;
  }
}
