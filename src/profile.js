// The default profile shipped with the plugin (#27, ADR 0011): the layout as
// data, and the .streamDeckProfile file built from it. The file is a zip of
// Stream Deck's own profile format (ProfilesV3), the same as the app's Export.
// Everything here is fixed, so building it twice gives the same bytes and the
// test can tell when the committed file is out of date.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";

/** The profile's name in the Stream Deck app. */
export const PROFILE_NAME = "Claude Deck";
/** The 15-key Stream Deck (MK.2), the model the profile is laid out for. */
const DEVICE_MODEL = "20GAA9901";
/** Keys across and down the 15-key Stream Deck. */
export const COLUMNS = 5;
export const ROWS = 3;
/** Keys a folder page holds beside its back key. */
export const FOLDER_KEYS = COLUMNS * ROWS - 1;
const PLUGIN_UUID = "com.jamiebono.claude-deck";
/** The plugin's name, as the app records it with each of its keys. */
const PLUGIN_NAME = "Claude Deck";
/**
 * The plugin's version as the app writes it into a profile (four parts), from
 * package.json, which a release bumps; a stale profile then fails its test.
 */
const PLUGIN_VERSION = `${JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version}.0`;
/** A folder page's first key, which the app reserves for going back. */
const BACK = "0,0";

/** One of this plugin's keys, with its settings. `id` is the action's own part of its UUID, such as "pending". */
const deck = (id, name, settings = {}) => ({ kind: "deck", id, action: `${PLUGIN_UUID}.${id}`, name, settings });
/** Stream Deck's Text key: types `text`, then Enter when `enter`. */
const text = (title, text, { enter = false } = {}) => ({ kind: "text", title, text, enter });
/** Stream Deck's Hotkey key: `vk` is the Windows virtual-key code, `win` holds the Windows key. */
const hotkey = (title, vk, { win = false } = {}) => ({ kind: "hotkey", title, vk, win });
/** A folder key that opens the folder of that name. */
const folder = (title) => ({ kind: "folder", title });

/** A skill key types the command and a space and stops, so you can add what it's for. */
const skill = (title, name) => text(title, `/mattpocock-skills:${name} `);

/** Virtual-key codes used below. */
const VK = { escape: 27, h: 72 };

/** Rows of five, top to bottom, as they sit on the deck. */
export const MAIN = [
	[1, 2, 3, 4, 5].map((slot) => deck("session-status", "Session Status", { slot })),
	[
		deck("attention", "Attention"),
		skill("ask\nmatt", "ask-matt"),
		skill("implement", "implement"),
		skill("wayfinder", "wayfinder"),
		deck("pending", "Pending"),
	],
	[
		text("/clear", "/clear", { enter: true }),
		folder("Gauges"),
		folder("Skills"),
		deck("deny", "Deny"),
		deck("approve", "Approve"),
	],
];

/** Each folder's keys, filled left to right after the back key. */
export const FOLDERS = {
	Gauges: [
		deck("usage", "Usage Left", { limit: "fiveHour" }),
		deck("usage", "Usage Left", { limit: "weekly" }),
		deck("usage", "Usage Left", { limit: "fable" }),
		deck("window", "5-Hour Window"),
		deck("context", "Session Context"),
		deck("service-health", "Service Health"),
	],
	Skills: [
		skill("retro", "retro"),
		skill("grill\nw/ docs", "grill-with-docs"),
		skill("to\nspec", "to-spec"),
		skill("to\ntickets", "to-tickets"),
		skill("implement\nspec", "implement-spec"),
		skill("research", "research"),
		skill("triage", "triage"),
		skill("handoff", "handoff"),
		text("/compact", "/compact", { enter: true }),
		hotkey("Esc", VK.escape),
		hotkey("dictate", VK.h, { win: true }),
	],
};

