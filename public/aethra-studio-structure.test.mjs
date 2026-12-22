import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {EXAMPLE_PROMPTS_BY_MODE, WORKSPACE_EXAMPLES, makeProjectFiles, planProduction} from "./aethra-production-planner.mjs";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const studioModule = readFileSync(new URL("./aethra-studio.js", import.meta.url), "utf8");
const appScript = readFileSync(new URL("./script.js", import.meta.url), "utf8");
const stylesheet = readFileSync(new URL("./style.css", import.meta.url), "utf8");

test("each studio mode example produces a valid, mode-specific project response", () => {
    assert.deepEqual(Object.keys(EXAMPLE_PROMPTS_BY_MODE).sort(), ["Anime Studio", "Game Studio"]);
    for (const [mode, prompts] of Object.entries(EXAMPLE_PROMPTS_BY_MODE)) {
        assert.ok(prompts.length > 0, `${mode} has at least one sample`);
        for (const prompt of prompts) {
            const plan = planProduction({mode, prompt, durationMinutes: 60});
            assert.equal(plan.mode, mode);
            assert.ok(plan.scenes.length >= 3);
            assert.equal(plan.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0), 3600);
            const bundle = makeProjectFiles(plan);
            assert.equal(bundle.length, 3);
            assert.ok(bundle.every((file) => file.name.endsWith(".json")));
            assert.ok(bundle.every((file) => JSON.stringify(file.data).length > 2));
        }
    }
});

test("every editor system has a non-empty prompt example in the example picker", () => {
    const picker = html.match(/<select id="aethraStudioExampleSelect"[^>]*>([\s\S]*?)<\/select>/)?.[1] || "";
    const options = [...picker.matchAll(/<option value="([^"]+)">/g)].map((match) => match[1]);
    const examples = new Map(WORKSPACE_EXAMPLES.map((item) => [item.workspace, item.prompt]));
    assert.deepEqual(options, WORKSPACE_EXAMPLES.map((item) => item.workspace));
    assert.ok(options.every((workspace) => examples.get(workspace)?.length >= 24));
});

