/* =========================================================
   MYSTIC STUDIES
   MAIN JAVASCRIPT
   ---------------------------------------------------------
   This version handles the FRONTEND only.

   It provides:
   - Login demo flow
   - Signup demo flow
   - Page navigation
   - Mobile navigation
   - Chat message UI
   - Poll creation UI
   - Adding external game links
   - Basic member search
   - AETHRA placeholder response
   - Admin panel opening
   - Logout

   IMPORTANT:
   Firebase Authentication, Realtime Database,
   real admin permissions, real uploads, and
   real AETHRA API calls will be connected later.
========================================================= */

import {
    uploadMysticMedia,
    getMysticMediaUrl,
    deleteMysticMedia
} from "./mystic-media.js";

import {
    auth,
    database,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    sendEmailVerification,
    sendPasswordResetEmail,
    signOut,
    onAuthStateChanged
} from "./firebase-config.js?v=34";

import {
    ref,
    get,
    set,
    update,
    push,
    remove,
    onValue,
    onChildAdded,
    onChildChanged,
    onChildRemoved,
    onDisconnect,
    query,
    orderByChild,
    equalTo
} from "https://www.gstatic.com/firebasejs/12.18.0/firebase-database.js";

import { AETHRA_COMMANDS } from "./aethra-commands.js?v=37";
import { askAethra } from "./aethra-api.js?v=37";
import { createAethraStudioWorkspace } from "./aethra-studio.js?v=3";

/* =========================================================
   1. ELEMENT REFERENCES
========================================================= */

const loginScreen = document.getElementById("loginScreen");
const appScreen = document.getElementById("appScreen");

const emailInput = document.getElementById("emailInput");
const passwordInput = document.getElementById("passwordInput");

const loginButton = document.getElementById("loginButton");
const signupButton = document.getElementById("signupButton");

// Registration fields
const signupExtraFields =
    document.getElementById("signupExtraFields");

const fullNameInput =
    document.getElementById("fullNameInput");

const ageInput =
    document.getElementById("ageInput");

const groupPasswordInput =
    document.getElementById("groupPasswordInput");

// Registration mode buttons
const loginTabButton = document.getElementById("loginTabButton");
const signupTabButton = document.getElementById("signupTabButton");
const backToWelcomeButton = document.getElementById("backToWelcomeButton");
const authTitle = document.getElementById("authTitle");
const authWorkspace = document.getElementById("authWorkspace");
const passwordRecoveryPanel = document.getElementById("passwordRecoveryPanel");
const forgotPasswordButton = document.getElementById("forgotPasswordButton");
const backToLoginFromRecovery = document.getElementById("backToLoginFromRecovery");
const recoveryEmailInput = document.getElementById("recoveryEmailInput");
const sendPasswordResetButton = document.getElementById("sendPasswordResetButton");
const passwordRecoveryStatus = document.getElementById("passwordRecoveryStatus");
const authNoticeOverlay = document.getElementById("authNoticeOverlay");
const authNoticeTitle = document.getElementById("authNoticeTitle");
const authNoticeMessage = document.getElementById("authNoticeMessage");
const authNoticeAction = document.getElementById("authNoticeAction");
const authNoticeClose = document.getElementById("authNoticeClose");

let authNoticeActionHandler = null;

function showAuthNotice(title, message, actionLabel = "", action = null) {
    if (!authNoticeOverlay) return;
    authNoticeTitle.textContent = title;
    authNoticeMessage.textContent = message;
    authNoticeActionHandler = action;
    authNoticeAction.textContent = actionLabel;
    authNoticeAction.hidden = !actionLabel || typeof action !== "function";
    authNoticeOverlay.hidden = false;
    authNoticeClose?.focus();
}

function closeAuthNotice() {
    if (authNoticeOverlay) authNoticeOverlay.hidden = true;
    authNoticeActionHandler = null;
}

function openPasswordRecovery(email = "") {
    if (authWorkspace) authWorkspace.hidden = true;
    if (passwordRecoveryPanel) passwordRecoveryPanel.hidden = false;
    recoveryEmailInput.value = email || emailInput.value.trim();
    if (passwordRecoveryStatus) passwordRecoveryStatus.textContent = "";
    window.setTimeout(() => recoveryEmailInput?.focus(), 0);
}

/* =========================================
   LOGIN AND REGISTRATION SCREEN SWITCHING
========================================= */

function setAuthMode(mode) {
    const isSignup = mode === "signup";

    if (authWorkspace) authWorkspace.hidden = false;
    if (passwordRecoveryPanel) passwordRecoveryPanel.hidden = true;

    loginScreen?.classList.toggle("signup-mode", isSignup);
    if (authTitle) authTitle.textContent = "MYSTIC STUDIES";
    loginScreen?.setAttribute("aria-label", isSignup ? "Create your account" : "Log in to Mystic Studies");

    signupExtraFields.hidden = !isSignup;

    loginButton.hidden = isSignup;
    signupButton.hidden = !isSignup;
    if (forgotPasswordButton) forgotPasswordButton.hidden = isSignup;
    loginTabButton?.classList.toggle("is-active", !isSignup);
    signupTabButton?.classList.toggle("is-active", isSignup);
    loginTabButton?.setAttribute("aria-selected", String(!isSignup));
    signupTabButton?.setAttribute("aria-selected", String(isSignup));

    fullNameInput.required = isSignup;
    ageInput.required = isSignup;
    groupPasswordInput.required = isSignup;

    passwordInput.placeholder = isSignup
        ? "Create your personal password"
        : "Your personal account password";

    passwordInput.autocomplete = isSignup
        ? "new-password"
        : "current-password";
}

loginTabButton?.addEventListener("click", () => setAuthMode("login"));
signupTabButton?.addEventListener("click", () => setAuthMode("signup"));
forgotPasswordButton?.addEventListener("click", () => openPasswordRecovery());
backToLoginFromRecovery?.addEventListener("click", () => {
    if (passwordRecoveryPanel) passwordRecoveryPanel.hidden = true;
    if (authWorkspace) authWorkspace.hidden = false;
    setAuthMode("login");
});
authNoticeClose?.addEventListener("click", closeAuthNotice);
authNoticeOverlay?.addEventListener("click", (event) => {
    if (event.target === authNoticeOverlay) closeAuthNotice();
});
authNoticeAction?.addEventListener("click", () => {
    const action = authNoticeActionHandler;
    closeAuthNotice();
    action?.();
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && authNoticeOverlay && !authNoticeOverlay.hidden) closeAuthNotice();
});

backToWelcomeButton?.addEventListener("click", () => {
    setAuthMode("login");
    loginScreen.classList.remove("active", "signup-mode");
    welcomeScreen?.classList.add("active");
});

setAuthMode("login");

const messageInput = document.getElementById("messageInput");
const sendButton = document.getElementById("sendButton");
const dictateButton = document.getElementById("dictateButton");
const messages = document.getElementById("messages");
const chatListPreview = document.getElementById("chatListPreview");
const chatListPreviewTime = document.getElementById("chatListPreviewTime");
const chatPage = document.getElementById("chatPage");
const chatConversationBack = document.getElementById("chatConversationBack");
document.querySelector(".chat-list-item")?.addEventListener("click", () => {
    if (window.matchMedia("(max-width: 650px)").matches) chatPage?.classList.add("is-chat-open");
    if (messages) messages.scrollTop = messages.scrollHeight;
});
chatConversationBack?.addEventListener("click", () => chatPage?.classList.remove("is-chat-open"));
const emojiPicker = document.getElementById("emojiPicker");
const emojiPickerToggle = document.getElementById("emojiPickerToggle");

const chatEmojiChoices = [
    [[0x1f600], "Grinning face"], [[0x1f603], "Grinning face with big eyes"],
    [[0x1f604], "Grinning face with smiling eyes"], [[0x1f601], "Beaming face"],
    [[0x1f606], "Squinting laughing face"], [[0x1f602], "Face with tears of joy"],
    [[0x1f923], "Rolling on the floor laughing"], [[0x1f60a], "Smiling face"],
    [[0x1f642], "Slightly smiling face"], [[0x1f609], "Winking face"],
    [[0x1f60d], "Heart eyes"], [[0x1f970], "Smiling face with hearts"],
    [[0x1f60e], "Smiling face with sunglasses"], [[0x1f914], "Thinking face"],
    [[0x1f928], "Raised eyebrow"], [[0x1f917], "Hugging face"],
    [[0x1f973], "Partying face"], [[0x1f62e], "Wow face"],
    [[0x1f622], "Crying face"], [[0x1f621], "Angry face"],
    [[0x1f44d], "Thumbs up"], [[0x1f44e], "Thumbs down"],
    [[0x1f44f], "Clapping hands"], [[0x1f64c], "Raising hands"],
    [[0x1f64f], "Folded hands"], [[0x1f4aa], "Flexed biceps"],
    [[0x2764, 0xfe0f], "Red heart"], [[0x1f49b], "Yellow heart"],
    [[0x1f499], "Blue heart"], [[0x1f525], "Fire"],
    [[0x2728], "Sparkles"], [[0x1f389], "Party popper"],
    [[0x2b50], "Star"], [[0x1f4af], "Hundred points"],
    [[0x1f98a], "Fox"], [[0x1f409], "Dragon"]
];

const DictationRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let activeDictation = null;
if (dictateButton) {
    if (!DictationRecognition) {
        dictateButton.title = "Voice dictation is not supported in this browser";
        dictateButton.addEventListener("click", () => alert("Voice dictation is not supported in this browser. Try Chrome or Edge."));
    } else {
        activeDictation = new DictationRecognition();
        activeDictation.lang = "en-IN";
        activeDictation.continuous = true;
        activeDictation.interimResults = true;
        let finalDictation = "";
        let dictationBaseText = "";
        activeDictation.onstart = () => {
            finalDictation = "";
            dictationBaseText = messageInput.value.trimEnd();
            dictateButton.classList.add("is-listening");
            dictateButton.setAttribute("aria-label", "Stop voice dictation");
            dictateButton.title = "Listening… tap to stop";
        };
        activeDictation.onresult = (event) => {
            let interim = "";
            for (let i = event.resultIndex; i < event.results.length; i++) {
                const phrase = event.results[i][0].transcript;
                if (event.results[i].isFinal) finalDictation += phrase;
                else interim += phrase;
            }
            messageInput.value = [dictationBaseText, finalDictation.trim(), interim.trim()].filter(Boolean).join(" ");
        };
        activeDictation.onerror = (event) => {
            console.warn("Voice dictation error:", event.error);
            if (event.error !== "no-speech" && event.error !== "aborted") alert("Voice dictation stopped: " + event.error);
        };
        activeDictation.onend = () => {
            dictateButton.classList.remove("is-listening");
            dictateButton.setAttribute("aria-label", "Start voice dictation");
            dictateButton.title = "Dictate a message";
            messageInput.focus();
        };
        dictateButton.addEventListener("click", () => {
            if (dictateButton.classList.contains("is-listening")) activeDictation.stop();
            else {
                try { activeDictation.start(); }
                catch (error) { console.error("Could not start voice dictation:", error); }
            }
        });
    }
}

function openEmojiPicker() {
    if (!emojiPicker || !emojiPickerToggle) return;
    const anchor = emojiPickerToggle.getBoundingClientRect();
    const pickerWidth = Math.min(410, window.innerWidth - (window.innerWidth <= 650 ? 50 : 36));
    const left = Math.max(12, Math.min(anchor.left, window.innerWidth - pickerWidth - 12));
    emojiPicker.style.left = `${left}px`;
    emojiPicker.style.bottom = `${Math.max(12, window.innerHeight - anchor.top + 8)}px`;
    emojiPicker.hidden = false;
    emojiPickerToggle.setAttribute("aria-expanded", "true");
}

function closeEmojiPicker() {
    if (!emojiPicker || !emojiPickerToggle) return;
    emojiPicker.hidden = true;
    emojiPickerToggle.setAttribute("aria-expanded", "false");
}

if (emojiPicker && emojiPickerToggle) {
    chatEmojiChoices.forEach(([codePoints, label]) => {
        const emoji = String.fromCodePoint(...codePoints);
        const option = document.createElement("button");
        option.type = "button";
        option.className = "emoji-option";
        option.textContent = emoji;
        option.setAttribute("aria-label", label);
        option.title = label;
        option.addEventListener("click", () => {
            if (!messageInput) return;
            const start = messageInput.selectionStart ?? messageInput.value.length;
            const end = messageInput.selectionEnd ?? start;
            messageInput.value = messageInput.value.slice(0, start) + emoji + messageInput.value.slice(end);
            messageInput.focus();
            const cursor = start + emoji.length;
            messageInput.setSelectionRange(cursor, cursor);
        });
        emojiPicker.appendChild(option);
    });

    emojiPickerToggle.addEventListener("click", () => {
        if (emojiPicker.hidden) openEmojiPicker();
        else closeEmojiPicker();
    });

    document.addEventListener("click", (event) => {
        if (!event.target.closest(".emoji-picker, .emoji-picker-toggle, [data-media-action=\"emoji\"]")) {
            closeEmojiPicker();
        }
    });
}

const mediaButton = document.getElementById("mediaButton");
const mediaFileInput = document.getElementById("mediaFileInput");
const chatMediaMenu = document.getElementById("chatMediaMenu");

let liveLocationWatchId = null;
let liveLocationRecordRef = null;
let liveLocationHasRecord = false;
let liveLocationDisconnectArmed = false;
let liveLocationDisconnectSetup = null;
let stopSharedLocationListener = null;
const pollQuestion = document.getElementById("pollQuestion");
const addOptionButton = document.getElementById("addOptionButton");
const createPollButton = document.getElementById("createPollButton");
const pollsContainer = document.getElementById("pollsContainer");

const gameName = document.getElementById("gameName");
const gameLink = document.getElementById("gameLink");
const addGameButton = document.getElementById("addGameButton");
const gamesContainer = document.getElementById("gamesContainer");

const aiInput = document.getElementById("aiInput");
const aiSendButton = document.getElementById("aiSendButton");
const aiToolsToggle = document.getElementById("aiToolsToggle");
const aiMessages = document.getElementById("aiMessages");
const aiScrollTop = document.getElementById("aiScrollTop");
const aiScrollBottom = document.getElementById("aiScrollBottom");

function isAethraChatNearBottom() {
    if (!aiMessages) return true;
    return aiMessages.scrollHeight - aiMessages.scrollTop - aiMessages.clientHeight < 90;
}

function updateAethraScrollControls() {
    if (!aiMessages) return;
    const atTop = aiMessages.scrollTop < 80;
    const atBottom = isAethraChatNearBottom();
    if (aiScrollTop) aiScrollTop.hidden = atTop;
    if (aiScrollBottom) aiScrollBottom.hidden = atBottom;
}

aiMessages?.addEventListener("scroll", updateAethraScrollControls, {passive: true});
aiScrollTop?.addEventListener("click", () => aiMessages?.scrollTo({top: 0, behavior: "smooth"}));
aiScrollBottom?.addEventListener("click", () => aiMessages?.scrollTo({top: aiMessages.scrollHeight, behavior: "smooth"}));
updateAethraScrollControls();
const aiCommandMenu = document.getElementById("aiCommandMenu");
const aiInputPreview = document.getElementById("aiInputPreview");
const aiAttachmentMenu = document.getElementById("aiAttachmentMenu");
const aiToolMenuOptions = document.getElementById("aiToolMenuOptions");
const aiFileInput = document.getElementById("aiFileInput");
const aiImageInput = document.getElementById("aiImageInput");
const aiUploadButton = document.getElementById("aiUploadButton");
const aiUploadImageButton = document.getElementById("aiUploadImageButton");
const aiFolderInput = document.getElementById("aiFolderInput");
const aiFolderButton = document.getElementById("aiFolderButton");
const aiAttachmentList = document.getElementById("aiAttachmentList");
const aiDropOverlay = document.getElementById("aiDropOverlay");
const aiThinkToggle = document.getElementById("aiThinkToggle");
const aiThinkState = document.getElementById("aiThinkState");
const aiVoiceButton = document.getElementById("aiVoiceButton");
const aethraImageLightbox = document.getElementById("aethraImageLightbox");
const aethraImageLightboxImage = document.getElementById("aethraImageLightboxImage");
const aethraImageLightboxClose = document.getElementById("aethraImageLightboxClose");
const aethraFileViewer = document.getElementById("aethraFileViewer");
const aethraFileViewerTitle = document.getElementById("aethraFileViewerTitle");
const aethraFileViewerCode = document.getElementById("aethraFileViewerCode");
const aethraFileViewerFrame = document.getElementById("aethraFileViewerFrame");
const aethraArchiveToggle = document.getElementById("aethraArchiveToggle");
const aethraArchivePanel = document.getElementById("aethraArchivePanel");
const aethraArchiveClose = document.getElementById("aethraArchiveClose");
const aethraArchiveList = document.getElementById("aethraArchiveList");
const aethraArchiveStatus = document.getElementById("aethraArchiveStatus");
const aethraNewChat = document.getElementById("aethraNewChat");
const aethraCreatorPanel = document.getElementById("aethraCreatorPanel");
document.getElementById("creatorHubPage")?.append(aethraCreatorPanel);
const aethraCreatorInput = document.getElementById("aethraCreatorInput");
const aethraCreatorPreview = document.getElementById("aethraCreatorPreview");
const aethraCreatorPreviewButton = document.getElementById("aethraCreatorPreviewButton");
const aethraCreatorConfirmButton = document.getElementById("aethraCreatorConfirmButton");
const aethraCreatorDeployButton = document.getElementById("aethraCreatorDeployButton");
const aethraCreatorPairCode = document.getElementById("aethraCreatorPairCode");
const aethraCreatorPairButton = document.getElementById("aethraCreatorPairButton");
const aethraCreatorCompanionStatus = document.getElementById("aethraCreatorCompanionStatus");
const aethraCreatorShareConsent = document.getElementById("aethraCreatorShareConsent");
const aethraCreatorTaskStatus = document.getElementById("aethraCreatorTaskStatus");
const aethraCreatorProgress = document.getElementById("aethraCreatorProgress");
const aethraCreatorHistory = document.getElementById("aethraCreatorHistory");
const aethraCreatorChatLog = document.getElementById("aethraCreatorChatLog");
const aethraCreatorSend = document.getElementById("aethraCreatorSend");
const aethraCreatorMobileNotice = document.getElementById("aethraCreatorMobileNotice");
const aethraStudioStatus = document.getElementById("aethraStudioStatus");
const aethraCreatorPerformanceTier = document.getElementById("aethraCreatorPerformanceTier");
const aethraCreatorConversation = [];
const aethraStudioConversation = [];
let aethraStudioWorkspace = null;
let aethraCreatorRequestInProgress = false;
let aethraStudioPerformanceChecked = false;
let aethraCreatorCompanionToken = "";
let aethraCreatorProposalId = "";
let aethraCreatorProposalFiles = [];
let aethraCreatorAppliedProposalId = "";
let selectedAethraFiles = [];
let aethraThinkMode = false;
let aethraRequestInProgress = false;
let aethraSpeechRecognition = null;
const aethraPreviewUrls = new Map();
/* =========================================================
   AETHRA ATTACHMENTS
========================================================= */

/* =========================================================
   AETHRA COMMANDS + ATTACHMENTS
========================================================= */

const aethraCommandList = [
    ...AETHRA_COMMANDS.map((item) => ({
        command: item.name,
        label: item.label,
        description: item.instruction
    })),
    {
        command: "/link",
        label: "Create Link",
        description: "Create a webpage/link structure"
    },
    {
        command: "/run",
        label: "Run in sandbox",
        description: "Run a small calculation or Python task in an isolated cloud sandbox and show its code and output"
    },
    {
        command: "/gemini",
        label: "Use Gemini",
        description: "Use Gemini for this request",
        adminOnly: true
    },
    {
        command: "/chatgpt",
        label: "Use OpenAI",
        description: "Use OpenAI for this request (administrator only)",
        adminOnly: true
    }
];

const aethraPlusTools = [
    { trigger: "+deepsearch", label: "Deep Search", description: "Search the web, compare sources, and explain the evidence" },
    { trigger: "+web", label: "Google Search", description: "Search the web and answer with cited sources" },
    { trigger: "+images", label: "Google Images", description: "Open Google image results for your query" },
    { trigger: "+sources", label: "Find Sources", description: "Get a careful source checklist for your topic" },
    { trigger: "+research", label: "Research Brief", description: "Turn your topic into a structured research brief" },
    { trigger: "+compare", label: "Compare", description: "Compare ideas, approaches, or material you provide" },
    { trigger: "+analyze", label: "Analyze", description: "Analyze the information you provide" },
    { trigger: "+summarize", label: "Summarize", description: "Summarize the information you provide" },
    { trigger: "+factcheck", label: "Fact Check", description: "Check claims and flag what needs outside verification" }
];

function setAethraCreatorOpen(open) {
    if (!aethraCreatorPanel) return;
    if (open && currentUser?.role !== "admin") {
        appendExpandableTextMessage(aiMessages, "message-bubble-status aethra-message", "Creator Hub is restricted to the verified Mystic Studies administrator.");
        return;
    }
    aethraCreatorPanel.hidden = !open;
    if (!open && document.getElementById("aethraPage")?.classList.contains("active-page")) {
        document.querySelectorAll(".nav-button[data-page=\"aethraPage\"]").forEach((button) => {
            button.classList.toggle("active-nav", !button.hasAttribute("data-open-creator-hub"));
        });
    }
    if (!open) aethraStudioWorkspace?.close();
    if (open) {
        const defaultScreen = isAethraMobileDevice() ? "conversation" : "dashboard";
        setAethraCreatorScreen(defaultScreen);
        if (defaultScreen === "conversation") aethraCreatorInput?.focus();
        addAethraCreatorHistory("Administrator session verified");
    }
}

function setAethraCreatorScreen(screenName) {
    if (aethraCreatorMobileNotice) aethraCreatorMobileNotice.hidden = true;
    document.querySelectorAll("[data-creator-view]").forEach((screen) => {
        const active = screen.dataset.creatorView === screenName;
        screen.hidden = !active;
        screen.classList.toggle("is-active", active);
    });
    aethraCreatorPanel?.classList.toggle("is-conversation", screenName === "conversation");
    document.querySelectorAll("[data-creator-screen]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.creatorScreen === screenName);
    });
    aethraStudioWorkspace?.close();
    if (screenName === "conversation") window.setTimeout(() => aethraCreatorInput?.focus(), 0);
}

function isAethraMobileDevice() {
    const userAgent = navigator.userAgent || "";
    const mobileUserAgent = /Android|iPhone|iPad|iPod|Mobile/i.test(userAgent);
    const coarsePointer = window.matchMedia("(pointer: coarse)").matches;
    const desktopPointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    return mobileUserAgent || (coarsePointer && !desktopPointer);
}

function detectAethraStudioPerformance() {
    if (aethraStudioPerformanceChecked) return;
    const canvas = document.createElement("canvas");
    const gl2 = canvas.getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    const gl = gl2 || canvas.getContext("webgl", { failIfMajorPerformanceCaveat: true });
    const memory = Number(navigator.deviceMemory) || 0;
    const cores = Number(navigator.hardwareConcurrency) || 0;
    const tier = !gl || (memory > 0 && memory <= 4)
        ? "Lite"
        : gl2 && memory >= 8 && cores >= 8
            ? "Ultra"
            : "Balanced";

    if (aethraCreatorPerformanceTier) aethraCreatorPerformanceTier.textContent = `Performance: ${tier}`;
    if (aethraStudioStatus) {
        aethraStudioStatus.textContent = `${tier} profile detected. This is the interactive Studio hub preview; 3D editing, rendering, and project export are not connected yet.`;
    }
    console.info("AETHRA Studio performance profile:", tier);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    aethraStudioPerformanceChecked = true;
}

