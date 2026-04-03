/**
 * ai-gateway-adapter.ts
 *
 * Adapts the company AI gateway (ai-gateway.wps.cn) to the OpenAI client
 * interface expected by Midscene's `createOpenAIClient` option.
 *
 * Key differences between the gateway API and OpenAI standard:
 *   Request  – content items use `content` field instead of `text`/`image_url.url`
 *            – extra root-level fields: `provider`, `base_llm_arguments`, etc.
 *   Response – choices use `text` field instead of `message.content`
 *
 * Configuration (all via environment variables, typically in .env):
 *   GATEWAY_URL              – full endpoint URL
 *   GATEWAY_API_KEY           – authorization token (no "Bearer" prefix)
 *   GATEWAY_INTENTION_CODE   – ai-gateway-intention-code header value
 *   GATEWAY_UID              – ai-gateway-uid header value
 *   GATEWAY_PRODUCT_NAME     – aigc-gateway-product-name header value
 *   GATEWAY_PROVIDER         – provider field in request body (default: "ali")
 *   GATEWAY_MODEL_NAME       – model name forwarded to the gateway
 *   GATEWAY_MODEL_FAMILY     – model family for Midscene SDK (default: "qwen3-vl")
 */

// ── Request conversion ──────────────────────────────────────────────────────

/**
 * OpenAI → Gateway content-item mapping:
 *   { type:'text',      text:'…' }                    → { type:'text',      content:'…' }
 *   { type:'image_url', image_url:{url:'data:…'} }    → { type:'image',     content:'data:…' }
 *   { type:'image_url', image_url:{url:'https://…'} } → { type:'image_url', content:'https://…' }
 */
function convertContentItem(item: Record<string, any>): Record<string, any> {
  if (item.type === 'text') {
    return { type: 'text', content: item.text ?? item.content ?? '' };
  }
  if (item.type === 'image_url') {
    const url: string = item.image_url?.url ?? item.content ?? '';
    return url.startsWith('data:')
      ? { type: 'image', content: url }
      : { type: 'image_url', content: url };
  }
  return item;
}

/**
 * Rebuild messages using the gateway's content format.
 * Plain-string content is wrapped in an array because the gateway
 * requires `content` to always be `[]ContentMultimodal`.
 */
function convertMessages(messages: any[]): any[] {
  return messages.map((msg) => ({
    role: msg.role,
    content: Array.isArray(msg.content)
      ? msg.content.map(convertContentItem)
      : [{ type: 'text', content: String(msg.content ?? '') }],
  }));
}

// ── SSE stream parsing ──────────────────────────────────────────────────────

/**
 * Read a SSE (Server-Sent Events) response and accumulate all chunks into
 * a single completed ChatCompletion-compatible object.
 *
 * SSE format: each event is prefixed with `data: `, terminated by a blank line.
 * The final event is `data: [DONE]`.
 */
async function consumeSSEStream(response: Response, modelName: string): Promise<any> {
  const text = await response.text();
  const chunks: any[] = [];

  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) continue;
    const payload = trimmed.slice(5).trim();
    if (payload === '[DONE]') break;
    try {
      chunks.push(JSON.parse(payload));
    } catch {
      // skip malformed chunks
    }
  }

  const contentParts: string[] = [];
  let finishReason = 'stop';
  let usage: any;
  let id = 'gateway-response';

  for (const chunk of chunks) {
    id = chunk.external_id ?? chunk.task_id ?? chunk.id ?? id;
    if (chunk.usage) usage = chunk.usage;

    for (const choice of chunk.choices ?? []) {
      const delta = choice.delta ?? choice;
      const text = delta.content ?? delta.text ?? '';
      if (text) contentParts.push(text);
      if (choice.finish_reason) finishReason = choice.finish_reason;
    }
  }

  return {
    id,
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: modelName,
    usage,
    choices: [{
      index: 0,
      finish_reason: finishReason,
      message: { role: 'assistant', content: contentParts.join('') },
    }],
  };
}

// ── Response normalization ───────────────────────────────────────────────────

/**
 * Normalize a non-streaming gateway response to OpenAI ChatCompletion format.
 * The gateway returns `choices[].text`; OpenAI uses `choices[].message.content`.
 */
function normalizeResponse(raw: any, modelName: string): any {
  return {
    id: raw.external_id ?? raw.task_id ?? 'gateway-response',
    object: 'chat.completion',
    created: Math.floor(Date.now() / 1000),
    model: modelName,
    usage: raw.usage,
    choices: (raw.choices ?? []).map((choice: any) => ({
      index: choice.index ?? 0,
      finish_reason: choice.finish_reason ?? 'stop',
      message: {
        role: 'assistant',
        content: choice.text ?? choice.message?.content ?? '',
      },
    })),
  };
}

