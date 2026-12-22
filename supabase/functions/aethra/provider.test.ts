import { detectProvider } from "./provider.ts";

function assertEqual<T>(actual: T, expected: T): void {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

Deno.test("admins default to OpenAI", () => {
  assertEqual(detectProvider("Explain this", null, null, "openai"), {
    provider: "openai",
    cleanedMessage: "Explain this",
  });
});

Deno.test("admins can select Gemini for a request", () => {
  assertEqual(detectProvider("/gemini Explain this", null, null, "openai"), {
    provider: "gemini",
    cleanedMessage: "Explain this",
  });
  assertEqual(detectProvider("Explain this", "gemini", null, "openai"), {
    provider: "gemini",
    cleanedMessage: "Explain this",
  });
});

Deno.test("members cannot select OpenAI with provider or command overrides", () => {
  assertEqual(detectProvider("Explain this", "openai", null, "gemini"), {
    provider: "gemini",
    cleanedMessage: "Explain this",
  });
  assertEqual(detectProvider("Explain this", null, "/chatgpt", "gemini"), {
    provider: "gemini",
    cleanedMessage: "Explain this",
  });
  assertEqual(detectProvider("/chatgpt Explain this", null, null, "gemini"), {
    provider: "gemini",
    cleanedMessage: "Explain this",
  });
});

Deno.test("Cornell formatting does not override the selected provider", () => {
  assertEqual(detectProvider("Create notes", null, "/cornell", "openai"), {
    provider: "openai",
    cleanedMessage: "Create notes",
  });
  assertEqual(detectProvider("Create notes", "gemini", "/cornell", "openai"), {
    provider: "gemini",
    cleanedMessage: "Create notes",
  });
});
