// The last folder of a path, split on either slash. node:path's basename only
// splits on the running OS's separator, so a Windows cwd read on Linux (or the
// reverse) would come back whole.
export const folderName = (path) => (path ? path.split(/[\\/]/).filter(Boolean).pop() ?? "" : "");
