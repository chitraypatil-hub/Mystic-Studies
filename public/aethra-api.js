/* =========================================================
   AETHRA API CLIENT
   Mystic Studies
========================================================= */

import { auth } from "./firebase-config.js?v=34";


/* =========================================================
   AETHRA SUPABASE EDGE FUNCTION
========================================================= */

const AETHRA_API_URL = window.location.origin === "http://localhost:4173"
    ? "/api/aethra"
    : "https://sizvzhbvymmmluwjjnte.supabase.co/functions/v1/aethra";


/* =========================================================
   ASK AETHRA
========================================================= */

export async function askAethra({
    message,
    command = null,
    provider = null,
    history = [],
    files = [],
    think = false
}) {

    const user = auth.currentUser;

    if (!user) {
        throw new Error(
            "Please log in before using AETHRA."
        );
    }


    /* Firebase ID token */

    const idToken =
        await user.getIdToken();


    /* Send request to Supabase */

    const requestBody = JSON.stringify({
        message,
        command,
        provider,
        history,
        files,
        think: think === true
    });
    if (new TextEncoder().encode(requestBody).byteLength > 10 * 1024 * 1024) {
        throw new Error("The message and attachments exceed AETHRA's 10 MB request limit. Remove an attachment and try again.");
    }

    const response =
        await fetch(
            AETHRA_API_URL,
            {
                method: "POST",

                headers: {
                    "Accept": "application/json",
                    "Content-Type":
                        "application/json",

                    "Authorization":
                        `Bearer ${idToken}`
                },

                body: requestBody
            }
        );


    /* Read response */

    let data;

    try {

        data =
            await response.json();

    } catch {

        throw new Error(
            "AETHRA returned an invalid response."
        );

    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
        throw new Error(
            "AETHRA returned an invalid response."
        );
    }


    /* Backend error */

    if (!response.ok) {

        throw new Error(
            typeof data?.error === "string"
                ? data.error
                : "AETHRA request failed."
        );

    }


    // Normalize the text/image shapes returned by the deployed Edge Function
    // and the Firebase callable implementation used by this project.
    if (!data.result && typeof data.answer === "string") {
        data.result = {
            type: "text",
            text: data.answer
        };
    } else if (!data.result && typeof data.imageData === "string") {
        data.result = {
            type: "image",
            data: data.imageData,
            mimeType: data.mimeType || "image/png"
        };
    }


    return data;
}