function addAethraCreatorHistory(text) {
    if (!aethraCreatorHistory) return;
    const item = document.createElement("div");
    item.textContent = text;
    aethraCreatorHistory.prepend(item);
}

function setAethraCreatorProgress(value, status) {
    if (aethraCreatorProgress) aethraCreatorProgress.style.width = `${Math.max(0, Math.min(100, value))}%`;
    if (aethraCreatorTaskStatus) aethraCreatorTaskStatus.textContent = status;
}

function appendCreatorChatMessage(container, role, text) {
    if (!container) return;
    const item = document.createElement("article");
    item.className = `aethra-creator-chat-message ${role}`;
    const speaker = document.createElement("strong");
    speaker.textContent = role === "user" ? "YOU" : "AETHRA";
    const body = document.createElement("p");
    body.textContent = text;
    item.append(speaker, body);
    container.appendChild(item);
    container.scrollTop = container.scrollHeight;
}

function isLocalCompanionPage() {
    return window.location.origin === "http://localhost:4173";
}

function setLocalCompanionStatus(message, isError = false) {
    if (!aethraCreatorCompanionStatus) return;
    aethraCreatorCompanionStatus.textContent = message;
    aethraCreatorCompanionStatus.dataset.state = isError ? "error" : "ready";
}

async function localCompanionRequest(path, {method = "GET", body, needsSession = true} = {}) {
    if (!isLocalCompanionPage()) {
        throw new Error("Open http://localhost:4173 while the local companion is running.");
    }
    if (needsSession && !aethraCreatorCompanionToken) {
        throw new Error("Pair Creator Hub with the one-time code shown in your terminal.");
    }
    const headers = {"Accept": "application/json"};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (needsSession) headers.Authorization = `Bearer ${aethraCreatorCompanionToken}`;
    const response = await fetch(path, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store"
    });
    let data;
    try {
        data = await response.json();
    } catch {
        throw new Error(`Local companion returned an unreadable response (${response.status}).`);
    }
    if (!response.ok) throw new Error(typeof data?.error === "string" ? data.error : `Local companion request failed (${response.status}).`);
    return data;
}

function encodeSourceAsBase64(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 32768) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
    }
    return btoa(binary);
}

function extractAethraResult(data) {
    if (typeof data?.result?.text === "string") return data.result.text;
    if (typeof data?.result === "string") return data.result;
    if (typeof data?.answer === "string") return data.answer;
    throw new Error("AETHRA returned an unsupported proposal response.");
}

function parseAethraPatch(text) {
    const jsonText = text.trim()
        .replace(/^```(?:json)?\s*/i, "")
        .replace(/\s*```$/, "");
    let plan;
    try {
        plan = JSON.parse(jsonText);
    } catch {
        throw new Error("AETHRA did not return the required JSON patch. No files were changed; try a more specific request.");
    }
    if (!plan || typeof plan !== "object" || Array.isArray(plan) ||
        typeof plan.summary !== "string" || !plan.summary.trim() ||
        !Array.isArray(plan.changes)) {
        throw new Error("AETHRA returned an invalid patch shape. No files were changed.");
    }
    return {
        summary: plan.summary.trim().slice(0, 1000),
        changes: plan.changes,
        tests: Array.isArray(plan.tests) ? plan.tests.filter((item) => typeof item === "string").slice(0, 8) : []
    };
}

function selectedCreatorSourceFiles() {
    return [...document.querySelectorAll("[data-creator-source]:checked")]
        .map((input) => input.dataset.creatorSource)
        .filter((file) => typeof file === "string");
}

function invalidateAethraCreatorPatch(message = "Proposal needs to be regenerated after your request or file selection changed.") {
    aethraCreatorProposalId = "";
    aethraCreatorProposalFiles = [];
    aethraCreatorAppliedProposalId = "";
    if (aethraCreatorConfirmButton) aethraCreatorConfirmButton.disabled = true;
    if (aethraCreatorDeployButton) aethraCreatorDeployButton.disabled = true;
    if (aethraCreatorPreview) aethraCreatorPreview.hidden = true;
    if (message) setLocalCompanionStatus(message);
}

async function pairAethraLocalCompanion() {
    if (!isLocalCompanionPage()) {
        setLocalCompanionStatus("Use the local app at http://localhost:4173; pairing is not available on the live website.", true);
        return;
    }
    const code = aethraCreatorPairCode?.value.trim();
    if (!code) {
        setLocalCompanionStatus("Enter the one-time pairing code printed in the terminal.", true);
        aethraCreatorPairCode?.focus();
        return;
    }
    if (aethraCreatorPairButton) aethraCreatorPairButton.disabled = true;
    setLocalCompanionStatus("Pairing with the local project…");
    try {
        const result = await localCompanionRequest("/api/companion/pair", {
            method: "POST",
            body: {code},
            needsSession: false
        });
        if (typeof result.token !== "string" || result.token.length < 32) throw new Error("Local companion did not provide a valid session.");
        aethraCreatorCompanionToken = result.token;
        if (aethraCreatorPairCode) aethraCreatorPairCode.value = "";
        setLocalCompanionStatus("Connected to this local project. Pairing is temporary and resets when the companion stops.");
    } catch (error) {
        setLocalCompanionStatus(error instanceof Error ? error.message : "Could not pair with the local project.", true);
    } finally {
        if (aethraCreatorPairButton) aethraCreatorPairButton.disabled = false;
    }
}

async function prepareAethraLocalPatch() {
    if (aethraCreatorRequestInProgress) return;
    if (currentUser?.role !== "admin") {
        setLocalCompanionStatus("Verified administrator access is required.", true);
        return;
    }
    if (!isLocalCompanionPage()) {
        setLocalCompanionStatus("Source edits work only from http://localhost:4173 while the local companion is running.", true);
        return;
    }
    if (!aethraCreatorCompanionToken) {
        setLocalCompanionStatus("Connect the local project with the one-time terminal pairing code first.", true);
        return;
    }
    if (!aethraCreatorShareConsent?.checked) {
        setLocalCompanionStatus("Review the source-sharing notice and explicitly approve sending selected files for this proposal.", true);
        return;
    }
    const instruction = aethraCreatorInput?.value.trim();
    const selectedFiles = selectedCreatorSourceFiles();
    if (!instruction) {
        aethraCreatorInput?.focus();
        setLocalCompanionStatus("Describe the exact change you want before preparing a patch.", true);
        return;
    }
    if (!selectedFiles.length || selectedFiles.length > 6) {
        setLocalCompanionStatus("Select between one and six relevant source files.", true);
        return;
    }

    invalidateAethraCreatorPatch("");
    aethraCreatorRequestInProgress = true;
    if (aethraCreatorInput) aethraCreatorInput.disabled = true;
    if (aethraCreatorPreviewButton) aethraCreatorPreviewButton.disabled = true;
    if (aethraCreatorSend) aethraCreatorSend.disabled = true;
    if (aethraCreatorConfirmButton) aethraCreatorConfirmButton.disabled = true;
    if (aethraCreatorDeployButton) aethraCreatorDeployButton.disabled = true;
    setAethraCreatorProgress(12, "Reading selected local files");
    addAethraCreatorHistory("Selected source files requested for a patch preview");
    try {
        const query = new URLSearchParams();
        selectedFiles.forEach((file) => query.append("file", file));
        const sourceResponse = await localCompanionRequest(`/api/companion/source-files?${query.toString()}`);
        const sourceFiles = Array.isArray(sourceResponse.files) ? sourceResponse.files : [];
        if (sourceFiles.length !== selectedFiles.length ||
            sourceFiles.some((file) => typeof file?.name !== "string" || typeof file.text !== "string" || typeof file.sha256 !== "string")) {
            throw new Error("The local companion returned an incomplete source snapshot.");
        }
        const attachments = sourceFiles.map((file) => ({
            name: file.name,
            mimeType: file.name.endsWith(".json") ? "application/json" : "text/plain",
            data: encodeSourceAsBase64(file.text)
        }));
        appendCreatorChatMessage(aethraCreatorChatLog, "user", instruction);
        aethraCreatorConversation.push({role: "user", content: instruction});
        if (aethraCreatorInput) aethraCreatorInput.value = "";
        setAethraCreatorProgress(42, "Sending only selected files to AETHRA");
        const data = await askAethra({
            message: instruction,
            command: "/creator",
            history: aethraCreatorConversation.slice(-8),
            files: attachments,
            think: true
        });
        const plan = parseAethraPatch(extractAethraResult(data));
        if (!plan.changes.length) {
            appendCreatorChatMessage(aethraCreatorChatLog, "assistant", plan.summary);
            aethraCreatorPreview.hidden = false;
            aethraCreatorPreview.textContent = `${plan.summary}\n\nAETHRA proposed no file changes.`;
            setAethraCreatorProgress(100, "No patch proposed");
            setLocalCompanionStatus("No files were changed. Refine your request if you want another proposal.");
            return;
        }
        const versions = Object.fromEntries(sourceFiles.map((file) => [file.name, file.sha256]));
        setAethraCreatorProgress(72, "Validating exact file replacements");
        const proposal = await localCompanionRequest("/api/companion/proposals", {
            method: "POST",
            body: {summary: plan.summary, changes: plan.changes, versions}
        });
        if (typeof proposal.proposalId !== "string" || typeof proposal.preview !== "string") {
            throw new Error("The local companion did not create a reviewable patch.");
        }
        aethraCreatorProposalId = proposal.proposalId;
        aethraCreatorProposalFiles = Array.isArray(proposal.files) ? proposal.files : [];
        aethraCreatorPreview.hidden = false;
        aethraCreatorPreview.textContent = `${proposal.preview}\n\nSuggested checks:\n${plan.tests.length ? plan.tests.map((test) => `• ${test}`).join("\n") : "• Review the changed pages locally."}\n\nNo files have been changed.`;
        appendCreatorChatMessage(aethraCreatorChatLog, "assistant", `Patch preview ready for ${aethraCreatorProposalFiles.join(", ")}. Review every before/after block below; nothing has been applied.`);
        if (aethraCreatorConfirmButton) aethraCreatorConfirmButton.disabled = false;
        setAethraCreatorProgress(100, "Patch ready for your review");
        setLocalCompanionStatus(`Preview ready. Review ${aethraCreatorProposalFiles.join(", ")} before applying.`);
        addAethraCreatorHistory("Exact patch preview generated; no files changed");
    } catch (error) {
        const message = error instanceof Error ? error.message : "Could not prepare a safe patch.";
        appendCreatorChatMessage(aethraCreatorChatLog, "assistant", `Patch preview failed: ${message}`);
        if (aethraCreatorPreview) {
            aethraCreatorPreview.hidden = false;
            aethraCreatorPreview.textContent = `No files were changed.\n\n${message}`;
        }
        setAethraCreatorProgress(0, "Patch preview failed");
        setLocalCompanionStatus(message, true);
        addAethraCreatorHistory("Patch preview failed");
    } finally {
        if (aethraCreatorInput) aethraCreatorInput.disabled = false;
        if (aethraCreatorShareConsent) aethraCreatorShareConsent.checked = false;
        aethraCreatorRequestInProgress = false;
        if (aethraCreatorPreviewButton) aethraCreatorPreviewButton.disabled = false;
        if (aethraCreatorSend) aethraCreatorSend.disabled = false;
        aethraCreatorInput?.focus();
    }
}

async function applyApprovedAethraPatch() {
    if (!aethraCreatorProposalId || !aethraCreatorProposalFiles.length || aethraCreatorRequestInProgress) return;
    const fileList = aethraCreatorProposalFiles.join(", ");
    const approved = window.confirm(
        `Apply the exact reviewed patch to these local files: ${fileList}?\n\nThis changes your local project and public folder only. It does not publish the website.`
    );
    if (!approved) return;
    aethraCreatorRequestInProgress = true;
    if (aethraCreatorConfirmButton) aethraCreatorConfirmButton.disabled = true;
    if (aethraCreatorDeployButton) aethraCreatorDeployButton.disabled = true;
    setLocalCompanionStatus("Applying the approved patch and creating local backups…");
    try {
        const result = await localCompanionRequest(
            `/api/companion/proposals/${aethraCreatorProposalId}/apply`,
            {method: "POST", body: {confirmation: "APPLY APPROVED PATCH"}}
        );
        aethraCreatorAppliedProposalId = result.proposalId;
        if (aethraCreatorDeployButton) aethraCreatorDeployButton.disabled = false;
        if (aethraCreatorPreview) {
            aethraCreatorPreview.textContent += `\n\nApplied locally. Backup: ${result.backupFolder}\nThe live website has not changed.`;
        }
        setAethraCreatorProgress(100, "Applied locally; not deployed");
        setLocalCompanionStatus(`Applied locally. Backup saved in ${result.backupFolder}. Review the local site before publishing.`);
        addAethraCreatorHistory(`Approved local patch applied: ${fileList}`);
    } catch (error) {
        const message = error instanceof Error ? error.message : "Could not apply the approved patch.";
        setLocalCompanionStatus(message, true);
        setAethraCreatorProgress(0, "Apply failed");
        if (aethraCreatorPreview) aethraCreatorPreview.textContent += `\n\nApply failed: ${message}`;
    } finally {
        aethraCreatorRequestInProgress = false;
    }
}

async function deployApprovedAethraPatch() {
    if (!aethraCreatorAppliedProposalId || aethraCreatorRequestInProgress) return;
    const confirmation = window.prompt(
        "This publishes the entire Firebase Hosting public folder, including any existing local changes. Review your local site first.\n\nType DEPLOY mystic-studies-6f946 to publish:"
    );
    if (confirmation !== "DEPLOY mystic-studies-6f946") {
        setLocalCompanionStatus("Deployment cancelled. The live website was not changed.");
        return;
    }
    aethraCreatorRequestInProgress = true;
    if (aethraCreatorDeployButton) aethraCreatorDeployButton.disabled = true;
    setLocalCompanionStatus("Firebase Hosting deployment started. Check the result here and in the terminal…");
    try {
        const result = await localCompanionRequest("/api/companion/deploy", {
            method: "POST",
            body: {
                proposalId: aethraCreatorAppliedProposalId,
                confirmation
            }
        });
        if (aethraCreatorPreview) {
            aethraCreatorPreview.textContent += `\n\nHosting deployed to ${result.project}.\n${result.output || "Firebase reported success."}`;
        }
        setAethraCreatorProgress(100, "Live website updated");
        setLocalCompanionStatus(`Firebase Hosting deployment completed for ${result.project}.`);
        addAethraCreatorHistory("Approved Hosting deployment completed");
        aethraCreatorAppliedProposalId = "";
    } catch (error) {
        const message = error instanceof Error ? error.message : "Firebase Hosting deployment failed.";
        setLocalCompanionStatus(message, true);
        setAethraCreatorProgress(0, "Deployment failed");
        if (aethraCreatorPreview) aethraCreatorPreview.textContent += `\n\nDeployment failed: ${message}`;
        if (aethraCreatorDeployButton) aethraCreatorDeployButton.disabled = false;
    } finally {
        aethraCreatorRequestInProgress = false;
    }
}

aethraStudioWorkspace = createAethraStudioWorkspace({
    askAethra,
    isAdmin: () => currentUser?.role === "admin",
    appendMessage: appendCreatorChatMessage,
    conversation: aethraStudioConversation
});

document.querySelectorAll("[data-creator-screen]").forEach((button) => {
    button.addEventListener("click", () => setAethraCreatorScreen(button.dataset.creatorScreen));
});
document.querySelectorAll("[data-creator-clear]").forEach((button) => {
    button.addEventListener("click", () => {
        aethraCreatorConversation.length = 0;
        aethraCreatorChatLog?.replaceChildren();
        appendCreatorChatMessage(aethraCreatorChatLog, "assistant", "Chat cleared. Tell me what you want to create, debug, or upgrade.");
        invalidateAethraCreatorPatch("");
        if (aethraCreatorPreview) aethraCreatorPreview.hidden = true;
        setAethraCreatorProgress(0, "Ready");
    });
});
aethraCreatorPairButton?.addEventListener("click", () => { void pairAethraLocalCompanion(); });
aethraCreatorSend?.addEventListener("click", () => previewAethraCreatorChange("Creator Conversation"));
aethraCreatorPreviewButton?.addEventListener("click", () => { void prepareAethraLocalPatch(); });
aethraCreatorInput?.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        void previewAethraCreatorChange("Creator Conversation");
    }
});
aethraCreatorInput?.addEventListener("input", () => {
    if (aethraCreatorProposalId) invalidateAethraCreatorPatch("Your request changed; prepare a new patch before applying.");
});
document.querySelectorAll("[data-creator-source],#aethraCreatorShareConsent").forEach((control) => {
    control.addEventListener("change", () => {
        if (aethraCreatorProposalId) invalidateAethraCreatorPatch("Your source selection or consent changed; prepare a new patch.");
    });
});
aethraCreatorConfirmButton?.addEventListener("click", () => { void applyApprovedAethraPatch(); });
aethraCreatorDeployButton?.addEventListener("click", () => { void deployApprovedAethraPatch(); });
if (!isLocalCompanionPage()) {
    if (aethraCreatorPairButton) aethraCreatorPairButton.disabled = true;
    setLocalCompanionStatus("Source edits are available only from the local app at http://localhost:4173.", true);
}
document.getElementById("aethraCreatorAskLocalSetup")?.addEventListener("click", () => {
    if (!aethraCreatorInput) return;
    aethraCreatorInput.value = "Explain how to run this project's local app on Windows. Give the exact PowerShell command (npm start), where to run it (the project root), the direct link http://localhost:4173/, and how to stop it. Explain that http://127.0.0.1:5500 is only the separate Live Server preview and does not enable Creator Mode source editing. Do not prepare a patch for this question.";
    aethraCreatorInput.focus();
    document.getElementById("aethraCreatorSend")?.click();
});
document.querySelectorAll("[data-creator-action]").forEach((button) => {
    button.addEventListener("click", () => {
        if (!aethraCreatorInput) return;
        const action = button.dataset.creatorAction || "";
        const existing = aethraCreatorInput.value.trim();
        aethraCreatorInput.value = existing
            ? `${action}: ${existing}`
            : `${action}: `;
        aethraCreatorInput.focus();
    });
});

async function previewAethraCreatorChange(action = "") {
    if (!aethraCreatorInput) return;
    if (aethraCreatorRequestInProgress) return;
    if (currentUser?.role !== "admin") {
        appendExpandableTextMessage(aiMessages, "message-bubble-status aethra-message", "Administrator access is required.");
        return;
    }
    const instruction = aethraCreatorInput.value.trim();
    if (!instruction) {
        aethraCreatorInput.focus();
        return;
    }
    invalidateAethraCreatorPatch("");
    appendCreatorChatMessage(aethraCreatorChatLog, "user", instruction);
    aethraCreatorConversation.push({ role: "user", content: instruction });
    aethraCreatorInput.value = "";
    aethraCreatorRequestInProgress = true;
    aethraCreatorInput.disabled = true;
    aethraCreatorPreviewButton.disabled = true;
    aethraCreatorSend.disabled = true;
    aethraCreatorConfirmButton.disabled = true;
    setAethraCreatorProgress(18, "Inspecting project");
    addAethraCreatorHistory(`${action || "Preview"} requested`);
    try {
        setAethraCreatorProgress(55, "Preparing preview");
        const data = await askAethra({
            message: instruction,
            command: "/creator",
            history: aethraCreatorConversation.slice(-8),
            files: [],
            think: true
        });
        const text = typeof data?.result?.text === "string"
            ? data.result.text
            : typeof data?.result === "string"
                ? data.result
                : typeof data?.answer === "string"
                    ? data.answer
                    : "The administrator preview could not be generated.";
        appendCreatorChatMessage(aethraCreatorChatLog, "assistant", text);
        aethraCreatorConversation.push({ role: "assistant", content: text });
        if (aethraCreatorConversation.length > 12) aethraCreatorConversation.splice(0, aethraCreatorConversation.length - 12);
        aethraCreatorPreview.hidden = false;
        aethraCreatorPreview.textContent = `${text}\n\nThis is advice only. Use PREPARE PATCH PREVIEW with selected source files to create an applyable local patch.`;
        aethraCreatorConfirmButton.disabled = true;
        setAethraCreatorProgress(100, "Preview ready");
        addAethraCreatorHistory("Change proposal generated");
    } catch (error) {
        const errorText = error instanceof Error ? error.message : "Could not prepare the preview.";
        appendCreatorChatMessage(aethraCreatorChatLog, "assistant", `I couldn't prepare that proposal: ${errorText}`);
        aethraCreatorPreview.hidden = false;
        aethraCreatorPreview.textContent = errorText;
        setAethraCreatorProgress(0, "Preview failed");
        addAethraCreatorHistory("Preview failed");
    } finally {
        aethraCreatorInput.disabled = false;
        aethraCreatorRequestInProgress = false;
        aethraCreatorPreviewButton.disabled = false;
        aethraCreatorSend.disabled = false;
        aethraCreatorInput.focus();
    }
}

function updateAethraInputPreview() {
    if (!aiInputPreview || !aiInput) return;
    aiInputPreview.replaceChildren();
    const match = aiInput.value.match(/^(\s*)([+/][^\s]+)([\s\S]*)$/);
    if (!match) {
        aiInputPreview.textContent = aiInput.value;
        return;
    }
    const command = document.createElement("span");
    command.className = "ai-inline-command";
    // Keep the visible token the same width as the text the textarea tracks,
    // so the caret and the following question stay aligned while typing.
    command.textContent = match[2];
    aiInputPreview.append(document.createTextNode(match[1]), command, document.createTextNode(match[3]));
}

/* =========================================================
   AETHRA COMMAND MENU
========================================================= */

function setAethraCommandMenuOpen(isOpen) {
    if (!aiCommandMenu) return;
    aiCommandMenu.hidden = !isOpen;
    aiInput?.setAttribute("aria-expanded", String(isOpen));
}

function addAethraMenuOption(label, description, value, parentMenu = aiCommandMenu) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "aethra-command-option";

    const title = document.createElement("strong");
    title.textContent = label;
    const detail = document.createElement("span");
    detail.textContent = description;
    button.append(title, detail);

    button.addEventListener("click", () => {
        const current = aiInput.value.trim();
        const query = current.startsWith("+") || current.startsWith("/")
            ? current.replace(/^\S+\s*/, "").trim()
            : current;
        aiInput.value = `${value}${query ? ` ${query}` : " "}`;
        setAethraCommandMenuOpen(false);
        setAethraAttachmentMenuOpen(false);
        updateAethraInputPreview();
        autoResizeAethraInput();
        updateAethraSendButton();
        aiInput.focus();
        aiInput.setSelectionRange(aiInput.value.length, aiInput.value.length);
    });

    parentMenu?.appendChild(button);
}

function updateAethraCommandMenu() {
    if (!aiInput || !aiCommandMenu) return;
    const value = aiInput.value.trimStart();
    if (!/^[/+][^\s]*$/.test(value)) {
        setAethraCommandMenuOpen(false);
        return;
    }
    setAethraAttachmentMenuOpen(false);

    const token = value.split(/\s+/)[0].toLowerCase();
    const matches = value.startsWith("/")
        ? aethraCommandList
            .filter((item) => item.command.toLowerCase().startsWith(token) && (!item.adminOnly || currentUser?.role === "admin"))
            .map((item) => ({
                label: item.command,
                description: item.description,
                value: item.command
            }))
        : aethraPlusTools
            .filter((item) => item.trigger.toLowerCase().startsWith(token))
            .map((item) => ({ label: item.label, description: item.description, value: item.trigger }));

    aiCommandMenu.replaceChildren();
    if (!matches.length) {
        setAethraCommandMenuOpen(false);
        return;
    }
    matches.forEach((item) => addAethraMenuOption(item.label, item.description, item.value));
    setAethraCommandMenuOpen(true);
}

