import { test } from "node:test";
import assert from "node:assert/strict";
import { askMattFace, holdTyping, tapTyping } from "../src/ask-matt-key.js";
import { read } from "./read-face.js";

test("a tap types the skill and a space, and stops for your question", () => {
	assert.deepEqual(tapTyping, { text: "/mattpocock-skills:ask-matt ", enter: false });
});

test("a long press asks what next and sends it", () => {
	assert.deepEqual(holdTyping, { text: "/mattpocock-skills:ask-matt what next?", enter: true });
});

test("the face reads like the other skill keys and says what a hold does", () => {
	const face = read(askMattFace());
	assert.deepEqual([face.title, face.headline, face.detail], ["SKILL", "ask-matt", "hold: what next?"]);
});

test("while held, the face counts down", () => {
	const face = read(askMattFace({ remaining: 640 }));
	assert.deepEqual([face.headline, face.detail], ["0.7", "keep holding"]);
});