test("editor route, modes, workspace panels, and referenced DOM IDs are connected", () => {
    const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1]);
    const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
    assert.deepEqual(duplicates, []);
    const routes = [...html.matchAll(/data-page="([^"]+)"/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(routes.filter((route) => !ids.includes(route)))], []);
    assert.ok(ids.includes("creatorHubPage"));
    assert.ok(ids.includes("gameStudioPage"));
    assert.ok(ids.includes("animeStudioPage"));
    assert.ok(ids.includes("aethraStudioRailToggle"));
    assert.ok(ids.includes("aethraStudioCanvas"));
    assert.ok(ids.includes("aethraStudioLoadExample"));
    assert.ok(ids.includes("aethraStudioQuickRig"));
    assert.ok(ids.includes("aethraStudioQuickRigName"));
    for (const shape of ["box", "sphere", "cylinder", "house", "tree"]) {
        assert.ok(html.includes(`data-studio-create="${shape}"`), `${shape} quick action exists`);
    }
    assert.ok(html.includes('data-studio-mode="Game Studio"'));
    assert.ok(html.includes('data-studio-mode="Anime Studio"'));
    assert.ok(html.includes('data-tooltip="AETHRA Creator Hub"'));
    assert.ok(html.includes('data-tooltip="AETHRA Game Studio"'));
    assert.ok(html.includes('data-tooltip="AETHRA Anime Studio"'));
    for (const workspace of ["Scene", "Conversation", "Viewer", "Mesh Creator", "Rigging", "Animation", "Assets", "Director"]) {
        assert.ok(html.includes(`data-studio-tool="${workspace}"`), `${workspace} has a tool button`);
        assert.ok(html.includes(`data-studio-panel="${workspace}"`), `${workspace} has a matching panel`);
    }
    const referencedIds = [...studioModule.matchAll(/getElementById\("([^"]+)"\)/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(referencedIds.filter((id) => !ids.includes(id)))], []);
    const appReferencedIds = [...appScript.matchAll(/getElementById\("([^"]+)"\)/g)].map((match) => match[1]);
    assert.deepEqual([...new Set(appReferencedIds.filter((id) => !ids.includes(id)))], []);
    assert.match(studioModule, /setWorkspace\("Conversation"\);\s*chatInput\.value = example\.prompt;/);
    assert.match(appScript, /creatorHubPage"\)\?\.append\(aethraCreatorPanel\)/);
    assert.match(studioModule, /targetPage\.append\(layout\)/);
});

test("mesh wires, outline builder, and rig project download are wired to controls", () => {
    for (const id of ["aethraStudioOutlinePoints", "aethraStudioBuildOutline", "aethraStudioAddWire", "aethraStudioRemoveWire", "aethraStudioRigDownload"]) {
        assert.ok(html.includes(`id="${id}"`), `${id} exists`);
        assert.ok(studioModule.includes(`getElementById("${id}")`), `${id} has a handler`);
    }
    assert.match(studioModule, /setSelectedWireDisplay\(true\)/);
    assert.match(studioModule, /setSelectedWireDisplay\(false\)/);
    assert.match(studioModule, /VertexData\.ComputeNormals/);
    assert.match(studioModule, /aethra-rig-project/);
    assert.match(studioModule, /not a skinned FBX or GLB character/);
});

test("anime coach encourages with actionable notes and recording accepts voice audio", () => {
    assert.match(studioModule, /positive and supportive anime film-making coach/);
    assert.match(studioModule, /one specific strength/);
    assert.match(studioModule, /up to three achievable improvements/);
    assert.ok(html.includes('id="aethraStudioVoiceTrack"'));
    assert.ok(html.includes('id="aethraStudioVoicePreview"'));
    assert.match(studioModule, /createMediaStreamDestination/);
    assert.match(studioModule, /updateVoiceLipSync/);
    assert.match(studioModule, /video\/mp4/);
    assert.match(studioModule, /aethra-scene-recording\.\$\{extension\}/);
});

test("the app icon opens the theme picker and studio panels have responsive space", () => {
    assert.ok(html.includes('class="small-logo sidebar-theme-trigger"'));
    assert.ok(html.includes('id="sidebarThemeMenu"'));
    assert.match(appScript, /sidebarThemeMenu/);
    assert.match(stylesheet, /\.sidebar-theme-menu\[hidden\]/);
    assert.match(stylesheet, /\.aethra-studio-app-page \.aethra-studio-dock \{[^}]*repeat\(4,minmax\(0,1fr\)\)/);
    assert.match(stylesheet, /max-width:1180px[^}]*repeat\(2,minmax\(0,1fr\)\)/s);
});

test("Creator Mode shows the local start command and asks AETHRA for setup steps", () => {
    assert.ok(html.includes('id="aethraCreatorAskLocalSetup"'));
    assert.ok(html.includes('href="http://localhost:4173/"'));
    assert.ok(html.includes("<code>npm start</code>"));
    assert.match(appScript, /aethraCreatorAskLocalSetup/);
    assert.match(appScript, /http:\/\/localhost:4173/);
    assert.match(stylesheet, /\.aethra-local-source-files label \{[^}]*word-break:normal/);
});

test("members can open Anime Studio while Game Studio and Creator Hub remain admin-only", () => {
    const animeNav = html.match(/<button class="nav-button" data-page="animeStudioPage"[^>]*>/)?.[0] || "";
    const gameNav = html.match(/<button class="nav-button" data-page="gameStudioPage"[^>]*>/)?.[0] || "";
    const creatorNav = html.match(/<button class="nav-button" data-page="creatorHubPage"[^>]*>/)?.[0] || "";
    assert.ok(animeNav);
    assert.doesNotMatch(animeNav, /data-admin-studio|\shidden(?:\s|>)/);
    assert.match(gameNav, /data-admin-studio="true"/);
    assert.match(creatorNav, /data-admin-studio="true"/);
    assert.match(appScript, /\["gameStudioPage", "creatorHubPage"\]/);
    assert.match(appScript, /pageId === "animeStudioPage" && !currentUser/);
    assert.match(studioModule, /mode === "Game Studio" && !isAdmin\(\)/);
    assert.match(studioModule, /isAdmin\(\) \|\| currentMode === "Anime Studio"/);
});