document.addEventListener("click", (event) => {
    if (!event.target.closest(".ai-composer, .ai-tools-toggle")) {
        setAethraCommandMenuOpen(false);
        setAethraAttachmentMenuOpen(false);
    }
});

/* =========================================================
   AETHRA INPUT EVENTS
========================================================= */

if (aiInput) {
    aiInput.addEventListener(
        "input",
        () => {
            updateAethraInputPreview();
            updateAethraCommandMenu();
            autoResizeAethraInput();
            updateAethraSendButton();
        }
    );
    aiInput.addEventListener("scroll", () => {
        if (!aiInputPreview) return;
        aiInputPreview.scrollTop = aiInput.scrollTop;
        aiInputPreview.scrollLeft = aiInput.scrollLeft;
    });

    aiInput.addEventListener(
        "keydown",
        (event) => {

            /* ESC = close command menu */
            if (event.key === "Escape") {
                setAethraCommandMenuOpen(false);
                setAethraAttachmentMenuOpen(false);
                return;
            }

            /*
               Enter = send
               Shift + Enter = allow normal newline behavior
            */
            if (
                event.key === "Enter" &&
                !event.shiftKey
            ) {
                event.preventDefault();

                if (
                    typeof sendAethraMessage === "function"
                ) {
                    sendAethraMessage();
                }
            }
        }
    );
}
autoResizeAethraInput();
updateAethraSendButton();

document.querySelectorAll("[data-aethra-command]").forEach((button) => {
    button.addEventListener("click", () => {
        if (!aiInput) {
            return;
        }

        const value = button.dataset.aethraCommand;
        aiInput.value = `${value} `;
        updateAethraInputPreview();
        updateAethraCommandMenu();
        autoResizeAethraInput();
        updateAethraSendButton();
        aiInput.focus();
        aiInput.setSelectionRange(aiInput.value.length, aiInput.value.length);
    });
});


/* =========================================================
   AETHRA FILE AND FOLDER ATTACHMENTS
========================================================= */

function getAethraFileMimeType(file) {
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (AETHRA_CODE_EXTENSIONS.has(extension)) return "text/plain";
    if (file.type && file.type.toLowerCase() !== "application/octet-stream") return file.type.toLowerCase();
    return ({ pdf: "application/pdf", txt: "text/plain", md: "text/markdown", csv: "text/csv", json: "application/json" })[extension] || "application/octet-stream";
}

const AETHRA_CODE_EXTENSIONS = new Set(["js", "mjs", "cjs", "ts", "tsx", "jsx", "py", "java", "c", "h", "cpp", "hpp", "cs", "go", "rs", "php", "rb", "swift", "kt", "html", "css", "scss", "sql", "sh", "ps1", "yml", "yaml", "xml", "toml", "ipynb", "r", "scala", "dart", "vue", "svelte", "ini", "bat", "cmd"]);

function formatAethraFileSize(size) {
    if (size < 1024) return `${size} B`;
    if (size < 1048576) return `${(size / 1024).toFixed(1)} KB`;
    return `${(size / 1048576).toFixed(1)} MB`;
}
function getAethraPreviewUrl(file) {
    if (!aethraPreviewUrls.has(file)) aethraPreviewUrls.set(file, URL.createObjectURL(file));
    return aethraPreviewUrls.get(file);
}
function openAethraImagePreview(url, name = "Image preview") {
    if (!aethraImageLightbox || !aethraImageLightboxImage) return;
    aethraImageLightboxImage.src = url;
    aethraImageLightboxImage.alt = name;
    aethraImageLightbox.hidden = false;
    aethraImageLightboxClose?.focus();
}
function closeAethraImagePreview() {
    if (!aethraImageLightbox) return;
    aethraImageLightbox.hidden = true;
    aethraImageLightboxImage?.removeAttribute("src");
    aiInput?.focus();
}
function openAethraFilePreview(title, { text = "", url = "", isPdf = false } = {}) {
    if (!aethraFileViewer || !aethraFileViewerTitle || !aethraFileViewerCode || !aethraFileViewerFrame) return;
    aethraFileViewerTitle.textContent = title || "File preview";
    aethraFileViewerCode.hidden = isPdf;
    aethraFileViewerFrame.hidden = !isPdf;
    if (isPdf) {
        aethraFileViewerFrame.src = url;
    } else {
        aethraFileViewerFrame.removeAttribute("src");
        aethraFileViewerCode.textContent = text;
    }
    aethraFileViewer.hidden = false;
    document.getElementById("aethraFileViewerClose")?.focus();
}
function closeAethraFilePreview() {
    if (!aethraFileViewer) return;
    aethraFileViewer.hidden = true;
    aethraFileViewerFrame?.removeAttribute("src");
    aethraFileViewerCode?.replaceChildren();
    aiInput?.focus();
}
async function openAethraLocalFilePreview(file, mime = getAethraFileMimeType(file)) {
    try {
        if (mime === "application/pdf") {
            openAethraFilePreview(file.webkitRelativePath || file.name, { url: getAethraPreviewUrl(file), isPdf: true });
            return;
        }
        const text = await file.text();
        openAethraFilePreview(file.webkitRelativePath || file.name, { text });
    } catch {
        openAethraFilePreview(file.name, { text: "This file could not be opened in the app." });
    }
}
aethraImageLightboxClose?.addEventListener("click", closeAethraImagePreview);
document.getElementById("aethraFileViewerClose")?.addEventListener("click", closeAethraFilePreview);
aethraImageLightbox?.addEventListener("click", (event) => { if (event.target === aethraImageLightbox) closeAethraImagePreview(); });
 aethraFileViewer?.addEventListener("click", (event) => { if (event.target === aethraFileViewer) closeAethraFilePreview(); });
document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    if (aethraImageLightbox && !aethraImageLightbox.hidden) closeAethraImagePreview();
    if (aethraFileViewer && !aethraFileViewer.hidden) closeAethraFilePreview();
});

function addAethraRipple(button) {
    if (!button || button.dataset.rippleReady) return;
    button.dataset.rippleReady = "true";
    button.addEventListener("pointerdown", (event) => {
        if (button.disabled || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const rect = button.getBoundingClientRect();
        const ripple = document.createElement("span");
        ripple.className = "aethra-ripple";
        ripple.style.left = `${event.clientX - rect.left}px`;
        ripple.style.top = `${event.clientY - rect.top}px`;
        button.appendChild(ripple);
        ripple.addEventListener("animationend", () => ripple.remove(), { once: true });
    });
}
document.querySelectorAll(".aethra-control").forEach(addAethraRipple);

function renderAethraAttachments() {
    if (!aiAttachmentList) return;
    aiAttachmentList.replaceChildren();
    aiAttachmentList.hidden = selectedAethraFiles.length === 0;
    aiAttachmentList.setAttribute("aria-label", `${selectedAethraFiles.length} attached file${selectedAethraFiles.length === 1 ? "" : "s"}`);
    selectedAethraFiles.forEach((file, index) => {
        const mime = getAethraFileMimeType(file);
        const card = document.createElement("article");
        card.className = "aethra-attachment-preview";
        if (mime.startsWith("image/")) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "aethra-attachment-image-button";
            button.setAttribute("aria-label", `Preview ${file.name}`);
            const img = document.createElement("img");
            img.alt = file.name;
            img.loading = "lazy";
            const loading = document.createElement("span");
            loading.className = "aethra-image-loading";
            loading.textContent = "Loading preview…";
            img.addEventListener("load", () => { loading.hidden = true; card.classList.remove("is-loading"); });
            img.addEventListener("error", () => { loading.textContent = "Preview unavailable"; card.classList.remove("is-loading"); });
            button.append(img, loading);
            const url = getAethraPreviewUrl(file);
            button.addEventListener("click", () => openAethraImagePreview(url, file.name));
            card.classList.add("is-loading");
            img.src = url;
            card.appendChild(button);
        } else {
            const icon = document.createElement("span");
            icon.className = "aethra-file-icon";
            icon.setAttribute("aria-hidden", "true");
            const extension = file.name.split(".").pop()?.toLowerCase();
            icon.textContent = mime === "application/pdf" ? "PDF" : AETHRA_CODE_EXTENSIONS.has(extension) ? "CODE" : mime === "text/csv" ? "CSV" : mime === "application/json" ? "{}" : "TXT";
            const details = document.createElement("span");
            details.className = "aethra-file-details";
            const name = document.createElement("button");
            name.type = "button";
            name.className = "aethra-file-open";
            name.title = `Open ${file.name} in Mystic Studies`;
            name.setAttribute("aria-label", `Preview ${file.webkitRelativePath || file.name} in the app`);
            name.textContent = file.webkitRelativePath || file.name;
            name.addEventListener("click", () => { void openAethraLocalFilePreview(file, mime); });
            const meta = document.createElement("small");
            meta.textContent = `${AETHRA_CODE_EXTENSIONS.has(extension) ? extension.toUpperCase() : mime.split("/").pop().toUpperCase()} · ${formatAethraFileSize(file.size)}`;
            details.append(name, meta);
            card.append(icon, details);
        }
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "ai-attachment-remove aethra-control";
        remove.setAttribute("aria-label", `Remove ${file.name}`);
        remove.title = `Remove ${file.name}`;
        remove.textContent = "×";
        remove.disabled = aethraRequestInProgress;
        remove.addEventListener("click", () => {
            if (aethraRequestInProgress) return;
            selectedAethraFiles = selectedAethraFiles.filter((_, i) => i !== index);
            const url = aethraPreviewUrls.get(file);
            if (url) URL.revokeObjectURL(url);
            aethraPreviewUrls.delete(file);
            renderAethraAttachments();
        });
        addAethraRipple(remove);
        card.appendChild(remove);
        aiAttachmentList.appendChild(card);
    });
    updateAethraSendButton();
}
function addAethraFiles(fileList) {
    const incoming = Array.from(fileList || []).filter((file) => file instanceof File);
    if (!incoming.length) return;
    const supported = incoming.filter((file) => {
        const mime = getAethraFileMimeType(file);
        return mime.startsWith("image/") || ["application/pdf", "text/plain", "text/markdown", "text/csv", "application/json"].includes(mime);
    });
    if (supported.length !== incoming.length) appendExpandableTextMessage(aiMessages, "message-bubble-status aethra-message", "Some files were skipped. AETHRA accepts images, PDFs, common code files, TXT, Markdown, CSV, and JSON files.");
    const unique = supported.filter((file) => !selectedAethraFiles.some((current) => current.name === file.name && current.size === file.size && current.lastModified === file.lastModified));
    if (selectedAethraFiles.length + unique.length > 10) {
        appendExpandableTextMessage(aiMessages, "message-bubble-status aethra-message", "AETHRA can read up to 10 files at once. Remove a few attachments and try again.");
        return;
    }
    const all = [...selectedAethraFiles, ...unique];
    const visual = all.filter((file) => getAethraFileMimeType(file).startsWith("image/") || getAethraFileMimeType(file) === "application/pdf");
    const textFiles = all.filter((file) => !visual.includes(file));
    const visualBytes = visual.reduce((sum, file) => sum + file.size, 0);
    const textBytes = textFiles.reduce((sum, file) => sum + file.size, 0);
    if (visual.some((file) => file.size > 4 * 1048576) || textFiles.some((file) => file.size > 1048576) || visualBytes > 6 * 1048576 || textBytes > 1048576) {
        appendExpandableTextMessage(aiMessages, "message-bubble-status aethra-message", "Attachment size limits: each image/PDF up to 4 MB, images and PDFs together up to 6 MB, and text files together up to 1 MB.");
        return;
    }
    selectedAethraFiles = all;
    renderAethraAttachments();
}
function updateAethraSendButton() {
    if (aiSendButton) aiSendButton.disabled = aethraRequestInProgress || !(aiInput?.value.trim() || selectedAethraFiles.length);
}
function autoResizeAethraInput() {
    if (!aiInput) return;
    aiInput.style.height = "auto";
    const maxHeight = Math.max(56, Math.floor(window.innerHeight * 0.2));
    const height = Math.min(aiInput.scrollHeight, maxHeight);
    aiInput.style.height = `${height}px`;
    aiInput.style.overflowY = aiInput.scrollHeight > maxHeight ? "auto" : "hidden";
    if (aiInputPreview) aiInputPreview.style.height = `${height}px`;
}
window.addEventListener("resize", autoResizeAethraInput, { passive: true });
autoResizeAethraInput();
function setAethraAttachmentMenuOpen(open) {
    if (!aiAttachmentMenu) return;
    aiAttachmentMenu.hidden = !open;
    aiToolsToggle?.setAttribute("aria-expanded", String(open));
    if (open) setAethraCommandMenuOpen(false);
}
function openAethraToolsMenu() {
    if (!aiAttachmentMenu || !aiToolMenuOptions) return;
    aiToolMenuOptions.replaceChildren();
    aethraPlusTools.forEach((item) => addAethraMenuOption(item.label, item.description, item.trigger, aiToolMenuOptions));
    setAethraAttachmentMenuOpen(true);
}
aiUploadImageButton?.addEventListener("click", () => { setAethraAttachmentMenuOpen(false); aiImageInput?.click(); });
aiUploadButton?.addEventListener("click", () => { setAethraAttachmentMenuOpen(false); aiFileInput?.click(); });
aiFolderButton?.addEventListener("click", () => { setAethraAttachmentMenuOpen(false); aiFolderInput?.click(); });
aiImageInput?.addEventListener("change", () => { addAethraFiles(aiImageInput.files); aiImageInput.value = ""; });
aiFileInput?.addEventListener("change", () => { addAethraFiles(aiFileInput.files); aiFileInput.value = ""; });
aiFolderInput?.addEventListener("change", () => { addAethraFiles(aiFolderInput.files); aiFolderInput.value = ""; });

const aethraComposer = aiInput?.closest(".ai-composer");
let aethraDragDepth = 0;
aethraComposer?.addEventListener("dragenter", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    aethraDragDepth += 1;
    aethraComposer.classList.add("is-dragging-files");
});
aethraComposer?.addEventListener("dragover", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
});
aethraComposer?.addEventListener("dragleave", (event) => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    aethraDragDepth = Math.max(0, aethraDragDepth - 1);
    if (!aethraDragDepth) aethraComposer.classList.remove("is-dragging-files");
});
aethraComposer?.addEventListener("drop", (event) => {
    if (!event.dataTransfer?.files?.length) return;
    event.preventDefault();
    aethraDragDepth = 0;
    aethraComposer.classList.remove("is-dragging-files");
    addAethraFiles(event.dataTransfer.files);
});
document.addEventListener("dragover", (event) => { if (event.dataTransfer?.types.includes("Files")) event.preventDefault(); });
document.addEventListener("drop", (event) => { if (!event.target.closest(".ai-composer")) event.preventDefault(); });
aiInput?.addEventListener("paste", (event) => {
    const imageFiles = Array.from(event.clipboardData?.items || []).filter((item) => item.kind === "file" && item.type.toLowerCase().startsWith("image/"))
        .map((item, index) => {
            const source = item.getAsFile();
            if (!source) return null;
            const extension = source.type.split("/")[1]?.replace("jpeg", "jpg") || "png";
            const name = source.name && source.name !== "image.png" ? source.name : `pasted-image-${Date.now()}-${index + 1}.${extension}`;
            return new File([source], name, { type: source.type, lastModified: Date.now() });
        }).filter(Boolean);
    if (!imageFiles.length) return;
    if (!event.clipboardData?.getData("text/plain")) event.preventDefault();
    addAethraFiles(imageFiles);
});
aiToolsToggle?.addEventListener("click", () => { if (aiAttachmentMenu?.hidden) openAethraToolsMenu(); else setAethraAttachmentMenuOpen(false); });
aethraComposer?.addEventListener("click", (event) => { if (!event.target.closest(".ai-attachment-menu, #aiToolsToggle")) setAethraAttachmentMenuOpen(false); });

if (aiThinkToggle) aiThinkToggle.addEventListener("click", () => {
    aethraThinkMode = !aethraThinkMode;
    aiThinkToggle.setAttribute("aria-pressed", String(aethraThinkMode));
    aiThinkToggle.setAttribute("aria-label", `Think mode is ${aethraThinkMode ? "on" : "off"}`);
    aiThinkToggle.title = `Think mode: ${aethraThinkMode ? "On" : "Off"}`;
    if (aiThinkState) aiThinkState.textContent = aethraThinkMode ? "ON" : "OFF";
    aiThinkToggle.classList.toggle("is-active", aethraThinkMode);
});
function insertAethraTextAtCursor(text) {
    if (!aiInput || !text) return;
    const start = aiInput.selectionStart ?? aiInput.value.length;
    const end = aiInput.selectionEnd ?? start;
    const prefix = aiInput.value.slice(0, start);
    aiInput.setRangeText(`${prefix && !/\s$/.test(prefix) ? " " : ""}${text}`, start, end, "end");
    aiInput.dispatchEvent(new Event("input", { bubbles: true }));
    aiInput.focus();
}
function setupAethraVoiceInput() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!aiVoiceButton) return;
    if (!SpeechRecognition) {
        aiVoiceButton.disabled = true;
        aiVoiceButton.title = "Voice input is not supported in this browser";
        aiVoiceButton.setAttribute("aria-label", "Voice input is not supported in this browser");
        return;
    }
    const recognition = new SpeechRecognition();
    aethraSpeechRecognition = recognition;
    recognition.lang = navigator.language || "en-US";
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onstart = () => { aiVoiceButton.classList.add("is-recording"); aiVoiceButton.setAttribute("aria-pressed", "true"); aiVoiceButton.setAttribute("aria-label", "Stop voice input"); aiVoiceButton.title = "Listening… click to stop"; };
    recognition.onresult = (event) => insertAethraTextAtCursor(Array.from(event.results).slice(event.resultIndex).map((result) => result[0]?.transcript || "").join(" ").trim());
    recognition.onerror = (event) => console.warn("AETHRA voice input error:", event.error);
    recognition.onend = () => { aiVoiceButton.classList.remove("is-recording"); aiVoiceButton.setAttribute("aria-pressed", "false"); aiVoiceButton.setAttribute("aria-label", "Start voice input"); aiVoiceButton.title = "Voice input"; };
    aiVoiceButton.addEventListener("click", () => {
        if (aiVoiceButton.classList.contains("is-recording")) recognition.stop();
        else try { recognition.start(); } catch (error) { console.warn("AETHRA could not start voice input:", error); }
    });
}
setupAethraVoiceInput();
window.addEventListener("beforeunload", () => { for (const url of aethraPreviewUrls.values()) URL.revokeObjectURL(url); aethraPreviewUrls.clear(); });
/* =========================================================
   AETHRA SEND MESSAGE
========================================================= */

function appendExpandableTextMessage(container, className, text, options = {}) {
    const block = document.createElement("article");
    block.className = `message-bubble ${className}`;

    const body = document.createElement("div");
    body.className = "message-bubble-text is-collapsed";
    if (options.command) {
        body.classList.add("has-inline-command");
        const command = document.createElement("span");
        command.className = "aethra-command-inline";
        command.textContent = options.command;
        const question = document.createElement("span");
        question.className = "aethra-command-question";
        question.textContent = options.commandText || "";
        body.append(command, document.createTextNode("\n"), question);
    } else {
        body.textContent = String(text ?? "");
    }
    block.appendChild(body);

    const toggle = document.createElement("button");
    toggle.type = "button";
    toggle.className = "message-expand-toggle";
    toggle.textContent = "Read more";
    toggle.setAttribute("aria-expanded", "false");
    toggle.hidden = true;
    toggle.addEventListener("click", () => {
        const expanded = toggle.getAttribute("aria-expanded") === "true";
        toggle.setAttribute("aria-expanded", String(!expanded));
        body.classList.toggle("is-collapsed", expanded);
        toggle.textContent = expanded ? "Read more" : "Show less";
    });
    block.appendChild(toggle);

    if (options.time) {
        const meta = document.createElement("time");
        meta.className = "message-bubble-time";
        meta.dateTime = new Date().toISOString();
        meta.textContent = options.time;
        block.appendChild(meta);
    }

    if (options.actions !== false) addMessageActions(block, { ...options, text: String(text ?? "") });
    container.appendChild(block);
    requestAnimationFrame(() => {
        if (body.scrollHeight > body.clientHeight + 2) {
            toggle.hidden = false;
        } else {
            body.classList.remove("is-collapsed");
        }
    });
    return block;
}

function appendAethraMessageAttachments(message, files) {
    if (!message || !files?.length) return;
    const gallery = document.createElement("div");
    gallery.className = "aethra-message-attachments";
    files.forEach((file) => {
        const mime = getAethraFileMimeType(file);
        const item = document.createElement("div");
        item.className = "aethra-message-attachment";
        if (mime.startsWith("image/")) {
            const image = document.createElement("img");
            image.src = getAethraPreviewUrl(file);
            image.alt = file.name;
            image.addEventListener("click", () => openAethraImagePreview(image.src, file.name));
            item.appendChild(image);
        } else {
            const icon = document.createElement("span");
            icon.className = "aethra-file-icon";
            icon.textContent = mime === "application/pdf" ? "PDF" : mime === "text/csv" ? "CSV" : mime === "application/json" ? "{}" : "TXT";
            const label = document.createElement("span");
            label.className = "aethra-message-attachment-name";
            label.textContent = file.webkitRelativePath || file.name;
            const meta = document.createElement("small");
            meta.className = "aethra-message-attachment-meta";
            meta.textContent = `${mime.split("/").pop().toUpperCase()} · ${formatAethraFileSize(file.size)}`;
            label.appendChild(meta);
            item.append(icon, label);
        }
        gallery.appendChild(item);
    });
    message.appendChild(gallery);
}

async function encodeAethraAttachment(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = "";
    for (let offset = 0; offset < bytes.length; offset += 0x8000) {
        binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
    }
    return {
        name: file.webkitRelativePath || file.name,
        mimeType: getAethraFileMimeType(file),
        data: btoa(binary)
    };
}

function appendAethraActivity(activity) {
    if (!activity || typeof activity !== "object") return;
    const details = document.createElement("details");
    details.className = "aethra-activity";
    const summary = document.createElement("summary");
    summary.textContent = activity.kind === "web_search" ? "Search activity and sources" : "Code and execution output";
    details.appendChild(summary);

    const addSection = (title, values, asCode = false) => {
        if (!Array.isArray(values) || values.length === 0) return;
        const heading = document.createElement("strong");
        heading.className = "aethra-activity-heading";
        heading.textContent = title;
        details.appendChild(heading);
        values.forEach((value) => {
            const item = document.createElement(asCode ? "pre" : "div");
            item.className = asCode ? "aethra-activity-code" : "aethra-activity-item";
            if (asCode) item.textContent = String(value);
            else if (title === "Sources" && value && typeof value.url === "string") {
                const link = document.createElement("a");
                link.href = value.url;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = value.title || value.url;
                item.appendChild(link);
            } else item.textContent = String(value);
            details.appendChild(item);
        });
    };
    addSection("Searches", activity.queries);
    addSection("Pages opened", activity.checkedUrls);
    addSection("Sources", activity.sources);
    addSection("Code", activity.code, true);
    addSection("Output", activity.output, true);
    aiMessages.appendChild(details);
}

const COMMON_REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏", "🔥", "🎉", "👏", "🤔", "😍", "💯", "😎", "🥰", "😡", "✅", "👀", "🤝", "💡", "🙌", "🤣", "😴", "💪", "✨"];
let stopSharedChatMessages = null;
let stopOwnMessageState = null;
let stopSharedReactions = null;
let ownMessageState = {};
let sharedReactions = {};
const renderedChatMessages = new Map();
const sharedChatMessageData = new Map();
const selectedMessageIds = new Set();
const messageSelectionBar = document.getElementById("messageSelectionBar");
const messageSelectionCount = document.getElementById("messageSelectionCount");
let messageSelectionMode = false;
let messagePressTimer = null;
let messagePressTarget = null;
let messagePressOrigin = null;
let longPressClickConsumed = false;

