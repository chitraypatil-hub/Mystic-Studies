const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {
    applyChangesToSource,
    assertAllowedSourceFile,
    createLocalCompanionServer
} = require("./aethra-local-companion");

test("applies an exact, unique replacement without changing surrounding text", () => {
    const updated = applyChangesToSource(
        "before\nconst title = \"old\";\nafter\n",
        [{before: "const title = \"old\";", after: "const title = \"new\";"}]
    );
    assert.equal(updated, "before\nconst title = \"new\";\nafter\n");
});

test("rejects a replacement that is missing or ambiguous", () => {
    assert.throws(
        () => applyChangesToSource("same\nsame\n", [{before: "same", after: "changed"}]),
        /did not match exactly once/
    );
    assert.throws(
        () => applyChangesToSource("different", [{before: "missing", after: "changed"}]),
        /did not match exactly once/
    );
});

test("rejects empty snippets and paths outside the source allowlist", () => {
    assert.throws(
        () => applyChangesToSource("content", [{before: " ", after: "changed"}]),
        /empty, invalid, or too large/
    );
    assert.throws(() => assertAllowedSourceFile("../firebase.json"), /outside the local companion/);
    assert.equal(assertAllowedSourceFile("style.css"), "style.css");
});

test("local companion keeps proposals staged until explicit apply and blocks unrelated deploy changes", async () => {
    const projectRoot = await fs.mkdtemp(path.join(os.tmpdir(), "aethra-companion-test-"));
    const publicRoot = path.join(projectRoot, "public");
    await fs.mkdir(publicRoot, {recursive: true});
    const original = "const title = \"old\";\n";
    await fs.writeFile(path.join(projectRoot, "index.html"), original);
    await fs.writeFile(path.join(publicRoot, "index.html"), original);
    const companion = createLocalCompanionServer({
        projectRoot,
        port: 0,
        pairingCode: "companion-test-pairing-code-000000000000000000000000"
    });

    try {
        await new Promise((resolve, reject) => {
            companion.server.once("error", reject);
            companion.server.listen(0, "localhost", resolve);
        });
        const address = companion.server.address();
        const origin = `http://localhost:${address.port}`;
        const appResponse = await fetch(origin);
        assert.equal(appResponse.status, 200);
        assert.match(await appResponse.text(), /const title/);
        const request = (url, options = {}) => fetch(`${origin}${url}`, {
            ...options,
            headers: {
                Origin: origin,
                ...(options.headers || {})
            }
        });
        const pairResponse = await request("/api/companion/pair", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({code: companion.pairingCode})
        });
        assert.equal(pairResponse.status, 200);
        const {token} = await pairResponse.json();
        const auth = {Authorization: `Bearer ${token}`};
        const foreignOrigin = await fetch(`${origin}/api/companion/source-files?file=index.html`, {
            headers: {Origin: "https://example.invalid", ...auth}
        });
        assert.equal(foreignOrigin.status, 403);

        const sourceResponse = await request("/api/companion/source-files?file=index.html", {headers: auth});
        assert.equal(sourceResponse.status, 200, JSON.stringify(await sourceResponse.clone().json()));
        const source = (await sourceResponse.json()).files[0];
        const malformedProposal = await request("/api/companion/proposals", {
            method: "POST",
            headers: {...auth, "Content-Type": "application/json"},
            body: "null"
        });
        assert.equal(malformedProposal.status, 400);
        const proposalResponse = await request("/api/companion/proposals", {
            method: "POST",
            headers: {...auth, "Content-Type": "application/json"},
            body: JSON.stringify({
                summary: "Change the title",
                versions: {"index.html": source.sha256},
                changes: [{path: "index.html", before: "const title = \"old\";", after: "const title = \"new\";"}]
            })
        });
        assert.equal(proposalResponse.status, 201);
        const proposal = await proposalResponse.json();
        assert.match(proposal.preview, /Nothing has been written yet/);
        assert.equal(await fs.readFile(path.join(projectRoot, "index.html"), "utf8"), original);

        const deniedApply = await request(`/api/companion/proposals/${proposal.proposalId}/apply`, {
            method: "POST",
            headers: {...auth, "Content-Type": "application/json"},
            body: JSON.stringify({confirmation: "no"})
        });
        assert.equal(deniedApply.status, 403);
        assert.equal(await fs.readFile(path.join(projectRoot, "index.html"), "utf8"), original);

        const applyResponse = await request(`/api/companion/proposals/${proposal.proposalId}/apply`, {
            method: "POST",
            headers: {...auth, "Content-Type": "application/json"},
            body: JSON.stringify({confirmation: "APPLY APPROVED PATCH"})
        });
        assert.equal(applyResponse.status, 200);
        const applied = await applyResponse.json();
        assert.equal(await fs.readFile(path.join(projectRoot, "index.html"), "utf8"), "const title = \"new\";\n");
        assert.equal(await fs.readFile(path.join(publicRoot, "index.html"), "utf8"), "const title = \"new\";\n");
        assert.equal(
            await fs.readFile(path.join(projectRoot, applied.backupFolder, "project-index.html"), "utf8"),
            original
        );

        await fs.writeFile(path.join(publicRoot, "unapproved.txt"), "not approved");
        const deniedDeploy = await request("/api/companion/deploy", {
            method: "POST",
            headers: {...auth, "Content-Type": "application/json"},
            body: JSON.stringify({
                proposalId: proposal.proposalId,
                confirmation: "DEPLOY mystic-studies-6f946"
            })
        });
        assert.equal(deniedDeploy.status, 409);
        assert.match((await deniedDeploy.json()).error, /outside the approved patch/);

        const currentSource = (await (await request("/api/companion/source-files?file=index.html", {
            headers: auth
        })).json()).files[0];
        for (let index = 0; index < 9; index++) {
            const stagedProposal = await request("/api/companion/proposals", {
                method: "POST",
                headers: {...auth, "Content-Type": "application/json"},
                body: JSON.stringify({
                    summary: `Staged proposal ${index + 1}`,
                    versions: {"index.html": currentSource.sha256},
                    changes: [{path: "index.html", before: "const title = \"new\";", after: "const title = \"new\";"}]
                })
            });
            assert.equal(stagedProposal.status, 201);
        }
        const excessProposal = await request("/api/companion/proposals", {
            method: "POST",
            headers: {...auth, "Content-Type": "application/json"},
            body: JSON.stringify({
                summary: "One too many",
                versions: {"index.html": currentSource.sha256},
                changes: [{path: "index.html", before: "const title = \"new\";", after: "const title = \"new\";"}]
            })
        });
        assert.equal(excessProposal.status, 429);
    } finally {
        companion.server.closeAllConnections();
        await new Promise((resolve) => companion.server.close(resolve));
        await fs.rm(projectRoot, {recursive: true, force: true});
    }
});
