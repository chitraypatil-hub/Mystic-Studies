const crypto = require("node:crypto");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const {spawn} = require("node:child_process");

const PROJECT_ROOT = __dirname;
const PUBLIC_ROOT = path.join(PROJECT_ROOT, "public");
const HOST = "localhost";
const PORT = 4173;
const ORIGIN = `http://localhost:${PORT}`;
const FIREBASE_PROJECT = "mystic-studies-6f946";
const AETHRA_ENDPOINT = "https://sizvzhbvymmmluwjjnte.supabase.co/functions/v1/aethra";
const MAX_REQUEST_BYTES = 10 * 1024 * 1024;
const MAX_SOURCE_BYTES = 1024 * 1024;
const MAX_CHANGES = 16;
const PROPOSAL_TTL_MS = 30 * 60 * 1000;
const SESSION_TTL_MS = 30 * 60 * 1000;
const ALLOWED_SOURCE_FILES = new Set([
    "index.html",
    "style.css",
    "script.js",
    "aethra-api.js",
    "aethra-commands.js",
    "aethra-studio.js",
    "mystic-media.js",
    "service-worker.js",
    "manifest.json"
]);
const MIME_TYPES = {
    ".css": "text/css; charset=utf-8",
    ".html": "text/html; charset=utf-8",
    ".ico": "image/x-icon",
    ".jpeg": "image/jpeg",
    ".jpg": "image/jpeg",
    ".js": "text/javascript; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".webmanifest": "application/manifest+json"
};

function httpError(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function sha256(value) {
    return crypto.createHash("sha256").update(value).digest("hex");
}

function countOccurrences(source, value) {
    let count = 0;
    let offset = 0;
    while ((offset = source.indexOf(value, offset)) !== -1) {
        count += 1;
        offset += value.length;
    }
    return count;
}

function assertAllowedSourceFile(file) {
    if (typeof file !== "string" || !ALLOWED_SOURCE_FILES.has(file)) {
        throw httpError("That file is outside the local companion's approved source-file list.", 403);
    }
    return file;
}

function applyChangesToSource(source, changes) {
    let result = source;
    for (const change of changes) {
        if (!change || typeof change.before !== "string" || !change.before.trim() ||
            typeof change.after !== "string" || change.before.length > 30000 ||
            change.after.length > 50000) {
            throw httpError("A proposed edit is empty, invalid, or too large.");
        }
        if (countOccurrences(result, change.before) !== 1) {
            throw httpError("A proposed edit did not match exactly once in the current file. No files were changed.", 409);
        }
        result = result.replace(change.before, change.after);
    }
    if (Buffer.byteLength(result, "utf8") > MAX_SOURCE_BYTES) {
        throw httpError("The updated file would exceed the 1 MB safety limit.", 413);
    }
    return result;
}

async function readBody(request, limit = MAX_REQUEST_BYTES) {
    const chunks = [];
    let bytes = 0;
    for await (const chunk of request) {
        bytes += chunk.length;
        if (bytes > limit) throw httpError("Request body exceeds the local companion size limit.", 413);
        chunks.push(chunk);
    }
    return Buffer.concat(chunks);
}

async function readJson(request, limit = 1024 * 1024) {
    const raw = await readBody(request, limit);
    try {
        return JSON.parse(raw.toString("utf8"));
    } catch {
        throw httpError("Request must contain valid JSON.");
    }
}

function requireRecord(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw httpError("Request body must be a JSON object.");
    }
    return value;
}

function sendJson(response, statusCode, value) {
    const body = Buffer.from(JSON.stringify(value));
    response.writeHead(statusCode, {
        "Cache-Control": "no-store",
        "Content-Length": body.length,
        "Content-Type": "application/json; charset=utf-8",
        "X-Content-Type-Options": "nosniff"
    });
    response.end(body);
}

function validateLocalRequest(request, origin, requireOrigin = false) {
    const requestOrigin = request.headers.origin;
    if (request.headers.host !== new URL(origin).host ||
        (requestOrigin && requestOrigin !== origin) ||
        (requireOrigin && requestOrigin !== origin)) {
        throw httpError("The local companion accepts API requests only from its own app page.", 403);
    }
}

function bearerToken(request) {
    const header = request.headers.authorization || "";
    const match = header.match(/^Bearer ([A-Za-z0-9_-]{32,})$/);
    return match ? match[1] : "";
}

