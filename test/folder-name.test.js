import { test } from "node:test";
import assert from "node:assert/strict";
import { folderName } from "../src/folder-name.js";

test("folderName splits on either slash, whatever OS runs it", () => {
	assert.equal(folderName("C:\\work\\alpha"), "alpha");
	assert.equal(folderName("/home/me/alpha"), "alpha");
	assert.equal(folderName("C:\\work\\alpha\\"), "alpha");
	assert.equal(folderName("C:/work/mixed\\alpha"), "alpha");
});

test("folderName of no path is empty", () => {
	assert.equal(folderName(""), "");
	assert.equal(folderName(null), "");
	assert.equal(folderName(undefined), "");
});
