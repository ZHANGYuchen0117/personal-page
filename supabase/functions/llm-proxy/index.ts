// supabase/functions/llm-proxy/index.ts
//
// 前端唯一的 AI 入口。页面（assets/js/ai.js）把**整段提示词**放在
// { message } 里发过来，只要求按 OpenAI 的 SSE 格式一点点吐字：
//
//   data: {"choices":[{"delta":{"content":"你"}}]}
//   data: [DONE]
//
// 所以这里不做任何业务判断，只是转发 + 透传流。
// 提示词、资料、拒答规则都在前端（data.js），改内容不用重新部署本函数。
//
// 部署：
//   supabase functions deploy llm-proxy
// 需要的 Secrets（Dashboard → Edge Functions → Secrets）：
//   LLM_API_KEY   模型服务的 key
//   LLM_BASE_URL  可选，默认 https://api.openai.com/v1（任何 OpenAI 兼容服务都行）
//   LLM_MODEL     可选，默认 gpt-4o-mini
//
// 2026-12 事故记录：这个函数从来没进过仓库，项目一没就彻底找不回来。
// 以后改它，先改这里再部署。

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  // anon key 是公开的，这里只做「请求确实来自本站前端」的最低限度检查，
  // 真正的成本保护在模型服务那边的额度上。
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'missing token' }, 401);

  let message = '';
  try {
    const body = await req.json();
    message = String((body && body.message) || '').trim();
  } catch {
    return json({ error: 'bad json' }, 400);
  }
  if (!message) return json({ error: 'empty message' }, 400);
  if (message.length > 12000) return json({ error: 'message too long' }, 413);

  const apiKey = Deno.env.get('LLM_API_KEY');
  if (!apiKey) return json({ error: 'LLM_API_KEY not configured' }, 500);

  const baseUrl = (Deno.env.get('LLM_BASE_URL') || 'https://api.openai.com/v1').replace(/\/+$/, '');
  const model = Deno.env.get('LLM_MODEL') || 'gpt-4o-mini';

  let upstream: Response;
  try {
    upstream = await fetch(baseUrl + '/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + apiKey,
      },
      body: JSON.stringify({
        model,
        stream: true,
        temperature: 0.6,
        messages: [{ role: 'user', content: message }],
      }),
    });
  } catch (e) {
    console.error('[llm-proxy] upstream unreachable:', e);
    return json({ error: 'upstream unreachable' }, 502);
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '');
    console.error('[llm-proxy] upstream', upstream.status, detail.slice(0, 300));
    return json({ error: 'upstream ' + upstream.status }, 502);
  }

  // 原样透传 SSE；只是在结尾补一个 [DONE]，免得上游省略时前端一直等
  const upstreamBody = upstream.body;
  const stream = new ReadableStream({
    async start(controller) {
      const reader = upstreamBody.getReader();
      const decoder = new TextDecoder();
      let sawDone = false;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          const text = decoder.decode(value, { stream: true });
          if (text.indexOf('[DONE]') !== -1) sawDone = true;
          controller.enqueue(value);
        }
        if (!sawDone) {
          controller.enqueue(new TextEncoder().encode('data: [DONE]\n\n'));
        }
      } catch (e) {
        console.error('[llm-proxy] stream error:', e);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      ...CORS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
});