function updateMessageSelectionUI() {
    messageSelectionMode = selectedMessageIds.size > 0;
    if (messageSelectionCount) messageSelectionCount.textContent = selectedMessageIds.size + (selectedMessageIds.size === 1 ? " message selected" : " messages selected");
    if (messageSelectionBar) messageSelectionBar.hidden = selectedMessageIds.size === 0;
    renderedChatMessages.forEach((block, id) => block.classList.toggle("is-selected", selectedMessageIds.has(id)));
}

function toggleMessageSelection(id) {
    if (!id) return;
    if (selectedMessageIds.has(id)) selectedMessageIds.delete(id);
    else selectedMessageIds.add(id);
    updateMessageSelectionUI();
}

function clearMessageSelection() {
    selectedMessageIds.clear();
    updateMessageSelectionUI();
}

function cancelMessagePress() {
    if (messagePressTimer) clearTimeout(messagePressTimer);
    messagePressTimer = null;
    messagePressTarget = null;
    messagePressOrigin = null;
}

if (messages) {
    messages.addEventListener("pointerdown", (event) => {
        const block = event.target.closest("article[data-message-id]");
        if (!block || event.button !== 0) return;
        if (event.pointerType === "touch") {
            block.classList.add("message-actions-visible");
            window.clearTimeout(block.messageActionsRevealTimer);
            block.messageActionsRevealTimer = window.setTimeout(() => block.classList.remove("message-actions-visible"), 2600);
        }
        cancelMessagePress();
        messagePressTarget = block;
        messagePressOrigin = { x: event.clientX, y: event.clientY };
        messagePressTimer = setTimeout(() => {
            const id = messagePressTarget?.dataset.messageId;
            if (id) { longPressClickConsumed = true; toggleMessageSelection(id); }
        }, 450);
    }, { passive: true });
    messages.addEventListener("pointermove", (event) => {
        if (!messagePressTimer || !messagePressOrigin) return;
        if (Math.abs(event.clientX - messagePressOrigin.x) > 25 || Math.abs(event.clientY - messagePressOrigin.y) > 25) cancelMessagePress();
    }, { passive: true });
    window.addEventListener("pointerup", () => {
        cancelMessagePress();
        window.setTimeout(() => { longPressClickConsumed = false; }, 500);
    }, { passive: true });
    window.addEventListener("pointercancel", cancelMessagePress, { passive: true });
    messages.addEventListener("contextmenu", (event) => {
        if (event.target.closest("article[data-message-id]")) event.preventDefault();
    });
    messages.addEventListener("click", (event) => {
        const block = event.target.closest("article[data-message-id]");
        if (!block) return;
        if (longPressClickConsumed) {
            longPressClickConsumed = false;
            event.preventDefault(); event.stopPropagation();
            return;
        }
        if (messageSelectionMode) {
            event.preventDefault(); event.stopPropagation();
            toggleMessageSelection(block.dataset.messageId);
        }
    }, true);
}

document.getElementById("cancelMessageSelection")?.addEventListener("click", clearMessageSelection);
document.getElementById("deleteSelectedMessages")?.addEventListener("click", openBatchMessageDeleteDialog);

function openBatchMessageDeleteDialog() {
    if (!selectedMessageIds.size) return;
    document.querySelector(".message-batch-delete-backdrop")?.remove();
    const selected = [...selectedMessageIds];
    const allAreMineAndActive = selected.every((id) => {
        const data = renderedChatMessages.get(id)?.dataset.messageData;
        if (!data) return false;
        const message = JSON.parse(data);
        return message.senderId === currentUser?.uid && !message.deletedForEveryone;
    });
    const overlay = document.createElement("div"); overlay.className = "message-batch-delete-backdrop";
    const dialog = document.createElement("section"); dialog.className = "message-batch-delete-dialog"; dialog.setAttribute("role", "dialog"); dialog.setAttribute("aria-modal", "true");
    const heading = document.createElement("strong"); heading.textContent = "Delete " + selected.length + (selected.length === 1 ? " message?" : " messages?"); dialog.appendChild(heading);
    const add = (label, action, danger = false) => {
        const button = document.createElement("button"); button.type = "button"; button.className = "message-delete-choice" + (danger ? " is-danger" : ""); button.textContent = label;
        button.addEventListener("click", async () => {
            button.disabled = true;
            try { await action(); overlay.remove(); clearMessageSelection(); }
            catch (error) { console.error("Could not delete selected chat messages:", error); alert(error?.message || "Some selected messages could not be deleted."); button.disabled = false; }
        });
        dialog.appendChild(button);
    };
    add("Delete for me", async () => {
        await Promise.all(selected.map((id) => set(ref(database, "messageUserState/" + currentUser.uid + "/" + id + "/hidden"), true)));
    }, true);
    if (allAreMineAndActive) add("Delete for everyone", async () => {
        await Promise.all(selected.map(async (id) => {
            const data = JSON.parse(renderedChatMessages.get(id)?.dataset.messageData || "{}");
            await update(ref(database, "messages/" + id), { deletedForEveryone: true, deletedAt: Date.now() });
            if (data.mediaPath) await removeChatMedia(data.mediaPath).catch((error) => console.warn("Media cleanup failed:", error));
        }));
    }, true);
    add("Cancel", () => {});
    overlay.appendChild(dialog);
    overlay.addEventListener("click", (event) => { if (event.target === overlay) overlay.remove(); });
    document.body.appendChild(overlay);
}

function addMessageActions(block, options = {}) {
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "message-menu-trigger";
    trigger.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 9 7 7 7-7" /></svg>';
    trigger.title = "Message options";
    trigger.setAttribute("aria-label", "Open message options");
    trigger.setAttribute("aria-expanded", "false");
    trigger.addEventListener("click", (event) => {
        event.stopPropagation();
        const existing = block.querySelector(".message-action-menu");
        if (existing) { existing.remove(); trigger.setAttribute("aria-expanded", "false"); }
        else openMessageMoreMenu(block, options, trigger);
    });
    block.appendChild(trigger);
    const reactions = document.createElement("div");
    reactions.className = "message-reaction-summary";
    block.appendChild(reactions);
}

function closeMessageActionMenus() {
    document.querySelectorAll(".message-action-menu, .message-delete-dialog").forEach((menu) => menu.remove());
    document.querySelectorAll(".message-menu-trigger[aria-expanded='true']").forEach((button) => button.setAttribute("aria-expanded", "false"));
}

document.addEventListener("click", (event) => {
    if (!event.target.closest(".message-action-menu, .message-delete-dialog, .message-menu-trigger")) closeMessageActionMenus();
});

function openMessageMoreMenu(block, options, trigger) {
    closeMessageActionMenus();
    const menu = document.createElement("div");
    menu.className = "message-action-menu";
    menu.setAttribute("role", "menu");
    const text = options.text || block.querySelector(".message-bubble-text")?.textContent || "";
    const item = (label, callback, className = "") => {
        const button = document.createElement("button");
        button.type = "button"; button.className = "message-menu-item " + className;
        button.textContent = label; button.setAttribute("role", "menuitem");
        button.addEventListener("click", async (event) => {
            event.stopPropagation();
            try { await callback(); }
            catch (error) { console.error("Message menu action failed:", error); alert(error?.message || "That message action could not be completed."); }
        });
        menu.appendChild(button); return button;
    };
    item("Message info", () => {
        const when = options.messageId && renderedChatMessages.get(options.messageId)?.querySelector("time")?.textContent;
        alert("From: " + (options.senderName || "You") + (when ? "\nSent: " + when : ""));
        closeMessageActionMenus();
    });
    item("Reply", () => {
        const input = options.scope === "chat" ? messageInput : aiInput;
        if (!input) return;
        input.value = "↪ " + (options.senderName || "Message") + ": " + text.slice(0, 100) + (text.length > 100 ? "…" : "") + "\n";
        input.dataset.replyTo = options.messageId || ""; input.focus(); closeMessageActionMenus();
    });
    item("Copy", async () => { await navigator.clipboard.writeText(text); closeMessageActionMenus(); });
    const reactButton = item("React", () => {
        let tray = menu.querySelector(".message-menu-reactions");
        if (tray) { tray.remove(); reactButton.setAttribute("aria-expanded", "false"); return; }
        tray = document.createElement("div"); tray.className = "message-menu-reactions";
        COMMON_REACTIONS.forEach((emoji) => {
            const reaction = document.createElement("button"); reaction.type = "button"; reaction.textContent = emoji; reaction.title = "React " + emoji;
            reaction.addEventListener("click", async (event) => {
                event.stopPropagation();
                if (options.scope === "chat" && options.messageId && currentUser) await set(ref(database, "messageReactions/" + options.messageId + "/" + currentUser.uid), { emoji, name: currentUser.name || "Member" });
                else { const summary = block.querySelector(".message-reaction-summary"); summary.textContent = emoji; }
                closeMessageActionMenus();
            });
            tray.appendChild(reaction);
        });
        menu.appendChild(tray);
        reactButton.setAttribute("aria-expanded", "true");
    });
    reactButton.setAttribute("aria-expanded", "false");
    if (options.mediaPath) {
        item("Open in app", async () => { closeMessageActionMenus(); await openChatMediaViewer(options); });
        if (["image/", "video/"].some((prefix) => (options.mimeType || "").startsWith(prefix))) {
            item("Rotate", () => {
                const media = block.querySelector(".message-attachment img, .message-attachment video");
                if (media) { media.dataset.rotation = String((Number(media.dataset.rotation) || 0) + 90); media.style.transform = "scale(" + (media.dataset.zoom || 1) + ") rotate(" + media.dataset.rotation + "deg)"; }
            });
            item("Edit", () => {
                const media = block.querySelector(".message-attachment img, .message-attachment video");
                if (!media) return;
                const adjustment = prompt("Type grayscale, warm, or clear");
                if (adjustment === "grayscale") media.style.filter = "grayscale(1)";
                else if (adjustment === "warm") media.style.filter = "sepia(.45) saturate(1.25)";
                else if (adjustment === "clear") media.style.filter = "";
            });
            item("Zoom in", () => {
                const media = block.querySelector(".message-attachment img, .message-attachment video");
                if (media) { media.dataset.zoom = String(Math.min(2.5, (Number(media.dataset.zoom) || 1) + .2)); media.style.transform = "scale(" + media.dataset.zoom + ") rotate(" + (media.dataset.rotation || 0) + "deg)"; }
            });
            item("Zoom out", () => {
                const media = block.querySelector(".message-attachment img, .message-attachment video");
                if (media) { media.dataset.zoom = String(Math.max(.6, (Number(media.dataset.zoom) || 1) - .2)); media.style.transform = "scale(" + media.dataset.zoom + ") rotate(" + (media.dataset.rotation || 0) + "deg)"; }
            });
        }
        item("Download", async () => {
            const url = await getChatMediaUrl(options.mediaPath);
            const link = document.createElement("a"); link.href = url; link.download = options.fileName || "download"; link.rel = "noopener"; link.click();
            closeMessageActionMenus();
        });
        if ((options.mimeType || "").startsWith("image/")) item("Search image on web", async () => {
            const tab = window.open("about:blank", "_blank"); const url = await getChatMediaUrl(options.mediaPath);
            if (tab) tab.location = "https://www.google.com/searchbyimage?image_url=" + encodeURIComponent(url);
            closeMessageActionMenus();
        });
        else if ((options.mimeType || "").startsWith("video/")) item("Search on web", () => window.open("https://www.google.com/search?q=" + encodeURIComponent(options.fileName || "video"), "_blank", "noopener,noreferrer"));
    }
    item("Forward", async () => {
        if (!currentUser) return alert("Please log in to forward this message.");
        await push(ref(database, "messages"), { senderId: currentUser.uid, senderName: currentUser.name || "Member", kind: options.kind || "text", text, forwarded: true, createdAt: Date.now(), ...(options.mediaPath ? { mediaPath: options.mediaPath, fileName: options.fileName, mimeType: options.mimeType } : {}) });
        closeMessageActionMenus();
    });
    item(ownMessageState[options.messageId]?.pinned ? "Unpin" : "Pin", async () => {
        if (options.scope === "chat" && options.messageId && currentUser) await set(ref(database, "messageUserState/" + currentUser.uid + "/" + options.messageId + "/pinned"), !ownMessageState[options.messageId]?.pinned);
        else block.classList.toggle("is-pinned");
        closeMessageActionMenus();
    });
    item(ownMessageState[options.messageId]?.starred ? "Starred" : "Star", async () => {
        if (options.scope === "chat" && options.messageId && currentUser) await set(ref(database, "messageUserState/" + currentUser.uid + "/" + options.messageId + "/starred"), !ownMessageState[options.messageId]?.starred);
        else block.classList.toggle("is-starred");
        closeMessageActionMenus();
    });
    item("Delete", () => openMessageDeleteDialog(block, options), "is-danger");
    item("Cancel", () => closeMessageActionMenus());
    block.appendChild(menu);
    trigger?.setAttribute("aria-expanded", "true");
}

function openMessageDeleteDialog(block, options) {
    closeMessageActionMenus();
    const dialog = document.createElement("div");
    dialog.className = "message-delete-dialog";
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-label", "Delete message");
    const heading = document.createElement("strong"); heading.textContent = "Delete message?"; dialog.appendChild(heading);
    const addButton = (label, callback, danger = false) => {
        const button = document.createElement("button"); button.type = "button";
        button.className = "message-delete-choice" + (danger ? " is-danger" : ""); button.textContent = label;
        button.addEventListener("click", async (event) => {
            event.stopPropagation();
            try { await callback(); dialog.remove(); }
            catch (error) { console.error("Message delete failed:", error); alert(error?.message || "The message could not be deleted."); }
        });
        dialog.appendChild(button);
    };
    if (options.scope === "chat" && options.messageId && currentUser) {
        addButton("Delete for me", () => set(ref(database, "messageUserState/" + currentUser.uid + "/" + options.messageId + "/hidden"), true), true);
        if (options.senderId === currentUser.uid) addButton("Delete for everyone", async () => {
            await update(ref(database, "messages/" + options.messageId), { deletedForEveryone: true, deletedAt: Date.now() });
            if (options.mediaPath) await removeChatMedia(options.mediaPath).catch((error) => console.warn("Media cleanup failed:", error));
        }, true);
    } else addButton("Delete for me", () => block.remove(), true);
    addButton("Cancel", () => {});
    block.appendChild(dialog);
}

async function openChatMediaViewer(options) {
    const viewer = document.getElementById("chatMediaViewer");
    const title = document.getElementById("chatMediaViewerTitle");
    const content = document.getElementById("chatMediaViewerContent");
    if (!viewer || !content || !options.mediaPath) return;
    title.textContent = options.fileName || "Chat attachment";
    content.replaceChildren();
    viewer.hidden = false;
    document.body.classList.add("media-viewer-open");
    try {
        const url = await getChatMediaUrl(options.mediaPath);
        const mime = options.mimeType || "";
        if (mime.startsWith("image/")) {
            const image = document.createElement("img"); image.src = url; image.alt = options.fileName || "Chat image"; content.appendChild(image);
        } else if (mime.startsWith("video/")) {
            const video = document.createElement("video"); video.src = url; video.controls = true; video.autoplay = true; video.playsInline = true; content.appendChild(video);
        } else if (mime === "application/pdf" || (options.fileName || "").toLowerCase().endsWith(".pdf")) {
            const frame = document.createElement("iframe"); frame.src = url; frame.title = options.fileName || "PDF attachment"; content.appendChild(frame);
        } else if ((options.fileName || "").toLowerCase().endsWith(".md")) {
            if (window.matchMedia("(max-width: 767px)").matches) {
                const note = document.createElement("p"); note.className = "media-viewer-note"; note.textContent = "Markdown preview is available on laptops. You can still download this file."; content.appendChild(note);
            } else {
                const response = await fetch(url);
                if (!response.ok) throw new Error("The Markdown file could not be loaded.");
                renderMarkdownDocument(await response.text(), content);
            }
        } else if (mime.startsWith("text/") || mime === "application/json") {
            const response = await fetch(url);
            if (!response.ok) throw new Error("The text file could not be loaded.");
            const pre = document.createElement("pre"); pre.textContent = await response.text(); content.appendChild(pre);
        } else {
            const note = document.createElement("p"); note.className = "media-viewer-note"; note.textContent = "Preview is not available for this file type. Use Download from the message menu."; content.appendChild(note);
        }
    } catch (error) {
        console.error("Could not open attachment in app:", error);
        const note = document.createElement("p"); note.className = "media-viewer-note"; note.textContent = error?.message || "This attachment could not be opened."; content.replaceChildren(note);
    }
}

function renderMarkdownDocument(markdown, container) {
    const output = document.createElement("article"); output.className = "markdown-preview";
    let list = null; let code = false; let codeLines = [];
    const fence = String.fromCharCode(96).repeat(3);
    const flushList = () => { if (list) { output.appendChild(list); list = null; } };
    String(markdown || "").split(/\r?\n/).forEach((line) => {
        if (line.trimStart().startsWith(fence)) {
            flushList();
            if (code) { const pre = document.createElement("pre"); pre.textContent = codeLines.join("\n"); output.appendChild(pre); codeLines = []; }
            code = !code; return;
        }
        if (code) { codeLines.push(line); return; }
        const heading = line.match(/^(#{1,6})\s+(.+)$/);
        if (heading) { flushList(); const h = document.createElement("h" + Math.min(6, heading[1].length)); h.textContent = heading[2]; output.appendChild(h); return; }
        const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
        if (bullet) { if (!list) list = document.createElement("ul"); const li = document.createElement("li"); li.textContent = bullet[1]; list.appendChild(li); return; }
        flushList();
        if (!line.trim()) return;
        const paragraph = document.createElement("p"); paragraph.textContent = line; output.appendChild(paragraph);
    });
    flushList();
    if (codeLines.length) { const pre = document.createElement("pre"); pre.textContent = codeLines.join("\n"); output.appendChild(pre); }
    container.replaceChildren(output);
}

document.getElementById("chatMediaViewerClose")?.addEventListener("click", () => {
    const viewer = document.getElementById("chatMediaViewer");
    viewer.hidden = true; document.body.classList.remove("media-viewer-open");
    document.getElementById("chatMediaViewerContent")?.replaceChildren();
});
document.getElementById("chatMediaViewer")?.addEventListener("click", (event) => {
    if (event.target.id === "chatMediaViewer") document.getElementById("chatMediaViewerClose")?.click();
});
document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !document.getElementById("chatMediaViewer")?.hidden) document.getElementById("chatMediaViewerClose")?.click();
});

function renderSharedChatMessage(id, data) {
    if (!messages || !currentUser || ownMessageState[id]?.hidden) {
        renderedChatMessages.get(id)?.remove(); renderedChatMessages.delete(id);
        selectedMessageIds.delete(id); updateMessageSelectionUI(); return;
    }
    renderedChatMessages.get(id)?.remove();
    const block = document.createElement("article"); const mine = data.senderId === currentUser.uid;
    block.className = "message-bubble " + (mine ? "message-bubble-user" : "message-bubble-aethra");
    block.dataset.messageId = id;
    if (selectedMessageIds.has(id)) block.classList.add("is-selected");
    if (ownMessageState[id]?.starred) block.classList.add("is-starred");
    if (ownMessageState[id]?.pinned) block.classList.add("is-pinned");
    if (data.forwarded) { const tag = document.createElement("small"); tag.className = "message-forwarded-label"; tag.textContent = "Forwarded"; block.appendChild(tag); }
    const sender = document.createElement("div"); sender.className = "message-sender-name"; sender.textContent = data.senderName || "Member"; block.appendChild(sender);
    if (data.replyToText) { const quote = document.createElement("blockquote"); quote.className = "message-reply-quote"; quote.textContent = data.replyToText; block.appendChild(quote); }
    if (data.deletedForEveryone) {
        const deleted = document.createElement("div"); deleted.className = "message-deleted-placeholder"; deleted.textContent = "This message was deleted"; block.appendChild(deleted);
        const deletedTime = document.createElement("time"); deletedTime.className = "message-bubble-time"; deletedTime.textContent = new Date(data.deletedAt || data.createdAt || Date.now()).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); block.appendChild(deletedTime);
        block.dataset.messageData = JSON.stringify(data); messages.appendChild(block); renderedChatMessages.set(id, block); return;
    }
    const content = document.createElement("div");
    if (data.kind === "attachment" && data.mediaPath) {
        content.className = "message-attachment";
        const fileName = document.createElement("div"); fileName.textContent = data.fileName || "Attachment"; content.appendChild(fileName);
        const mime = data.mimeType || "";
        if (mime.startsWith("image/")) { const img = document.createElement("img"); img.alt = data.fileName || "Shared image"; img.tabIndex = 0; img.title = "Open image in Mystic Studies"; img.addEventListener("click", () => openChatMediaViewer(data)); img.addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") openChatMediaViewer(data); }); getChatMediaUrl(data.mediaPath).then((url) => img.src = url).catch(() => img.alt = "Image unavailable"); content.appendChild(img); }
        else if (mime.startsWith("video/")) { const video = document.createElement("video"); video.controls = true; video.playsInline = true; getChatMediaUrl(data.mediaPath).then((url) => video.src = url).catch(() => {}); content.appendChild(video); }
        else if (mime.startsWith("audio/")) { const audio = document.createElement("audio"); audio.controls = true; getChatMediaUrl(data.mediaPath).then((url) => audio.src = url).catch(() => {}); content.appendChild(audio); }
        block.appendChild(content);
    } else {
        content.className = "message-bubble-text";
        content.textContent = data.text || "";
        if ((data.text || "").length > 420) {
            content.classList.add("is-collapsed");
            const toggle = document.createElement("button");
            toggle.type = "button"; toggle.className = "message-expand-toggle"; toggle.textContent = "Read more";
            toggle.setAttribute("aria-expanded", "false");
            toggle.addEventListener("click", () => {
                const expanded = toggle.getAttribute("aria-expanded") !== "true";
                toggle.setAttribute("aria-expanded", String(expanded));
                content.classList.toggle("is-collapsed", !expanded);
                toggle.textContent = expanded ? "Show less" : "Read more";
            });
            block.appendChild(content); block.appendChild(toggle);
        } else block.appendChild(content);
    }
    const time = document.createElement("time"); time.className = "message-bubble-time"; time.textContent = new Date(data.createdAt || Date.now()).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }); block.appendChild(time);
    addMessageActions(block, { scope: "chat", messageId: id, senderId: data.senderId, senderName: data.senderName, text: data.text || data.fileName || "", kind: data.kind, mediaPath: data.mediaPath, fileName: data.fileName, mimeType: data.mimeType });
    const reactionBar = block.querySelector(".message-reaction-summary");
    const totals = {}; Object.values(sharedReactions[id] || {}).forEach((r) => { const emoji = typeof r === "string" ? r : r?.emoji; if (emoji) totals[emoji] = (totals[emoji] || 0) + 1; });
    Object.entries(totals).forEach(([emoji, count]) => { const pill = document.createElement("span"); pill.className = "message-reaction-pill"; pill.textContent = emoji + " " + count; reactionBar.appendChild(pill); });
    block.dataset.messageData = JSON.stringify(data); messages.appendChild(block); renderedChatMessages.set(id, block); messages.scrollTop = messages.scrollHeight;
}

