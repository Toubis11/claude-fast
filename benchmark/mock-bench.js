import { ClaudeFastClient } from "../src/client.js";

const latencyMs = 50;
const fetchImpl = async () => {
  await new Promise((resolve) => setTimeout(resolve, latencyMs));
  return new Response(JSON.stringify({
    content: [{ type: "text", text: "benchmark answer" }],
  }), { status: 200 });
};

const client = new ClaudeFastClient({ apiKey: "benchmark", fetchImpl });
const payload = { messages: [{ role: "user", content: "same benchmark prompt" }] };

async function measure(label, action) {
  const started = performance.now();
  await action();
  const elapsed = performance.now() - started;
  console.log(`${label}: ${elapsed.toFixed(1)}ms`);
  return elapsed;
}

await measure("uncached", () => client.complete(payload));
await measure("cached", () => client.complete(payload));