function validateSession(request, sessions) {
    const token = bearerToken(request);
    const expiresAt = sessions.get(token);
    if (!token || !expiresAt || expiresAt <= Date.now()) {
        sessions.delete(token);
        throw httpError("Pair this browser with the local companion again.", 401);
    }
    sessions.set(token, Date.now() + SESSION_TTL_MS);
}

async function safeRegularFile(base, file) {
    const candidate = path.join(base, file);
    const [resolvedBase, resolved] = await Promise.all([fs.realpath(base), fs.realpath(candidate)]);
    const relative = path.relative(resolvedBase, resolved);
    if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
        throw httpError("Requested file is outside the approved workspace.", 403);
    }
    const stat = await fs.stat(resolved);
    if (!stat.isFile()) throw httpError("Requested path is not a regular file.", 400);
    return resolved;
}

async function readSourceFiles(projectRoot, publicRoot, files) {
    if (!Array.isArray(files) || files.length < 1 || files.length > 6) {
        throw httpError("Select between one and six source files.");
    }
    const uniqueFiles = [...new Set(files.map(assertAllowedSourceFile))];
    const results = [];
    let totalBytes = 0;
    for (const file of uniqueFiles) {
        const sourcePath = await safeRegularFile(projectRoot, file);
        const publicPath = await safeRegularFile(publicRoot, file);
        const [source, hosted] = await Promise.all([
            fs.readFile(sourcePath),
            fs.readFile(publicPath)
        ]);
        if (!source.equals(hosted)) {
            throw httpError(`${file} differs between the project and public folder. Synchronize it before creating a proposal.`, 409);
        }
        totalBytes += source.length;
        if (totalBytes > MAX_SOURCE_BYTES) {
            throw httpError("Selected source files exceed the 1 MB total limit. Select fewer files.", 413);
        }
        results.push({
            name: file,
            sha256: sha256(source),
            text: source.toString("utf8")
        });
    }
    return results;
}

async function inventoryDirectory(directory, prefix = "") {
    const results = new Map();
    const entries = await fs.readdir(directory, {withFileTypes: true});
    for (const entry of entries) {
        if (entry.name.startsWith(".")) continue;
        const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
        const absolute = path.join(directory, entry.name);
        if (entry.isDirectory()) {
            const nested = await inventoryDirectory(absolute, relative);
            for (const [file, hash] of nested) results.set(file, hash);
        } else if (entry.isFile()) {
            const content = await fs.readFile(absolute);
            results.set(relative, sha256(content));
        } else {
            throw httpError(`Unsupported file type in Hosting folder: ${relative}`, 409);
        }
    }
    return results;
}

function formatPatchPreview(summary, changes) {
    const lines = [
        `Proposal: ${summary}`,
        `Files: ${[...new Set(changes.map((change) => change.path))].join(", ")}`,
        "",
        "Review every replacement below. Nothing has been written yet."
    ];
    for (const change of changes) {
        lines.push("", `--- ${change.path}`, "Replace this exact text:", "----- BEFORE -----");
        lines.push(change.before);
        lines.push("----- AFTER -----");
        lines.push(change.after);
    }
    return lines.join("\n");
}

function atomicWrite(target, content, proposalId) {
    const temporary = `${target}.${proposalId}.tmp`;
    return fs.writeFile(temporary, content, {flag: "wx"})
        .then(() => fs.rename(temporary, target))
        .catch(async (error) => {
            try {
                await fs.unlink(temporary);
            } catch (cleanupError) {
                if (cleanupError.code !== "ENOENT") {
                    throw new Error(`${error.message} Temporary-file cleanup failed: ${cleanupError.message}`);
                }
            }
            throw error;
        });
}

