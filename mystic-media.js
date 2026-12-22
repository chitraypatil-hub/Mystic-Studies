// mystic-media.js
// Mystic Studies → Firebase Auth → Supabase Edge Function → Private Storage

import { auth } from "./firebase-config.js";

// IMPORTANT:
// Replace this with the exact URL shown at the top of your
// Supabase mystic-media Edge Function page.
const MYSTIC_MEDIA_FUNCTION_URL =
  "https://sizvzhbvymmmluwjjnte.supabase.co/functions/v1/mystic-media";


// --------------------------------------------------
// Get the currently signed-in Firebase user's ID token
// --------------------------------------------------
async function getFirebaseIdToken() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("You must be signed in to upload files.");
  }

  return await user.getIdToken(true);
}


// --------------------------------------------------
// Upload a file
// --------------------------------------------------
export async function uploadMysticMedia(file) {
  if (!(file instanceof File)) {
    throw new Error("Please provide a valid file.");
  }

  const idToken = await getFirebaseIdToken();

  const formData = new FormData();

  formData.append("action", "upload");
  formData.append("file", file);

  const response = await fetch(MYSTIC_MEDIA_FUNCTION_URL, {
    method: "POST",

    headers: {
      Authorization: `Bearer ${idToken}`,
    },

    body: formData,
  });

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(
      result.error || "The file could not be uploaded."
    );
  }

  return result;
}


// --------------------------------------------------
// Get a temporary signed URL for a stored file
// --------------------------------------------------
export async function getMysticMediaUrl(path) {
  if (!path) {
    throw new Error("A storage path is required.");
  }

  const idToken = await getFirebaseIdToken();

  const formData = new FormData();

  formData.append("action", "get-url");
  formData.append("path", path);

  const response = await fetch(MYSTIC_MEDIA_FUNCTION_URL, {
    method: "POST",

    headers: {
      Authorization: `Bearer ${idToken}`,
    },

    body: formData,
  });

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(
      result.error || "Could not get the file URL."
    );
  }

  return result.signedUrl;
}


// --------------------------------------------------
// Delete a user's uploaded file
// --------------------------------------------------
export async function deleteMysticMedia(path) {
  if (!path) {
    throw new Error("A storage path is required.");
  }

  const idToken = await getFirebaseIdToken();

  const formData = new FormData();

  formData.append("action", "delete");
  formData.append("path", path);

  const response = await fetch(MYSTIC_MEDIA_FUNCTION_URL, {
    method: "POST",

    headers: {
      Authorization: `Bearer ${idToken}`,
    },

    body: formData,
  });

  const result = await response.json();

  if (!response.ok || !result.success) {
    throw new Error(
      result.error || "The file could not be deleted."
    );
  }

  return result;
}