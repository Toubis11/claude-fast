import { ResponseCache } from "./cache.js";

const DEFAULT_MODEL = "claude-sonnet-4-5";

function stableSerialize(value) {
  if (Array.isArray(value)) return `[${value.map(stableSerialize).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) =>
      `${JSON.stringify(key)}:${stableSerialize(value[key])}`
    ).join(",")}}`;
  }
  return JSON.stringify(value);
}

export class ClaudeFastClient {
  constructor({
    apiKey = process.env.ANTHROPIC_API_KEY,
    model = process.env.CLAUDE_MODEL || DEFAULT_MODEL,
    maxTokens = 1024,
    baseUrl = "https://api.anthropic.com/v1",
    fetchImpl = globalThis.fetch,
    cache = new ResponseCache(),
    timeoutMs = 60_000,
  } = {}) {
    if (!apiKey) throw new Error("ANTHROPIC_API_KEY is required");
    if (!fetchImpl) throw new Error("This Node.js runtime does not provide fetch");

    this.apiKey = apiKey;
    this.model = model;
    this.maxTokens = maxTokens;
    this.baseUrl = baseUrl.replace(/\/$/, "");
    this.fetch = fetchImpl;
    this.cache = cache;
    this.timeoutMs = timeoutMs;
    this.inflight = new Map();
  }

  cacheKey(payload) {
    return stableSerialize({ model: this.model, ...payload });
  }

  async complete({ messages, system, maxTokens, temperature, ...options } = {}) {
    if (!Array.isArray(messages) || messages.length === 0) {
      throw new TypeError("messages must be a non-empty array");
    }

    const payload = {
      model: this.model,
      max_tokens: maxTokens ?? this.maxTokens,
      messages,
      ...(system !== undefined ? { system } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      ...options,
    };
    const key = this.cacheKey(payload);
    const cached = this.cache.get(key);
    if (cached) return cached;

    if (this.inflight.has(key)) return this.inflight.get(key);

    const request = this.request(payload).then((result) => {
      this.cache.set(key, result);
      return result;
    }).finally(() => {
      this.inflight.delete(key);
    });

    this.inflight.set(key, request);
    return request;
  }

  async request(payload) {
    const response = await this.fetch(`${this.baseUrl}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Claude API ${response.status}: ${body}`);
    }

    const json = await response.json();
    const text = Array.isArray(json.content)
      ? json.content.filter((block) => block.type === "text").map((block) => block.text).join("")
      : "";
    return { ...json, text };
  }

  async *stream({ messages, system, maxTokens, temperature, onDelta, ...options } = {}) {
    if (!Array.isArray(messages) || messages.length === 0) {
      throw new TypeError("messages must be a non-empty array");
    }

    const response = await this.fetch(`${this.baseUrl}/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": this.apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: maxTokens ?? this.maxTokens,
        messages,
        ...(system !== undefined ? { system } : {}),
        ...(temperature !== undefined ? { temperature } : {}),
        stream: true,
        ...options,
      }),
      signal: AbortSignal.timeout(this.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`Claude API ${response.status}: ${await response.text()}`);
    }
    if (!response.body) throw new Error("Claude API did not return a stream");

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf("\n\n");
      while (boundary !== -1) {
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        boundary = buffer.indexOf("\n\n");
        const dataLine = event.split("\n").find((line) => line.startsWith("data:"));
        if (!dataLine) continue;
        const data = dataLine.slice(5).trim();
        if (!data || data === "[DONE]") continue;

        const parsed = JSON.parse(data);
        if (parsed.type === "content_block_delta" && parsed.delta?.type === "text_delta") {
          const text = parsed.delta.text;
          onDelta?.(text);
          yield text;
        }
      }
    }
  }
}