async function applyProposal(projectRoot, publicRoot, proposal, proposalId) {
    if (!proposal || proposal.expiresAt <= Date.now()) {
        throw httpError("This proposal expired. Generate a fresh proposal before applying it.", 410);
    }
    if (proposal.appliedAt) throw httpError("This proposal has already been applied.", 409);

    const backupRoot = path.join(projectRoot, ".aethra-local-backups", proposalId);
    const targets = [];
    for (const item of proposal.files) {
        const sourcePath = await safeRegularFile(projectRoot, item.path);
        const publicPath = await safeRegularFile(publicRoot, item.path);
        const [source, hosted] = await Promise.all([fs.readFile(sourcePath), fs.readFile(publicPath)]);
        if (sha256(source) !== item.originalHash || !source.equals(hosted)) {
            throw httpError(`${item.path} changed after the proposal was prepared. No files were changed; prepare a new proposal.`, 409);
        }
        targets.push({file: item.path, path: sourcePath, original: source, updated: item.updated, group: "project"});
        targets.push({file: item.path, path: publicPath, original: hosted, updated: item.updated, group: "public"});
    }

    await fs.mkdir(backupRoot, {recursive: true});
    for (const target of targets) {
        const backupName = `${target.group}-${target.file}`;
        const backupPath = path.join(backupRoot, backupName);
        await fs.writeFile(backupPath, target.original, {flag: "wx"});
        target.backupPath = backupPath;
    }

    const replaced = [];
    try {
        for (const target of targets) {
            await atomicWrite(target.path, target.updated, proposalId);
            replaced.push(target);
        }
    } catch (error) {
        const rollbackErrors = [];
        for (const target of replaced.reverse()) {
            try {
                await fs.writeFile(target.path, target.original);
            } catch (rollbackError) {
                rollbackErrors.push(`${target.file}: ${rollbackError.message}`);
            }
        }
        if (rollbackErrors.length) {
            throw new Error(`Apply failed: ${error.message}. Rollback also failed for ${rollbackErrors.join(", ")}. Backups are in ${backupRoot}.`);
        }
        throw new Error(`Apply failed; original files were restored: ${error.message}`);
    }
    proposal.appliedAt = Date.now();
    return {
        applied: true,
        backupFolder: path.relative(projectRoot, backupRoot),
        files: proposal.files.map((item) => item.path)
    };
}

function runFirebaseHostingDeploy() {
    return new Promise((resolve, reject) => {
        const command = process.platform === "win32" ? (process.env.ComSpec || "cmd.exe") : "firebase";
        const args = process.platform === "win32"
            ? ["/d", "/s", "/c", `firebase deploy --only hosting --project ${FIREBASE_PROJECT}`]
            : ["deploy", "--only", "hosting", "--project", FIREBASE_PROJECT];
        const child = spawn(command, args, {
            cwd: PROJECT_ROOT,
            shell: false,
            windowsHide: true
        });
        let output = "";
        let settled = false;
        const appendOutput = (chunk) => {
            output += chunk.toString("utf8");
            if (output.length > 50000) output = output.slice(-50000);
        };
        const timer = setTimeout(() => {
            if (settled) return;
            child.kill();
            settled = true;
            reject(httpError(`Firebase Hosting deployment timed out. Last output:\n${output}`, 504));
        }, 10 * 60 * 1000);
        child.stdout.on("data", appendOutput);
        child.stderr.on("data", appendOutput);
        child.on("error", (error) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            reject(httpError(`Could not start Firebase CLI: ${error.message}. Install Firebase CLI and run firebase login first.`, 500));
        });
        child.on("close", (code) => {
            if (settled) return;
            settled = true;
            clearTimeout(timer);
            if (code === 0) resolve(output);
            else reject(httpError(`Firebase Hosting deployment failed with exit code ${code}.\n${output}`, 500));
        });
    });
}

