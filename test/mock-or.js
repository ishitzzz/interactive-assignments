import http from 'node:http';
// Mock OpenRouter: SSE streaming, 20/min limit, per-model profiles, response-cache header.
export function startMock({ scale = 10, rpm = 20, seed = 1, prof } = {}) {
  let s = seed; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; const hits = []; const stats = { total: 0, r429: 0 };
  prof ||= { 'm/fast': { med: 2500, p: 0.05 }, 'm/slow': { med: 20000, p: 0.15 }, 'm/flaky': { med: 4000, p: 0.4 }, 'm/dead': { med: 150000, p: 0 } };
  const srv = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    const now = Date.now(); stats.total++; while (hits.length && now - hits[0] > 60000 / scale) hits.shift();
    if (hits.length >= rpm) { stats.r429++; res.writeHead(429, { 'retry-after': '3', 'content-type': 'application/json' }); return res.end('{"error":{"message":"rate limit"}}'); }
    hits.push(now); const body = JSON.parse(b); const p = prof[body.model] || prof['m/fast']; const lat = (p.med * (0.6 + rnd() * 0.8)) / scale;
    const first = Math.min(lat, 400 / scale + 5);
    setTimeout(() => { if (rnd() < p.p) { res.writeHead(503, { 'content-type': 'application/json' }); return res.end('{"error":{"message":"overloaded"}}'); }
      res.writeHead(200, { 'content-type': 'text/event-stream' }); const chunks = ['{"ok":', 'true,', '"n":1}'];
      res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: chunks[0] } }] })}\n\n`);
      setTimeout(() => { for (const c of chunks.slice(1)) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`); res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 10, completion_tokens: 8 } })}\n\ndata: [DONE]\n\n`); res.end(); }, Math.max(0, lat - first)); }, first); }); });
  return new Promise((ok) => srv.listen(0, () => ok({ url: `http://127.0.0.1:${srv.address().port}/v1/chat/completions`, stats, close: () => { srv.closeAllConnections?.(); srv.close(); } })));
}
