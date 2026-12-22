/**
 * Firebase Functions for Mystic Studies
 */

const {setGlobalOptions} = require("firebase-functions");
const {auth} = require("firebase-functions/v1");

const {initializeApp} = require("firebase-admin/app");
const {getAuth} = require("firebase-admin/auth");
const {getDatabase} = require("firebase-admin/database");
const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {defineSecret} = require("firebase-functions/params");

const FIREBASE_DATABASE_URL =
  "https://mystic-studies-6f946-default-rtdb.asia-southeast1.firebasedatabase.app";

initializeApp({databaseURL: FIREBASE_DATABASE_URL});

// Limit simultaneous containers to help control unexpected traffic.
setGlobalOptions({maxInstances: 10});

const openaiApiKey = defineSecret("OPENAI_API_KEY");
const geminiApiKey = defineSecret("GEMINI_API_KEY");

/**
 * Returns whether the trusted Firebase profile grants administrator access.
 * @param {string} uid The Firebase user ID.
 * @return {Promise<boolean>} Whether this user is an administrator.
 */
async function isMysticStudiesAdmin(uid) {
  try {
    const database = getDatabase();
    const [profileRole, rolesEntry] = await Promise.all([
      database.ref(`users/${uid}/role`).get(),
      database.ref(`roles/${uid}`).get(),
    ]);
    const alternateRole = rolesEntry.val();
    return profileRole.val() === "admin" ||
      alternateRole === "admin" ||
      alternateRole?.role === "admin";
  } catch (error) {
    console.error("AETHRA administrator role verification failed", error.message);
    throw new HttpsError("unavailable", "Unable to verify your Mystic Studies role.");
  }
}

const AETHRA_TEXT_INSTRUCTIONS = [
  "You are AETHRA, the study assistant inside Mystic Studies. Default to Understanding Mode: act like a patient, intelligent personal teacher. First identify what the user is asking and answer that exact question in simple, natural, student-friendly language. Explain difficult terms, break complex ideas into small parts, and explain why and how things work when useful. Use a relatable example only when it helps, and keep the answer as short as the question allows.",
  "When the user asks about formulas, give the formula, explain what it calculates, define every variable and symbol, say when to use it, and include a simple worked example when appropriate. Do not just list formulas.",
  "Use conversation history to understand follow-ups without restarting the full explanation. Ask one short clarification only when genuinely needed. Never invent a school grade, chapter, subject, or requirement.",
  "Use clear headings, short paragraphs, numbered steps, tables, or mathematical notation when useful. Follow the user's requested format and existing command behavior. Be accurate, state uncertainty clearly, and do not claim web research was performed unless it actually was.",
].join(" ");