/**
 * Wrap a completed response in a one-chunk async generator
 * so Midscene can consume it with `for await` when it requests streaming mode.
 */
async function* toFakeStream(completion: any): AsyncGenerator<any> {
  yield {
    id: completion.id,
    object: 'chat.completion.chunk',
    created: completion.created,
    model: completion.model,
    choices: [
      {
        index: 0,
        delta: {
          role: 'assistant',
          content: completion.choices?.[0]?.message?.content ?? '',
        },
        finish_reason: completion.choices?.[0]?.finish_reason ?? 'stop',
      },
    ],
  };
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Build a minimal OpenAI-compatible client that forwards every
 * `chat.completions.create` call to the company AI gateway.
 */
export function buildGatewayClient(opts: Record<string, unknown>) {
  const gatewayUrl =
    process.env.GATEWAY_URL ?? 'https://ai-gateway.wps.cn/api/v2/llm/multimodal';
  const authorization =
    (opts.openaiApiKey as string) ?? process.env.GATEWAY_API_KEY ?? '';
  const intentionCode = process.env.GATEWAY_INTENTION_CODE ?? '';
  const uid = process.env.GATEWAY_UID ?? '';
  const productName = process.env.GATEWAY_PRODUCT_NAME ?? '';
  const provider = process.env.GATEWAY_PROVIDER ?? 'ali';
  const modelName =
    (opts.modelName as string) ?? process.env.GATEWAY_MODEL_NAME ?? 'qwen3-vl-plus';

  return {
    chat: {
      completions: {
        create: async (params: any) => {
          const useStream = true;
          const body = {
            stream: useStream,
            messages: convertMessages(params.messages ?? []),
            provider,
            model: modelName,
            base_llm_arguments: {
              temperature: params.temperature ?? 0.3,
              top_p: 0.999,
              top_k: 250,
              stop: params.stop ?? [],
              max_tokens: params.max_tokens ?? 8192,
            },
            sec_text: { scene: '', from: '' },
            retry_strategy: { retry_count: 3, timeout: 120 },
          };

          const response = await fetch(gatewayUrl, {
            method: 'POST',
            headers: {
              'ai-gateway-intention-code': intentionCode,
              'ai-gateway-uid': uid,
              'aigc-gateway-product-name': productName,
              authorization,
              'content-type': 'application/json',
            },
            body: JSON.stringify(body),
          });

          if (!response.ok) {
            const errorText = await response.text();
            throw new Error(`AI Gateway responded with ${response.status}: ${errorText}`);
          }

          const openAIResponse = useStream
            ? await consumeSSEStream(response, modelName)
            : normalizeResponse(await response.json(), modelName);

          if (params.stream === true) {
            const stream = toFakeStream(openAIResponse);
            (stream as any).controller = new AbortController();
            return stream;
          }

          return openAIResponse;
        },
      },
    },
  };
}

/**
 * Return the `modelConfig` object required by Midscene when `createOpenAIClient`
 * is provided.
 */
export function gatewayModelConfig(): Record<string, string> {
  return {
    MIDSCENE_MODEL_NAME: process.env.GATEWAY_MODEL_NAME ?? 'qwen3-vl-plus',
    MIDSCENE_MODEL_FAMILY: process.env.GATEWAY_MODEL_FAMILY ?? 'qwen3-vl',
    MIDSCENE_MODEL_BASE_URL:
      process.env.GATEWAY_URL ?? 'https://ai-gateway.wps.cn/api/v2/llm/multimodal',
    MIDSCENE_MODEL_API_KEY: process.env.GATEWAY_API_KEY ?? '',
  };
}

// ── Auto-detection helpers ──────────────────────────────────────────────────

/**
 * Returns true when `GATEWAY_URL` is set, indicating the AI gateway
 * should be used instead of direct OpenAI-compatible endpoints.
 */
export function isGatewayConfigured(): boolean {
  return !!process.env.GATEWAY_URL;
}

/**
 * Build agent options that transparently wire up the gateway when configured.
 * Spread the result into any Midscene agent constructor's options:
 *
 * ```ts
 * const agent = new PlaywrightAgent(page, {
 *   ...getGatewayAgentOptions(),
 *   groupName,
 *   reportFileName,
 * });
 * ```
 *
 * When `GATEWAY_URL` is not set, returns an empty object (no-op).
 */
export function getGatewayAgentOptions(): Record<string, any> {
  if (!isGatewayConfigured()) return {};
  return {
    modelConfig: gatewayModelConfig(),
    createOpenAIClient: async (_instance: any, opts: Record<string, unknown>) =>
      buildGatewayClient(opts),
  };
}