function updateChatListPreview() {
    if (!chatListPreview) return;
    const latest = [...sharedChatMessageData.entries()]
        .filter(([id]) => !ownMessageState[id]?.hidden)
        .sort(([, first], [, second]) => (Number(second?.createdAt) || 0) - (Number(first?.createdAt) || 0))[0];

    if (!latest) {
        chatListPreview.textContent = "No messages yet";
        if (chatListPreviewTime) chatListPreviewTime.textContent = "";
        return;
    }

    const [, data] = latest;
    const preview = document.createDocumentFragment();
    const sender = document.createElement("span");
    sender.className = "chat-list-preview-sender";
    sender.textContent = `${data.senderName || "Member"}: `;
    preview.appendChild(sender);

    if (data.deletedForEveryone) {
        preview.appendChild(document.createTextNode("This message was deleted"));
    } else if (data.kind === "attachment") {
        const mime = data.mimeType || "";
        const icon = document.createElement("span");
        icon.className = "chat-list-preview-icon";
        icon.setAttribute("aria-hidden", "true");
        let label = "File";
        if (mime.startsWith("image/")) {
            icon.textContent = "🖼️";
            label = mime === "image/gif" ? "GIF" : "Photo";
        } else if (mime.startsWith("video/")) {
            icon.textContent = "🎥";
            label = "Video";
        } else if (mime.startsWith("audio/")) {
            icon.textContent = "🎵";
            label = "Audio";
        } else {
            icon.textContent = "📄";
            label = "File";
        }
        preview.append(icon, document.createTextNode(` ${label}${data.fileName ? ` · ${data.fileName}` : ""}`));
    } else {
        preview.appendChild(document.createTextNode(String(data.text || "Message").replace(/\s+/g, " ").trim()));
    }

    chatListPreview.replaceChildren(preview);
    if (chatListPreviewTime) {
        const sentAt = new Date(Number(data.createdAt) || Date.now());
        chatListPreviewTime.dateTime = sentAt.toISOString();
        chatListPreviewTime.textContent = sentAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    }
}

function startSharedChatListeners(uid) {
    stopSharedChatMessages?.(); stopOwnMessageState?.(); stopSharedReactions?.();
    renderedChatMessages.forEach((element) => element.remove()); renderedChatMessages.clear(); sharedChatMessageData.clear(); ownMessageState = {}; sharedReactions = {};
    clearMessageSelection();
    stopOwnMessageState = onValue(ref(database, "messageUserState/" + uid), (snapshot) => {
        ownMessageState = snapshot.val() || {};
        renderedChatMessages.forEach((element, id) => { const data = element.dataset.messageData; if (data) renderSharedChatMessage(id, JSON.parse(data)); });
        updateChatListPreview();
    });
    const messagesRef = ref(database, "messages");
    const stops = [
        onChildAdded(messagesRef, (snap) => { const blockData = snap.val(); sharedChatMessageData.set(snap.key, blockData); renderSharedChatMessage(snap.key, blockData); const el = renderedChatMessages.get(snap.key); if (el) el.dataset.messageData = JSON.stringify(blockData); updateChatListPreview(); }),
        onChildChanged(messagesRef, (snap) => { const blockData = snap.val(); sharedChatMessageData.set(snap.key, blockData); renderSharedChatMessage(snap.key, blockData); const el = renderedChatMessages.get(snap.key); if (el) el.dataset.messageData = JSON.stringify(blockData); updateChatListPreview(); }),
        onChildRemoved(messagesRef, (snap) => { sharedChatMessageData.delete(snap.key); renderedChatMessages.get(snap.key)?.remove(); renderedChatMessages.delete(snap.key); selectedMessageIds.delete(snap.key); updateMessageSelectionUI(); updateChatListPreview(); })
    ];
    stopSharedChatMessages = () => stops.forEach((stop) => stop());
    stopSharedReactions = onValue(ref(database, "messageReactions"), (snapshot) => {
        sharedReactions = snapshot.val() || {};
        renderedChatMessages.forEach((block, id) => {
            const bar = block.querySelector(".message-reaction-summary"); if (!bar) return;
            bar.querySelectorAll(".message-reaction-pill").forEach((pill) => pill.remove());
            const totals = {}; Object.values(sharedReactions[id] || {}).forEach((r) => { const emoji = typeof r === "string" ? r : r?.emoji; if (emoji) totals[emoji] = (totals[emoji] || 0) + 1; });
            Object.entries(totals).forEach(([emoji, count]) => { const pill = document.createElement("span"); pill.className = "message-reaction-pill"; pill.textContent = emoji + " " + count; bar.appendChild(pill); });
        });
    });
}

function stopSharedChatListeners() {
    stopSharedChatMessages?.(); stopOwnMessageState?.(); stopSharedReactions?.();
    sharedChatMessageData.clear();
    updateChatListPreview();
    stopSharedChatMessages = null; stopOwnMessageState = null; stopSharedReactions = null;
    renderedChatMessages.forEach((element) => element.remove());
    renderedChatMessages.clear(); ownMessageState = {}; sharedReactions = {};
    clearMessageSelection();
}

function buildAethraToolPrompt(text, tool = null) {
    const intentGuidance = [
        "Default to Understanding Mode: act like a patient, intelligent personal teacher. First identify what the user is asking and answer that exact question in simple, natural, student-friendly language. Explain difficult terms, break complex ideas into small parts, and explain why and how things work when useful. Use a relatable example only when it helps, and keep the answer as short as the question allows.",
        "When the user asks about formulas, give the formula, explain what it calculates, define every variable and symbol, say when to use it, and include a simple worked example when appropriate. Do not just list formulas.",
        "Use recent conversation context for follow-ups such as Why?, How?, or explain that again. Do not restart a full explanation when a focused follow-up is enough. Ask one short clarification only when the request is genuinely unclear. Never invent a grade, chapter, subject, or requirement.",
        "Use headings, short paragraphs, numbered steps, tables, and mathematical notation when they make the answer clearer. Avoid excessive headings, repeated conclusions, and unnecessary follow-up questions. Follow an explicitly requested command or output format while keeping it understandable.",
        "Be accurate and clear about uncertainty. Do not claim live web research unless it was performed."
    ].join(" ");
    const raw = text.trim();
    const typedTool = !tool ? raw.match(/^([+/][^\s]+)(?:\s+([\s\S]*))?$/) : null;
    const activeTool = tool || (typedTool ? { value: typedTool[1].toLowerCase() } : null);
    const topic = typedTool ? (typedTool[2] || "").trim() : raw;
    if (!activeTool) return `${intentGuidance}\n\nUser request: ${raw}`;
    const token = activeTool.value.toLowerCase();
    if (token === "/chatgpt" || token === "/gemini") return `${intentGuidance}\n\nUser request: ${topic}`;
    if (token === "+web" || token === "+images") return topic;
    const instructions = {
        "/explain": "Explain the request clearly.",
        "/simple": "Explain in plain language with minimal jargon.",
        "/deep": "Give a thorough, nuanced explanation.",
        "/steps": "Break the solution into clear sequential steps.",
        "/examples": "Explain the idea and include useful examples.",
        "/summarize": "Summarize the supplied material and preserve key points.",
        "/notes": "Create organized study notes with key terms.",
        "/cornell": "Format as Cornell notes with cue questions, notes, and a summary.",
        "/flashcards": "Create concise question and answer flashcards.",
        "/quiz": "Create a quiz from the supplied topic or material, then include an answer key.",
        "/solve": "Solve the problem and show the reasoning steps.",
        "/check": "Check the supplied work, identify errors, and explain corrections.",
        "/improve": "Improve the supplied content while preserving its intent.",
        "/rewrite": "Rewrite the supplied content as requested.",
        "/ideas": "Generate several distinct ideas without ranking them.",
        "/brainstorm": "Generate a broad set of distinct possibilities.",
        "/describe": "Provide a clear, detailed description of the supplied subject.",
        "/image": "Generate an image based on the user's description.",
        "/editimage": "Edit the attached image according to the user's instructions.",
        "/diagram": "Create a structured diagram specification for the topic.",
        "/flowchart": "Create a clear flowchart in Mermaid syntax.",
        "/mindmap": "Create a hierarchical mind map in Mermaid syntax.",
        "/table": "Present the result as a well-organized table.",
        "/code": "Provide working code in an appropriate language and explain its use.",
        "/debug": "Find the issue, explain the cause, and provide corrected code.",
        "/convert": "Convert the supplied content into the requested format.",
        "/compare": "Compare the supplied items using clear criteria.",
        "/research": "Answer from available knowledge. Do not claim to have searched the web.",
        "/creator": "Prepare a safe administrator-only implementation proposal for AETHRA Creator Hub PRO MAX. Keep it distinct from AETHRA Game Studio and AETHRA Anime Studio. Inspect existing event listeners and HTML IDs, preserve Firebase security and existing features, list affected files and tests, and require explicit confirmation before publishing.",
        "/link": "Create a webpage or link structure for the request.",
        "/run": "Create a small runnable program for the request.",
        deepsearch: "Give a detailed, multi-layered explanation. Separate established facts, uncertainty, and examples. Do not claim live web research.",
        sources: "Suggest trustworthy source types and references. Only provide a URL or citation when confident it is real; never invent a source.",
        research: "Create a structured research brief with the main question, scope, key subquestions, evidence to seek, and next steps. Do not claim web research was performed.",
        compare: "Compare the options or ideas using clear criteria, similarities, differences, and a concise recommendation when appropriate.",
        analyze: "Analyze the information carefully, identify patterns and assumptions, and explain the reasoning in clear steps.",
        summarize: "Summarize the key points clearly, preserving important nuance and distinguishing facts from opinions.",
        factcheck: "Evaluate each claim separately. Explain what can be supported from available knowledge and what needs live external verification; do not pretend to have checked the web."
    };
    const instruction = activeTool.instruction || instructions[token] || instructions[token.replace(/^[+]/, "")];
    if (!instruction) return `${intentGuidance}\n\nUser request: ${topic}`;
    return `${intentGuidance}\n\n${instruction}\n\nUser request: ${topic}`;
}

async function sendAethraMessage() {
    if (!aiInput || !aiMessages || aethraRequestInProgress) return;

    const text = aiInput.value.trim();
    const typedTool = text.match(/^([+/][^\s]+)(?:\s+([\s\S]*))?$/);
    const requestTool = typedTool ? { value: typedTool[1].toLowerCase() } : null;
    const question = typedTool ? (typedTool[2] || "").trim() : text;
    const filesToSend = [...selectedAethraFiles];
    if (!question && !filesToSend.length) { aiInput.focus(); return; }

    const commandValue = requestTool?.value || "";
    const useGemini = commandValue === "/gemini";
    const externalImageSearch = commandValue === "+images" && Boolean(question) && filesToSend.length === 0;
    const messageText = requestTool ? `${requestTool.value}\n${question}` : question;

    if (externalImageSearch) {
        const userMessage = appendExpandableTextMessage(aiMessages, "message-bubble-user aethra-message", messageText, requestTool ? { command: requestTool.value, commandText: question } : {});
        aethraHistory.push({ role: "user", content: `${requestTool.value} ${question}`, timestamp: Date.now() });
        aiInput.value = "";
        updateAethraInputPreview();
        autoResizeAethraInput();
        updateAethraSendButton();
        setAethraCommandMenuOpen(false);
        setAethraAttachmentMenuOpen(false);
        const searchUrl = `https://www.google.com/search?tbm=isch&q=${encodeURIComponent(question)}`;
        window.open(searchUrl, "_blank", "noopener,noreferrer");
        const searchStatus = "Google Images opened in a new tab. AETHRA has not read those results.";
        appendExpandableTextMessage(aiMessages, "message-bubble-aethra aethra-message", searchStatus);
        void saveAethraArchiveTurn({ question, command: commandValue, assistantText: searchStatus }).catch((error) => {
            console.error("Could not save the AETHRA chat:", error);
            if (aethraArchiveStatus) aethraArchiveStatus.textContent = "This conversation could not be saved to history.";
        });
        if (isAethraChatNearBottom()) aiMessages.scrollTop = aiMessages.scrollHeight;
        updateAethraScrollControls();
        return;
    }

    const shouldFollowLatest = isAethraChatNearBottom();
    aethraRequestInProgress = true;
    aiInput.disabled = true;
    aiToolsToggle && (aiToolsToggle.disabled = true);
    aiThinkToggle && (aiThinkToggle.disabled = true);
    aiVoiceButton && (aiVoiceButton.disabled = true);
    if (aiSendButton) {
        aiSendButton.classList.add("is-loading");
        aiSendButton.setAttribute("aria-label", "Sending message");
        aiSendButton.title = "AETHRA is working";
    }
    aiAttachmentList?.querySelectorAll("button").forEach((button) => button.disabled = true);
    updateAethraSendButton();

    const userMessage = appendExpandableTextMessage(
        aiMessages,
        "message-bubble-user aethra-message is-pending",
        messageText || "",
        requestTool ? { command: requestTool.value, commandText: question } : {}
    );
    appendAethraMessageAttachments(userMessage, filesToSend);

    const thinkingMessage = document.createElement("div");
    thinkingMessage.className = "message-bubble message-bubble-status aethra-message aethra-thinking";
    thinkingMessage.setAttribute("role", "status");
    thinkingMessage.setAttribute("aria-label", "AETHRA is thinking");
    const thinkingLabel = document.createElement("span");
    thinkingLabel.textContent = commandValue === "+web" || commandValue === "+deepsearch" || commandValue === "/research"
        ? `Searching for: ${question.slice(0, 160)}`
        : filesToSend.length
            ? `Reading ${filesToSend.length} attachment${filesToSend.length === 1 ? "" : "s"}…`
            : commandValue === "/run" ? "Running code in an isolated sandbox" : "AETHRA is thinking";
    const thinkingDots = document.createElement("span");
    thinkingDots.className = "aethra-thinking-dots";
    thinkingDots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i += 1) {
        const dot = document.createElement("span");
        dot.className = "aethra-thinking-dot";
        thinkingDots.appendChild(dot);
    }
    thinkingMessage.append(thinkingLabel, thinkingDots);
    aiMessages.appendChild(thinkingMessage);
    if (shouldFollowLatest) aiMessages.scrollTop = aiMessages.scrollHeight;

    try {
        const backendHandlesTool = commandValue === "+web" || commandValue === "+deepsearch" || commandValue === "/research" || commandValue === "/run";
        const attachments = await Promise.all(filesToSend.map(encodeAethraAttachment));
        const requestMessage = question
            ? (backendHandlesTool || !requestTool || useGemini ? question : buildAethraToolPrompt(question, requestTool))
            : requestTool && filesToSend.length && !useGemini && !["/image", "/editimage", "/describe", "/cornell"].includes(commandValue)
                ? buildAethraToolPrompt("Use the attached file(s) as the source material.", requestTool)
                : "";
        const data = await askAethra({
            message: requestMessage,
            command: useGemini ? null : commandValue || null,
            provider: useGemini ? "gemini" : null,
            history: aethraHistory.slice(-10).map((item) => ({ role: item.role, content: item.content.slice(0, 4000) })),
            files: attachments,
            think: aethraThinkMode
        });

        const imagePayload = data?.result?.type === "image"
            ? data.result
            : data?.image && typeof data.image.data === "string"
                ? data.image
                : typeof data?.imageData === "string"
                    ? { data: data.imageData, mimeType: data.mimeType || "image/png" }
                    : null;
        const imageResponse = imagePayload ? { ...imagePayload, mimeType: imagePayload.mimeType || data?.mimeType || "image/png" } : null;
        const textResponse = imageResponse ? null
            : typeof data?.result === "string" ? data.result
                : typeof data?.result?.text === "string" ? data.result.text
                    : typeof data?.answer === "string" ? data.answer
                        : typeof data?.text === "string" ? data.text : null;
        if (textResponse === null && !imageResponse) throw new Error("AETHRA returned an unsupported response.");

        userMessage.classList.remove("is-pending");
        thinkingMessage.remove();
        aethraHistory.push({
            role: "user",
            content: `${requestTool ? `${requestTool.value} ` : ""}${question}${filesToSend.length ? `\n[Attached: ${filesToSend.map((file) => file.name).join(", ")}]` : ""}`,
            timestamp: Date.now()
        });
        selectedAethraFiles = [];
        aiInput.value = "";
        renderAethraAttachments();
        updateAethraInputPreview();
        autoResizeAethraInput();

        if (textResponse !== null) {
            appendExpandableTextMessage(aiMessages, "message-bubble-aethra aethra-message", textResponse || "AETHRA returned an empty response.");
            aethraHistory.push({ role: "assistant", content: textResponse, timestamp: Date.now() });
        } else {
            const responseMessage = document.createElement("div");
            responseMessage.className = "message-bubble message-bubble-aethra aethra-message";
            const image = document.createElement("img");
            image.src = `data:${imageResponse.mimeType};base64,${imageResponse.data}`;
            image.alt = "AETHRA generated image";
            image.loading = "lazy";
            image.style.maxWidth = "100%";
            image.style.borderRadius = "12px";
            image.title = "Open image in Mystic Studies";
            image.addEventListener("click", () => openAethraImagePreview(image.src, image.alt));
            responseMessage.appendChild(image);
            aiMessages.appendChild(responseMessage);
        }
        appendAethraActivity(data?.activity);
        void saveAethraArchiveTurn({ question, command: commandValue, files: filesToSend, assistantText: textResponse || "", assistantImage: imageResponse }).catch((error) => {
            console.error("Could not save the AETHRA chat:", error);
            if (aethraArchiveStatus) aethraArchiveStatus.textContent = "This conversation could not be saved to history.";
        });
    } catch (error) {
        console.error("AETHRA request failed:", error);
        userMessage.remove();
        thinkingMessage.remove();
        const errorMessage = document.createElement("div");
        errorMessage.className = "message-bubble message-bubble-status message-bubble-error aethra-message aethra-error";
        errorMessage.textContent = "AETHRA couldn't complete that request. Your text and attachments are still here so you can retry.";
        aiMessages.appendChild(errorMessage);
    } finally {
        aethraRequestInProgress = false;
        aiInput.disabled = false;
        if (aiToolsToggle) aiToolsToggle.disabled = false;
        if (aiThinkToggle) aiThinkToggle.disabled = false;
        if (aiVoiceButton) aiVoiceButton.disabled = !aethraSpeechRecognition;
        if (aiSendButton) {
            aiSendButton.classList.remove("is-loading");
            aiSendButton.setAttribute("aria-label", "Send message");
            aiSendButton.title = "Send message";
        }
        renderAethraAttachments();
        autoResizeAethraInput();
        updateAethraSendButton();
        if (shouldFollowLatest) aiMessages.scrollTop = aiMessages.scrollHeight;
        updateAethraScrollControls();
    }
}
/* =========================================================
   AETHRA SEND BUTTON
========================================================= */

if (aiSendButton) {
    aiSendButton.addEventListener(
        "click",
        sendAethraMessage
    );
}


/* =========================================================
   ELEMENT REFERENCES
========================================================= */

const welcomeScreen =
    document.getElementById("welcomeScreen");

const enterMysticButton =
    document.getElementById("enterMysticButton");

const memberSearch =
    document.getElementById("memberSearch");

const membersContainer =
    document.getElementById("membersContainer");
const memberAccessAdminPanel = document.getElementById("memberAccessAdminPanel");
const memberAccessControls = document.getElementById("memberAccessControls");
const openRevokedAccessPageButton = document.getElementById("openRevokedAccessPage");
const removedAccessCount = document.getElementById("removedAccessCount");
const revokedAccessList = document.getElementById("revokedAccessList");
const revokedAccessSearch = document.getElementById("revokedAccessSearch");

const adminButton =
    document.getElementById("adminButton");

const adminPendingCount =
    document.getElementById("adminPendingCount");

const waitingRoomContainer =
    document.getElementById("waitingRoomContainer");

const adminMembersContainer =
    document.getElementById("adminMembersContainer");

const adminAnnouncementInput =
    document.getElementById("adminAnnouncementInput");

const adminAnnouncementButton =
    document.getElementById("adminAnnouncementButton");

/* =========================================================
   2. BASIC APP STATE
========================================================= */

let currentUser = null;
let stopWaitingRoomListener = null;
let stopMemberAccessListener = null;
let authActionInProgress = false;

let pollOptionCount = 2;
const aethraHistory = [];
let activeAethraChatId = null;
let activeAethraChatOwner = null;
let activeAethraChatTitle = "";
let activeAethraChatReady = Promise.resolve();
let aethraArchiveCache = {};

function getAethraArchiveMessages(chat) {
    return Object.entries(chat?.messages || {})
        .map(([id, message]) => ({ id, ...message }))
        .sort((first, second) => (Number(first.createdAt) || 0) - (Number(second.createdAt) || 0));
}

function getAethraArchiveTitle(question, files = []) {
    const title = String(question || files[0]?.webkitRelativePath || files[0]?.name || "AETHRA chat").replace(/\s+/g, " ").trim();
    return title.slice(0, 54) || "AETHRA chat";
}

function setAethraArchivePanelOpen(open) {
    if (!aethraArchivePanel) return;
    aethraArchivePanel.hidden = !open;
    aethraArchiveToggle?.setAttribute("aria-expanded", String(open));
    if (open) void loadAethraArchive();
}

function renderAethraArchiveList() {
    if (!aethraArchiveList) return;
    aethraArchiveList.replaceChildren();
    const chats = Object.entries(aethraArchiveCache || {})
        .filter(([, chat]) => chat && typeof chat === "object")
        .sort(([, first], [, second]) => (Number(second.updatedAt) || 0) - (Number(first.updatedAt) || 0));

    if (!chats.length) {
        if (aethraArchiveStatus) aethraArchiveStatus.textContent = "Saved AETHRA conversations will appear here.";
        return;
    }
    if (aethraArchiveStatus) aethraArchiveStatus.textContent = `${chats.length} saved conversation${chats.length === 1 ? "" : "s"}`;

    chats.forEach(([chatId, chat]) => {
        const messages = getAethraArchiveMessages(chat);
        const latest = messages.at(-1);
        const item = document.createElement("button");
        item.type = "button";
        item.className = "aethra-archive-item";
        item.setAttribute("aria-label", `Open archived chat: ${chat.title || "AETHRA chat"}`);
        const copy = document.createElement("span");
        copy.className = "aethra-archive-item-copy";
        const title = document.createElement("strong");
        title.textContent = chat.title || "AETHRA chat";
        const preview = document.createElement("small");
        preview.textContent = latest?.kind === "image" ? "Generated image" : latest?.content || "Conversation";
        const time = document.createElement("time");
        if (chat.updatedAt) {
            const updated = new Date(Number(chat.updatedAt));
            time.dateTime = updated.toISOString();
            time.textContent = updated.toLocaleDateString([], { month: "short", day: "numeric" });
        }
        copy.append(title, preview);
        item.append(copy, time);
        item.addEventListener("click", () => restoreAethraArchiveChat(chatId));
        aethraArchiveList.appendChild(item);
    });
}

async function loadAethraArchive() {
    const uid = auth.currentUser?.uid;
    if (!uid) {
        if (aethraArchiveStatus) aethraArchiveStatus.textContent = "Sign in to view saved chats.";
        return;
    }
    if (aethraArchiveStatus) aethraArchiveStatus.textContent = "Loading saved chats…";
    try {
        const snapshot = await get(ref(database, `aethraChats/${uid}`));
        aethraArchiveCache = snapshot.val() || {};
        renderAethraArchiveList();
    } catch (error) {
        console.error("Could not load the AETHRA archive:", error);
        if (aethraArchiveStatus) aethraArchiveStatus.textContent = "Could not load chat history. Check your connection.";
    }
}

