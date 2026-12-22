import test from "node:test";
import assert from "node:assert/strict";
import { EXAMPLE_PROMPTS, makeProjectFiles, planProduction } from "./aethra-production-planner.mjs";

test("a two-hour anime outline is continuous and runtime totals exactly two hours", () => {
    const plan = planProduction({mode: "Anime Studio", prompt: EXAMPLE_PROMPTS[0], durationMinutes: 120});
    assert.equal(plan.scenes.length, 40);
    assert.equal(plan.scenes.reduce((sum, scene) => sum + scene.durationSeconds, 0), 7200);
    assert.equal(new Set(plan.scenes.map((scene) => scene.title)).size, 40);
    assert.ok(plan.scenes.every((scene) => scene.continuity.includes(scene.climate)));
    assert.equal(plan.capabilities.renderedMovie, false);
    assert.deepEqual(makeProjectFiles(plan).map((file) => file.name), ["anime-production.json", "anime-scenes.json", "anime-continuity.json"]);
});

test("game plans include exactly the selected target and reusable skill/audio specification", () => {
    const plan = planProduction({mode: "Game Studio", prompt: EXAMPLE_PROMPTS[1], target: "mobile"});
    assert.deepEqual(plan.game.targets, ["mobile"]);
    assert.ok(plan.game.skillPhases.includes("effect and sound cue"));
    assert.equal(makeProjectFiles(plan).length, 3);
});

test("a one-sentence story still produces different anime beats instead of duplicate scenes", () => {
    const plan = planProduction({mode: "Anime Studio", prompt: EXAMPLE_PROMPTS[2], durationMinutes: 60});
    assert.equal(new Set(plan.scenes.map((scene) => scene.title)).size, 20);
    assert.match(plan.scenes[0].title, /Opening image/);
    assert.match(plan.scenes.at(-1).title, /Resolution/);
});

test("rejects empty or too-short prompts", () => {
    assert.throws(() => planProduction({prompt: "short"}), /at least 24 characters/);
});