/** A name-based UUID (version 5 layout) that stays the same for the same name. */
function stableId(name) {
	const h = createHash("sha1").update(`claude-deck-profile:${name}`).digest("hex");
	const variant = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16);
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-${variant}${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** The title style the app writes for a key; `show` false lets a plugin key draw its own face. */
const state = (title, show) => ({
	FontFamily: "",
	FontSize: 12,
	FontStyle: "",
	FontUnderline: false,
	OutlineThickness: 2,
	ShowTitle: show,
	...(title === undefined ? {} : { Title: title }),
	TitleAlignment: "middle",
	TitleColor: "#ffffff",
});

/** The app's own "no key" codes, as it writes them for an unset key. */
const QT_NO_KEY = 33554431;
const NATIVE_NO_KEY = 146;
/** No key held: the app's filler for a hotkey's unused slots. */
const NO_KEY = { KeyCmd: false, KeyCtrl: false, KeyModifiers: 0, KeyOption: false, KeyShift: false, NativeCode: NATIVE_NO_KEY, QTKeyCode: QT_NO_KEY, VKeyCode: -1 };
/** Windows key, as the app records it. */
const WIN_MODIFIER = 8;
/** The Qt key code for Esc; letters and digits use their own character code. */
const QT_ESCAPE = 0x01000000;

/** A key as the app stores it in a page, at `position` on page `page`. */
function action(key, page, position) {
	const ActionID = stableId(`${page}/${position}`);
	const common = { ActionID, LinkedTitle: true, Resources: null, State: 0 };
	if (key.kind === "deck") {
		return {
			...common,
			Name: key.name,
			Plugin: { Name: PLUGIN_NAME, UUID: PLUGIN_UUID, Version: PLUGIN_VERSION },
			Settings: key.settings,
			States: [state(undefined, false)],
			UUID: key.action,
		};
	}
	if (key.kind === "text") {
		return {
			...common,
			Name: "Text",
			Plugin: { Name: "Text", UUID: "com.elgato.streamdeck.system.text", Version: "1.0" },
			Settings: {
				Hotkey: { KeyModifiers: 0, QTKeyCode: QT_NO_KEY, VKeyCode: -1 },
				isSendingEnter: key.enter,
				isTypingMode: false,
				pastedText: key.text,
			},
			States: [state(key.title, true)],
			UUID: "com.elgato.streamdeck.system.text",
		};
	}
	if (key.kind === "hotkey") {
		const pressed = {
			KeyCmd: key.win,
			KeyCtrl: false,
			KeyModifiers: key.win ? WIN_MODIFIER : 0,
			KeyOption: false,
			KeyShift: false,
			NativeCode: key.vk,
			QTKeyCode: key.vk === VK.escape ? QT_ESCAPE : key.vk,
			VKeyCode: key.vk,
		};
		return {
			...common,
			Name: "Hotkey",
			Plugin: { Name: "Activate a Key Command", UUID: "com.elgato.streamdeck.system.hotkey", Version: "1.0" },
			Settings: { Coalesce: true, Hotkeys: [pressed, NO_KEY, NO_KEY, NO_KEY] },
			States: [state(key.title, true)],
			UUID: "com.elgato.streamdeck.system.hotkey",
		};
	}
	return {
		...common,
		Name: "Create Folder",
		Plugin: { Name: "Create Folder", UUID: "com.elgato.streamdeck.profile.openchild", Version: "1.0" },
		Settings: { ProfileUUID: stableId(`folder/${key.title}`) },
		States: [state(key.title, true)],
		UUID: "com.elgato.streamdeck.profile.openchild",
	};
}

/** A page's manifest from its keys by "column,row" position. */
const page = (keys) => ({ Controllers: [{ Actions: keys, Type: "Keypad" }], Icon: "", Name: "" });

/** The key at each "column,row" of the main page, as `MAIN` lays it out. */
export function mainPositions() {
	const keys = {};
	MAIN.forEach((row, y) => row.forEach((key, x) => (keys[`${x},${y}`] = key)));
	return keys;
}

/** The key at each "column,row" of a folder: the back key, then its keys in reading order. */
export function folderPositions(name) {
	const keys = { [BACK]: { kind: "back" } };
	FOLDERS[name].forEach((key, i) => {
		const n = i + 1;
		keys[`${n % COLUMNS},${Math.floor(n / COLUMNS)}`] = key;
	});
	return keys;
}

/** The profile's files: path inside the zip → contents. */
export function profileFiles() {
	const profileId = stableId("profile").toUpperCase();
	const root = `Profiles/${profileId}.sdProfile`;
	const mainId = stableId("page/main");
	const defaultId = stableId("page/default");
	const files = {
		// Where and by which app version the profile was made, as Export records it.
		"package.json": {
			AppVersion: "7.2.1.22472",
			DeviceModel: DEVICE_MODEL,
			DeviceSettings: null,
			FormatVersion: 1,
			OSType: "Windows",
			OSVersion: "10.0.26200",
			RequiredPlugins: [
				PLUGIN_UUID,
				"com.elgato.streamdeck.profile.openchild",
				"com.elgato.streamdeck.system.hotkey",
				"com.elgato.streamdeck.system.text",
			],
		},
		[`${root}/manifest.json`]: {
			Device: { Model: DEVICE_MODEL, UUID: "" },
			Name: PROFILE_NAME,
			// As Export writes it: no current page, so the app opens the first.
			Pages: { Current: "00000000-0000-0000-0000-000000000000", Default: defaultId, Pages: [mainId] },
			Version: "3.0",
		},
		// The app keeps an empty default page beside the pages you see.
		[`${root}/Profiles/${defaultId.toUpperCase()}/manifest.json`]: { Controllers: [{ Actions: null, Type: "Keypad" }], Icon: "", Name: "" },
	};
	const pageFile = (id, positions, name) => {
		const keys = {};
		for (const [position, key] of Object.entries(positions)) {
			keys[position] =
				key.kind === "back"
					? { ActionID: stableId(`${name}/back`), LinkedTitle: true, Name: "Parent Folder", Resources: null, Settings: {}, State: 0, States: [{}], UUID: "com.elgato.streamdeck.profile.backtoparent" }
					: action(key, name, position);
		}
		files[`${root}/Profiles/${id.toUpperCase()}/manifest.json`] = page(keys);
	};
	pageFile(mainId, mainPositions(), "main");
	for (const name of Object.keys(FOLDERS)) pageFile(stableId(`folder/${name}`), folderPositions(name), `folder/${name}`);
	return Object.fromEntries(Object.entries(files).map(([path, json]) => [path, JSON.stringify(json)]));
}

/** A fixed modification time for every entry (2026-01-01 00:00), so the bytes never change. */
const DOS_TIME = 0;
const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;

/** The profile as a .streamDeckProfile: a zip of `profileFiles()`, stored uncompressed. */
export function profileZip() {
	const locals = [];
	const centrals = [];
	let offset = 0;
	for (const [path, content] of Object.entries(profileFiles())) {
		const name = Buffer.from(path, "utf8");
		const data = Buffer.from(content, "utf8");
		const crc = crc32(data);
		const local = Buffer.alloc(30);
		local.writeUInt32LE(0x04034b50, 0);
		local.writeUInt16LE(20, 4);
		local.writeUInt16LE(0x0800, 6); // names are UTF-8
		local.writeUInt16LE(0, 8); // stored
		local.writeUInt16LE(DOS_TIME, 10);
		local.writeUInt16LE(DOS_DATE, 12);
		local.writeUInt32LE(crc, 14);
		local.writeUInt32LE(data.length, 18);
		local.writeUInt32LE(data.length, 22);
		local.writeUInt16LE(name.length, 26);
		local.writeUInt16LE(0, 28);
		const central = Buffer.alloc(46);
		central.writeUInt32LE(0x02014b50, 0);
		central.writeUInt16LE(20, 4);
		central.writeUInt16LE(20, 6);
		central.writeUInt16LE(0x0800, 8);
		central.writeUInt16LE(0, 10);
		central.writeUInt16LE(DOS_TIME, 12);
		central.writeUInt16LE(DOS_DATE, 14);
		central.writeUInt32LE(crc, 16);
		central.writeUInt32LE(data.length, 20);
		central.writeUInt32LE(data.length, 24);
		central.writeUInt16LE(name.length, 28);
		central.writeUInt32LE(offset, 42);
		locals.push(local, name, data);
		centrals.push(central, name);
		offset += local.length + name.length + data.length;
	}
	const directory = Buffer.concat(centrals);
	const end = Buffer.alloc(22);
	end.writeUInt32LE(0x06054b50, 0);
	end.writeUInt16LE(centrals.length / 2, 8);
	end.writeUInt16LE(centrals.length / 2, 10);
	end.writeUInt32LE(directory.length, 12);
	end.writeUInt32LE(offset, 16);
	return Buffer.concat([...locals, directory, end]);
}