function appendArchivedAethraAttachments(container, attachments = []) {
    if (!Array.isArray(attachments) || !attachments.length) return;
    const gallery = document.createElement("div");
    gallery.className = "aethra-message-attachments";
    attachments.forEach((attachment) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "aethra-message-attachment aethra-archive-file-button";
        button.setAttribute("aria-label", `Open ${attachment.name || "saved file"} in Mystic Studies`);
        const icon = document.createElement("span");
        icon.className = "aethra-file-icon";
        icon.setAttribute("aria-hidden", "true");
        const mime = attachment.mimeType || "";
        const extension = String(attachment.name || "").split(".").pop()?.toLowerCase();
        icon.textContent = mime.startsWith("image/") ? "IMG" : mime === "application/pdf" ? "PDF" : AETHRA_CODE_EXTENSIONS.has(extension) ? "CODE" : "FILE";
        const text = document.createElement("span");
        text.className = "aethra-message-attachment-copy";
        const name = document.createElement("strong");
        name.textContent = attachment.name || "Saved attachment";
        const meta = document.createElement("small");
        meta.textContent = typeof attachment.textContent === "string" ? "Open in app" : attachment.mediaPath ? "Open in app" : "Preview unavailable";
        text.append(name, meta);
        button.append(icon, text);
        button.disabled = !attachment.mediaPath && typeof attachment.textContent !== "string";
        button.addEventListener("click", () => { void openArchivedAethraAttachment(attachment); });
        gallery.appendChild(button);
    });
    container.appendChild(gallery);
}

async function openArchivedAethraAttachment(attachment) {
    if (typeof attachment?.textContent === "string") {
        openAethraFilePreview(attachment.name, { text: attachment.textContent });
        return;
    }
    if (!attachment?.mediaPath) return;
    try {
        const url = await getChatMediaUrl(attachment.mediaPath);
        if ((attachment.mimeType || "").startsWith("image/")) {
            openAethraImagePreview(url, attachment.name || "Archived image");
        } else if (attachment.mimeType === "application/pdf") {
            openAethraFilePreview(attachment.name, { url, isPdf: true });
        } else {
            const response = await fetch(url);
            if (!response.ok) throw new Error("The saved file could not be loaded.");
            openAethraFilePreview(attachment.name, { text: await response.text() });
        }
    } catch (error) {
        console.error("Could not open an archived AETHRA attachment:", error);
        if (aethraArchiveStatus) aethraArchiveStatus.textContent = "This archived file could not be opened.";
    }
}

function restoreAethraArchiveChat(chatId) {
    const chat = aethraArchiveCache?.[chatId];
    if (!chat || !aiMessages || aethraRequestInProgress) return;
    activeAethraChatId = chatId;
    activeAethraChatOwner = auth.currentUser?.uid || null;
    activeAethraChatTitle = chat.title || "AETHRA chat";
    activeAethraChatReady = Promise.resolve();
    aethraHistory.length = 0;
    aiMessages.replaceChildren();

    getAethraArchiveMessages(chat).forEach((message) => {
        if (message.role === "user") {
            const command = message.command || "";
            const body = command ? `${command}\n${message.question || ""}` : message.question || message.content || "";
            const bubble = appendExpandableTextMessage(aiMessages, "message-bubble-user aethra-message", body, command ? { command, commandText: message.question || "" } : {});
            appendArchivedAethraAttachments(bubble, message.attachments || []);
            aethraHistory.push({ role: "user", content: message.content || body, timestamp: message.createdAt || Date.now() });
        } else if (message.role === "assistant" && message.kind === "image") {
            const bubble = document.createElement("div");
            bubble.className = "message-bubble message-bubble-aethra aethra-message";
            if (message.mediaPath) {
                const image = document.createElement("img");
                image.className = "aethra-archived-image";
                image.alt = "Archived AETHRA image";
                image.title = "Open image in Mystic Studies";
                image.addEventListener("click", () => openAethraImagePreview(image.src, "Archived AETHRA image"));
                getChatMediaUrl(message.mediaPath).then((url) => image.src = url).catch(() => image.alt = "Archived image unavailable");
                bubble.appendChild(image);
            } else {
                bubble.textContent = "AETHRA generated an image, but its saved copy is unavailable.";
            }
            aiMessages.appendChild(bubble);
            aethraHistory.push({ role: "assistant", content: "[Generated image]", timestamp: message.createdAt || Date.now() });
        } else if (message.role === "assistant") {
            appendExpandableTextMessage(aiMessages, "message-bubble-aethra aethra-message", message.content || "");
            aethraHistory.push({ role: "assistant", content: message.content || "", timestamp: message.createdAt || Date.now() });
        }
    });

    setAethraArchivePanelOpen(false);
    selectedAethraFiles = [];
    renderAethraAttachments();
    aiMessages.scrollTop = aiMessages.scrollHeight;
}

function startNewAethraChat() {
    if (aethraRequestInProgress) return;
    activeAethraChatId = null;
    activeAethraChatOwner = auth.currentUser?.uid || null;
    activeAethraChatTitle = "";
    activeAethraChatReady = Promise.resolve();
    aethraHistory.length = 0;
    if (aiMessages) {
        aiMessages.replaceChildren();
        const welcome = document.createElement("div");
        welcome.className = "ai-message aethra ai-welcome-message";
        const heading = document.createElement("strong");
        heading.textContent = "AETHRA";
        const prompt = document.createElement("p");
        prompt.textContent = "What would you like to learn today?";
        welcome.append(heading, prompt);
        aiMessages.appendChild(welcome);
    }
    aiInput && (aiInput.value = "");
    selectedAethraFiles = [];
    renderAethraAttachments();
    updateAethraInputPreview();
    autoResizeAethraInput();
    updateAethraSendButton();
    setAethraArchivePanelOpen(false);
}

aethraArchiveToggle?.addEventListener("click", () => setAethraArchivePanelOpen(Boolean(aethraArchivePanel?.hidden)));
aethraArchiveClose?.addEventListener("click", () => setAethraArchivePanelOpen(false));
aethraNewChat?.addEventListener("click", startNewAethraChat);
document.addEventListener("click", (event) => {
    if (aethraArchivePanel && !aethraArchivePanel.hidden && !event.target.closest(".aethra-topbar, .aethra-archive-panel")) setAethraArchivePanelOpen(false);
});

async function archiveAethraAttachment(file) {
    const attachment = {
        name: file.webkitRelativePath || file.name,
        mimeType: getAethraFileMimeType(file),
        size: file.size
    };
    if (!attachment.mimeType.startsWith("image/") && attachment.mimeType !== "application/pdf") {
        try {
            attachment.textContent = await file.text();
        } catch (error) {
            console.warn("AETHRA text attachment could not be copied to chat history:", error);
        }
        return attachment;
    }
    try {
        const uploaded = await uploadMysticMedia(file);
        attachment.mediaPath = getUploadedMediaPath(uploaded);
    } catch (error) {
        console.warn("AETHRA attachment could not be copied to chat history:", error);
    }
    return attachment;
}

async function archiveAethraImage(image) {
    if (!image?.data) return "";
    try {
        const binary = atob(image.data);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
        const mimeType = image.mimeType || "image/png";
        const extension = mimeType === "image/jpeg" ? "jpg" : mimeType.split("/")[1] || "png";
        const file = new File([bytes], `aethra-image-${Date.now()}.${extension}`, { type: mimeType });
        const uploaded = await uploadMysticMedia(file);
        return getUploadedMediaPath(uploaded);
    } catch (error) {
        console.warn("AETHRA generated image could not be copied to chat history:", error);
        return "";
    }
}

async function saveAethraArchiveTurn({ question, command = "", files = [], assistantText = "", assistantImage = null }) {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const now = Date.now();
    let chatId = activeAethraChatOwner === uid ? activeAethraChatId : null;
    let title = activeAethraChatTitle;

    if (!chatId) {
        title = getAethraArchiveTitle(question, files);
        const chatRef = push(ref(database, `aethraChats/${uid}`));
        chatId = chatRef.key;
        if (!chatId) throw new Error("Could not create an AETHRA archive chat.");
        activeAethraChatId = chatId;
        activeAethraChatOwner = uid;
        activeAethraChatTitle = title;
        try {
            activeAethraChatReady = set(chatRef, { title, createdAt: now, updatedAt: now });
            await activeAethraChatReady;
        } catch (error) {
            if (activeAethraChatId === chatId) {
                activeAethraChatId = null;
                activeAethraChatOwner = null;
                activeAethraChatTitle = "";
                activeAethraChatReady = Promise.resolve();
            }
            throw error;
        }
    } else await activeAethraChatReady;

    const attachments = await Promise.all(files.map(archiveAethraAttachment));
    const imagePath = assistantImage ? await archiveAethraImage(assistantImage) : "";

    const chatRef = ref(database, `aethraChats/${uid}/${chatId}`);
    const messagesRef = ref(database, `aethraChats/${uid}/${chatId}/messages`);
    const userMessageRef = push(messagesRef);
    const assistantMessageRef = push(messagesRef);
    const attachedNames = files.map((file) => file.webkitRelativePath || file.name);
    const userRecord = {
        role: "user",
        command,
        question,
        content: `${command ? `${command} ` : ""}${question}${attachedNames.length ? `\n[Attached: ${attachedNames.join(", ")}]` : ""}`,
        attachments,
        createdAt: now
    };
    const assistantRecord = assistantImage
        ? { role: "assistant", kind: "image", mimeType: assistantImage.mimeType || "image/png", mediaPath: imagePath, content: "Generated image", createdAt: now + 1 }
        : { role: "assistant", kind: "text", content: assistantText || "AETHRA returned an empty response.", createdAt: now + 1 };

    await Promise.all([
        set(userMessageRef, userRecord),
        set(assistantMessageRef, assistantRecord),
        update(chatRef, { title: title || getAethraArchiveTitle(question, files), updatedAt: now + 1 })
    ]);

    const cachedChat = aethraArchiveCache[chatId] || { title: title || getAethraArchiveTitle(question, files), createdAt: now, messages: {} };
    cachedChat.title = title || cachedChat.title;
    cachedChat.updatedAt = now + 1;
    cachedChat.messages = {
        ...(cachedChat.messages || {}),
        [userMessageRef.key]: userRecord,
        [assistantMessageRef.key]: assistantRecord
    };
    aethraArchiveCache = { ...aethraArchiveCache, [chatId]: cachedChat };
    if (aethraArchivePanel && !aethraArchivePanel.hidden) renderAethraArchiveList();
}

function openLogin(mode = "login") {
    if (welcomeScreen) {
        welcomeScreen.classList.remove("active");
    }

    appScreen?.classList.remove("active");
    if (loginScreen) {
        loginScreen.classList.add("active");
    }
    setAuthMode(mode);
}

if (enterMysticButton) {
    enterMysticButton.addEventListener("click", openLogin);
}


const themeMedia = window.matchMedia?.("(prefers-color-scheme: light)");
const themeDefaults = { choice: "phoenix", hue: "#bc2f35", shade: 70 };
let activeThemeChoice = themeDefaults.choice;
let customHue = themeDefaults.hue;
let customShade = themeDefaults.shade;

function hexToHsl(hex) {
    const value = hex.replace("#", "");
    const r = parseInt(value.slice(0, 2), 16) / 255;
    const g = parseInt(value.slice(2, 4), 16) / 255;
    const b = parseInt(value.slice(4, 6), 16) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let h = 0, s = 0, l = (max + min) / 2;
    if (d) {
        s = d / (1 - Math.abs(2 * l - 1));
        if (max === r) h = ((g - b) / d) % 6;
        else if (max === g) h = (b - r) / d + 2;
        else h = (r - g) / d + 4;
        h = Math.round(h * 60);
        if (h < 0) h += 360;
    }
    return [h, Math.round(s * 100), Math.round(l * 100)];
}
function applyCustomTheme() {
    const [h, s] = hexToHsl(customHue);
    const lightness = Math.round(94 - Number(customShade) * 0.84);
    const light = lightness > 58;
    const root = document.documentElement;
    root.dataset.theme = light ? "custom-light" : "custom-dark";
    const shade = (l, sat = s) => `hsl(${h} ${sat}% ${l}%)`;
    root.style.setProperty("--dark-blue", shade(lightness));
    root.style.setProperty("--deep-blue", shade(Math.max(5, lightness - (light ? 7 : 5))));
    root.style.setProperty("--blue", shade(Math.max(8, lightness - (light ? 15 : 11))));
    root.style.setProperty("--gold", shade(light ? 38 : 70, Math.max(48, s)));
    root.style.setProperty("--light-gold", shade(light ? 30 : 82, Math.max(50, s)));
    root.style.setProperty("--red", shade(light ? 42 : 57, Math.max(55, s)));
    root.style.setProperty("--pink", shade(light ? 48 : 66, Math.max(56, s)));
    root.style.setProperty("--white", light ? shade(20, Math.min(40, s)) : "#fff7f3");
    root.style.setProperty("--light-text", light ? shade(24, Math.min(38, s)) : "#f4e8e3");
    root.style.setProperty("--gray", light ? shade(42, Math.min(28, s)) : "#c2aaa5");
    root.style.setProperty("--glass", light ? shade(98, Math.min(30, s)) : shade(Math.max(8, lightness - 8)));
    root.style.setProperty("--glass-light", light ? shade(91, Math.min(30, s)) : "rgba(255,255,255,.08)");
    root.style.setProperty("--page-background", `linear-gradient(145deg, ${shade(lightness)}, ${shade(Math.max(7, lightness - 8))})`);
    root.style.setProperty("--surface-light", shade(Math.min(98, lightness + 4), Math.min(30, s)));
    root.style.setProperty("--sidebar-top", shade(Math.max(5, lightness - 5)));
    root.style.setProperty("--sidebar-bottom", shade(Math.max(6, lightness - 11)));
    root.style.setProperty("--ambient-glow", `hsla(${h} ${Math.max(35, s)}% ${light ? 65 : 38}% / .18)`);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", shade(lightness));
}
function setThemeChoice(choice, persist = true) {
    const allowed = ["phoenix", "abyss", "light-blue", "dark", "light", "system", "custom"];
    activeThemeChoice = allowed.includes(choice) ? choice : "phoenix";
    const root = document.documentElement;
    root.style.removeProperty("--page-background");
    root.style.removeProperty("--surface-light");
    root.style.removeProperty("--sidebar-top");
    root.style.removeProperty("--sidebar-bottom");
    root.style.removeProperty("--ambient-glow");
    ["--dark-blue", "--deep-blue", "--blue", "--gold", "--light-gold", "--red", "--pink", "--white", "--light-text", "--gray", "--glass", "--glass-light"].forEach((key) => root.style.removeProperty(key));
    if (activeThemeChoice === "custom") {
        applyCustomTheme();
    } else {
        const effective = activeThemeChoice === "system" ? (themeMedia?.matches ? "system-day" : "phoenix") : activeThemeChoice;
        root.dataset.theme = effective;
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", effective === "abyss" ? "#061d2a" : (["light", "light-blue", "system-day"].includes(effective) ? "#e8eff2" : "#160b10"));
    }
    document.querySelectorAll("[data-theme-choice]").forEach((button) => {
        button.classList.toggle("is-selected", button.dataset.themeChoice === activeThemeChoice);
        if (button.hasAttribute("data-theme-choice")) button.setAttribute("aria-pressed", String(button.dataset.themeChoice === activeThemeChoice));
    });
    document.querySelectorAll("[data-custom-hue]").forEach((input) => { input.value = customHue; });
    document.querySelectorAll("[data-custom-shade]").forEach((input) => { input.value = customShade; });
    document.querySelectorAll(".custom-theme-controls").forEach((panel) => { panel.hidden = activeThemeChoice !== "custom"; });
    try {
        if (persist) localStorage.setItem("mystic-theme-choice", activeThemeChoice);
        localStorage.setItem("mystic-custom-hue", customHue);
        localStorage.setItem("mystic-custom-shade", String(customShade));
    } catch {}
}
try {
    activeThemeChoice = localStorage.getItem("mystic-theme-choice") || "phoenix";
    customHue = localStorage.getItem("mystic-custom-hue") || customHue;
    customShade = Number(localStorage.getItem("mystic-custom-shade") || customShade);
} catch {}
setThemeChoice(activeThemeChoice, false);
document.querySelectorAll("[data-theme-choice]").forEach((button) => {
    button.addEventListener("click", () => setThemeChoice(button.dataset.themeChoice));
});
document.querySelectorAll("[data-custom-hue]").forEach((input) => {
    input.addEventListener("input", () => { customHue = input.value; setThemeChoice("custom"); });
});
document.querySelectorAll("[data-custom-shade]").forEach((input) => {
    input.addEventListener("input", () => { customShade = Number(input.value); setThemeChoice("custom"); });
});
function hslToHex(h, s, l) {
    const saturation = s / 100, lightness = l / 100;
    const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
    const x = chroma * (1 - Math.abs((h / 60) % 2 - 1));
    const m = lightness - chroma / 2;
    const [r, g, b] = h < 60 ? [chroma, x, 0] : h < 120 ? [x, chroma, 0] : h < 180 ? [0, chroma, x] : h < 240 ? [0, x, chroma] : h < 300 ? [x, 0, chroma] : [chroma, 0, x];
    return `#${[r, g, b].map((part) => Math.round((part + m) * 255).toString(16).padStart(2, "0")).join("")}`;
}
const shadeStops = [94, 84, 74, 64, 54, 44, 34, 24, 14];
document.querySelectorAll(".theme-swatch-matrix").forEach((matrix) => {
    for (let hue = 0; hue < 360; hue += 15) {
        shadeStops.forEach((lightness) => {
            const swatch = document.createElement("button");
            swatch.type = "button";
            swatch.className = "theme-color-swatch";
            swatch.style.backgroundColor = `hsl(${hue} 78% ${lightness}%)`;
            swatch.title = `Hue ${hue}?, ${lightness}% shade`;
            swatch.setAttribute("aria-label", `Hue ${hue} degrees, ${lightness}% shade`);
            swatch.addEventListener("click", () => {
                customHue = hslToHex(hue, 78, 50);
                customShade = Math.max(0, Math.min(100, Math.round((94 - lightness) / .84)));
                setThemeChoice("custom");
            });
            matrix.appendChild(swatch);
        });
    }
});
themeMedia?.addEventListener?.("change", () => {
    if (activeThemeChoice === "system") setThemeChoice("system", false);
});

const sidebarThemeTrigger = document.querySelector(".sidebar-theme-trigger");
const sidebarThemeMenu = document.getElementById("sidebarThemeMenu");
sidebarThemeTrigger?.addEventListener("click", (event) => {
    event.stopPropagation();
    const open = sidebarThemeMenu?.hidden ?? true;
    document.querySelectorAll(".account-menu").forEach((menu) => { menu.hidden = true; });
    document.querySelectorAll(".account-menu-trigger").forEach((trigger) => trigger.setAttribute("aria-expanded", "false"));
    if (sidebarThemeMenu) sidebarThemeMenu.hidden = !open;
    sidebarThemeTrigger.setAttribute("aria-expanded", String(open));
});
document.addEventListener("click", (event) => {
    if (event.target.closest(".sidebar-theme-anchor")) return;
    if (sidebarThemeMenu && !sidebarThemeMenu.hidden) sidebarThemeMenu.hidden = true;
    sidebarThemeTrigger?.setAttribute("aria-expanded", "false");
});
sidebarThemeMenu?.addEventListener("click", (event) => event.stopPropagation());
sidebarThemeMenu?.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
        sidebarThemeMenu.hidden = true;
        sidebarThemeTrigger?.setAttribute("aria-expanded", "false");
        sidebarThemeTrigger?.focus();
    }
});

const accountMenuTriggers = document.querySelectorAll(".account-menu-trigger");
const accountMenus = document.querySelectorAll(".account-menu");
accountMenuTriggers.forEach((trigger) => {
    trigger.addEventListener("click", () => {
        const menu = trigger.closest(".mobile-account-bar, .sidebar")?.querySelector(".account-menu");
        const shouldOpen = menu?.hidden ?? true;
        accountMenus.forEach((item) => { item.hidden = true; });
        accountMenuTriggers.forEach((item) => item.setAttribute("aria-expanded", "false"));
        if (menu) {
            menu.hidden = !shouldOpen;
            trigger.setAttribute("aria-expanded", String(shouldOpen));
        }
    });
});
document.addEventListener("click", (event) => {
    if (!event.target.closest(".mobile-account-bar, .sidebar")) {
        accountMenus.forEach((menu) => { menu.hidden = true; });
        accountMenuTriggers.forEach((trigger) => trigger.setAttribute("aria-expanded", "false"));
    }
});
document.querySelectorAll('.account-menu [data-page="settingsPage"]').forEach((button) => {
    button.addEventListener("click", () => {
        showPage("settingsPage");
        accountMenus.forEach((menu) => { menu.hidden = true; });
    });
});
document.querySelectorAll(".sign-out-button").forEach((button) => {
    button.addEventListener("click", async () => {
        await stopLiveLocation();
        stopSharedChatListeners();
        await signOut(auth);
        accountMenus.forEach((menu) => { menu.hidden = true; });
        appScreen.classList.remove("active");
        loginScreen.classList.remove("active");
        welcomeScreen?.classList.add("active");
    });
});


/* =========================================================
   3. MEMBER DIRECTORY
   ---------------------------------------------------------
   Members are read only from Firebase and shown only when approved.
   No sample or demo member accounts are inserted by this client.
========================================================= */
function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}
async function renderMembers(searchText = "") {

    if (!membersContainer) {
        return;
    }

    membersContainer.innerHTML =
        "<p>Loading members...</p>";

    if (currentUser?.role === "admin") {
        await renderMemberAccessControls(searchText);
    } else if (memberAccessAdminPanel) {
        memberAccessAdminPanel.hidden = true;
    }

    try {

        const usersSnapshot =
            await get(
                query(
                    ref(database, "users"),
                    orderByChild("status"),
                    equalTo("approved")
                )
            );

        if (!usersSnapshot.exists()) {

            membersContainer.innerHTML =
                "<p>No approved members yet.</p>";

            return;
        }

        const search =
            searchText.toLowerCase().trim();

        const members = [];

        usersSnapshot.forEach((childSnapshot) => {

            const member = childSnapshot.val();

            if (
                member.status === "approved" ||
                member.role === "admin"
            ) {

                members.push({
                    uid: childSnapshot.key,
                    name:
                        member.name ||
                        member.email?.split("@")[0] ||
                        "Member",
                    email:
                        member.email || "",
                    role:
                        member.role === "admin"
                            ? "Administrator"
                            : "Member"
                });

            }

        });

        const filteredMembers =
            members.filter((member) => {

                return (
                    member.name
                        .toLowerCase()
                        .includes(search) ||

                    member.email
                        .toLowerCase()
                        .includes(search)
                );

            });

        membersContainer.innerHTML = "";

        if (filteredMembers.length === 0) {

            membersContainer.innerHTML =
                "<p>No approved members found.</p>";

            return;
        }

        filteredMembers.forEach((member) => {

            const card =
                document.createElement("div");

            card.className =
                "feature-card";

            card.innerHTML = `
                <div style="
                    display:flex;
                    align-items:center;
                    gap:12px;
                ">

                    <div class="user-avatar">
                        ${escapeHtml(
                            member.name
                                .charAt(0)
                                .toUpperCase()
                        )}
                    </div>

                    <div>

                        <h3>
                            ${escapeHtml(member.name)}
                        </h3>

                        <p>
                            ${escapeHtml(member.email)}
                        </p>

                        <p>
                            👤 ${escapeHtml(member.role)}
                        </p>

                    </div>

                </div>
            `;

            membersContainer.appendChild(card);

        });

    } catch (error) {

        console.error(
            "Firebase members loading error:",
            error
        );

        membersContainer.innerHTML =
            "<p>Could not load members.</p>";
    }
}

if (memberSearch) {
    memberSearch.addEventListener("input", () => {
        renderMembers(memberSearch.value);
    });
}

