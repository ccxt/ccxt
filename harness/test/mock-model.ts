import http from 'node:http';

export type Step = { text?: string; calls?: { name: string; args: unknown | ((last: string[]) => unknown) }[]; /** What it says it has read. */ tokens?: number; /** Refuses with this instead. */ fail?: { status: number; message: string } };

/** An OpenAI-compatible server that plays a script. Each user message containing a key starts that script. */
export async function mockModel(scripts: Record<string, Step[]>) {
  const requests: any[] = [];
  const server = http.createServer(async (req, res) => {
    if (req.url?.endsWith('/models')) return void res.setHeader('content-type', 'application/json').end(JSON.stringify({ object: 'list', data: [{ id: 'scripted', object: 'model' }] }));
    let body = '';
    for await (const c of req) body += c;
    const { messages, tools } = JSON.parse(body);
    requests.push({ messages, tools: tools?.length ?? 0, auth: req.headers.authorization });
    const at = messages.findLastIndex((m: any) => m.role === 'user' && Object.keys(scripts).some((k) => JSON.stringify(m.content).includes(k)));
    const script = scripts[Object.keys(scripts).find((k) => JSON.stringify(messages[at]?.content ?? '').includes(k)) ?? ''] ?? [];
    const since = messages.slice(at + 1);
    const step = script[since.filter((m: any) => m.role === 'assistant').length] ?? { text: 'Done.' };
    const results = since.filter((m: any) => m.role === 'tool').map((m: any) => String(m.content));
    if (step.fail) return void res.writeHead(step.fail.status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: { message: step.fail.message } }));
    res.setHeader('content-type', 'text/event-stream');
    const send = (delta: any, finish_reason: string | null = null, usage?: any) => res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 1, model: 'scripted', choices: [{ index: 0, delta, finish_reason }], usage })}\n\n`);
    for (const word of (step.text ?? '').split(/(?<= )/)) if (word) send({ role: 'assistant', content: word });
    step.calls?.forEach((c, index) => {
      const args = JSON.stringify(typeof c.args === 'function' ? c.args(results) : c.args);
      send({ tool_calls: [{ index, id: `call_${requests.length}_${index}`, type: 'function', function: { name: c.name, arguments: args.slice(0, 20) } }] });
      send({ tool_calls: [{ index, function: { arguments: args.slice(20) } }] });
    });
    send({}, step.calls ? 'tool_calls' : 'stop', { prompt_tokens: step.tokens ?? 100, completion_tokens: 10, total_tokens: (step.tokens ?? 100) + 10 });
    res.end('data: [DONE]\n\n');
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${(server.address() as any).port}/v1`, requests, close: () => server.close() };
}