function createLocalCompanionServer(options = {}) {
    const projectRoot = options.projectRoot || PROJECT_ROOT;
    const publicRoot = path.join(projectRoot, "public");
    const port = options.port === undefined ? PORT : options.port;
    const origin = `http://localhost:${port}`;
    const pairingCode = options.pairingCode || crypto.randomBytes(32).toString("base64url");
    const sessions = new Map();
    const proposals = new Map();
    let server;
    let pairAttempts = 0;
    let deployInProgress = false;
    let lastAppliedProposalId = "";
    let expectedHostingInventory;
    const getOrigin = () => {
        const address = server?.address();
        const actualPort = address && typeof address === "object" ? address.port : port;
        return `http://localhost:${actualPort}`;
    };

    async function routeApi(request, response, url) {
        validateLocalRequest(
            request,
            getOrigin(),
            request.method === "POST" && url.pathname === "/api/companion/pair"
        );
        if (request.method === "OPTIONS") {
            response.writeHead(204, {"Cache-Control": "no-store"});
            response.end();
            return;
        }
        if (request.method === "GET" && url.pathname === "/api/companion/status") {
            sendJson(response, 200, {connected: true, project: FIREBASE_PROJECT});
            return;
        }
        if (request.method === "POST" && url.pathname === "/api/companion/pair") {
            if (pairAttempts >= 8) throw httpError("Pairing is rate-limited. Restart the companion to try again.", 429);
            pairAttempts += 1;
            const body = requireRecord(await readJson(request, 4096));
            const submitted = typeof body.code === "string" ? body.code : "";
            const expected = Buffer.from(pairingCode);
            const actual = Buffer.from(submitted);
            if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
                throw httpError("Pairing code did not match the code shown in the terminal.", 401);
            }
            const token = crypto.randomBytes(32).toString("base64url");
            sessions.set(token, Date.now() + SESSION_TTL_MS);
            if (!expectedHostingInventory) expectedHostingInventory = await inventoryDirectory(publicRoot);
            sendJson(response, 200, {token, expiresInSeconds: SESSION_TTL_MS / 1000});
            return;
        }
        if (request.method === "POST" && url.pathname === "/api/aethra") {
            const authorization = request.headers.authorization || "";
            if (!/^Bearer [A-Za-z0-9._-]+$/.test(authorization)) {
                throw httpError("A valid Firebase sign-in is required.", 401);
            }
            const body = await readBody(request);
            let upstream;
            try {
                upstream = await fetch(AETHRA_ENDPOINT, {
                    method: "POST",
                    headers: {
                        "Accept": "application/json",
                        "Authorization": authorization,
                        "Content-Type": "application/json"
                    },
                    body,
                    signal: AbortSignal.timeout(60000)
                });
            } catch (error) {
                throw httpError(`AETHRA could not be reached: ${error.message}`, 502);
            }
            const responseBody = Buffer.from(await upstream.arrayBuffer());
            response.writeHead(upstream.status, {
                "Cache-Control": "no-store",
                "Content-Length": responseBody.length,
                "Content-Type": upstream.headers.get("content-type") || "application/json; charset=utf-8",
                "X-Content-Type-Options": "nosniff"
            });
            response.end(responseBody);
            return;
        }
        validateSession(request, sessions);
        if (request.method === "GET" && url.pathname === "/api/companion/source-files") {
            const files = url.searchParams.getAll("file");
            sendJson(response, 200, {files: await readSourceFiles(projectRoot, publicRoot, files)});
            return;
        }
        if (request.method === "POST" && url.pathname === "/api/companion/proposals") {
            const body = requireRecord(await readJson(request, 2 * 1024 * 1024));
            for (const [id, proposal] of proposals) {
                if (proposal.expiresAt <= Date.now()) proposals.delete(id);
            }
            if (proposals.size >= 10) {
                throw httpError("The local companion has ten pending proposals. Restart it or wait for old proposals to expire.", 429);
            }
            if (!Array.isArray(body.changes) || body.changes.length < 1 || body.changes.length > MAX_CHANGES) {
                throw httpError(`A proposal must include between one and ${MAX_CHANGES} small file edits.`);
            }
            const versions = body.versions && typeof body.versions === "object" ? body.versions : {};
            const changes = body.changes.map((change) => {
                if (!change || typeof change !== "object") throw httpError("A proposed edit is invalid.");
                return {
                    path: assertAllowedSourceFile(change.path),
                    before: change.before,
                    after: change.after
                };
            });
            const paths = [...new Set(changes.map((change) => change.path))];
            const preparedFiles = [];
            for (const file of paths) {
                const sourcePath = await safeRegularFile(projectRoot, file);
                const publicPath = await safeRegularFile(publicRoot, file);
                const [source, hosted] = await Promise.all([fs.readFile(sourcePath), fs.readFile(publicPath)]);
                const hash = sha256(source);
                if (!source.equals(hosted) || versions[file] !== hash) {
                    throw httpError(`${file} changed after it was read. Select the file again and prepare a fresh proposal.`, 409);
                }
                const fileChanges = changes.filter((change) => change.path === file);
                const updated = applyChangesToSource(source.toString("utf8"), fileChanges);
                preparedFiles.push({path: file, originalHash: hash, updated});
            }
            const summary = typeof body.summary === "string" ? body.summary.trim().slice(0, 1000) : "";
            if (!summary) throw httpError("The proposal needs a short summary.");
            const id = crypto.randomBytes(16).toString("hex");
            const expiresAt = Date.now() + PROPOSAL_TTL_MS;
            const preview = formatPatchPreview(summary, changes);
            proposals.set(id, {id, summary, changes, files: preparedFiles, expiresAt, appliedAt: 0});
            sendJson(response, 201, {
                proposalId: id,
                summary,
                files: paths,
                preview,
                expiresAt
            });
            return;
        }
        const applyMatch = url.pathname.match(/^\/api\/companion\/proposals\/([a-f0-9]{32})\/apply$/);
        if (request.method === "POST" && applyMatch) {
            const body = requireRecord(await readJson(request, 4096));
            if (body.confirmation !== "APPLY APPROVED PATCH") {
                throw httpError("The explicit patch-approval confirmation is required.", 403);
            }
            const proposalId = applyMatch[1];
            const result = await applyProposal(projectRoot, publicRoot, proposals.get(proposalId), proposalId);
            lastAppliedProposalId = proposalId;
            const appliedProposal = proposals.get(proposalId);
            for (const file of appliedProposal.files) {
                expectedHostingInventory.set(file.path, sha256(file.updated));
            }
            sendJson(response, 200, {...result, proposalId});
            return;
        }
        if (request.method === "POST" && url.pathname === "/api/companion/deploy") {
            if (deployInProgress) throw httpError("A Hosting deployment is already running.", 409);
            const body = requireRecord(await readJson(request, 4096));
            if (!lastAppliedProposalId || body.proposalId !== lastAppliedProposalId ||
                body.confirmation !== `DEPLOY ${FIREBASE_PROJECT}`) {
                throw httpError("Apply an approved patch and enter the exact Firebase deployment confirmation first.", 403);
            }
            const proposal = proposals.get(lastAppliedProposalId);
            if (!proposal?.appliedAt) throw httpError("The applied proposal is no longer available.", 409);
            const currentInventory = await inventoryDirectory(publicRoot);
            if (!expectedHostingInventory) throw httpError("Pair with the local companion before deploying.", 409);
            const expected = expectedHostingInventory;
            const changedFiles = new Set([...expected.keys(), ...currentInventory.keys()]);
            const unexpected = [...changedFiles].filter((file) => expected.get(file) !== currentInventory.get(file));
            if (unexpected.length) {
                throw httpError(`Hosting files changed outside the approved patch after companion startup: ${unexpected.slice(0, 8).join(", ")}. Review those changes before deploying.`, 409);
            }
            deployInProgress = true;
            try {
                const output = await runFirebaseHostingDeploy();
                sendJson(response, 200, {deployed: true, project: FIREBASE_PROJECT, output});
            } finally {
                deployInProgress = false;
            }
            return;
        }
        throw httpError("Local companion endpoint was not found.", 404);
    }

    async function serveStatic(request, response, url) {
        if (request.method !== "GET" && request.method !== "HEAD") {
            throw httpError("Method not allowed.", 405);
        }
        let pathname;
        try {
            pathname = decodeURIComponent(url.pathname);
        } catch {
            throw httpError("Invalid request path.", 400);
        }
        if (pathname === "/") pathname = "/index.html";
        const resolved = path.resolve(publicRoot, `.${pathname}`);
        const relative = path.relative(publicRoot, resolved);
        if (!relative || relative.startsWith("..") || path.isAbsolute(relative) || relative.split(path.sep).some((part) => part.startsWith("."))) {
            throw httpError("Requested path is outside the public app.", 403);
        }
        const safePath = await safeRegularFile(publicRoot, relative);
        const content = await fs.readFile(safePath);
        response.writeHead(200, {
            "Cache-Control": "no-store",
            "Content-Length": content.length,
            "Content-Type": MIME_TYPES[path.extname(safePath).toLowerCase()] || "application/octet-stream",
            "Referrer-Policy": "strict-origin-when-cross-origin",
            "X-Content-Type-Options": "nosniff"
        });
        if (request.method === "HEAD") response.end();
        else response.end(content);
    }

    server = http.createServer((request, response) => {
        const url = new URL(request.url || "/", getOrigin());
        const handler = url.pathname.startsWith("/api/")
            ? routeApi(request, response, url)
            : serveStatic(request, response, url);
        Promise.resolve(handler).catch((error) => {
            if (response.headersSent) {
                response.destroy(error);
                return;
            }
            sendJson(response, error.statusCode || 500, {
                error: error.statusCode ? error.message : "Local companion failed. Check its terminal output."
            });
            if (!error.statusCode) console.error("AETHRA local companion error:", error);
        });
    });
    return {server, pairingCode, origin};
}

if (require.main === module) {
    const companion = createLocalCompanionServer();
    companion.server.listen(PORT, HOST, () => {
        console.log(`AETHRA local companion is running at ${ORIGIN}`);
        console.log("Use this local URL in your browser, then enter the one-time pairing code in Creator Mode:");
        console.log(companion.pairingCode);
    });
    companion.server.on("error", (error) => {
        console.error(`AETHRA local companion could not start: ${error.message}`);
        process.exitCode = 1;
    });
}

module.exports = {
    ALLOWED_SOURCE_FILES,
    applyChangesToSource,
    assertAllowedSourceFile,
    createLocalCompanionServer,
    sha256
};