openRevokedAccessPageButton?.addEventListener("click", () => showPage("revokedAccessPage"));
document.getElementById("backToMembersFromRevoked")?.addEventListener("click", () => showPage("membersPage"));
revokedAccessSearch?.addEventListener("input", () => renderRevokedAccessPage(revokedAccessSearch.value));

function hasRevokedAccess(profile = {}) {
    const status = String(profile.status || "").toLowerCase().replace(/[^a-z]/g, "");
    const revokedStatuses = ["removed", "suspended", "revoked", "blocked", "disabled", "inactive", "rejected", "accessremoved", "accessrevoked", "revokedaccess"];
    return revokedStatuses.includes(status) || (!!profile.accessRevokedAt && status !== "approved" && status !== "pending");
}

async function renderMemberAccessControls(searchText = "") {
    if (!memberAccessAdminPanel || !memberAccessControls) return;
    if (currentUser?.role !== "admin") {
        memberAccessAdminPanel.hidden = true;
        return;
    }

    memberAccessAdminPanel.hidden = false;
    memberAccessControls.innerHTML = "<p>Loading member access?</p>";

    try {
        const snapshot = await get(ref(database, "users"));
        const search = searchText.trim().toLowerCase();
        const managed = [];
        let revokedCount = 0;
        if (snapshot.exists()) {
            snapshot.forEach((child) => {
                const profile = child.val() || {};
                const status = profile.status;
                if (hasRevokedAccess(profile)) revokedCount++;
                if (profile.role === "admin" || status !== "approved") return;
                const name = profile.name || profile.email?.split("@")[0] || "Member";
                const email = profile.email || "";
                if (search && !name.toLowerCase().includes(search) && !email.toLowerCase().includes(search)) return;
                managed.push({ uid: child.key, profile, name, email, status });
            });
        }
        if (removedAccessCount) removedAccessCount.textContent = String(revokedCount);

        memberAccessControls.replaceChildren();
        if (!managed.length) {
            memberAccessControls.innerHTML = "<p>" + (search ? "No matching members with active access." : "No members currently have active access.") + "</p>";
            return;
        }

        managed.sort((a, b) => a.name.localeCompare(b.name));
        managed.forEach((member) => {
            const row = document.createElement("article");
            row.className = "member-access-row";

            const details = document.createElement("div");
            details.className = "member-access-details";
            const name = document.createElement("strong");
            name.textContent = member.name;
            const email = document.createElement("span");
            email.textContent = member.email || "No email on file";
            const status = document.createElement("span");
            status.className = `member-access-status is-${member.status}`;
            status.textContent = "Access active";
            details.append(name, email, status);

            const action = document.createElement("button");
            action.type = "button";
            action.className = "member-revoke-button";
            action.textContent = "Revoke access";
            action.addEventListener("click", async () => {
                if (currentUser?.role !== "admin") {
                    alert("Administrator access is required.");
                    return;
                }
                if (!window.confirm("Are you sure you want to revoke access for " + member.name + "?")) return;

                action.disabled = true;
                try {
                    const now = Date.now();
                    const updatedProfile = {
                        ...member.profile,
                        status: "removed",
                        updatedAt: now,
                        accessRevokedAt: now,
                        accessRevokedBy: currentUser.uid
                    };
                    await set(ref(database, `users/${member.uid}`), updatedProfile);
                    await renderMembers(memberSearch?.value || "");
                } catch (error) {
                    console.error("Could not update member access:", error);
                    alert("Could not update access. Check your connection and try again.");
                    action.disabled = false;
                }
            });

            row.append(details, action);
            memberAccessControls.appendChild(row);
        });
    } catch (error) {
        console.error("Could not load member access controls:", error);
        memberAccessControls.innerHTML = "<p>Could not load member access controls. Check your connection and try again.</p>";
    }
}

async function renderRevokedAccessPage(searchText = "") {
    if (!revokedAccessList) return;
    if (currentUser?.role !== "admin") {
        revokedAccessList.innerHTML = "<p>Administrator access is required to view removed accounts.</p>";
        return;
    }
    revokedAccessList.innerHTML = "<p>Loading removed accounts...</p>";
    try {
        const snapshot = await get(ref(database, "users"));
        const search = searchText.trim().toLowerCase();
        const revoked = [];
        if (snapshot.exists()) snapshot.forEach((child) => {
            const profile = child.val() || {};
            if (profile.role === "admin" || !hasRevokedAccess(profile)) return;
            const name = profile.name || profile.email?.split("@")[0] || "Member";
            const email = profile.email || "";
            if (search && !name.toLowerCase().includes(search) && !email.toLowerCase().includes(search)) return;
            revoked.push({ uid: child.key, profile, name, email });
        });
        revoked.sort((a, b) => a.name.localeCompare(b.name));
        revokedAccessList.replaceChildren();
        if (!revoked.length) {
            const empty = document.createElement("p");
            empty.textContent = search ? "No removed accounts match your search." : "No accounts currently have removed access.";
            revokedAccessList.appendChild(empty);
            return;
        }
        revoked.forEach((member) => {
            const row = document.createElement("article"); row.className = "member-access-row";
            const details = document.createElement("div"); details.className = "member-access-details";
            const name = document.createElement("strong"); name.textContent = member.name;
            const email = document.createElement("span"); email.textContent = member.email || "No email on file";
            const status = document.createElement("span"); status.className = "member-access-status is-removed"; status.textContent = String(member.profile.status).toLowerCase() === "suspended" ? "Suspended" : "Access removed";
            details.append(name, email, status);
            const grant = document.createElement("button"); grant.type = "button"; grant.className = "member-restore-button"; grant.textContent = "Grant access";
            grant.addEventListener("click", async () => {
                if (currentUser?.role !== "admin") return alert("Administrator access is required.");
                if (!confirm("Grant access to " + member.name + "?")) return;
                grant.disabled = true;
                try {
                    const now = Date.now();
                    await set(ref(database, "users/" + member.uid), { ...member.profile, status: "approved", updatedAt: now, accessGrantedAt: now, accessGrantedBy: currentUser.uid });
                    await Promise.all([renderRevokedAccessPage(revokedAccessSearch?.value || ""), renderMemberAccessControls(memberSearch?.value || "")]);
                } catch (error) {
                    console.error("Could not grant member access:", error);
                    alert("Could not grant access. Check your connection and try again.");
                    grant.disabled = false;
                }
            });
            row.append(details, grant);
            revokedAccessList.appendChild(row);
        });
    } catch (error) {
        console.error("Could not load revoked member accounts:", error);
        revokedAccessList.innerHTML = "<p>Could not load removed accounts. Check your connection and try again.</p>";
    }
}

function startMemberAccessListener(uid) {
    stopMemberAccessListener?.();
    stopMemberAccessListener = onValue(
        ref(database, `users/${uid}/status`),
        async (snapshot) => {
            if (currentUser?.uid !== uid || currentUser?.role === "admin" || snapshot.val() === "approved") return;
            stopMemberAccessListener?.();
            stopMemberAccessListener = null;
            await stopLiveLocation();
            stopSharedChatListeners();
            await signOut(auth);
            currentUser = null;
            appScreen?.classList.remove("active");
            loginScreen?.classList.remove("active");
            welcomeScreen?.classList.add("active");
            alert("Your access to Mystic Studies has been revoked by an administrator.");
        },
        (error) => console.error("Could not monitor member access:", error)
    );
}

/* =========================================================
   CHAT + MENU
========================================================= */

function showChatMediaMessage(html) {
    // Attachments render from their shared Firebase message record.
}


/* ---------------------------------------------------------
   OPEN / CLOSE + MENU
--------------------------------------------------------- */

if (mediaButton && chatMediaMenu) {

    mediaButton.addEventListener("click", (event) => {

        event.stopPropagation();

        chatMediaMenu.hidden =
            !chatMediaMenu.hidden;

    });

    document.addEventListener("click", () => {

        chatMediaMenu.hidden = true;

    });

    chatMediaMenu.addEventListener("click", (event) => {

        event.stopPropagation();

    });

}


/* ---------------------------------------------------------
   FILE PICKER
--------------------------------------------------------- */

function openMediaPicker(accept) {

    if (!mediaFileInput) {
        return;
    }

    mediaFileInput.accept = accept;
    mediaFileInput.multiple = true;

    mediaFileInput.click();

}


/* ---------------------------------------------------------
   SHARED LOCATION MESSAGES
--------------------------------------------------------- */

function startSharedLocationListener() {
    if (!currentUser || !messages) return;
    if (stopSharedLocationListener) stopSharedLocationListener();

    stopSharedLocationListener = onValue(
        ref(database, "chatLocations"),
        renderSharedLocationMessages,
        (error) => console.error("Shared location listener failed:", error)
    );
}

function renderSharedLocationMessages(snapshot) {
    if (!messages) return;
    const wasNearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 90;
    messages.querySelectorAll(".shared-location-message").forEach((card) => card.remove());

    const rows = [];
    snapshot.forEach((item) => {
        const value = item.val();
        if (value && ["current", "live"].includes(value.kind) &&
            Number.isFinite(value.latitude) && Number.isFinite(value.longitude)) {
            rows.push({ key: item.key, ...value });
        }
    });
    rows.sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));

    rows.forEach((location) => {
        const card = document.createElement("article");
        card.className = `shared-location-message${location.senderId === currentUser?.uid ? " is-mine" : ""}`;

        const title = document.createElement("strong");
        title.textContent = location.kind === "live"
            ? `${location.senderName || "A member"} is sharing live location`
            : `${location.senderName || "A member"} shared a current location`;

        const updated = document.createElement("p");
        updated.textContent = location.updatedAt
            ? `Updated ${new Date(location.updatedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
            : "Location shared";

        const link = document.createElement("a");
        link.href = `https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = "Open in Google Maps";

        card.append(title, updated, link);
        messages.appendChild(card);
    });

    if (wasNearBottom) messages.scrollTop = messages.scrollHeight;
}

function locationErrorMessage(error, purpose) {
    if (error?.code === 1) return "Allow location access in your browser, then try again.";
    if (error?.code === 2) return "Your device could not determine its location. Check that location services are on.";
    if (error?.code === 3) return "The location request timed out. Please try again.";
    return `Could not ${purpose} location. Please try again.`;
}

function shareCurrentLocation() {
    if (!currentUser) {
        alert("Please log in before sharing your location.");
        return;
    }
    if (!navigator.geolocation) {
        alert("Location is not supported by this browser.");
        return;
    }

    navigator.geolocation.getCurrentPosition(
        async (position) => {
            try {
                await set(push(ref(database, "chatLocations")), {
                    senderId: currentUser.uid,
                    senderName: currentUser.name || "Member",
                    kind: "current",
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    updatedAt: Date.now()
                });
            } catch (error) {
                console.error("Could not send current location:", error);
                alert("Your location could not be sent. Check your connection and try again.");
            }
        },
        (error) => {
            console.error("Current location error:", error);
            alert(locationErrorMessage(error, "get"));
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
}

let liveLocationStatusElement = null;

function startLiveLocation() {
    if (!currentUser) {
        alert("Please log in before sharing your live location.");
        return;
    }
    if (!navigator.geolocation) {
        alert("Live location is not supported by this browser.");
        return;
    }
    if (liveLocationWatchId !== null) {
        alert("Live location is already being shared.");
        return;
    }

    const card = document.createElement("article");
    card.className = "live-location-status-card";
    const title = document.createElement("strong");
    title.textContent = "Live location sharing";
    liveLocationStatusElement = document.createElement("p");
    liveLocationStatusElement.textContent = "Waiting for your device location permission...";
    const stopButton = document.createElement("button");
    stopButton.type = "button";
    stopButton.className = "secondary-button";
    stopButton.textContent = "STOP SHARING";
    stopButton.addEventListener("click", () => { void stopLiveLocation(); });
    card.append(title, liveLocationStatusElement, stopButton);
    messages?.appendChild(card);

    const shareOwner = currentUser;
    liveLocationRecordRef = ref(database, `chatLocations/live_${shareOwner.uid}`);
    liveLocationHasRecord = false;
    liveLocationDisconnectArmed = false;
    liveLocationDisconnectSetup = null;

    liveLocationWatchId = navigator.geolocation.watchPosition(
        async (position) => {
            const recordRef = liveLocationRecordRef;
            if (!recordRef || liveLocationWatchId === null) return;
            try {
                await set(recordRef, {
                    senderId: shareOwner.uid,
                    senderName: shareOwner.name || "Member",
                    kind: "live",
                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    updatedAt: Date.now(),
                    active: true
                });
                liveLocationHasRecord = true;
                if (recordRef !== liveLocationRecordRef || liveLocationWatchId === null) {
                    await remove(recordRef);
                    return;
                }
                if (!liveLocationDisconnectArmed) {
                    if (!liveLocationDisconnectSetup) {
                        liveLocationDisconnectSetup = onDisconnect(recordRef).remove();
                    }
                    await liveLocationDisconnectSetup;
                    liveLocationDisconnectArmed = true;
                    liveLocationDisconnectSetup = null;
                }
                if (liveLocationStatusElement) liveLocationStatusElement.textContent = "Sharing your live location with approved members.";
            } catch (error) {
                console.error("Could not update live location:", error);
                if (liveLocationStatusElement) liveLocationStatusElement.textContent = "Live sharing could not be secured. Sharing has stopped.";
                void stopLiveLocation();
            }
        },
        (error) => {
            console.error("Live location error:", error);
            if (liveLocationStatusElement) liveLocationStatusElement.textContent = locationErrorMessage(error, "share");
            void stopLiveLocation();
        },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 }
    );
}

async function stopLiveLocation() {
    if (liveLocationWatchId !== null) {
        navigator.geolocation.clearWatch(liveLocationWatchId);
        liveLocationWatchId = null;
    }
    const recordRef = liveLocationRecordRef;
    const hasRecord = liveLocationHasRecord;
    const disconnectArmed = liveLocationDisconnectArmed;
    const disconnectSetup = liveLocationDisconnectSetup;
    liveLocationRecordRef = null;
    liveLocationHasRecord = false;
    liveLocationDisconnectArmed = false;
    liveLocationDisconnectSetup = null;
    if (recordRef && (hasRecord || disconnectArmed || disconnectSetup)) {
        try {
            if (disconnectSetup) await disconnectSetup;
            if (disconnectArmed || disconnectSetup) await onDisconnect(recordRef).cancel();
            if (hasRecord) await remove(recordRef);
        } catch (error) {
            console.error("Could not stop live location sharing:", error);
            alert("Live sharing stopped on this device, but the shared location could not be cleared. Check your connection.");
        }
    }
    if (liveLocationStatusElement) {
        liveLocationStatusElement.textContent = "Live location sharing stopped.";
        const stopButton = liveLocationStatusElement.parentElement?.querySelector("button");
        if (stopButton) {
            stopButton.disabled = true;
            stopButton.textContent = "SHARING STOPPED";
        }
        liveLocationStatusElement = null;
    }
}

/* ---------------------------------------------------------
   MENU ACTIONS
--------------------------------------------------------- */

if (chatMediaMenu) {

    chatMediaMenu.addEventListener(
        "click",
        (event) => {

            const button =
                event.target.closest(
                    "[data-media-action]"
                );

            if (!button) {
                return;
            }

            const action =
                button.dataset.mediaAction;

            chatMediaMenu.hidden = true;

            switch (action) {

                case "photo":
                    openMediaPicker(
                        "image/*"
                    );
                    break;

                case "video":
                    openMediaPicker(
                        "video/*"
                    );
                    break;

                case "audio":
                    openMediaPicker(
                        "audio/*"
                    );
                    break;

                case "document":
                    openMediaPicker(
                        ".pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx" + (window.matchMedia("(min-width: 768px)").matches ? ",.md" : "")
                    );
                    break;

                case "files":
                    openMediaPicker(
                        "image/*,video/*,audio/*,.pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx" + (window.matchMedia("(min-width: 768px)").matches ? ",.md" : "")
                    );
                    break;

                case "gif":
                    openMediaPicker(
                        "image/gif"
                    );
                    break;

                case "emoji":
                    openEmojiPicker();
                    break;

                case "location":
                    shareCurrentLocation();
                    break;

                case "live-location":
                    startLiveLocation();
                    break;

                case "voice":
                    alert(
                        "Voice recording will be connected next."
                    );
                    break;

            }

        }
    );

}


/* ---------------------------------------------------------
   SELECTED FILES
--------------------------------------------------------- */

if (mediaFileInput) {

    mediaFileInput.addEventListener(
        "change",
        async (event) => {

            const files =
                Array.from(
                    event.target.files || []
                );

            if (!files.length) {
                return;
            }

            if (currentUser?.uid) {
                for (const file of files) {
                    try {
                        const uploaded = await uploadChatMedia(file);
                        const mediaPath = getUploadedMediaPath(uploaded);
                        if (!mediaPath) throw new Error("The media service did not return a storage path, so this file cannot be shared.");
                        await push(ref(database, "messages"), {
                            senderId: currentUser.uid,
                            senderName: currentUser.name || "Member",
                            kind: "attachment",
                            mediaPath,
                            fileName: file.name,
                            mimeType: file.type || "application/octet-stream",
                            fileSize: file.size,
                            createdAt: Date.now()
                        });
                    } catch (error) {
                        console.error("Attachment sharing failed:", error);
                        alert("Could not share " + file.name + ". " + (error?.message || ""));
                    }
                }
            } else {
                alert("Please log in before sharing files.");
            }

            files.forEach((file) => {

                showChatMediaMessage(`
                    <h3>📎 ${escapeHtml(file.name)}</h3>

                    <p>
                        ${escapeHtml(
                            file.type || "Unknown type"
                        )}
                    </p>

                    <p>
                        ${(file.size / 1024 / 1024).toFixed(2)} MB
                    </p>
                `);

            });

            mediaFileInput.value = "";

        }
    );

}

/* =========================================================
   4. FIREBASE LOGIN
========================================================= */

loginButton.addEventListener("click", async () => {

    const email = emailInput.value.trim();
    const password = passwordInput.value;

    if (!email) {
        alert("Please enter your email address.");
        emailInput.focus();
        return;
    }

    if (!password) {
        alert("Please enter your password.");
        passwordInput.focus();
        return;
    }

    try {

        authActionInProgress = true;
        loginButton.disabled = true;
        loginButton.textContent = "LOGGING IN...";

        const credential =
            await signInWithEmailAndPassword(
                auth,
                email,
                password
            );

        if (!credential.user.emailVerified) {
            await sendEmailVerification(credential.user);
            await signOut(auth);
            alert("Please verify your email using the link we sent you, then log in again. We have sent a fresh verification email.");
            return;
        }

        await handleAuthenticatedUser(credential.user);

    } catch (error) {

        console.error(
            "Firebase login error:",
            error
        );

        let message =
            "Login failed. Please check your email and password.";

        if (error.code === "auth/invalid-credential") {
            message =
                "Incorrect email or password.";
        }

        if (error.code === "auth/user-disabled") {
            message =
                "This account has been disabled by the administrator.";
        }

        if (error.code === "auth/invalid-email") {
            message = "Please enter a valid email address.";
        }

        if (error.code === "auth/too-many-requests") {
            message = "Too many attempts. Please wait a little while and try again.";
        }

        alert(message);

    } finally {

        authActionInProgress = false;
        loginButton.disabled = false;
        loginButton.textContent = "LOGIN";

    }

});


/* =========================================================
   5. FIREBASE SIGNUP
========================================================= */

signupButton.addEventListener("click", async () => {
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const fullName = fullNameInput.value.trim();
    const age = Number(ageInput.value);
    const groupPassword = groupPasswordInput.value;

    if (!email) {
        alert("Enter an email address to create your account.");
        emailInput.focus();
        return;
    }

    if (!password) {
        alert("Create a password first.");
        passwordInput.focus();
        return;
    }

    if (password.length < 6) {
        alert(
            "Firebase requires a password of at least 6 characters."
        );
        passwordInput.focus();
        return;
    }

    if (!fullName) {
        alert("Enter your full name to request access.");
        fullNameInput.focus();
        return;
    }

    if (!Number.isInteger(age) || age < 1 || age > 120) {
        alert("Enter a valid age between 1 and 120.");
        ageInput.focus();
        return;
    }

    if (!groupPassword.trim()) {
        alert("Enter the group password to request access.");
        groupPasswordInput.focus();
        return;
    }

    let createdUser = null;
    try {

        authActionInProgress = true;
        signupButton.disabled = true;
        signupButton.textContent = "CREATING...";

        const credential =
            await createUserWithEmailAndPassword(
                auth,
                email,
                password
            );

        const user = credential.user;
        createdUser = user;

        const displayName = fullName;

        await set(
            ref(database, `users/${user.uid}`),
            {
                email: user.email,
                name: displayName,
                age,
                status: "pending",
                role: "member",
                createdAt: Date.now()
            }
        );

        await sendEmailVerification(user);
        await signOut(auth);

        currentUser = {
            uid: user.uid,
            email: user.email,
            name: displayName,
            role: "member",
            status: "pending"
        };

        showAuthNotice(
            "Check your email",
            `Your access request is waiting for administrator approval. We sent a verification link to ${user.email}. Open it (check spam or junk if needed), verify your address, then log in.`
        );

    } catch (error) {

        if (createdUser && auth.currentUser?.uid === createdUser.uid) {
            await signOut(auth).catch((signOutError) => console.warn("Could not close incomplete signup session:", signOutError));
        }

        console.error(
            "Firebase signup error:",
            error
        );

        let message =
            "Account creation failed.";

        if (error.code === "auth/email-already-in-use") {
            showAuthNotice(
                "Email already registered",
                "This email is already connected to an account. Recover it to receive a secure link and choose a new password.",
                "RECOVER ACCOUNT",
                () => openPasswordRecovery(email)
            );
            return;
        }

        if (error.code === "auth/invalid-email") {
            message =
                "Please enter a valid email address.";
        }

        if (error.code === "auth/weak-password") {
            message =
                "Please choose a stronger password.";
        }

        if (error.code === "auth/operation-not-allowed") {
            message = "Email and password sign-up is disabled in Firebase Authentication. Enable the Email/Password provider in Firebase Console, then try again.";
        }

        if (error.code === "auth/network-request-failed") {
            message = "Could not reach Firebase. Check the internet connection and try again.";
        }

        if (error.code === "auth/too-many-requests") {
            message = "Firebase temporarily blocked repeated attempts. Please wait and try again.";
        }

        if (error.code === "PERMISSION_DENIED" || error.code === "database/permission-denied") {
            message = "The account was created, but Firebase blocked the access request record. Check the Realtime Database rules, then use Log in to resend the verification email.";
        }

        if (error.code === "auth/quota-exceeded") {
            message = "Firebase has reached its email sending limit. Try again later or check the Firebase Authentication email quota.";
        }

        if (error.code === "auth/unauthorized-continue-uri" || error.code === "auth/invalid-continue-uri") {
            message = "Firebase rejected the verification link domain. Add this site's domain to the authorized domains in Firebase Authentication.";
        }

        alert(message);

    } finally {

        authActionInProgress = false;
        signupButton.disabled = false;
        signupButton.textContent = "SUBMIT REQUEST";

    }

});

sendPasswordResetButton?.addEventListener("click", async () => {
    const email = recoveryEmailInput.value.trim();
    if (!email) {
        passwordRecoveryStatus.textContent = "Enter the email address for your account.";
        recoveryEmailInput.focus();
        return;
    }
    if (!recoveryEmailInput.checkValidity()) {
        passwordRecoveryStatus.textContent = "Enter a valid email address.";
        recoveryEmailInput.focus();
        return;
    }

    sendPasswordResetButton.disabled = true;
    sendPasswordResetButton.textContent = "SENDING...";
    passwordRecoveryStatus.textContent = "";
    try {
        await sendPasswordResetEmail(auth, email);
        showAuthNotice(
            "Check your email",
            `If an account exists for ${email}, Firebase has sent a secure password-reset link. Open it to choose a new password; your current password is never emailed.`
        );
    } catch (error) {
        console.error("Firebase password reset error:", error);
        if (error.code === "auth/user-not-found") {
            showAuthNotice(
                "Check your email",
                `If an account exists for ${email}, Firebase has sent a secure password-reset link. Open it to choose a new password; your current password is never emailed.`
            );
        } else if (error.code === "auth/too-many-requests") {
            passwordRecoveryStatus.textContent = "Too many attempts. Wait a little while, then try again.";
        } else if (error.code === "auth/network-request-failed") {
            passwordRecoveryStatus.textContent = "Could not reach Firebase. Check your connection and try again.";
        } else if (error.code === "auth/operation-not-allowed") {
            passwordRecoveryStatus.textContent = "Email and password recovery is disabled in Firebase Authentication.";
        } else {
            passwordRecoveryStatus.textContent = "Firebase could not send the reset link. Please try again later.";
        }
    } finally {
        sendPasswordResetButton.disabled = false;
        sendPasswordResetButton.textContent = "EMAIL RESET LINK";
    }
});

recoveryEmailInput?.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    sendPasswordResetButton?.click();
});

