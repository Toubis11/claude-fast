# claude-fast

`claude-fast` is a small Node.js client for the Claude Messages API. It reduces
repeated-request latency with an in-memory LRU cache and coalesces concurrent
requests for the same prompt. Streaming output starts as soon as Claude produces
text.

## Install

Requires Node.js 20 or newer.

```bash
npm install
```

Set `ANTHROPIC_API_KEY` in the environment.

## CLI

```bash
ANTHROPIC_API_KEY=... npm start -- "Explain this error"
printf "Summarize this" | ANTHROPIC_API_KEY=... npm start
```

## Library

```js
import { ClaudeFastClient } from "claude-fast";

const claude = new ClaudeFastClient();
const answer = await claude.complete({
  messages: [{ role: "user", content: "Make this function faster" }],
});

console.log(answer.text);
```

Streaming:

```js
for await (const text of claude.stream({
  messages: [{ role: "user", content: "Review this pull request" }],
})) {
  process.stdout.write(text);
}
```

## Speed behavior

- Exact repeated responses are served from cache within the configured TTL.
- Identical requests started at the same time share one API call.
- Streaming exposes response text as it arrives.
- Cache size and TTL can be configured through `ResponseCache`.

This package does not guarantee a fixed percentage speedup: real-world gains
depend on cache hit rate, network latency, model speed, and prompt length.
