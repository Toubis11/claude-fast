#!/usr/bin/env node

import { ClaudeFastClient } from "./client.js";

async function readStdin() {
  if (process.stdin.isTTY) return "";
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf8").trim();
}

const prompt = process.argv.slice(2).join(" ").trim() || await readStdin();
if (!prompt) {
  console.error("Usage: claude-fast \"your prompt\"  (or pipe text to claude-fast)");
  process.exit(64);
}

try {
  const client = new ClaudeFastClient();
  for await (const chunk of client.stream({
    messages: [{ role: "user", content: prompt }],
  })) {
    process.stdout.write(chunk);
  }
  process.stdout.write("\n");
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