// The auth panel uses buttons instead of a native form, so submit explicitly on Enter.
[emailInput, passwordInput, fullNameInput, ageInput, groupPasswordInput].forEach((input) => {
    input?.addEventListener("keydown", (event) => {
        if (event.key !== "Enter" || event.isComposing) return;
        event.preventDefault();
        (signupButton.hidden ? loginButton : signupButton).click();
    });
});


/* =========================================================
   AUTHENTICATED USER CHECK
========================================================= */

async function handleAuthenticatedUser(user) {

    try {

        if (!user.emailVerified) {
            await sendEmailVerification(user);
            await signOut(auth);
            alert("Please verify your email using the link we sent you, then log in again. A fresh verification email has been sent.");
            return;
        }

        const roleSnapshot =
            await get(
                ref(database, `roles/${user.uid}`)
            );

        const role =
            roleSnapshot.exists()
                ? roleSnapshot.val()
                : "member";


        /* ==============================================
           ADMIN
        ============================================== */

        if (role === "admin") {

            currentUser = {
                uid: user.uid,
                email: user.email,
                name: "BHOOPENDRA",
                role: "admin",
                status: "approved"
            };

            await set(
                ref(database, `users/${user.uid}`),
                {
                    email: user.email,
                    name: "BHOOPENDRA",
                    status: "approved",
                    role: "admin",
                    updatedAt: Date.now()
                }
            );

            startWaitingRoomListener();

            openApplication();

            return;
        }


        /* ==============================================
           NORMAL MEMBER
        ============================================== */

        const userSnapshot =
            await get(
                ref(database, `users/${user.uid}`)
            );


        if (!userSnapshot.exists()) {

            await set(
                ref(database, `users/${user.uid}`),
                {
                    email: user.email,
                    name:
                        user.email.split("@")[0],
                    status: "pending",
                    role: "member",
                    createdAt: Date.now()
                }
            );

            currentUser = {
                uid: user.uid,
                email: user.email,
                name:
                    user.email.split("@")[0],
                role: "member",
                status: "pending"
            };

            showWaitingRoom();

            return;
        }


        const profile =
            userSnapshot.val();

        if (profile.role === "admin") {
            currentUser = {
                uid: user.uid,
                email: user.email,
                name: profile.name || "BHOOPENDRA",
                role: "admin",
                status: "approved"
            };

            openApplication();
            return;
        }


        if (profile.status === "approved") {

            currentUser = {
                uid: user.uid,
                email: user.email,
                name:
                    profile.name ||
                    user.email.split("@")[0],
                role: "member",
                status: "approved"
            };

            startMemberAccessListener(user.uid);
            openApplication();

            return;
        }


        if (profile.status === "pending") {

            currentUser = {
                uid: user.uid,
                email: user.email,
                name:
                    profile.name ||
                    user.email.split("@")[0],
                role: "member",
                status: "pending"
            };

            showWaitingRoom();

            return;
        }


        if (
            profile.status === "removed" ||
            profile.status === "suspended"
        ) {

            await signOut(auth);

            alert(
                "Your Mystic Studies account is currently " +
                profile.status +
                ". Please contact the administrator."
            );

            return;
        }

    } catch (error) {

        console.error(
            "Could not check account status:",
            error
        );

        alert(
            "Your account could not be verified. " +
            "Please try again."
        );

    }

}


/* =========================================================
   WAITING ROOM
========================================================= */

function showWaitingRoom() {

    welcomeScreen?.classList.remove("active");
    loginScreen.classList.add("active");
    appScreen.classList.remove("active");

    alert(
        "MYSTIC STUDIES WAITING ROOM\n\n" +
        "Your account exists, but it has not been " +
        "approved by the administrator yet.\n\n" +
        "Please wait for BHOOPENDRA to approve your account."
    );

}


/* =========================================================
   RESTORE FIREBASE LOGIN
========================================================= */

onAuthStateChanged(auth, async (user) => {

    if (authActionInProgress) {
        return;
    }

    if (!user) {
        stopMemberAccessListener?.();
        stopMemberAccessListener = null;
        setAethraCreatorOpen(false);
        activeAethraChatId = null;
        activeAethraChatOwner = null;
        activeAethraChatTitle = "";
        activeAethraChatReady = Promise.resolve();
        aethraArchiveCache = {};
        aethraHistory.length = 0;
        setAethraArchivePanelOpen(false);
        if (liveLocationWatchId !== null || liveLocationRecordRef) void stopLiveLocation();
        if (stopWaitingRoomListener) {
            stopWaitingRoomListener();
            stopWaitingRoomListener = null;
        }
        currentUser = null;
        if (stopSharedLocationListener) {
            stopSharedLocationListener();
            stopSharedLocationListener = null;
        }
        if (adminPendingCount) {
            adminPendingCount.hidden = true;
        }
        return;
    }

    await handleAuthenticatedUser(user);

});
/* =========================================================
   6. OPEN APPLICATION
========================================================= */

function openApplication() {

    welcomeScreen?.classList.remove("active");
    loginScreen.classList.remove("active");
    appScreen.classList.add("active");

    updateUserDisplay();
    if (currentUser?.uid) startSharedChatListeners(currentUser.uid);
    startSharedLocationListener();

    showPage("homePage");

}


async function loadWaitingRoom(usersOverride) {

    if (!waitingRoomContainer) {
        return;
    }

    if (!usersOverride) {
        waitingRoomContainer.innerHTML = "<p>Loading waiting members...</p>";
    }

    try {

        let users = usersOverride;
        if (!users) {
            const usersSnapshot = await get(ref(database, "users"));
            users = usersSnapshot.exists() ? usersSnapshot.val() : {};
        }

        const pendingMembers = Object.entries(users)
            .filter(([, profile]) => profile && profile.status === "pending")
            .map(([uid, profile]) => ({ uid, ...profile }));

        if (adminPendingCount) {
            adminPendingCount.textContent = `${pendingMembers.length} pending`;
            adminPendingCount.hidden = pendingMembers.length === 0;
        }

        if (!pendingMembers.length) {
            waitingRoomContainer.innerHTML = "<p>No members are currently waiting for approval.</p>";
            return;
        }

        waitingRoomContainer.innerHTML = "";

        pendingMembers.forEach((member) => {

            const memberCard = document.createElement("div");
            memberCard.className = "feature-card";
            memberCard.style.marginBottom = "12px";

            const memberName = document.createElement("h3");
            memberName.textContent = member.name || member.email || "Unnamed member";

            const memberEmail = document.createElement("p");
            memberEmail.textContent = member.email || "No email available";
            memberEmail.style.margin = "8px 0";

            const actions = document.createElement("div");
            actions.style.display = "flex";
            actions.style.gap = "10px";
            actions.style.flexWrap = "wrap";

            const approveButton = document.createElement("button");
            approveButton.className = "primary-button";
            approveButton.textContent = "APPROVE";
            approveButton.addEventListener("click", async () => {
                try {
                    await set(ref(database, `users/${member.uid}`), {
                        ...member,
                        status: "approved",
                        updatedAt: Date.now()
                    });

                    await set(ref(database, `roles/${member.uid}`), "member");

                    await renderMembers();

                    if (adminMembersContainer) {
                        adminMembersContainer.innerHTML = "<p>Member approved.</p>";
                    }

                } catch (error) {
                    console.error("Could not approve member:", error);
                    alert("The member could not be approved.");
                }
            });

            const rejectButton = document.createElement("button");
            rejectButton.className = "secondary-button";
            rejectButton.textContent = "REJECT";
            rejectButton.addEventListener("click", async () => {
                try {
                    await set(ref(database, `users/${member.uid}`), {
                        ...member,
                        status: "removed",
                        updatedAt: Date.now()
                    });

                    await renderMembers();

                    if (adminMembersContainer) {
                        adminMembersContainer.innerHTML = "<p>Member rejected.</p>";
                    }

                } catch (error) {
                    console.error("Could not reject member:", error);
                    alert("The member could not be rejected.");
                }
            });

            actions.appendChild(approveButton);
            actions.appendChild(rejectButton);

            memberCard.appendChild(memberName);
            memberCard.appendChild(memberEmail);
            memberCard.appendChild(actions);

            waitingRoomContainer.appendChild(memberCard);
        });

    } catch (error) {

        console.error("Could not load waiting room:", error);
        waitingRoomContainer.innerHTML = "<p>Unable to load waiting members right now.</p>";

    }

}

function startWaitingRoomListener() {
    if (stopWaitingRoomListener || !currentUser || currentUser.role !== "admin") {
        return;
    }

    stopWaitingRoomListener = onValue(
        ref(database, "users"),
        (snapshot) => {
            loadWaitingRoom(snapshot.exists() ? snapshot.val() : {});
        },
        (error) => {
            console.error("Could not listen for pending members:", error);
            if (waitingRoomContainer) {
                waitingRoomContainer.innerHTML = "<p>Unable to load waiting members right now.</p>";
            }
        }
    );
}


/* =========================================================
   7. USER DISPLAY
========================================================= */

function updateUserDisplay() {

    if (!currentUser) {
        return;
    }

    const userNameElement =
        document.querySelector(".user-info strong");

    const userRoleElement =
        document.querySelector(".user-info span");

    const avatarElements =
        document.querySelectorAll(".user-avatar");

    if (userNameElement) {

        if (currentUser.role === "admin") {
            userNameElement.textContent = "BHOOPENDRA";
        } else {
            userNameElement.textContent =
                currentUser.name.toUpperCase();
        }

    }

    if (userRoleElement) {

        userRoleElement.textContent =
            currentUser.role === "admin"
                ? "Administrator"
                : "Member";

    }

    const displayName = currentUser.role === "admin"
        ? "B"
        : (currentUser.name || "M").charAt(0).toUpperCase();
    avatarElements.forEach((avatar) => { avatar.textContent = displayName; });
    document.querySelectorAll(".account-menu-name").forEach((element) => {
        element.textContent = currentUser.name || "Your account";
    });
document.querySelectorAll("[data-admin-studio]").forEach((button) => {
        button.hidden = currentUser.role !== "admin";
    });

}


/* =========================================================
   8. PAGE NAVIGATION
========================================================= */

const navigationButtons =
    document.querySelectorAll("[data-page]");


navigationButtons.forEach((button) => {

    button.addEventListener("click", () => {

        const pageId =
            button.getAttribute("data-page");

        showPage(pageId);
        if (button.hasAttribute("data-open-creator-hub")) {
            setAethraCreatorOpen(true);
            document.querySelectorAll(".nav-button[data-page=\"aethraPage\"]").forEach((navButton) => {
                navButton.classList.toggle("active-nav", navButton.hasAttribute("data-open-creator-hub"));
            });
        } else if (pageId === "aethraPage" && aethraCreatorPanel?.hidden === false) setAethraCreatorOpen(false);
        if (button.dataset.studioMode) {
            setAethraCreatorScreen("studio");
            aethraStudioWorkspace?.setMode(button.dataset.studioMode);
            aethraStudioWorkspace?.open();
            detectAethraStudioPerformance();
        }

    });

});


/* =========================================================
   9. SHOW PAGE
========================================================= */

function showPage(pageId) {
    if (["gameStudioPage", "creatorHubPage"].includes(pageId) && currentUser?.role !== "admin") {
        alert("Administrator access is required to open AETHRA Studio.");
        return;
    }
    if (pageId === "animeStudioPage" && !currentUser) {
        alert("Sign in to open AETHRA Anime Studio.");
        return;
    }
    if (pageId !== "chatPage") chatPage?.classList.remove("is-chat-open");
    if (pageId !== "creatorHubPage" && aethraCreatorPanel) setAethraCreatorOpen(false);
    if (!["gameStudioPage", "animeStudioPage"].includes(pageId)) aethraStudioWorkspace?.close();
    if (pageId === "revokedAccessPage" && currentUser?.role !== "admin") {
        alert("Administrator access is required to view removed accounts.");
        return;
    }

    const pages =
        document.querySelectorAll(".page");

    pages.forEach((page) => {

        page.classList.remove("active-page");

    });


    const selectedPage =
        document.getElementById(pageId);


    if (selectedPage) {

        selectedPage.classList.add("active-page");

        if (pageId === "membersPage") {
            renderMembers(
                memberSearch ? memberSearch.value : ""
            );
        }
        if (pageId === "revokedAccessPage") {
            renderRevokedAccessPage(revokedAccessSearch?.value || "");
        }
    } else {
        console.warn(`Mystic Studies page not found: ${pageId}`);
        return;
    }

    /*
        Update desktop navigation
    */

    const desktopButtons =
        document.querySelectorAll(
            ".nav-button[data-page]"
        );


    desktopButtons.forEach((button) => {

        button.classList.remove("active-nav");

        const targetPage = pageId === "revokedAccessPage" ? "membersPage" : pageId;
        const modeMatches = !button.dataset.studioMode || button.dataset.studioMode === aethraStudioWorkspace?.getMode();
        if (button.getAttribute("data-page") === targetPage && modeMatches) {

            button.classList.add("active-nav");

        }

    });


    /*
        Update mobile navigation
    */

    const mobileButtons =
        document.querySelectorAll(
            ".mobile-nav-button[data-page]"
        );


    mobileButtons.forEach((button) => {

        button.classList.remove("active-mobile-nav");

        if (
            button.getAttribute("data-page") === (pageId === "revokedAccessPage" ? "membersPage" : pageId)
        ) {

            button.classList.add("active-mobile-nav");

        }

    });

}

/* =========================================================
   MYSTIC MEDIA
   ---------------------------------------------------------
   Firebase Auth
   Supabase Edge Function
   Private chat-media bucket
========================================================= */

async function uploadChatMedia(file) {

    try {

        if (!(file instanceof File)) {
            throw new Error("Invalid file selected.");
        }

        const result = await uploadMysticMedia(file);

        console.log("Mystic Media Upload:", result);

        return result;

    } catch (error) {

        console.error(
            "Mystic Media upload failed:",
            error
        );

        alert(
            error?.message ||
            "The file could not be uploaded."
        );

        throw error;
    }
}

/* The media function may return the storage object metadata under `file`
   and/or only include the object path inside its temporary signed URL. */
function getUploadedMediaPath(uploaded) {
    const candidates = [
        uploaded?.path,
        uploaded?.storagePath,
        uploaded?.filePath,
        uploaded?.file?.path,
        uploaded?.file?.storagePath,
        uploaded?.data?.path,
    ];

    const storedPath = candidates.find((value) => typeof value === "string" && value.trim());
    if (storedPath) return storedPath.trim();

    const signedUrl = uploaded?.signedUrl || uploaded?.signedURL;
    if (typeof signedUrl !== "string") return "";

    try {
        const url = new URL(signedUrl);
        if (!url.hostname.endsWith(".supabase.co")) return "";

        const marker = "/storage/v1/object/sign/";
        const markerIndex = url.pathname.indexOf(marker);
        if (markerIndex < 0) return "";

        const bucketAndObject = url.pathname.slice(markerIndex + marker.length).split("/");
        if (bucketAndObject.length < 2) return "";

        return bucketAndObject.slice(1).map((segment) => decodeURIComponent(segment)).join("/");
    } catch {
        return "";
    }
}


/* Get temporary URL for displaying a stored file */

async function getChatMediaUrl(path) {

    try {

        return await getMysticMediaUrl(path);

    } catch (error) {

        console.error(
            "Could not get media URL:",
            error
        );

        throw error;
    }
}


/* Delete user's uploaded media */

async function removeChatMedia(path) {

    try {

        return await deleteMysticMedia(path);

    } catch (error) {

        console.error(
            "Could not delete media:",
            error
        );

        throw error;
    }
}


/*
   Make these available to the existing Mystic Studies
   interface so the attachment controls can use them.
*/

window.MysticMedia = {

    upload: uploadChatMedia,

    getUrl: getChatMediaUrl,

    delete: removeChatMedia
};

/* =========================================================
   10. CHAT
========================================================= */


/*
    Send when the SEND button is clicked.
*/

sendButton.addEventListener("click", sendMessage);


/*
    Also send when ENTER is pressed.
*/

messageInput.addEventListener("keydown", (event) => {

    if (event.key === "Escape" && emojiPicker && !emojiPicker.hidden) {
        closeEmojiPicker();
        return;
    }

    if (event.key === "Enter") {

        event.preventDefault();

        sendMessage();

    }

});


async function sendMessage() {

    const text =
        messageInput.value.trim();


    if (!text) {

        return;

    }


    if (!currentUser?.uid) { alert("Please log in to send a message."); return; }
    sendButton.disabled = true;
    try {
        const replyTo = messageInput.dataset.replyTo || "";
        const replyToText = replyTo ? (renderedChatMessages.get(replyTo)?.querySelector(".message-bubble-text")?.textContent || "") : "";
        await push(ref(database, "messages"), {
            senderId: currentUser.uid,
            senderName: currentUser.name || "Member",
            kind: "text",
            text,
            createdAt: Date.now(),
            ...(replyToText ? { replyToText } : {})
        });
        messageInput.value = "";
        delete messageInput.dataset.replyTo;
        messages.scrollTop = messages.scrollHeight;
    } catch (error) {
        console.error("Could not send shared chat message:", error);
        alert("Your message could not be sent. Check your connection and try again.");
    } finally { sendButton.disabled = false; }

}


/* =========================================================
   11. ADD POLL OPTION
========================================================= */

addOptionButton.addEventListener("click", () => {

    pollOptionCount++;

    const option =
        document.createElement("input");

    option.type = "text";

    option.className =
        "poll-option";

    option.placeholder =
        `Option ${pollOptionCount}`;

    /*
        Put the new option before the
        Add Option button.
    */

    addOptionButton.before(option);

});


/* =========================================================
   12. CREATE POLL
========================================================= */

createPollButton.addEventListener("click", () => {

    const question =
        pollQuestion.value.trim();


    if (!question) {

        alert("Please enter a poll question.");

        pollQuestion.focus();

        return;

    }


    const optionInputs =
        document.querySelectorAll(
            ".poll-option"
        );


    const options = [];


    optionInputs.forEach((input) => {

        const value =
            input.value.trim();

        if (value) {

            options.push(value);

        }

    });


    if (options.length < 2) {

        alert(
            "Please enter at least two poll options."
        );

        return;

    }


    /*
        Create a poll card.
    */

    const pollCard =
        document.createElement("div");

    pollCard.className =
        "feature-card";


    const title =
        document.createElement("h3");

    title.textContent =
        question;


    pollCard.appendChild(title);


    options.forEach((optionText) => {

        const optionButton =
            document.createElement("button");

        optionButton.className =
            "secondary-button";

        optionButton.textContent =
            `→ ${optionText}`;


        optionButton.addEventListener(
            "click",
            () => {

                optionButton.textContent =
                    `✓ ${optionText}`;

                optionButton.style.borderColor =
                    "rgba(240, 199, 94, 0.8)";

            }
        );


        pollCard.appendChild(optionButton);

    });


    const totalVotes =
        document.createElement("p");

    totalVotes.style.marginTop = "10px";

    totalVotes.style.color =
        "var(--gray)";

    totalVotes.textContent =
        "Votes: 0";


    pollCard.appendChild(totalVotes);


    pollsContainer.appendChild(pollCard);


    /*
        Clear the form.
    */

    pollQuestion.value = "";


    optionInputs.forEach((input) => {

        input.value = "";

    });

});


/* =========================================================
   13. ADD EXTERNAL GAME LINK
========================================================= */

addGameButton.addEventListener("click", () => {

    const name =
        gameName.value.trim();

    const url =
        gameLink.value.trim();


    if (!name) {

        alert("Please enter the game name.");

        gameName.focus();

        return;

    }


    if (!url) {

        alert("Please enter the game URL.");

        gameLink.focus();

        return;

    }


    /*
        Basic URL validation.
    */

    let validUrl;

    try {

        validUrl =
            new URL(url);

    } catch {

        alert("Please enter a valid URL.");

        gameLink.focus();

        return;

    }


    /*
        Only allow web URLs.
    */

    if (
        validUrl.protocol !== "https:" &&
        validUrl.protocol !== "http:"
    ) {

        alert("Only web links are allowed.");

        return;

    }


    /*
        Create game card.
    */

    const card =
        document.createElement("div");

    card.className =
        "feature-card";


    const title =
        document.createElement("h3");

    title.textContent =
        `🎮 ${name}`;


    const playButton =
        document.createElement("button");

    playButton.className =
        "primary-button";

    playButton.style.marginTop =
        "15px";

    playButton.textContent =
        "▶ PLAY";


    playButton.addEventListener(
        "click",
        () => {

            window.open(
                validUrl.href,
                "_blank",
                "noopener,noreferrer"
            );

        }
    );


    card.appendChild(title);

    card.appendChild(playButton);


    gamesContainer.appendChild(card);


    /*
        Clear fields.
    */

    gameName.value = "";

    gameLink.value = "";

});


/* =========================================================
   17. ADMIN PANEL
========================================================= */
/* =========================================================
   ADMIN WAITING ROOM
========================================================= */
if (adminButton) {

    adminButton.addEventListener("click", async () => {

        if (!currentUser) {
            alert("Please log in before opening the admin panel.");
            return;
        }

        try {

            const roleSnapshot = await get(
                ref(database, `roles/${currentUser.uid}`)
            );

            if (!roleSnapshot.exists() || roleSnapshot.val() !== "admin") {
                alert("Administrator access is required.");
                return;
            }

            showPage("adminPage");
            await loadWaitingRoom();

            console.log(
                "Mystic Studies Admin Panel opened by BHOOPENDRA."
            );

        } catch (error) {

            console.error(
                "Admin authorization error:",
                error
            );

            alert(
                "Could not verify administrator access.\n\n" +
                "Please try again."
            );
        }

    });

}

if (adminAnnouncementButton && adminAnnouncementInput) {
    adminAnnouncementButton.addEventListener("click", async () => {
        const message = adminAnnouncementInput.value.trim();

        if (!message) {
            alert("Please write an announcement first.");
            adminAnnouncementInput.focus();
            return;
        }

        if (!currentUser || currentUser.role !== "admin") {
            alert("Administrator access is required.");
            return;
        }

        adminAnnouncementButton.disabled = true;

        try {
            const announcementRef = push(ref(database, "announcements"));
            await set(announcementRef, {
                message,
                author: currentUser.name,
                createdAt: Date.now()
            });

            adminAnnouncementInput.value = "";
            alert("Announcement posted.");
        } catch (error) {
            console.error("Could not post announcement:", error);
            alert("The announcement could not be posted.");
        } finally {
            adminAnnouncementButton.disabled = false;
        }
    });
}

