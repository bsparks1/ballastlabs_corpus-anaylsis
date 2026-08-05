import Anthropic from "@anthropic-ai/sdk";
import { config } from "../config.js";

let client: Anthropic | null = null;

function getClient(): Anthropic {
  if (!client) {
    client = new Anthropic({ apiKey: config.anthropicApiKey });
  }
  return client;
}

export interface StructuredCallOptions {
  model: string;
  system: string;
  prompt: string;
  /** JSON-schema-shaped tool input schema. The call forces this tool. */
  schema: Record<string, unknown>;
  toolName: string;
  toolDescription: string;
  temperature?: number;
  maxTokens?: number;
}

/**
 * Forces Claude to respond via a single tool call whose input matches
 * `schema`, and returns the parsed input. This is the standard way to get
 * schema-constrained structured output from the Messages API — no freeform
 * JSON parsing, no "please respond with valid JSON" prompt-begging.
 */
export async function structuredCall<T>(
  opts: StructuredCallOptions
): Promise<T> {
  const anthropic = getClient();
  const res = await withRetry(() =>
    anthropic.messages.create({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 0,
      system: opts.system,
      messages: [{ role: "user", content: opts.prompt }],
      tools: [
        {
          name: opts.toolName,
          description: opts.toolDescription,
          input_schema: opts.schema as Anthropic.Tool.InputSchema,
        },
      ],
      tool_choice: { type: "tool", name: opts.toolName },
    })
  );

  const toolUse = res.content.find(
    (block): block is Anthropic.ToolUseBlock => block.type === "tool_use"
  );
  if (!toolUse) {
    throw new Error(
      `Model did not return the forced tool call "${opts.toolName}". Stop reason: ${res.stop_reason}`
    );
  }
  return toolUse.input as T;
}

export interface TextCallOptions {
  model: string;
  system: string;
  messages: { role: "user" | "assistant"; content: string }[];
  temperature?: number;
  maxTokens?: number;
}

/** Plain text completion — used for the live simulation turns. */
export async function textCall(opts: TextCallOptions): Promise<string> {
  const anthropic = getClient();
  const res = await withRetry(() =>
    anthropic.messages.create({
      model: opts.model,
      max_tokens: opts.maxTokens ?? 1024,
      temperature: opts.temperature ?? 1,
      system: opts.system,
      messages: opts.messages,
    })
  );
  return res.content
    .filter((b): b is Anthropic.TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("\n")
    .trim();
}

async function withRetry<T>(fn: () => Promise<T>, attempts = 3): Promise<T> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const retryable =
        err instanceof Anthropic.APIError &&
        (err.status === 429 || err.status === 529 || err.status === 500);
      if (!retryable || i === attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, i)));
    }
  }
  throw lastErr;
}
