// Receives the PermissionRequest hook's posts on the loopback address and
// hands them to the ApprovalQueue, which decides each reply (ADR 0007). It
// never sends anything anywhere else.
import http from "node:http";
import { APPROVAL_PORT } from "./hook-settings.js";

/** The only address the listener binds: nothing off this machine can reach it. */
const LOOPBACK = "127.0.0.1";

/** The path the hook posts to, as written into settings.json. */
const HOOK_PATH = "/permission";

/** The largest request body read. A permission prompt is a few kilobytes; a big Write's content can be more. */
const MAX_BODY_BYTES = 4 * 1024 * 1024;

/** How often held permission prompts are checked against HOLD_MS. */
const EXPIRY_CHECK_MS = 1000;

/** No decision, for a request the queue never sees. */
const NO_DECISION = "{}";

export class ApprovalListener {
	#queue;
	#port;
	#now;
	#server = null;
	#expiry = null;

	constructor({ queue, port = APPROVAL_PORT, now = Date.now }) {
		this.#queue = queue;
		this.#port = port;
		this.#now = now;
	}

	/** The port listened on (the one asked for, or the one the OS gave for port 0). */
	get port() {
		return this.#server?.address()?.port ?? this.#port;
	}

	get address() {
		return this.#server?.address()?.address ?? null;
	}

	/**
	 * Starts listening and opens the queue. Resolves with `{ listening,
	 * failure }`: failure is the error code, such as EADDRINUSE when another
	 * program holds the port. Doesn't try another port: the hook names this one.
	 */
	async start() {
		if (this.#server) return { listening: true, failure: null };
		const server = http.createServer((req, res) => this.#handle(req, res));
		try {
			await new Promise((resolve, reject) => {
				server.once("error", reject);
				server.listen(this.#port, LOOPBACK, () => {
					server.off("error", reject);
					resolve();
				});
			});
		} catch (err) {
			return { listening: false, failure: err?.code ?? String(err) };
		}
		this.#server = server;
		this.#queue.open();
		this.#expiry = setInterval(() => this.#queue.expire(this.#now()), EXPIRY_CHECK_MS);
		this.#expiry.unref?.();
		return { listening: true, failure: null };
	}

	/** Drops every held prompt with no decision, then stops listening. */
	async stop() {
		clearInterval(this.#expiry);
		this.#expiry = null;
		this.#queue.close();
		const server = this.#server;
		this.#server = null;
		if (!server) return;
		await new Promise((resolve) => {
			server.close(() => resolve());
			server.closeAllConnections();
		});
	}

	#handle(req, res) {
		if (req.method !== "POST" || req.url?.split("?")[0] !== HOOK_PATH) {
			req.resume();
			res.writeHead(404).end();
			return;
		}
		const chunks = [];
		let size = 0;
		req.on("data", (chunk) => {
			size += chunk.length;
			if (size <= MAX_BODY_BYTES) chunks.push(chunk);
		});
		req.on("end", () => {
			let body;
			try {
				if (size > MAX_BODY_BYTES) throw new Error("too large");
				body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
			} catch {
				send(res, NO_DECISION);
				return;
			}
			const id = this.#queue.receive(body, (reply) => send(res, JSON.stringify(reply)), this.#now());
			// The hook gave up, or Claude Code went away: the prompt is no longer the deck's to answer.
			if (id !== null) res.on("close", () => this.#queue.drop(id));
		});
	}
}

function send(res, json) {
	if (res.writableEnded || res.destroyed) return;
	res.writeHead(200, { "content-type": "application/json" }).end(json);
}
