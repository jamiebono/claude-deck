// The default profile shipped with the plugin (#27, ADR 0011): the layout as
// data, and the .streamDeckProfile file built from it. The file is a zip of
// Stream Deck's own profile format (ProfilesV3), the same as the app's Export.
// Everything here is fixed, so building it twice gives the same bytes and the
// test can tell when the committed file is out of date.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { crc32 } from "node:zlib";
import { DIM, ORANGE, key as face, text as svgText } from "./render.js";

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
/**
 * A key the app draws from an image: `label` (orange, on top) says what kind
 * of key it is, `title` is its name, `detail` (grey) what it does, as on the
 * plugin's own keys.
 */
const look = (label, title, detail) => ({ label, title, detail });
/** Stream Deck's Text key: types `text`, then Enter when `enter`. */
const text = (icon, text, { enter = false } = {}) => ({ kind: "text", ...icon, text, enter });
/** Stream Deck's Hotkey key: `vk` is the Windows virtual-key code, `win` holds the Windows key. */
const hotkey = (icon, vk, { win = false } = {}) => ({ kind: "hotkey", ...icon, vk, win });
/** A folder key that opens the folder of that name. */
const folder = (title) => ({ kind: "folder", ...look("FOLDER", title, "open") });

/** A skill key types the command and a space and stops, so you can add what it's for. */
const skill = (name) => text(look("SKILL", name, "+ your input"), `/mattpocock-skills:${name} `);
/** A built-in command key types the command and presses Enter. */
const command = (name) => text(look("COMMAND", name, "runs now"), name, { enter: true });

/** Virtual-key codes used below. */
const VK = { escape: 27, h: 72 };

/** Rows of five, top to bottom, as they sit on the deck. */
export const MAIN = [
	[1, 2, 3, 4, 5].map((slot) => deck("session-status", "Session Status", { slot })),
	[
		deck("attention", "Attention"),
		// A plugin key, not a Text key, so a long press can ask "what next?" (ADR 0012).
		deck("ask-matt", "Ask Matt"),
		skill("implement"),
		skill("wayfinder"),
		deck("pending", "Pending"),
	],
	[
		command("/clear"),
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
		skill("retro"),
		skill("grill-with-docs"),
		skill("to-spec"),
		skill("to-tickets"),
		skill("implement-spec"),
		skill("research"),
		skill("triage"),
		skill("handoff"),
		command("/compact"),
		hotkey(look("KEY", "Esc", "interrupt"), VK.escape),
		hotkey(look("KEY", "dictate", "Win+H"), VK.h, { win: true }),
	],
};

/** The widest a key's title may draw, in pixels, and the most and least text size for it. */
const ICON_TEXT_WIDTH = 132;
const ICON_TEXT_MAX_PX = 40;
const ICON_TEXT_MIN_PX = 15;
/** Below this text size a hyphenated title breaks onto two lines instead. */
const ICON_TWO_LINE_PX = 18;
/** About how wide a bold character is, as a share of its text size. */
const BOLD_CHAR_WIDTH = 0.6;

/** The text size at which `s` fills the key's width, within the limits above. */
const fitPx = (s) => Math.max(ICON_TEXT_MIN_PX, Math.min(ICON_TEXT_MAX_PX, Math.floor(ICON_TEXT_WIDTH / (s.length * BOLD_CHAR_WIDTH))));

/**
 * A Text, Hotkey or folder key's image, as an SVG data URL: its kind on top,
 * its title as large as fits, and what it does below, like the plugin's keys.
 * A long hyphenated title (grill-with-docs) breaks after a hyphen near its middle.
 */
export function iconFace({ label, title, detail }) {
	let lines = [title];
	if (fitPx(title) < ICON_TWO_LINE_PX && title.includes("-")) {
		const hyphens = [...title.matchAll(/-/g)].map((m) => m.index);
		const at = hyphens.reduce((best, i) => (Math.abs(i - title.length / 2) < Math.abs(best - title.length / 2) ? i : best));
		lines = [title.slice(0, at + 1), title.slice(at + 1)];
	}
	const size = Math.min(...lines.map(fitPx));
	const top = 82 - ((lines.length - 1) * size) / 2;
	const body = lines.map((line, i) => svgText(72, top + i * size, size, "#FFFFFF", line, 700)).join("");
	return face(svgText(72, 30, 17, ORANGE, label, 700) + body + svgText(72, 122, 16, DIM, detail));
}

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

/** The image file name for the key at `position` on page `page`, inside the page's Images folder. */
const imageName = (page, position) => `${stableId(`image/${page}/${position}`).replace(/-/g, "").toUpperCase()}.svg`;

/** The state of a key the app draws from its image; its title stays, hidden, for the app's own lists. */
const iconState = (key, page, position) => ({ ...state(key.title, false), Image: `Images/${imageName(page, position)}` });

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
			States: [iconState(key, page, position)],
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
			States: [iconState(key, page, position)],
			UUID: "com.elgato.streamdeck.system.hotkey",
		};
	}
	return {
		...common,
		Name: "Create Folder",
		Plugin: { Name: "Create Folder", UUID: "com.elgato.streamdeck.profile.openchild", Version: "1.0" },
		Settings: { ProfileUUID: stableId(`folder/${key.title}`) },
		States: [iconState(key, page, position)],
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
		for (const [position, key] of Object.entries(positions)) {
			if (key.kind === "back" || key.kind === "deck") continue;
			const url = iconFace(key);
			files[`${root}/Profiles/${id.toUpperCase()}/Images/${imageName(name, position)}`] = decodeURIComponent(url.slice(url.indexOf(",") + 1));
		}
	};
	pageFile(mainId, mainPositions(), "main");
	for (const name of Object.keys(FOLDERS)) pageFile(stableId(`folder/${name}`), folderPositions(name), `folder/${name}`);
	return Object.fromEntries(Object.entries(files).map(([path, data]) => [path, typeof data === "string" ? data : JSON.stringify(data)]));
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
