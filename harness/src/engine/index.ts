import { Engine } from './engine';

/** Entry point of the engine process. Speaks { id, method, args } in and { id, result | error } or { event, payload } out. */
const parent = (process as any).parentPort;
const post = (message: unknown) => parent.postMessage(message);
let engine: Engine | undefined;

const redact = (text: string, secrets: string[]) => secrets.reduce((t, s) => t.split(s).join('[hidden]'), text);
let hidden: string[] = [];
const learn = (value: unknown) => {
  if (value && typeof value === 'object') for (const v of Object.values(value)) typeof v === 'string' ? v.length > 6 && hidden.push(v) : learn(v);
};

/** Some exchanges repeat the signed request in an error. Nothing leaves this process with a key in it. */
const send = (message: unknown) => post(hidden.length ? JSON.parse(redact(JSON.stringify(message), hidden.map((h) => JSON.stringify(h).slice(1, -1)))) : message);

parent.on('message', async ({ data }: any) => {
  if (data.start) {
    const { limits, ...keys } = data.start.secrets;
    learn(keys);
    engine = new Engine(data.start.dir, data.start.secrets, data.start.playbooks, (event, payload: any) => {
      // Renewed sign-ins go to the key store as they are. The main process does not pass them on.
      if (event === 'vault') {
        if (payload.name !== 'limits') learn(payload.values);
        return post({ vault: payload });
      }
      send({ event, payload: payload === undefined ? null : payload });
    }, { custom: data.start.custom, limits: data.start.limits });
    send({ event: 'ready', payload: null });
    return;
  }
  if (data.close) {
    await engine?.close();
    process.exit(0);
  }
  const { id, method, args, panel } = data;
  try {
    if (args?.secrets) learn(args.secrets);
    if (args?.key) learn({ key: args.key });
    if (!engine) throw new Error('The engine is still starting');
    let result: unknown;
    if (panel) result = await engine.panel(panel, method, args ?? {});
    else {
      if (!Object.hasOwn(engine.rpc, method)) throw new Error(`Unknown call ${method}`);
      result = await engine.rpc[method](args ?? {});
    }
    send({ id, result: result === undefined ? null : result });
  } catch (e: any) {
    send({ id, error: String(e?.message ?? e).slice(0, 1000) });
  }
});

process.on('unhandledRejection', (e) => console.error('unhandled', e));
