import { test } from "node:test";
import assert from "node:assert/strict";
import { sendKeysText, typingCommand } from "../src/typing.js";

test("SendKeys command characters are braced so they type as themselves", () => {
	assert.equal(sendKeysText("/mattpocock-skills:ask-matt what next?"), "/mattpocock-skills:ask-matt what next?");
	assert.equal(sendKeysText("a+b^c%d~e(f)g{h}i[j]"), "a{+}b{^}c{%}d{~}e{(}f{)}g{{}h{}}i{[}j{]}");
});

test("on Windows the text goes to SendKeys through a variable, never the command line", () => {
	const { command, args, env } = typingCommand("ask (now)", { enter: true, platform: "win32" });
	assert.equal(command, "powershell.exe");
	assert.ok(!args.join(" ").includes("ask"));
	assert.deepEqual(env, { CLAUDE_DECK_KEYS: "ask {(}now{)}{ENTER}" });
	assert.equal(typingCommand("ask", { platform: "win32" }).env.CLAUDE_DECK_KEYS, "ask");
});

test("on macOS the text is an argument to osascript, with Return only when asked", () => {
	const typed = typingCommand('say "hi"', { platform: "darwin" });
	assert.equal(typed.command, "osascript");
	assert.equal(typed.args.at(-1), 'say "hi"');
	const entered = typingCommand("hi", { enter: true, platform: "darwin" });
	assert.deepEqual(entered.args.slice(-2), ["hi", "enter"]);
});

test("other platforms can't type", () => {
	assert.throws(() => typingCommand("hi", { platform: "linux" }), /linux/);
});
