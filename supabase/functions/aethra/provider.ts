export type Provider = "gemini" | "openai";

export function normalizeCommand(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const valueTrimmed = value.trim();
  if (!valueTrimmed) return null;
  const match = valueTrimmed.match(/^([/+][a-zA-Z0-9_-]+)/);
  return match ? match[1].toLowerCase() : null;
}

export function detectProvider(
  message: string,
  requestedProvider: unknown,
  explicitCommand: unknown,
  defaultProvider: Provider,
): { provider: Provider; cleanedMessage: string } {
  const normalizedProvider = typeof requestedProvider === "string"
    ? requestedProvider.trim().toLowerCase()
    : "";
  const explicit = normalizeCommand(explicitCommand);
  let provider: Provider = defaultProvider;
  if (normalizedProvider === "openai" || normalizedProvider === "chatgpt") {
    provider = "openai";
  }
  if (normalizedProvider === "gemini") provider = "gemini";
  let cleanedMessage = message.trim();

  if (explicit === "/chatgpt") provider = "openai";
  if (explicit === "/gemini") provider = "gemini";

  if (/^\/chatgpt(?:\s|$)/i.test(cleanedMessage)) {
    provider = "openai";
    cleanedMessage = cleanedMessage.replace(/^\/chatgpt\s*/i, "").trim();
  } else if (/^\/gemini(?:\s|$)/i.test(cleanedMessage)) {
    provider = "gemini";
    cleanedMessage = cleanedMessage.replace(/^\/gemini\s*/i, "").trim();
  }

  if (defaultProvider === "gemini") provider = "gemini";
  return { provider, cleanedMessage };
}