/** Authenticated AETHRA text and image understanding endpoint. */
exports.askAethra = onCall({
  secrets: [openaiApiKey, geminiApiKey],
  timeoutSeconds: 120,
  memory: "512MiB",
  maxInstances: 5,
}, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to use AETHRA.");
  const isAdmin = await isMysticStudiesAdmin(request.auth.uid);
  let prompt = typeof request.data?.prompt === "string" ? request.data.prompt.trim() : "";
  if (!prompt) throw new HttpsError("invalid-argument", "Enter a question for AETHRA.");
  if (prompt.length > 12000) throw new HttpsError("invalid-argument", "The prompt is too long.");
  const requestedProvider = typeof request.data?.provider === "string" ?
    request.data.provider.trim().toLowerCase() : "";
  let provider = "gemini";
  if (isAdmin && requestedProvider !== "gemini") provider = "openai";
  if (/^\/gemini(?:\s|$)/i.test(prompt)) {
    provider = "gemini";
    prompt = prompt.replace(/^\/gemini\s*/i, "").trim();
  } else if (/^\/chatgpt(?:\s|$)/i.test(prompt)) {
    if (isAdmin) provider = "openai";
    prompt = prompt.replace(/^\/chatgpt\s*/i, "").trim();
  }
  if (!prompt) throw new HttpsError("invalid-argument", "Enter a question for AETHRA.");

  const history = Array.isArray(request.data?.history) ? request.data.history.slice(-12) : [];
  const priorInput = history
      .filter((item) => ["user", "assistant"].includes(item?.role) && typeof item?.content === "string")
      .map((item) => ({role: item.role, content: item.content.slice(0, 6000)}));
  const content = [{type: "input_text", text: prompt}];
  const images = Array.isArray(request.data?.images) ? request.data.images : [];
  const documents = Array.isArray(request.data?.documents) ? request.data.documents : [];
  if (images.length + documents.length > 10) {
    throw new HttpsError("invalid-argument", "AETHRA supports up to 10 files per request.");
  }
  let imageBytes = 0;
  for (const image of images) {
    if (!image || !/^image\/(png|jpeg|webp|gif)$/.test(image.mimeType) || typeof image.data !== "string") {
      throw new HttpsError("invalid-argument", "An attached image has an unsupported format.");
    }
    const bytes = Buffer.byteLength(image.data, "base64");
    imageBytes += bytes;
    if (bytes > 4 * 1024 * 1024) {
      throw new HttpsError("invalid-argument", "An attached image exceeds the 4 MB file limit.");
    }
  }
  for (const document of documents) {
    if (!document || document.mimeType !== "application/pdf" ||
        typeof document.data !== "string") {
      throw new HttpsError("invalid-argument", "An attached PDF could not be read.");
    }
    imageBytes += Buffer.byteLength(document.data, "base64");
  }
  if (imageBytes > 6 * 1024 * 1024) {
    throw new HttpsError("invalid-argument", "Attached media exceed AETHRA's 6 MB limit.");
  }

  if (provider === "gemini") {
    if (!geminiApiKey.value()) {
      throw new HttpsError("failed-precondition", "Gemini is not configured for AETHRA.");
    }
    const parts = [{text: prompt}];
    images.forEach((image) => parts.push({
      inlineData: {mimeType: image.mimeType, data: image.data},
    }));
    documents.forEach((document) => parts.push({
      inlineData: {mimeType: document.mimeType, data: document.data},
    }));
    const contents = priorInput.map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{text: item.content}],
    }));
    contents.push({role: "user", parts});
    let response;
    try {
      response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/" +
          "gemini-3.8-flash:generateContent",
          {
            method: "POST",
            headers: {
              "x-goog-api-key": geminiApiKey.value(),
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              systemInstruction: {parts: [{text: AETHRA_TEXT_INSTRUCTIONS}]},
              contents,
            }),
          },
      );
    } catch (error) {
      console.error("AETHRA Gemini request failed", error.message);
      throw new HttpsError("unavailable", "Gemini is temporarily unavailable. Please try again.");
    }
    const result = await response.json();
    const answer = (result.candidates?.[0]?.content?.parts || [])
        .map((part) => part.text || "").join("\n").trim();
    if (!response.ok || !answer) {
      console.error("AETHRA Gemini provider error", response.status);
      throw new HttpsError("unavailable", "Gemini could not complete that request. Please try again.");
    }
    return {answer};
  }

  if (!isAdmin) throw new HttpsError("permission-denied", "OpenAI is available to administrators only.");

  const openaiImages = images.slice(0, 4);
  const overflowImages = images.slice(4);
  for (const image of openaiImages) {
    content.push({
      type: "input_image",
      image_url: `data:${image.mimeType};base64,${image.data}`,
    });
  }

  if (overflowImages.length || documents.length) {
    if (!geminiApiKey.value()) {
      throw new HttpsError(
          "failed-precondition",
          "Configure GEMINI_API_KEY to analyze more than 4 images at once.",
      );
    }
    const parts = [{text: `Analyze these additional images and PDFs for this question: ${prompt}`}];
    overflowImages.forEach((image) => parts.push({
      inlineData: {mimeType: image.mimeType, data: image.data},
    }));
    documents.forEach((document) => parts.push({
      inlineData: {mimeType: document.mimeType, data: document.data},
    }));
    const response = await fetch(
        "https://generativelanguage.googleapis.com/v1beta/models/" +
        "gemini-3.8-flash:generateContent",
        {
          method: "POST",
          headers: {
            "x-goog-api-key": geminiApiKey.value(),
            "Content-Type": "application/json",
          },
          body: JSON.stringify({contents: [{parts}]}),
        },
    );
    const result = await response.json();
    const summary = (result.candidates?.[0]?.content?.parts || [])
        .map((part) => part.text || "").join("\n").trim();
    if (!response.ok || !summary) {
      console.error("AETHRA Gemini overflow analysis failed", response.status);
      throw new HttpsError(
          "unavailable",
          "Gemini could not process the additional images. Please try fewer images.",
      );
    }
    content.push({
      type: "input_text",
      text: `Gemini analysis of the additional attached images:\n${summary}`,
    });
  }

  try {
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {"Authorization": `Bearer ${openaiApiKey.value()}`, "Content-Type": "application/json"},
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        instructions: AETHRA_TEXT_INSTRUCTIONS,
        input: [...priorInput, {role: "user", content}],
        max_output_tokens: 2500,
      }),
    });
    const payload = await response.json();
    if (!response.ok) {
      console.error("AETHRA provider error", response.status, payload?.error?.type);
      throw new HttpsError("unavailable", "AETHRA could not complete that request. Check provider configuration and try again.");
    }
    const answer = (payload.output || []).flatMap((item) => item.content || [])
        .filter((item) => item.type === "output_text").map((item) => item.text).join("\n").trim();
    if (!answer) throw new HttpsError("unavailable", "AETHRA returned an empty response. Please try again.");
    return {answer};
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    console.error("AETHRA request failed", error);
    throw new HttpsError("unavailable", "AETHRA is temporarily unavailable. Please try again.");
  }
});

