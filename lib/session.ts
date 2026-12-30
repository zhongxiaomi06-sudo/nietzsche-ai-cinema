import { isChapter, validChoices, type Choices } from "./input";
import { validReport, type Report } from "./ai";
import { hseed } from "./sim";
import { READER_SEED, type World } from "./world";

export const SESSION_KEY = "cinema.story.v1";
export const DRAFT_KEY = "cinema.feedback.v1";
export type ChatMsg = { role: "a" | "u"; text: string };
export type Snapshot = { choices: Choices; chapter: number; lines: Record<number, string>; chat: ChatMsg[]; report?: Report };
export type Story = { current: Snapshot; undo: Snapshot[] };

export function emptyStory(): Story {
  return { current: { choices: {}, chapter: 0, lines: {}, chat: [] }, undo: [] };
}

export function worldVersion(world: World) {
  return READER_SEED + "." + hseed(JSON.stringify(world));
}

function validSnapshot(value: unknown): value is Snapshot {
  const s = value as Snapshot;
  return !!s && validChoices(s.choices) && isChapter(s.chapter)
    && !!s.lines && typeof s.lines === "object" && !Array.isArray(s.lines)
    && Object.entries(s.lines).every(([i, v]) => isChapter(+i) && String(+i) === i && typeof v === "string" && v.length <= 12500)
    && Array.isArray(s.chat) && s.chat.length <= 24 && s.chat.every(m => ["u", "a"].includes(m?.role) && typeof m.text === "string")
    && (s.report === undefined || validReport(s.report));
}

export function restoreStory(raw: string, version: string): Story | null {
  try {
    const s = JSON.parse(raw);
    if (s.version !== version || !Array.isArray(s.undo)) return null;
    const stack = [...s.undo.slice(-12), s.current].filter(validSnapshot);
    const current = stack.pop();
    return current ? { current, undo: stack } : null;
  } catch { return null; }
}

export function editStory(story: Story, chapter: number, value: string): Story {
  const text = value.trim();
  const { current, undo } = story;
  if ((current.choices[chapter] ?? "") === text) return story;
  const choices = { ...current.choices };
  if (text) choices[chapter] = text;
  else delete choices[chapter];
  if (!validChoices(choices) || !isChapter(chapter)) return story;
  const lines = Object.fromEntries(Object.entries(current.lines).filter(([i]) => +i < chapter));
  return {
    current: { choices, chapter, lines, chat: [] },
    undo: [...undo.slice(-11), current],
  };
}

export function undoStory(story: Story): Story {
  const current = story.undo[story.undo.length - 1];
  return current ? { current, undo: story.undo.slice(0, -1) } : story;
}

// A request may finish even after abort (e.g. cached or already decoded responses).
// Identity checks also distinguish undoing to the same text from the original request.
export class Pending {
  private jobs = new Map<string | number, AbortController>();
  start(key: string | number) {
    this.jobs.get(key)?.abort();
    const job = new AbortController();
    this.jobs.set(key, job);
    return { signal: job.signal, current: () => this.jobs.get(key) === job && !job.signal.aborted };
  }
  invalidate(from = 0) {
    this.jobs.forEach((job, key) => {
      if (typeof key === "number" && key < from) return;
      job.abort();
      this.jobs.delete(key);
    });
  }
}
