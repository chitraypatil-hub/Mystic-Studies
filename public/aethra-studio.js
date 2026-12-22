import { EXAMPLE_PROMPTS_BY_MODE, WORKSPACE_EXAMPLES, makeProjectFiles, planProduction } from "./aethra-production-planner.mjs";

const MAX_STUDIO_ACTIONS = 20;

function boundedNumber(value, fallback, min, max) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function validColor(value, fallback = "#8c63d9") {
    return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
}

function vectorFrom(value, fallback) {
    return {
        x: boundedNumber(value?.x, fallback.x, -100, 100),
        y: boundedNumber(value?.y, fallback.y, -100, 100),
        z: boundedNumber(value?.z, fallback.z, -100, 100)
    };
}

function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
}

export function createAethraStudioWorkspace({
    askAethra,
    isAdmin,
    appendMessage,
    conversation
}) {
    const canvas = document.getElementById("aethraStudioCanvas");
    const status = document.getElementById("aethraStudioStatus");
    const chatLog = document.getElementById("aethraStudioChatLog");
    const chatInput = document.getElementById("aethraStudioChatInput");
    const chatSend = document.getElementById("aethraStudioChatSend");
    const selectedName = document.getElementById("aethraStudioSelectedName");
    const emptyState = document.getElementById("aethraStudioEmptyState");
    const codeOutput = document.getElementById("aethraStudioCode");
    const copyCodeButton = document.getElementById("aethraStudioCopyCode");
    const positionInputs = ["X", "Y", "Z"].map((axis) => document.getElementById(`aethraStudioPos${axis}`));
    const rotationInputs = ["X", "Y", "Z"].map((axis) => document.getElementById(`aethraStudioRot${axis}`));
    const scaleInputs = ["X", "Y", "Z"].map((axis) => document.getElementById(`aethraStudioScale${axis}`));
    const colorInput = document.getElementById("aethraStudioObjectColor");
    const duplicateButton = document.getElementById("aethraStudioDuplicate");
    const deleteButton = document.getElementById("aethraStudioDelete");
    const recordButton = document.getElementById("aethraStudioRecord");
    const recordingStatus = document.getElementById("aethraStudioRecordingStatus");
    const rigStatus = document.getElementById("aethraStudioRigStatus");

    if (!canvas || !status || !chatLog || !chatInput || !chatSend) {
        return {open() {}, close() {}};
    }

    let engine = null;
    let scene = null;
    let camera = null;
    let gizmos = null;
    let groundMaterial = null;
    let weatherParticles = null;
    let selectedId = null;
    let nextObjectId = 1;
    let renderScene = null;
    let recording = null;
    let recordingChunks = [];
    let voiceTrackUrl = null;
    let recordingAudioContext = null;
    let recordingAudio = null;
    let recordingAnalyser = null;
    let isOpen = false;
    let requestInProgress = false;
    let currentMode = "Game Studio";
    function canUseCurrentStudio() { return isAdmin() || currentMode === "Anime Studio"; }
    const studioHistories = {"Game Studio": [], "Anime Studio": []};
    const studioWorkspaces = {"Game Studio": "Scene", "Anime Studio": "Scene"};
    let currentTransform = "position";
    let viewportQuality = "medium";
    let assetFilter = "all";
    let currentEnvironment = {season: "summer", weather: "clear", time: "day"};
    let productionPlan = null;
    const objects = new Map();
    const allowedKinds = new Set(["box", "sphere", "cylinder", "plane", "house", "tree", "island", "character", "beast", "weapon"]);
    const seasonSelect = document.getElementById("aethraStudioSeason");
    const weatherSelect = document.getElementById("aethraStudioWeather");
    const timeSelect = document.getElementById("aethraStudioTime");
    const modelDetails = document.getElementById("aethraStudioModelDetails");
    const assetList = document.getElementById("aethraStudioAssetList");

    function refreshAssets() {
        const entries = [...objects.values()].filter((entry) => entry.mode === currentMode);
        const query = document.getElementById("aethraStudioAssetSearch")?.value.trim().toLowerCase() || "";
        const filtered = entries.filter((entry) => (assetFilter === "all" || entry.kind === assetFilter || (assetFilter === "character" && entry.kind === "beast")) && entry.name.toLowerCase().includes(query));
        if (assetList) {
            assetList.replaceChildren();
            if (!filtered.length) assetList.textContent = entries.length ? "No matching assets." : `No ${currentMode} scene objects.`;
            filtered.forEach((entry) => {
                const card = document.createElement("button");
                card.type = "button";
                card.className = "aethra-studio-asset-card";
                card.classList.toggle("is-selected", entry.id === selectedId);
                card.textContent = `${entry.name}\n${entry.kind}`;
                card.addEventListener("click", () => selectObject(entry.id));
                assetList.appendChild(card);
            });
        }
        const count = document.getElementById("aethraStudioAssetCount");
        if (count) count.textContent = `${entries.length} asset${entries.length === 1 ? "" : "s"}`;
    }

    function showModelInfo(entry) {
        if (!entry) return;
        const meshes = entry.root.getChildMeshes(false);
        const vertices = meshes.reduce((sum, mesh) => sum + (mesh.getTotalVertices?.() || 0), 0);
        const skeletons = [...new Set(meshes.map((mesh) => mesh.skeleton).filter(Boolean))];
        const clips = entry.animationGroups?.length || 0;
        const bounds = entry.root.getHierarchyBoundingVectors(true);
        const size = bounds.max.subtract(bounds.min);
        const detail = `${entry.name}\nMeshes: ${meshes.length} · Vertices: ${vertices.toLocaleString()} · Materials: ${new Set(meshes.map((mesh) => mesh.material).filter(Boolean)).size}\nSkeletons: ${skeletons.length} · Animation clips: ${clips}\nDimensions: ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)}`;
        if (modelDetails) modelDetails.textContent = detail;
        const rigInfo = document.getElementById("aethraStudioRigInfo");
        if (rigInfo) rigInfo.textContent = skeletons.length
            ? skeletons.map((skeleton) => `${skeleton.name}: ${skeleton.bones.length} bones`).join("\n")
            : entry.rig ? "Procedural pivot hierarchy available. This is not a skinned export rig." : "No skeleton detected.";
        const rigDetail = document.getElementById("aethraStudioRigDetail");
        if (rigDetail) rigDetail.textContent = skeletons.length ? `${skeletons.length} imported skeleton(s)` : entry.rig ? "Procedural pivots" : "No skeleton detected";
    }

    function setWorkspace(name) {
        const layout = document.querySelector(".aethra-studio-screen");
        studioWorkspaces[currentMode] = name;
        const viewport = document.querySelector(".aethra-studio-viewport-panel");
        const panelName = name === "Hierarchy" ? "Assets" : name;
        layout?.setAttribute("data-workspace", panelName);
        document.querySelectorAll("[data-studio-tool]").forEach((button) => {
            const active = button.dataset.studioTool === name;
            button.classList.toggle("is-active", active);
            button.setAttribute("aria-pressed", String(active));
        });
        document.querySelectorAll("[data-studio-panel]").forEach((panel) => { panel.hidden = panel.dataset.studioPanel !== panelName; });
        if (viewport) viewport.hidden = panelName === "Conversation";
        const title = document.getElementById("aethraStudioToolTitle");
        if (title) title.textContent = name;
        if (panelName === "Assets") refreshAssets();
        if (panelName === "Director") syncProductionMode();
        if (panelName === "Conversation") renderStudioHistory();
        if (["Viewer", "Rigging"].includes(panelName) && selectedId) showModelInfo(objects.get(selectedId));
        requestAnimationFrame(() => engine?.resize());
    }

    function setMode(mode) {
        if (mode === "Game Studio" && !isAdmin()) {
            setStatus("Game Studio is not available for this account.");
            return;
        }
        const previousLayout = document.querySelector(".aethra-studio-screen");
        studioWorkspaces[currentMode] = previousLayout?.dataset.workspace || studioWorkspaces[currentMode];
        currentMode = mode === "Anime Studio" ? "Anime Studio" : "Game Studio";
        document.querySelectorAll("[data-studio-mode]").forEach((tab) => {
            tab.classList.toggle("is-active", tab.dataset.studioMode === currentMode);
        });
        document.querySelectorAll("[data-admin-studio][data-studio-mode]").forEach((button) => {
            const pageId = currentMode === "Anime Studio" ? "animeStudioPage" : "gameStudioPage";
            button.classList.toggle("active-nav", document.getElementById(pageId)?.classList.contains("active-page") && button.dataset.studioMode === currentMode);
        });
        for (const entry of objects.values()) entry.root.setEnabled(entry.mode === currentMode);
        if (selectedId && objects.get(selectedId)?.mode !== currentMode) selectObject(null);
        refreshAssets();
        const layout = document.querySelector(".aethra-studio-screen");
        const targetPage = document.getElementById(currentMode === "Anime Studio" ? "animeStudioPage" : "gameStudioPage");
        if (layout && targetPage && layout.parentElement !== targetPage) targetPage.append(layout);
        if (layout) layout.dataset.mode = currentMode.toLowerCase().replace(/\s+/g, "-");
        const modeLabel = document.getElementById("aethraStudioModeLabel");
        const title = document.getElementById("aethraStudioWorkspaceTitle");
        if (modeLabel) modeLabel.textContent = currentMode === "Anime Studio" ? "ANIMATION PRODUCTION WORKSPACE" : "GAME PRODUCTION WORKSPACE";
        if (title) title.textContent = `AETHRA ${currentMode}`;
        if (layout?.dataset.workspace === "Conversation") renderStudioHistory();
        if (layout?.dataset.workspace === "Director") syncProductionMode();
        setWorkspace(studioWorkspaces[currentMode]);
        setStatus(`${currentMode} selected. Recording, when started, captures only the scene canvas.`);
    }

    function renderStudioHistory() {
        if (!chatLog) return;
        chatLog.replaceChildren();
        const history = studioHistories[currentMode];
        if (!history.length) appendMessage(chatLog, "assistant", `${currentMode} is ready. Describe a scene or a supported change to this workspace.`);
        else history.forEach((message) => appendMessage(chatLog, message.role, message.content));
        const title = document.getElementById("aethraStudioChatTitle");
        if (title) title.textContent = `${currentMode} Conversation`;
    }

    function syncProductionMode() {
        const isAnime = currentMode === "Anime Studio";
        const title = document.getElementById("aethraStudioDirectorTitle");
        const intro = document.getElementById("aethraStudioDirectorIntro");
        const animeOptions = document.getElementById("aethraAnimeProductionOptions");
        const gameOptions = document.getElementById("aethraGameProductionOptions");
        const duration = document.getElementById("aethraProductionDuration");
        if (title) title.textContent = isAnime ? "Anime Production Director" : "Game Production Director";
        if (intro) intro.textContent = isAnime
            ? "Turn one story prompt into a continuous, editable scene and continuity outline for a 30-minute to 2-hour production."
            : "Turn one game description into a level, cutscene, skill, and audio-cue specification for a mobile, laptop, or shared project.";
        if (animeOptions) animeOptions.hidden = !isAnime;
        if (gameOptions) gameOptions.hidden = isAnime;
        if (duration) duration.disabled = !isAnime;
        const notes = document.getElementById("aethraProductionDirectorNotes");
        if (notes) notes.hidden = true;
        const exampleButton = document.getElementById("aethraProductionExample");
        if (exampleButton) exampleButton.textContent = `Load ${currentMode} example`;
        try {
            const saved = localStorage.getItem(`aethra-production-${currentMode.toLowerCase().replace(/\s+/g, "-")}`);
            productionPlan = saved ? JSON.parse(saved) : null;
            renderProductionPlan();
        } catch { productionPlan = null; }
    }

    function renderProductionPlan() {
        const list = document.getElementById("aethraProductionSceneList");
        const status = document.getElementById("aethraProductionStatus");
        const save = document.getElementById("aethraProductionSave");
        const preview = document.getElementById("aethraProductionPreviewFirst");
        const ask = document.getElementById("aethraProductionAethra");
        if (list) list.replaceChildren();
        const ready = Boolean(productionPlan?.scenes?.length && productionPlan.mode === currentMode);
        if (save) save.disabled = !ready;
        if (preview) preview.disabled = !ready || !engine;
        if (ask) ask.disabled = !ready;
        if (!ready) {
            if (status) status.textContent = "No saved production plan for this studio yet.";
            return;
        }
        if (status) status.textContent = `${productionPlan.scenes.length} planned ${currentMode === "Anime Studio" ? "scenes" : "levels"}. Local outline checkpoint saved. This is production data, not a rendered movie or playable game.`;
        productionPlan.scenes.forEach((item) => {
            const row = document.createElement("article");
            row.className = "aethra-production-scene-row";
            const heading = document.createElement("strong");
            heading.textContent = `${item.id} · ${item.title}`;
            const details = document.createElement("p");
            details.textContent = `${item.summary} · ${item.durationSeconds}s · ${item.shot} · ${item.climate}, ${item.timeOfDay}`;
            row.append(heading, details);
            list?.appendChild(row);
        });
    }

    function generateProductionPlan() {
        try {
            const prompt = document.getElementById("aethraProductionPrompt")?.value || "";
            productionPlan = planProduction({
                mode: currentMode,
                prompt,
                durationMinutes: Number(document.getElementById("aethraProductionDuration")?.value || 60),
                target: document.getElementById("aethraGameTarget")?.value || "both"
            });
            localStorage.setItem(`aethra-production-${currentMode.toLowerCase().replace(/\s+/g, "-")}`, JSON.stringify(productionPlan));
            renderProductionPlan();
        } catch (error) {
            const status = document.getElementById("aethraProductionStatus");
            if (status) status.textContent = error instanceof Error ? error.message : "Could not plan this production.";
        }
    }

    function downloadProductionFiles() {
        if (!productionPlan) return;
        const files = makeProjectFiles(productionPlan);
        const bundle = {
            manifest: {title: productionPlan.title, mode: productionPlan.mode, fileCount: files.length, format: "JSON project bundle"},
            files: Object.fromEntries(files.map((file) => [file.name, file.data]))
        };
        downloadBlob(new Blob([JSON.stringify(bundle, null, 2)], {type: "application/json"}), `${productionPlan.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "aethra-production"}-project.json`);
    }

    function buildFirstScenePreview() {
        const first = productionPlan?.scenes?.[0];
        if (!first || !engine) { setStatus("Open a studio before building the preview."); return; }
        const role = productionPlan.mode === "Anime Studio" ? "anime" : "game";
        const groupName = `${productionPlan.title.slice(0, 22)} · ${first.title.slice(0, 22)}`;
        const place = /forest|tree|woods/i.test(first.summary) ? "tree" : /village|city|station|house|town/i.test(first.summary) ? "house" : "island";
        const environmentWeather = first.climate === "storm" || first.climate === "rain" ? "rain"
            : first.climate === "snow" ? "snow" : first.climate === "fog" ? "fog" : "clear";
        const environmentTime = first.timeOfDay === "night" ? "night" : first.timeOfDay === "sunset" ? "sunset" : "day";
        applyEnvironment({weather: environmentWeather, time: environmentTime});
        const location = addSceneObject(place, `${groupName} · location`, role === "anime" ? "#416f65" : "#536e82", {x: -2, y: 0, z: 0});
        const character = addSceneObject("character", `${groupName} · character`, role === "anime" ? "#cb668c" : "#7398db", {x: 1, y: 0, z: 0});
        location.mode = productionPlan.mode;
        character.mode = productionPlan.mode;
        for (const other of objects.values()) other.root.setEnabled(other.mode === currentMode);
        selectObject(character.id);
        setWorkspace("Scene");
        setStatus(`Built a local 3D preview for ${first.title}. This is a scene mockup based on the first outline beat.`);
    }

    async function askDirectorNotes() {
        if (!productionPlan || !canUseCurrentStudio()) return;
        const button = document.getElementById("aethraProductionAethra");
        const output = document.getElementById("aethraProductionDirectorNotes");
        if (!button || !output) return;
        button.disabled = true;
        output.hidden = false;
        output.textContent = "Asking the configured AETHRA provider for direction…";
        try {
            const response = await askAethra({
                command: "/studio",
                message: `You are AETHRA, an encouraging anime film coach. Give positive, practical creative feedback. Begin with one specific strength in this outline, then offer up to three achievable improvements with a short reason or concrete next step. Keep the creator's original intent. Be warm, clear, and respectful; never shame the creator or call their idea bad. Be honest about technical limitations. Review continuity, pacing, and one first-scene improvement. Do not create or modify scene objects. Return no scene actions.\n\n${JSON.stringify({title: productionPlan.title, runtimeMinutes: productionPlan.runtimeMinutes, scenes: productionPlan.scenes.slice(0, 8), continuity: productionPlan.continuity})}`,
                history: [],
                files: []
            });
            output.textContent = typeof response?.result?.text === "string" ? response.result.text : typeof response?.result === "string" ? response.result : "AETHRA returned no director notes.";
        } catch (error) {
            output.textContent = `AETHRA director request failed: ${error instanceof Error ? error.message : "The configured provider is unavailable."}`;
        } finally { button.disabled = false; }
    }

    function setStatus(message) {
        status.textContent = message;
    }

    function makeMaterial(name, color) {
        const material = new BABYLON.StandardMaterial(name, scene);
        material.diffuseColor = BABYLON.Color3.FromHexString(validColor(color));
        material.specularColor = new BABYLON.Color3(0.25, 0.25, 0.3);
        return material;
    }

    function makeMesh(root, name, shape, options, material, position = {x: 0, y: 0, z: 0}) {
        const mesh = BABYLON.MeshBuilder[shape](name, options, scene);
        mesh.parent = root;
        mesh.position.set(position.x, position.y, position.z);
        mesh.material = material;
        mesh.isPickable = true;
        return mesh;
    }

    function addSceneObject(kind, name, color = "#8c63d9", position = {x: 0, y: 0, z: 0}) {
        if (!allowedKinds.has(kind)) throw new Error("That object type is not supported.");
        if (objects.size >= 200) throw new Error("This scene reached its 200-object limit.");
        const id = `studio-object-${nextObjectId++}`;
        const root = new BABYLON.TransformNode(id, scene);
        root.position.set(
            boundedNumber(position.x, 0, -100, 100),
            boundedNumber(position.y, 0, -100, 100),
            boundedNumber(position.z, 0, -100, 100)
        );
        const material = makeMaterial(`${id}-material`, color);
        const secondary = makeMaterial(`${id}-secondary`, "#c78e58");
        let rig = null;

        if (kind === "box") {
            makeMesh(root, id, "CreateBox", {size: 1.5}, material);
        } else if (kind === "sphere") {
            makeMesh(root, id, "CreateSphere", {diameter: 1.6, segments: 20}, material);
        } else if (kind === "cylinder") {
            makeMesh(root, id, "CreateCylinder", {height: 1.8, diameter: 1.2, tessellation: 24}, material);
        } else if (kind === "plane") {
            makeMesh(root, id, "CreatePlane", {size: 2}, material);
        } else if (kind === "house") {
            makeMesh(root, `${id}-house`, "CreateBox", {width: 1.8, height: 1.5, depth: 1.5}, material, {x: 0, y: 0.75, z: 0});
            makeMesh(root, `${id}-roof`, "CreateCylinder", {diameterTop: 0, diameterBottom: 2.2, height: 1, tessellation: 4}, secondary, {x: 0, y: 2, z: 0});
        } else if (kind === "tree") {
            makeMesh(root, `${id}-trunk`, "CreateCylinder", {height: 1.8, diameter: 0.35}, secondary, {x: 0, y: 0.9, z: 0});
            makeMesh(root, `${id}-leaves`, "CreateSphere", {diameter: 1.8, segments: 16}, material, {x: 0, y: 2, z: 0});
        } else if (kind === "island") {
            makeMesh(root, `${id}-rock`, "CreateCylinder", {height: 1.4, diameterTop: 5.2, diameterBottom: 7, tessellation: 8}, secondary, {x: 0, y: -0.3, z: 0});
            makeMesh(root, `${id}-grass`, "CreateCylinder", {height: 0.25, diameter: 5.4, tessellation: 32}, material, {x: 0, y: 0.55, z: 0});
        } else if (kind === "character" || kind === "beast") {
            const isBeast = kind === "beast";
            rig = {};
            const body = makeMesh(root, `${id}-body`, "CreateSphere", {
                diameterX: isBeast ? 1.8 : 0.8,
                diameterY: isBeast ? 0.9 : 1.3,
                diameterZ: isBeast ? 0.8 : 0.5,
                segments: 16
            }, material, {x: 0, y: 1.2, z: 0});
            const head = makeMesh(root, `${id}-head`, "CreateSphere", {diameter: 0.6, segments: 16}, material, {x: isBeast ? 0.95 : 0, y: isBeast ? 1.35 : 2.15, z: 0});
            rig.head = head;
            if (!isBeast) rig.mouth = makeMesh(root, `${id}-mouth`, "CreateSphere", {diameterX: 0.2, diameterY: 0.055, diameterZ: 0.045, segments: 8}, secondary, {x: 0, y: 2.04, z: 0.285});
            if (isBeast) {
                for (const x of [-0.55, 0.55]) {
                    for (const z of [-0.28, 0.28]) {
                        makeMesh(root, `${id}-leg-${x}-${z}`, "CreateCylinder", {height: 0.8, diameter: 0.16}, secondary, {x, y: 0.45, z});
                    }
                }
            } else {
                for (const side of [-1, 1]) {
                    const arm = new BABYLON.TransformNode(`${id}-arm-${side}`, scene);
                    arm.parent = root;
                    arm.position.set(side * 0.56, 1.75, 0);
                    rig[`arm${side}`] = arm;
                    makeMesh(arm, `${id}-arm-mesh-${side}`, "CreateBox", {width: 0.22, height: 0.82, depth: 0.24}, secondary, {x: 0, y: -0.38, z: 0});
                    const leg = new BABYLON.TransformNode(`${id}-leg-${side}`, scene);
                    leg.parent = root;
                    leg.position.set(side * 0.2, 0.68, 0);
                    rig[`leg${side}`] = leg;
                    makeMesh(leg, `${id}-leg-mesh-${side}`, "CreateBox", {width: 0.24, height: 0.8, depth: 0.25}, secondary, {x: 0, y: -0.38, z: 0});
                }
            }
            body.metadata = {studioObjectId: id};
        } else if (kind === "weapon") {
            makeMesh(root, `${id}-handle`, "CreateCylinder", {height: 1.3, diameter: 0.16}, secondary, {x: 0, y: 0, z: 0});
            makeMesh(root, `${id}-blade`, "CreateBox", {width: 0.12, height: 1.25, depth: 0.38}, material, {x: 0, y: 1.15, z: 0});
        }

        root.getChildMeshes().forEach((mesh) => {
            mesh.metadata = {...mesh.metadata, studioObjectId: id};
        });
        const entry = {
            id,
            name: String(name || kind).slice(0, 60),
            kind,
            mode: currentMode,
            color: validColor(color),
            root,
            rig,
            animation: null
        };
        root.metadata = {studioObjectId: id};
        objects.set(id, entry);
        root.getChildMeshes().forEach((mesh) => { mesh.isPickable = true; });
        if (emptyState) emptyState.hidden = objects.size > 0;
        selectObject(id);
        return entry;
    }

    function addOutlineMesh() {
        const input = document.getElementById("aethraStudioOutlinePoints");
        const rawPoints = input?.value.split(";").map((pair) => pair.split(",").map(Number));
        if (!rawPoints || rawPoints.length < 3 || rawPoints.length > 32 || rawPoints.some((pair) => pair.length !== 2 || pair.some((value) => !Number.isFinite(value) || Math.abs(value) > 20))) {
            setStatus("Enter 3–32 valid x,z points, separated by semicolons, to build an outline mesh.");
            return;
        }
        const points = rawPoints.map(([x, z]) => new BABYLON.Vector3(x, 0, z));
        const entry = addSceneObject("plane", "Outline mesh");
        entry.root.getChildMeshes().forEach((mesh) => mesh.dispose());
        const mesh = new BABYLON.Mesh(`${entry.id}-outline`, scene);
        const positions = points.flatMap((point) => [point.x, point.y, point.z]);
        const indices = [];
        for (let index = 1; index < points.length - 1; index += 1) indices.push(0, index, index + 1);
        const normals = [];
        BABYLON.VertexData.ComputeNormals(positions, indices, normals);
        const vertexData = new BABYLON.VertexData();
        vertexData.positions = positions;
        vertexData.indices = indices;
        vertexData.normals = normals;
        vertexData.applyToMesh(mesh);
        mesh.parent = entry.root;
        mesh.material = makeMaterial(`${entry.id}-outline-material`, entry.color);
        mesh.isPickable = true;
        mesh.metadata = {studioObjectId: entry.id};
        entry.kind = "outline-mesh";
        setStatus(`Built ${points.length}-point outline mesh. The point order should trace a convex shape.`);
    }

    function setSelectedWireDisplay(enabled) {
        const entry = selectedId ? objects.get(selectedId) : null;
        if (!entry) {
            setStatus("Select a mesh first, then add or remove its wire display.");
            return;
        }
        entry.root.getChildMeshes().forEach((mesh) => {
            if (enabled) {
                mesh.enableEdgesRendering();
                mesh.edgesWidth = 1.5;
                mesh.edgesColor = new BABYLON.Color4(0.65, 0.48, 1, 0.95);
            } else if (mesh.edgesRenderer) mesh.disableEdgesRendering();
        });
        setStatus(enabled ? `Wire display added to ${entry.name}.` : `Wire display removed from ${entry.name}.`);
    }

    function findEntryForMesh(mesh) {
        if (!mesh) return null;
        const id = mesh.metadata?.studioObjectId;
        if (id && objects.has(id)) return objects.get(id);
        for (const entry of objects.values()) {
            if (mesh === entry.root || mesh.isDescendantOf(entry.root)) return entry;
        }
        return null;
    }

    function selectObject(id) {
        selectedId = id && objects.has(id) ? id : null;
        const entry = selectedId ? objects.get(selectedId) : null;
        if (gizmos) gizmos.attachToNode(entry?.root || null);
        if (selectedName) selectedName.textContent = entry ? entry.name : "No object selected";
        const vectors = entry ? {
            position: entry.root.position.asArray(),
            rotation: entry.root.rotation.asArray().map((radians) => radians * 180 / Math.PI),
            scaling: entry.root.scaling.asArray()
        } : {position: [0, 0, 0], rotation: [0, 0, 0], scaling: [1, 1, 1]};
        for (const [inputs, values] of [[positionInputs, vectors.position], [rotationInputs, vectors.rotation], [scaleInputs, vectors.scaling]]) {
            inputs.forEach((input, index) => {
                if (!input) return;
                input.disabled = !entry;
                input.value = Number(values[index]).toFixed(2);
            });
        }
        if (duplicateButton) duplicateButton.disabled = !entry;
        if (deleteButton) deleteButton.disabled = !entry;
        if (colorInput) {
            colorInput.disabled = !entry;
            colorInput.value = entry?.color || "#8c63d9";
        }
        if (rigStatus) rigStatus.textContent = entry?.rig ? `${entry.name} hierarchy available` : "Select a character to rig";
        document.getElementById("aethraStudioModelInfo")?.toggleAttribute("disabled", !entry);
        if (entry) showModelInfo(entry);
        refreshAssets();
    }

    function setTransformMode(mode) {
        currentTransform = mode;
        if (!gizmos) return;
        gizmos.positionGizmoEnabled = mode === "position";
        gizmos.rotationGizmoEnabled = mode === "rotation";
        gizmos.scaleGizmoEnabled = mode === "scale";
        document.querySelectorAll("[data-studio-transform]").forEach((button) => {
            button.setAttribute("aria-pressed", String(button.dataset.studioTransform === mode));
        });
    }

    function createScene() {
        if (!window.BABYLON) {
            setStatus("The Babylon.js engine did not load. Check the connection and reload this studio.");
            return false;
        }
        try {
            engine = new BABYLON.Engine(canvas, true, {preserveDrawingBuffer: true, stencil: true});
            engine.setHardwareScalingLevel({low: 2, medium: 1.4, high: 1}[viewportQuality]);
            scene = new BABYLON.Scene(engine);
            scene.onBeforeRenderObservable.add(updateVoiceLipSync);
            scene.clearColor = new BABYLON.Color4(0.035, 0.045, 0.09, 1);
            camera = new BABYLON.ArcRotateCamera("studio-camera", -Math.PI / 2, Math.PI / 3, 14, new BABYLON.Vector3(0, 1, 0), scene);
            camera.lowerRadiusLimit = 2;
            camera.upperRadiusLimit = 150;
            camera.attachControl(canvas, true);

            const light = new BABYLON.HemisphericLight("studio-light", new BABYLON.Vector3(0, 1, 0), scene);
            light.intensity = 0.95;
            const ground = BABYLON.MeshBuilder.CreateGround("studio-ground", {width: 200, height: 200}, scene);
            ground.isPickable = false;
            groundMaterial = new BABYLON.StandardMaterial("studio-ground-material", scene);
            groundMaterial.diffuseColor = BABYLON.Color3.FromHexString("#24283d");
            groundMaterial.specularColor = BABYLON.Color3.Black();
            ground.material = groundMaterial;

            gizmos = new BABYLON.GizmoManager(scene);
            gizmos.usePointerToAttachGizmos = false;
            setTransformMode(currentTransform);
            scene.onPointerObservable.add((pointerInfo) => {
                if (pointerInfo.type !== BABYLON.PointerEventTypes.POINTERPICK) return;
                const entry = findEntryForMesh(pointerInfo.pickInfo?.pickedMesh);
                selectObject(entry?.id || null);
            });
            renderScene = () => scene.render();
            engine.resize();
            setStatus("Scene ready. Add an object or ask AETHRA to create something from your prompt.");
            return true;
        } catch (error) {
            console.error("Could not initialize the Babylon.js studio:", error);
            setStatus(`Could not initialize the scene: ${error instanceof Error ? error.message : "Babylon.js is unavailable."}`);
            return false;
        }
    }

    function applyEnvironment(environment = {}) {
        const seasons = {
            spring: "#54734e",
            summer: "#596b46",
            autumn: "#8a5639",
            winter: "#c5d0dc"
        };
        const season = ["spring", "summer", "autumn", "winter"].includes(environment.season)
            ? environment.season
            : currentEnvironment.season;
        const weather = ["clear", "rain", "snow", "fog"].includes(environment.weather)
            ? environment.weather
            : currentEnvironment.weather;
        const time = ["day", "sunset", "night"].includes(environment.time)
            ? environment.time
            : currentEnvironment.time;
        currentEnvironment = {season, weather, time};
        if (seasonSelect) seasonSelect.value = season;
        if (weatherSelect) weatherSelect.value = weather;
        if (timeSelect) timeSelect.value = time;
        if (!scene || !groundMaterial) return;

        groundMaterial.diffuseColor = BABYLON.Color3.FromHexString(seasons[season]);
        const skyColors = {day: "#263c70", sunset: "#743e55", night: "#0c1028"};
        const sky = BABYLON.Color3.FromHexString(skyColors[time]);
        scene.clearColor = new BABYLON.Color4(sky.r, sky.g, sky.b, 1);
        scene.fogMode = weather === "fog" ? BABYLON.Scene.FOGMODE_EXP2 : BABYLON.Scene.FOGMODE_NONE;
        scene.fogDensity = weather === "fog" ? 0.018 : 0;
        if (weatherParticles) {
            weatherParticles.stop();
            weatherParticles.dispose();
            weatherParticles = null;
        }
        if (weather === "rain" || weather === "snow") {
            const texture = new BABYLON.DynamicTexture("studio-weather-particle", {width: 16, height: 16}, scene, false);
            const context = texture.getContext();
            context.clearRect(0, 0, 16, 16);
            context.fillStyle = "#ffffff";
            context.beginPath();
            context.arc(8, 8, weather === "snow" ? 6 : 2, 0, Math.PI * 2);
            context.fill();
            texture.update();
            weatherParticles = new BABYLON.ParticleSystem("studio-weather", 900, scene);
            weatherParticles.particleTexture = texture;
            weatherParticles.emitter = new BABYLON.Vector3(0, 22, 0);
            weatherParticles.minEmitBox = new BABYLON.Vector3(-18, 0, -18);
            weatherParticles.maxEmitBox = new BABYLON.Vector3(18, 0, 18);
            weatherParticles.color1 = weather === "snow"
                ? new BABYLON.Color4(0.9, 0.96, 1, 1)
                : new BABYLON.Color4(0.35, 0.65, 1, 0.8);
            weatherParticles.color2 = weatherParticles.color1;
            weatherParticles.minSize = weather === "snow" ? 0.08 : 0.025;
            weatherParticles.maxSize = weather === "snow" ? 0.18 : 0.06;
            weatherParticles.minLifeTime = 3;
            weatherParticles.maxLifeTime = 7;
            weatherParticles.emitRate = weather === "snow" ? 90 : 420;
            weatherParticles.direction1 = new BABYLON.Vector3(-0.2, -1, -0.1);
            weatherParticles.direction2 = new BABYLON.Vector3(0.2, -1, 0.1);
            weatherParticles.minEmitPower = weather === "snow" ? 0.2 : 2;
            weatherParticles.maxEmitPower = weather === "snow" ? 0.7 : 6;
            weatherParticles.updateSpeed = 0.015;
            weatherParticles.start();
        }
        setStatus(`${season[0].toUpperCase()}${season.slice(1)} · ${weather} · ${time} environment applied.`);
    }

    function findObject(target) {
        const normalized = String(target || "").trim().toLowerCase();
        for (const entry of objects.values()) {
            if (entry.id.toLowerCase() === normalized || entry.name.toLowerCase() === normalized) return entry;
        }
        return null;
    }

    function animateEntry(entry, action, durationMs = 1200, loop = false) {
        const durationFrames = Math.round(boundedNumber(durationMs, 1200, 300, 10000) * 30 / 1000);
        const animationName = `studio-${action}-${entry.id}`;
        const property = action === "rotate" || action === "attack" ? "rotation.y" : "position.y";
        const start = property === "rotation.y" ? entry.root.rotation.y : entry.root.position.y;
        const end = action === "jump" || action === "attack" ? start + 1.5 : start + 0.7;
        const animation = new BABYLON.Animation(
            animationName,
            property,
            30,
            BABYLON.Animation.ANIMATIONTYPE_FLOAT,
            loop ? BABYLON.Animation.ANIMATIONLOOPMODE_CYCLE : BABYLON.Animation.ANIMATIONLOOPMODE_CONSTANT
        );
        animation.setKeys([
            {frame: 0, value: start},
            {frame: Math.max(1, Math.round(durationFrames / 2)), value: end},
            {frame: durationFrames, value: start}
        ]);
        if (entry.animation) entry.animation.stop();
        entry.animation = scene.beginDirectAnimation(entry.root, [animation], 0, durationFrames, loop);
        setStatus(`${entry.name}: ${action} animation started.`);
    }

    function applyRigAction(entry, action) {
        if (!entry.rig || (!entry.rig.arm1 && !entry.rig["arm-1"])) {
            if (action === "attack" || action === "jump" || action === "rotate" || action === "float") {
                animateEntry(entry, action);
                return;
            }
            throw new Error("Select a procedural character to use rigged reactions.");
        }
        if (action === "wave" || action === "react") {
            const arm = entry.rig.arm1;
            const animation = new BABYLON.Animation(`studio-wave-${entry.id}`, "rotation.z", 30, BABYLON.Animation.ANIMATIONTYPE_FLOAT, BABYLON.Animation.ANIMATIONLOOPMODE_CYCLE);
            animation.setKeys([{frame: 0, value: 0}, {frame: 15, value: -1.15}, {frame: 30, value: 0}]);
            scene.beginDirectAnimation(arm, [animation], 0, 30, true);
        } else if (action === "attack") {
            animateEntry(entry, "attack", 800, false);
        } else if (action === "walk") {
            const leg = entry.rig.leg1;
            const animation = new BABYLON.Animation(`studio-walk-${entry.id}`, "rotation.x", 30, BABYLON.Animation.ANIMATIONTYPE_FLOAT, BABYLON.Animation.ANIMATIONLOOPMODE_CYCLE);
            animation.setKeys([{frame: 0, value: -0.45}, {frame: 15, value: 0.45}, {frame: 30, value: -0.45}]);
            scene.beginDirectAnimation(leg, [animation], 0, 30, true);
        } else {
            animateEntry(entry, action, 1200, true);
        }
        if (rigStatus) rigStatus.textContent = `${entry.name} · ${action}`;
    }

    function applyAction(action) {
        if (!action || typeof action !== "object" || typeof action.type !== "string") {
            throw new Error("AETHRA returned an invalid scene action.");
        }
        if (action.type === "create") {
            const kind = String(action.kind || "").toLowerCase();
            if (!allowedKinds.has(kind)) throw new Error(`Unsupported scene object: ${kind || "unknown"}.`);
            addSceneObject(kind, action.name || kind, validColor(action.color), vectorFrom(action.position, {x: 0, y: 0, z: 0}));
            return;
        }
        if (action.type === "environment") {
            applyEnvironment(action);
            return;
        }
        const entry = findObject(action.target);
        if (!entry) throw new Error(`Could not find scene object "${String(action.target || "")}".`);
        if (action.type === "remove") {
            entry.root.dispose(false, true);
            objects.delete(entry.id);
            selectObject(null);
            if (emptyState) emptyState.hidden = objects.size > 0;
            return;
        }
        if (action.type === "transform") {
            const position = vectorFrom(action.position, entry.root.position);
            const rotation = vectorFrom(action.rotation, entry.root.rotation);
            const scale = vectorFrom(action.scale, entry.root.scaling);
            entry.root.position.set(position.x, position.y, position.z);
            entry.root.rotation.set(rotation.x, rotation.y, rotation.z);
            entry.root.scaling.set(scale.x, scale.y, scale.z);
            selectObject(entry.id);
            return;
        }
        if (action.type === "animate") {
            const animation = String(action.action || "rotate").toLowerCase();
            if (!["rotate", "float", "jump", "attack", "wave", "react", "walk"].includes(animation)) {
                throw new Error(`Unsupported animation: ${animation}.`);
            }
            applyRigAction(entry, animation);
            return;
        }
        throw new Error(`Unsupported scene action: ${action.type}.`);
    }

    function parsePlan(text) {
        const start = text.indexOf("{");
        const end = text.lastIndexOf("}");
        if (start < 0 || end <= start) throw new Error("AETHRA did not return a valid scene plan.");
        const plan = JSON.parse(text.slice(start, end + 1));
        if (!plan || typeof plan !== "object" || Array.isArray(plan)) {
            throw new Error("AETHRA scene plan must be a JSON object.");
        }
        return plan;
    }

    async function sendMessage() {
        if (requestInProgress || !canUseCurrentStudio()) return;
        const message = chatInput.value.trim();
        if (!message) return;
        appendMessage(chatLog, "user", message);
        const history = studioHistories[currentMode];
        history.push({role: "user", content: message});
        chatInput.value = "";
        chatInput.disabled = true;
        chatSend.disabled = true;
        requestInProgress = true;
        setStatus("AETHRA is preparing a scene response…");
        try {
            const geminiMode = /^\/gemini(?:\s|$)/i.test(message);
            const chatgptMode = /^\/chatgpt(?:\s|$)/i.test(message);
            const requestText = message.replace(/^\/(?:gemini|chatgpt)\s*/i, "").trim();
            const sceneInventory = [...objects.values()].map((entry) => ({
                name: entry.name,
                kind: entry.kind,
                position: {
                    x: Number(entry.root.position.x.toFixed(2)),
                    y: Number(entry.root.position.y.toFixed(2)),
                    z: Number(entry.root.position.z.toFixed(2))
                }
            }));
            const data = await askAethra({
                message: `${currentMode === "Anime Studio" ? "You are AETHRA, a positive and supportive anime film-making coach. For story and film questions, first identify something specific that is working, then give clear, small, actionable ways to improve it. Explain how each change can help the audience. Preserve the creator's idea and voice. Never shame or dismiss their work; be honest and kind about limitations. If they ask for a scene edit, give encouragement and the requested scene actions. Avoid generic praise." : "Be a helpful, constructive game-making assistant."}\n\n${requestText}\n\nCurrent scene objects: ${JSON.stringify(sceneInventory)}\nCurrent mode: ${currentMode}\nCurrent environment: ${JSON.stringify(currentEnvironment)}`,
                command: "/studio",
                provider: geminiMode ? "gemini" : chatgptMode ? "openai" : null,
                history: history.slice(-8),
                files: []
            });
            const answer = typeof data?.result?.text === "string"
                ? data.result.text
                : typeof data?.result === "string"
                    ? data.result
                    : typeof data?.answer === "string"
                        ? data.answer
                        : "AETHRA returned an unsupported response.";
            history.push({role: "assistant", content: answer});
            if (history.length > 12) history.splice(0, history.length - 12);
            try {
                const plan = parsePlan(answer);
                const messageText = typeof plan.message === "string" ? plan.message : "AETHRA prepared a scene update.";
                appendMessage(chatLog, "assistant", messageText);
                if (typeof plan.code === "string" && codeOutput) {
                    codeOutput.textContent = plan.code.slice(0, 12000);
                    if (copyCodeButton) copyCodeButton.disabled = !codeOutput.textContent;
                }
                const actions = Array.isArray(plan.actions) ? plan.actions.slice(0, MAX_STUDIO_ACTIONS) : [];
                const failures = [];
                actions.forEach((action, index) => {
                    try {
                        applyAction(action);
                    } catch (error) {
                        failures.push(`Action ${index + 1}: ${error instanceof Error ? error.message : "could not be applied"}`);
                    }
                });
                if (failures.length) setStatus(`Applied ${actions.length - failures.length} scene action(s). ${failures.join(" ")}`);
                else setStatus(actions.length ? `Applied ${actions.length} scene action(s).` : "AETHRA replied without changing the scene.");
            } catch (error) {
                appendMessage(chatLog, "assistant", answer);
                setStatus(`${error instanceof Error ? error.message : "Invalid scene plan"} No scene changes were applied.`);
            }
        } catch (error) {
            const text = error instanceof Error ? error.message : "AETHRA is unavailable.";
            appendMessage(chatLog, "assistant", `I couldn't help with that scene: ${text}`);
            setStatus(`AETHRA request failed: ${text}`);
        } finally {
            requestInProgress = false;
            chatInput.disabled = false;
            chatSend.disabled = false;
            chatInput.focus();
        }
    }

    function recordScene() {
        if (!canvas.captureStream || typeof MediaRecorder === "undefined") {
            recordingStatus.textContent = "This browser does not support canvas recording.";
            return;
        }
        if (recording && recording.state !== "inactive") {
            recording.stop();
            return;
        }
        const stream = canvas.captureStream(30);
        const selectedVoice = document.getElementById("aethraStudioVoiceTrack")?.files?.[0];
        if (selectedVoice) {
            const audio = voiceTrackUrl ? new Audio(voiceTrackUrl) : null;
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!audio || !AudioContextClass) {
                recordingStatus.textContent = "This browser cannot mix the selected voice track.";
                stream.getTracks().forEach((track) => track.stop());
                return;
            }
            try {
                recordingAudioContext = new AudioContextClass();
                const source = recordingAudioContext.createMediaElementSource(audio);
                recordingAnalyser = recordingAudioContext.createAnalyser();
                recordingAnalyser.fftSize = 256;
                const destination = recordingAudioContext.createMediaStreamDestination();
                source.connect(recordingAnalyser);
                recordingAnalyser.connect(destination);
                recordingAnalyser.connect(recordingAudioContext.destination);
                destination.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
                recordingAudio = audio;
                audio.currentTime = 0;
            } catch (error) {
                stream.getTracks().forEach((track) => track.stop());
                recordingAudioContext?.close();
                recordingAudioContext = null;
                recordingStatus.textContent = `Voice track could not be prepared: ${error instanceof Error ? error.message : "unsupported audio"}.`;
                return;
            }
        }
        const mimeType = ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
            .find((type) => MediaRecorder.isTypeSupported(type));
        try {
            recording = new MediaRecorder(stream, mimeType ? {mimeType} : undefined);
        } catch (error) {
            stream.getTracks().forEach((track) => track.stop());
            recordingStatus.textContent = `Recording could not start: ${error instanceof Error ? error.message : "Unsupported format."}`;
            return;
        }
        recordingChunks = [];
        recording.ondataavailable = (event) => {
            if (event.data.size) recordingChunks.push(event.data);
        };
        recording.onstop = () => {
            stream.getTracks().forEach((track) => track.stop());
            if (recordingAudio) recordingAudio.pause();
            recordingAnalyser = null;
            recordingAudio = null;
            for (const entry of objects.values()) if (entry.rig?.mouth) entry.rig.mouth.scaling.y = 1;
            recordingAudioContext?.close();
            recordingAudioContext = null;
            if (recordingChunks.length) {
                const type = recording.mimeType || "video/webm";
                const extension = type.includes("mp4") ? "mp4" : "webm";
                downloadBlob(new Blob(recordingChunks, {type}), `aethra-scene-recording.${extension}`);
            }
            recordingChunks = [];
            recordButton.textContent = "● Record Scene";
            recordingStatus.textContent = "Scene recording saved.";
        };
        recording.start(500);
        if (recordingAudioContext && recordingAudio) {
            recordingAudioContext.resume().then(() => recordingAudio?.play()).catch(() => {
                recordingStatus.textContent = "Audio playback was blocked. Play the voice preview and try recording again.";
            });
        }
        recordButton.textContent = "■ Stop Recording";
        recordingStatus.textContent = selectedVoice ? "Recording the viewport with your voice track and basic audio-driven mouth movement." : "Recording the 3D viewport without a voice track.";
    }

    function updateVoiceLipSync() {
        if (!recordingAnalyser) return;
        const levels = new Uint8Array(recordingAnalyser.frequencyBinCount);
        recordingAnalyser.getByteFrequencyData(levels);
        const average = levels.reduce((sum, value) => sum + value, 0) / Math.max(1, levels.length);
        const openness = 1 + Math.min(2.2, average / 26);
        for (const entry of objects.values()) {
            if (entry.rig?.mouth) entry.rig.mouth.scaling.y = openness;
        }
    }

    function saveProject() {
        exportScene("aethra-studio-project");
    }

    function exportScene(filename = "aethra-scene") {
        if (!BABYLON.GLTF2Export?.GLBAsync) {
            setStatus("Babylon.js GLB export is unavailable. Reload the page and try again.");
            return;
        }
        BABYLON.GLTF2Export.GLBAsync(scene, filename)
            .then((result) => {
                result.downloadFiles();
                setStatus(`${filename}.glb saved. Reopen the GLB with Import model to continue editing.`);
            })
            .catch((error) => {
                setStatus(`Scene export failed: ${error instanceof Error ? error.message : "GLB export is unavailable."}`);
            });
    }

    function createSimpleRig() {
        const entry = selectedId ? objects.get(selectedId) : null;
        if (!entry || !["character", "beast"].includes(entry.kind)) {
            setStatus("Select a procedural character or beast to create a simple hierarchy rig.");
            return;
        }
        entry.rigReady = true;
        if (rigStatus) rigStatus.textContent = `${entry.name} hierarchy ready`;
        setStatus(`${entry.name} is ready for basic reactions and animation. Imported GLB skeleton weights are preserved, not re-authored.`);
    }

    function downloadRigDescription() {
        const entry = selectedId ? objects.get(selectedId) : null;
        if (!entry?.rigReady || !entry.rig) {
            setStatus("Prepare a procedural character first, then download its rig project.");
            return;
        }
        const vector = (value) => value ? {x: value.x, y: value.y, z: value.z} : null;
        const data = {
            format: "aethra-rig-project",
            version: 1,
            note: "Procedural pivot rig project. This file is not a skinned FBX or GLB character.",
            character: {name: entry.name, kind: entry.kind},
            pivots: Object.entries(entry.rig).map(([name, node]) => ({name, position: vector(node.position), rotation: vector(node.rotation)})),
            actions: ["wave", "walk", "attack"]
        };
        downloadBlob(new Blob([JSON.stringify(data, null, 2)], {type: "application/json"}), `${entry.name.replace(/[^a-z0-9_-]+/gi, "-").toLowerCase() || "character"}.rig.json`);
        setStatus("Rig project downloaded as JSON. It contains the editable pivot rig setup, not a skinned 3D model.");
    }

    function importModel(file) {
        const extension = file?.name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
        if (!file || !["glb", "gltf", "obj", "stl", "babylon"].includes(extension)) {
            setStatus("Supported model files here are GLB, GLTF, OBJ, STL, and Babylon JSON.");
            return;
        }
        if (objects.size >= 200) {
            setStatus("This scene reached its 200-object limit.");
            return;
        }
        const fileUrl = URL.createObjectURL(file);
        BABYLON.SceneLoader.ImportMeshAsync("", "", fileUrl, scene, undefined, `.${extension}`)
            .then((result) => {
                const root = new BABYLON.TransformNode(`studio-import-${nextObjectId++}`, scene);
                result.meshes.filter((mesh) => !mesh.parent).forEach((mesh) => { mesh.parent = root; });
                const id = root.name;
                root.metadata = {studioObjectId: id};
                root.getChildMeshes().forEach((mesh) => {
                    mesh.metadata = {...mesh.metadata, studioObjectId: id};
                    mesh.isPickable = true;
                });
                const entry = {id, name: file.name.replace(/\.[^.]+$/, ""), kind: "imported", mode: currentMode, color: "#b1a1d1", root, rig: null, animation: null, animationGroups: result.animationGroups || []};
                objects.set(id, entry);
                selectObject(id);
                if (emptyState) emptyState.hidden = true;
                showModelInfo(entry);
                setWorkspace("Viewer");
                setStatus(`Imported ${file.name}. ${result.skeletons?.length || 0} skeleton(s), ${result.animationGroups?.length || 0} animation clip(s) detected.`);
            })
            .catch((error) => {
                setStatus(`Could not import that model: ${error instanceof Error ? error.message : "Unsupported model."}`);
            })
            .finally(() => URL.revokeObjectURL(fileUrl));
    }

    document.getElementById("aethraStudioCreateButton")?.addEventListener("click", () => {
        const kind = document.getElementById("aethraStudioCreateKind")?.value || "box";
        try {
            addSceneObject(kind, kind);
            setStatus(`${kind} added. Use the viewport gizmo to move, rotate, or scale it.`);
        } catch (error) {
            setStatus(error instanceof Error ? error.message : "Could not create that object.");
        }
    });
    document.querySelectorAll("[data-studio-create]").forEach((button) => {
        button.addEventListener("click", () => {
            try {
                const kind = button.dataset.studioCreate || "box";
                addSceneObject(kind, kind);
                setStatus(`${kind} added to your scene.`);
            } catch (error) {
                setStatus(error instanceof Error ? error.message : "Could not create that object.");
            }
        });
    });
    document.querySelectorAll("[data-studio-transform]").forEach((button) => {
        button.addEventListener("click", () => setTransformMode(button.dataset.studioTransform || "position"));
    });
    document.querySelectorAll("[data-studio-tool]").forEach((button) => button.addEventListener("click", () => setWorkspace(button.dataset.studioTool || "Scene")));
    document.getElementById("aethraStudioRailToggle")?.addEventListener("click", (event) => {
        const collapsed = document.querySelector(".aethra-studio-screen")?.classList.toggle("is-rail-collapsed");
        event.currentTarget.textContent = "☰";
        event.currentTarget.setAttribute("aria-label", collapsed ? "Open tools menu" : "Close tools menu");
        event.currentTarget.title = collapsed ? "Open tools menu" : "Close tools menu";
        requestAnimationFrame(() => engine?.resize());
    });
    document.querySelectorAll("[data-studio-view]").forEach((button) => button.addEventListener("click", () => {
        if (!camera) return;
        const views = {front: [-Math.PI / 2, Math.PI / 2], side: [0, Math.PI / 2], back: [Math.PI / 2, Math.PI / 2], top: [-Math.PI / 2, 0.05], perspective: [-Math.PI / 2, Math.PI / 3]};
        [camera.alpha, camera.beta] = views[button.dataset.studioView] || views.perspective;
    }));
    document.getElementById("aethraStudioDisplayMode")?.addEventListener("change", (event) => {
        for (const entry of objects.values()) entry.root.getChildMeshes().forEach((mesh) => {
            const mode = event.target.value;
            if (!mesh.material) return;
            mesh.material.wireframe = mode === "wireframe";
            if (mode === "solid-wire") {
                mesh.enableEdgesRendering();
                mesh.edgesWidth = 1.25;
                mesh.edgesColor = new BABYLON.Color4(0.65, 0.48, 1, 0.9);
            } else if (mesh.edgesRenderer) mesh.disableEdgesRendering();
        });
        setStatus(`Viewport display: ${event.target.options[event.target.selectedIndex].text}.`);
    });
    document.querySelectorAll("[data-studio-mode]").forEach((button) => {
        button.addEventListener("click", () => setMode(button.dataset.studioMode));
    });
    function bindVectorInputs(inputs, key, factor = 1) {
        inputs.forEach((input, index) => input?.addEventListener("change", () => {
            const entry = selectedId ? objects.get(selectedId) : null;
            if (!entry) return;
            const value = boundedNumber(input.value, key === "scaling" ? 1 : 0, key === "scaling" ? 0.01 : -10000, key === "scaling" ? 100 : 10000) * factor;
            const vector = entry.root[key];
            const next = vector.asArray();
            next[index] = value;
            vector.set(next[0], next[1], next[2]);
            selectObject(entry.id);
        }));
    }
    bindVectorInputs(positionInputs, "position");
    bindVectorInputs(rotationInputs, "rotation", Math.PI / 180);
    bindVectorInputs(scaleInputs, "scaling");
    colorInput?.addEventListener("input", () => {
        const entry = selectedId ? objects.get(selectedId) : null;
        if (!entry) return;
        entry.color = validColor(colorInput.value);
        entry.root.getChildMeshes().forEach((mesh) => {
            if (mesh.material?.diffuseColor) mesh.material.diffuseColor = BABYLON.Color3.FromHexString(entry.color);
        });
    });
    duplicateButton?.addEventListener("click", () => {
        const source = selectedId ? objects.get(selectedId) : null;
        if (!source || !allowedKinds.has(source.kind)) {
            setStatus("This imported model cannot be duplicated by the primitive tools.");
            return;
        }
        const copy = addSceneObject(source.kind, `${source.name} copy`, source.color);
        copy.root.position.copyFrom(source.root.position);
        copy.root.position.x += 1.5;
        copy.root.rotation.copyFrom(source.root.rotation);
        copy.root.scaling.copyFrom(source.root.scaling);
        selectObject(copy.id);
    });
    deleteButton?.addEventListener("click", () => {
        const entry = selectedId ? objects.get(selectedId) : null;
        if (!entry) return;
        entry.root.dispose(false, true);
        objects.delete(entry.id);
        selectObject(null);
        if (emptyState) emptyState.hidden = objects.size > 0;
        setStatus(`${entry.name} removed.`);
    });
    document.getElementById("aethraStudioImport")?.addEventListener("click", () => document.getElementById("aethraStudioModelInput")?.click());
    document.getElementById("aethraStudioModelInput")?.addEventListener("change", (event) => importModel(event.target.files?.[0]));
    document.getElementById("aethraStudioViewerInput")?.addEventListener("change", (event) => importModel(event.target.files?.[0]));
    document.getElementById("aethraStudioModelInfo")?.addEventListener("click", () => { if (selectedId) showModelInfo(objects.get(selectedId)); setWorkspace("Viewer"); });
    document.getElementById("aethraStudioViewerExport")?.addEventListener("click", exportScene);
    document.getElementById("aethraStudioExportCopy")?.addEventListener("click", exportScene);
    document.getElementById("aethraStudioSaveCopy")?.addEventListener("click", saveProject);
    document.getElementById("aethraStudioAddWire")?.addEventListener("click", () => setSelectedWireDisplay(true));
    document.getElementById("aethraStudioRemoveWire")?.addEventListener("click", () => setSelectedWireDisplay(false));
    document.getElementById("aethraStudioBuildOutline")?.addEventListener("click", addOutlineMesh);
    document.getElementById("aethraStudioRigDetailButton")?.addEventListener("click", createSimpleRig);
    document.getElementById("aethraStudioRigDownload")?.addEventListener("click", downloadRigDescription);
    document.getElementById("aethraStudioQuickRig")?.addEventListener("click", () => {
        const nameInput = document.getElementById("aethraStudioQuickRigName");
        const name = nameInput?.value.trim() || "My Character";
        try {
            addSceneObject("character", name);
            createSimpleRig();
            setWorkspace("Rigging");
        } catch (error) {
            setStatus(error instanceof Error ? error.message : "Could not prepare that character.");
        }
    });
    document.getElementById("aethraStudioClipPlay")?.addEventListener("click", () => {
        const entry = selectedId ? objects.get(selectedId) : null;
        if (!entry?.animationGroups?.length) { setStatus("The selected model has no imported animation clips."); return; }
        entry.animationGroups.forEach((group) => group.start(true));
        setStatus(`Playing ${entry.animationGroups.length} imported clip(s).`);
    });
    document.getElementById("aethraStudioAssetSearch")?.addEventListener("input", refreshAssets);
    document.querySelectorAll("[data-studio-asset-filter]").forEach((button) => button.addEventListener("click", () => {
        assetFilter = button.dataset.studioAssetFilter || "all";
        document.querySelectorAll("[data-studio-asset-filter]").forEach((filterButton) => filterButton.classList.toggle("is-active", filterButton === button));
        refreshAssets();
    }));
    document.getElementById("aethraStudioQuality")?.addEventListener("change", (event) => {
        viewportQuality = ["low", "medium", "high"].includes(event.target.value) ? event.target.value : "medium";
        if (engine) engine.setHardwareScalingLevel({low: 2, medium: 1.4, high: 1}[viewportQuality]);
        document.getElementById("aethraStudioFps").textContent = `${viewportQuality[0].toUpperCase()}${viewportQuality.slice(1)} quality`;
        engine?.resize();
    });
    document.getElementById("aethraStudioChatClear")?.addEventListener("click", () => {
        studioHistories[currentMode] = [];
        renderStudioHistory();
    });
    document.getElementById("aethraProductionExample")?.addEventListener("click", () => {
        const prompt = document.getElementById("aethraProductionPrompt");
        const examples = EXAMPLE_PROMPTS_BY_MODE[currentMode] || EXAMPLE_PROMPTS_BY_MODE["Game Studio"];
        if (prompt) prompt.value = examples[Math.floor(Math.random() * examples.length)];
    });
    document.getElementById("aethraStudioLoadExample")?.addEventListener("click", () => {
        const workspace = document.getElementById("aethraStudioExampleSelect")?.value || "Scene";
        const example = WORKSPACE_EXAMPLES.find((item) => item.workspace === workspace);
        if (!example) return;
        setWorkspace("Conversation");
        chatInput.value = example.prompt;
        chatInput.focus();
        setStatus(`${example.title} example loaded. Review it, then press Send to ask the configured provider.`);
    });
    document.getElementById("aethraProductionGenerate")?.addEventListener("click", generateProductionPlan);
    document.getElementById("aethraProductionSave")?.addEventListener("click", downloadProductionFiles);
    document.getElementById("aethraProductionPreviewFirst")?.addEventListener("click", buildFirstScenePreview);
    document.getElementById("aethraProductionAethra")?.addEventListener("click", () => { void askDirectorNotes(); });
    seasonSelect?.addEventListener("change", () => applyEnvironment({season: seasonSelect.value}));
    weatherSelect?.addEventListener("change", () => applyEnvironment({weather: weatherSelect.value}));
    timeSelect?.addEventListener("change", () => applyEnvironment({time: timeSelect.value}));
    document.querySelectorAll("[data-studio-rig-action]").forEach((button) => {
        button.addEventListener("click", () => {
            const entry = selectedId ? objects.get(selectedId) : null;
            if (!entry) {
                setStatus("Select a character or beast before applying a reaction.");
                return;
            }
            try {
                applyRigAction(entry, button.dataset.studioRigAction || "wave");
            } catch (error) {
                setStatus(error instanceof Error ? error.message : "Could not apply that reaction.");
            }
        });
    });
    document.getElementById("aethraStudioRig")?.addEventListener("click", createSimpleRig);
    document.getElementById("aethraStudioPlay")?.addEventListener("click", () => {
        const entry = selectedId ? objects.get(selectedId) : null;
        if (entry?.animation) entry.animation.restart();
        else setStatus("Select an object and ask AETHRA for an animation or reaction.");
    });
    document.getElementById("aethraStudioStop")?.addEventListener("click", () => {
        scene?.stopAllAnimations();
        if (selectedId) selectObject(selectedId);
        setStatus("Scene animations stopped.");
    });
    recordButton?.addEventListener("click", recordScene);
    document.getElementById("aethraStudioVoiceTrack")?.addEventListener("change", (event) => {
        const file = event.target.files?.[0];
        const preview = document.getElementById("aethraStudioVoicePreview");
        if (!preview) return;
        if (!file) { preview.pause(); preview.removeAttribute("src"); preview.hidden = true; return; }
        if (!file.type.startsWith("audio/") || file.size > 100 * 1024 * 1024) {
            event.target.value = "";
            recordingStatus.textContent = "Choose an audio file under 100 MB.";
            return;
        }
        if (voiceTrackUrl) URL.revokeObjectURL(voiceTrackUrl);
        voiceTrackUrl = URL.createObjectURL(file);
        preview.src = voiceTrackUrl;
        preview.hidden = false;
        recordingStatus.textContent = `Voice track ready: ${file.name}`;
    });
    document.getElementById("aethraStudioExport")?.addEventListener("click", exportScene);
    document.getElementById("aethraStudioSave")?.addEventListener("click", saveProject);
    copyCodeButton?.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(codeOutput.textContent);
            setStatus("Code guidance copied.");
        } catch (error) {
            setStatus(`Could not copy code: ${error instanceof Error ? error.message : "Clipboard permission was denied."}`);
        }
    });
    chatSend.addEventListener("click", () => { void sendMessage(); });
    chatInput.addEventListener("keydown", (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            void sendMessage();
        }
    });

    return {
        setMode,
        getMode() { return currentMode; },
        open() {
            if (!canUseCurrentStudio()) {
                setStatus("Sign in to open AETHRA Anime Studio.");
                return;
            }
            if (!engine && !createScene()) return;
            isOpen = true;
            setWorkspace("Scene");
            if (engine && renderScene) engine.runRenderLoop(renderScene);
            requestAnimationFrame(() => engine?.resize());
        },
        close() {
            if (!engine || !isOpen) return;
            isOpen = false;
            engine.stopRenderLoop(renderScene);
        }
    };
}