/** Provider selection is administrator-gated and Gemini is the member default. */
exports.generateAethraImage = onCall({
  secrets: [openaiApiKey, geminiApiKey],
  timeoutSeconds: 120,
  memory: "1GiB",
  maxInstances: 3,
}, async (request) => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign in to use AETHRA.");
  const isAdmin = await isMysticStudiesAdmin(request.auth.uid);
  let prompt = typeof request.data?.prompt === "string" ? request.data.prompt.trim() : "";
  if (!prompt || prompt.length > 4000) {
    throw new HttpsError("invalid-argument", "Describe the image (up to 4,000 characters).");
  }
  const requestedProvider = typeof request.data?.provider === "string" ?
    request.data.provider.trim().toLowerCase() : "";
  let provider = "gemini";
  if (isAdmin && requestedProvider !== "gemini") provider = "openai";
  if (/^\/gemini(?:\s|$)/i.test(prompt)) {
    provider = "gemini";
    prompt = prompt.replace(/^\/gemini\s*/i, "").trim();
  }
  if (!prompt) throw new HttpsError("invalid-argument", "Describe the image (up to 4,000 characters).");

  if (provider === "openai") {
    if (!isAdmin) throw new HttpsError("permission-denied", "OpenAI is available to administrators only.");
    try {
      const response = await fetch("https://api.openai.com/v1/images/generations", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${openaiApiKey.value()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({model: "gpt-image-1", prompt, size: "1024x1024"}),
      });
      const result = await response.json();
      const imageData = result.data?.[0]?.b64_json;
      if (response.ok && imageData) {
        return {imageData, mimeType: "image/png", provider: "OpenAI"};
      }
      console.error("AETHRA OpenAI image request failed", response.status);
      throw new HttpsError("unavailable", "OpenAI could not generate that image. Please try again.");
    } catch (error) {
      if (error instanceof HttpsError) throw error;
      console.error("AETHRA OpenAI image request failed", error.message);
      throw new HttpsError("unavailable", "OpenAI is temporarily unavailable. Please try again.");
    }
  }

  let geminiFailure;
  if (geminiApiKey.value()) {
    try {
      const response = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/models/" +
          "gemini-3.1-flash-image:generateContent",
          {
            method: "POST",
            headers: {
              "x-goog-api-key": geminiApiKey.value(),
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              contents: [{parts: [{text: prompt}]}],
              generationConfig: {responseModalities: ["TEXT", "IMAGE"]},
            }),
          },
      );
      const result = await response.json();
      const image = (result.candidates || []).flatMap((candidate) =>
        candidate.content?.parts || []).find((part) => part.inlineData?.data);
      if (response.ok && image) {
        return {
          imageData: image.inlineData.data,
          mimeType: image.inlineData.mimeType || "image/png",
          provider: "Gemini",
        };
      }
      geminiFailure = result?.error?.message || "Gemini did not return an image.";
      console.warn("AETHRA Gemini image request failed", response.status);
    } catch (error) {
      geminiFailure = error.message;
      console.warn("AETHRA Gemini image request failed", error.message);
    }
  }

  console.error("AETHRA image generation unavailable", geminiFailure || "Gemini key missing");
  throw new HttpsError(
      "unavailable",
      "Gemini image generation is unavailable. Please try again later.",
  );
});

/**
 * Automatically give every new Firebase Authentication user
 * the Supabase-required authenticated role.
 */
exports.setSupabaseAuthenticatedRole = auth.user().onCreate(async (user) => {
  const existingClaims = user.customClaims || {};

  await getAuth().setCustomUserClaims(user.uid, {
    ...existingClaims,
    role: "authenticated",
  });
});
