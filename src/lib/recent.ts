const KEY = "clipmat:jobs";

/** Job ids created in this browser, newest first. Storage can be blocked, so failures mean "none". */
export function readRecent(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

function write(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids.slice(0, 30)));
  } catch {
    // Without storage the clips still work; they just aren't listed on the home page.
  }
}

export const addRecent = (id: string) => write([id, ...readRecent().filter((other) => other !== id)]);
export const removeRecent = (id: string) => write(readRecent().filter((other) => other !== id));
