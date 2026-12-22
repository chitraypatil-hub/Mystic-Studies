const MINUTES = [5, 15, 30, 60, 90, 120];
const ANIME_SCENE_PHASES = [
    "Opening image", "Establish the setting", "Introduce the lead", "Show the character's goal",
    "Disrupting event", "First important choice", "Journey begins", "Meet an ally",
    "Early obstacle", "Rival pressure", "Midpoint discovery", "Stakes rise",
    "Relationship strain", "A hidden clue", "Major setback", "A revised plan",
    "Final preparation", "Climax begins", "Consequence and choice", "Resolution"
];

function cleanPrompt(value) {
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, 12000);
}

function titleFromBeat(beat, index) {
    const words = beat.replace(/[^\p{L}\p{N}\s'-]/gu, " ").trim().split(/\s+/).filter(Boolean).slice(0, 7);
    return words.length ? words.map((word) => word[0].toUpperCase() + word.slice(1)).join(" ") : `Sequence ${index + 1}`;
}

function climateFor(text, previous) {
    const value = text.toLowerCase();
    if (/thunder|storm/.test(value)) return "storm";
    if (/rain|rains|rainy/.test(value)) return "rain";
    if (/snow|winter|frost/.test(value)) return "snow";
    if (/fog|mist/.test(value)) return "fog";
    if (/wind|breeze/.test(value)) return "wind";
    if (/sunset|dusk/.test(value)) return "sunset";
    if (/night|moon/.test(value)) return "night";
    if (/sunrise|morning|sunny/.test(value)) return "sunny";
    return previous;
}

export function planProduction({mode = "Anime Studio", prompt, durationMinutes = 60, target = "both"} = {}) {
    const story = cleanPrompt(prompt);
    if (story.length < 24) throw new Error("Add a story or game description with at least 24 characters.");
    const selectedMode = mode === "Game Studio" ? "Game Studio" : "Anime Studio";
    const runtime = MINUTES.includes(Number(durationMinutes)) ? Number(durationMinutes) : 60;
    const beats = story.split(/(?<=[.!?])\s+|\s*\n+|\s*;\s*/).map((part) => part.trim()).filter(Boolean);
    const sceneCount = selectedMode === "Anime Studio"
        ? Math.min(40, Math.max(4, Math.ceil(runtime / 3)))
        : Math.min(8, Math.max(3, beats.length));
    const scenes = [];
    let climate = "sunny";
    let timeOfDay = "day";
    for (let index = 0; index < sceneCount; index += 1) {
        const beatIndex = Math.min(beats.length - 1, Math.floor(index * beats.length / sceneCount));
        const sourceBeat = beats[beatIndex] || story;
        const phase = selectedMode === "Anime Studio" ? ANIME_SCENE_PHASES[index % ANIME_SCENE_PHASES.length] : `Level ${index + 1} · ${titleFromBeat(sourceBeat, index)}`;
        const phasePart = selectedMode === "Anime Studio" && index >= ANIME_SCENE_PHASES.length ? ` ${Math.floor(index / ANIME_SCENE_PHASES.length) + 1}` : "";
        const summary = selectedMode === "Anime Studio" ? `${phase}${phasePart}. Story direction: ${sourceBeat}` : sourceBeat;
        climate = climateFor(sourceBeat, climate);
        if (/night|moon/i.test(sourceBeat)) timeOfDay = "night";
        else if (/sunset|dusk/i.test(sourceBeat)) timeOfDay = "sunset";
        else if (/morning|sunrise/i.test(sourceBeat)) timeOfDay = "morning";
        const durationSeconds = Math.floor(runtime * 60 / sceneCount) + (index < (runtime * 60) % sceneCount ? 1 : 0);
        scenes.push({
            id: `scene-${String(index + 1).padStart(3, "0")}`,
            title: selectedMode === "Anime Studio" ? `${phase}${phasePart}` : titleFromBeat(sourceBeat, index),
            act: Math.min(3, Math.floor(index * 3 / sceneCount) + 1),
            durationSeconds,
            summary,
            shot: ["establishing wide", "character two-shot", "close-up", "tracking movement"][index % 4],
            climate,
            timeOfDay,
            continuity: `Carry forward the established cast, location state, props, ${climate} climate, and ${timeOfDay} lighting.`
        });
    }
    const gameTargets = target === "mobile" || target === "laptop" ? [target] : ["mobile", "laptop"];
    return {
        version: 1,
        mode: selectedMode,
        title: titleFromBeat(beats[0] || story, 0),
        sourcePrompt: story,
        runtimeMinutes: selectedMode === "Anime Studio" ? runtime : null,
        generatedAt: new Date().toISOString(),
        scenes,
        continuity: {
            castAndAppearance: "Keep character identity, clothing, equipment, and approved voice profile consistent.",
            locationsAndProps: "Carry location layout and object state forward between scenes.",
            climateAndTime: "Track climate and time of day from scene to scene.",
            lastScene: scenes.at(-1)?.id || null
        },
        game: selectedMode === "Game Studio" ? {
            targets: gameTargets,
            graphicsPreset: "auto",
            skillPhases: ["prepare", "movement", "effect and sound cue", "recovery", "idle"],
            soundCues: ["ambience", "footsteps", "skill impact", "quiet music bed"],
            buildStatus: "Project specification only. Android APK and desktop builds require native packaging tools."
        } : null,
        capabilities: {
            generatedBy: "local production planner",
            mediaGeneration: false,
            renderedMovie: false,
            note: "This plan is editable production data. It does not generate character models, voices, or a finished video."
        }
    };
}

export function makeProjectFiles(plan) {
    if (!plan || !Array.isArray(plan.scenes)) throw new Error("A valid production plan is required.");
    if (plan.mode === "Game Studio") return [
        {name: "game-project-manifest.json", data: {title: plan.title, targets: plan.game.targets, graphicsPreset: plan.game.graphicsPreset, levelCount: plan.scenes.length, status: plan.game.buildStatus}},
        {name: "game-levels.json", data: plan.scenes},
        {name: "game-skills-audio.json", data: {skillPhases: plan.game.skillPhases, soundCues: plan.game.soundCues}}
    ];
    return [
        {name: "anime-production.json", data: {title: plan.title, runtimeMinutes: plan.runtimeMinutes, sourcePrompt: plan.sourcePrompt}},
        {name: "anime-scenes.json", data: plan.scenes},
        {name: "anime-continuity.json", data: plan.continuity}
    ];
}

export const EXAMPLE_PROMPTS_BY_MODE = {
    "Game Studio": [
        "Build a cozy exploration game where a young mapmaker follows a moving constellation through a foggy valley, meets a helpful village guide, and discovers a safe route before the storm arrives.",
        "Create a small skyship adventure level where the crew delivers medicine across a frozen sea, explores a lighthouse at night, and brings its lost keeper home."
    ],
    "Anime Studio": [
        "A young mapmaker finds a buried observatory, follows a moving constellation across the valley, and must choose whether to guide her village through a storm or protect the secret alone.",
        "A quiet mechanic enters a citywide robotics contest, befriends a rival team, and uncovers why the old train station has started sending messages from the future."
    ]
};

export const EXAMPLE_PROMPTS = Object.values(EXAMPLE_PROMPTS_BY_MODE).flat();

export const WORKSPACE_EXAMPLES = [
    {workspace: "Scene", title: "Build a scene", prompt: "Create a floating island, two trees, and a character named Mira. Set the weather to fog and the time to night."},
    {workspace: "Mesh Creator", title: "Create and position a mesh", prompt: "Create a blue sphere named Crystal Core, scale it up, and place it at x 1, y 1, z 0."},
    {workspace: "Rigging", title: "Prepare a character", prompt: "Create a character named Tavi and prepare it for a simple wave reaction."},
    {workspace: "Animation", title: "Animate a character", prompt: "Create a character named Kira and make the character wave, then walk."},
    {workspace: "Assets", title: "Fill the asset library", prompt: "Create a tree named Cedar and a sword named Dawn Blade so I can find them in the asset library."},
    {workspace: "Viewer", title: "Inspect a model", prompt: "I am importing a character model. Explain which mesh, vertex, material, skeleton, animation clip, and dimension details I should inspect before exporting it."},
    {workspace: "Conversation", title: "Ask for a safe scene update", prompt: "Create one small stone house beside a tree. Keep the scene readable and tell me which objects you added."}
];
