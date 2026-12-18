// A terminal stand-in for the Approve and Deny keys, for checking the
// PermissionRequest hook by hand without Stream Deck. Run it with
// `node scripts/approval-harness.js` (Stream Deck's Approve key must be off the
// deck, or the port is taken), install the hook from the Approve key's
// settings, then work in a session in Ask mode.
//   a + Enter  approves the oldest held permission prompt
//   d + Enter  denies it
//   Enter      lists what's held
// It reads `claude agents --json` every 2 seconds, like the plugin, so a prompt
// you answer in the app leaves the list.
import { createInterface } from "node:readline";
import { ApprovalQueue } from "../src/approval-queue.js";
import { ApprovalListener } from "../src/approval-listener.js";
import { HOOK_URL } from "../src/hook-settings.js";
import { listAgents } from "../src/claude.js";
import { parseAgents } from "../src/agents.js";

/** How often the live sessions are read: as often as the plugin reads them. */
const AGENTS_POLL_MS = 2_000;

const time = (ms) => new Date(ms).toLocaleTimeString();
const show = () => {
	const held = queue.held();
	if (held.length === 0) return console.log("  (nothing held)");
	for (const p of held) console.log(`  #${p.id} ${time(p.arrivedAt)} ${p.sessionId.slice(0, 8)} ${p.tool}: ${p.preview}`);
};

let count = 0;
const queue = new ApprovalQueue({
	onChange: () => {
		const now = queue.held().length;
		if (now !== count) console.log(`held: ${now}`);
		count = now;
	},
});
const listener = new ApprovalListener({ queue });
const started = await listener.start();
if (!started.listening) {
	console.error(`couldn't listen on ${HOOK_URL}: ${started.failure}`);
	process.exit(1);
}
console.log(`listening on ${HOOK_URL}. a = approve oldest, d = deny oldest, Enter = list, Ctrl+C = quit`);

let polling = true;
(async function poll() {
	while (polling) {
		try {
			const readAt = Date.now();
			queue.track(parseAgents(await listAgents()), readAt);
		} catch (err) {
			console.error(`listing sessions failed: ${err?.code ?? err?.message}`);
		}
		await new Promise((r) => setTimeout(r, AGENTS_POLL_MS));
	}
})();

const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => {
	const oldest = queue.held()[0];
	const key = line.trim().toLowerCase();
	if (key === "a" || key === "d") {
		if (!oldest) return console.log("  nothing to answer");
		(key === "a" ? queue.allow : queue.deny).call(queue, oldest.id);
		console.log(`  ${key === "a" ? "approved" : "denied"} #${oldest.id} ${oldest.tool}`);
	}
	show();
});
rl.on("close", async () => {
	polling = false;
	await listener.stop();
	process.exit(0);
});
process.on("SIGINT", () => rl.close());
