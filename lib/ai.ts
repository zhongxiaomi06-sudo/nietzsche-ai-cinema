import type { Frame } from "./sim";
import type { Choices } from "./input";
import type { World } from "./world";

export type Report = {
  title?: string; summary: string; themes?: {name: string; note: string}[];
  why?: string; forkMeaning?: string; recur?: string; ending?: string; closing?: string;
};

export function validReport(value: unknown): value is Report {
  const p = value as Report;
  return !!p && typeof p.summary === "string" && !!p.summary.trim()
    && [p.title, p.why, p.forkMeaning, p.recur, p.ending, p.closing].every(x => x === undefined || typeof x === "string")
    && (p.themes === undefined || (Array.isArray(p.themes) && p.themes.every(t =>
      typeof t?.name === "string" && typeof t.note === "string")));
}

export function parseReport(text: string | null): Report | null {
  try {
    const value = JSON.parse(text?.replace(/^```(?:json)?|```$/gi, "").trim() ?? "");
    return validReport(value) ? value : null;
  } catch { return null; }
}

export async function callTwin(
  task: "rewrite" | "dialogue" | "finale" | "voice", chapter: number, choices: Choices, signal: AbortSignal,
  extra: {question?: string; agentId?: string} = {},
): Promise<string | null> {
  try {
    const response = await fetch(task === "voice" ? "/api/agent-voice" : "/api/twin", {
      method: "POST",
      signal: AbortSignal.any([signal, AbortSignal.timeout(9000)]),
      headers: {"Content-Type":"application/json"},
      body: JSON.stringify({
        task, chapter, ...extra, choices: Object.fromEntries(Object.entries(choices).filter(([i]) => +i <= chapter)),
      }),
    });
    if (!response.ok) return null;
    const j = await response.json();
    return j.ok && typeof j.content === "string" && j.content.length <= 12500 ? j.content.trim() || null : null;
  } catch { return null; }
}

export function localReport(w: World, ch: Frame[], base: Frame[], choices: Choices): Report {
  const i = ch.length - 1;
  const offsets = w.dims.map(d => {
    const diff = Math.round(ch[i].state[d.k] - base[i].state[d.k]);
    return diff ? d.name + (diff > 0 ? "+" : "") + diff : "";
  }).filter(Boolean);
  const first = Object.keys(choices)[0];
  const top = [...w.dims].sort((a,b)=> ch[i].state[b.k] - ch[i].state[a.k]).slice(0,3).map(d=>d.name);
  return {
    title: "终幕复盘 · 本地推演",
    summary: (first === undefined ? "你让十二幕沿原线展开。" : "你改写了 " + Object.keys(choices).length + " 幕。")
      + "走到最后，留下最深痕迹的是" + top.join("、") + "。",
    why: offsets.length ? "终幕相对原线的变化为 " + offsets.join("，") + "。" : "终幕八维与原线一致（取整后）。",
    forkMeaning: first === undefined ? "没有读者干预。人物、关系和处境推动了原线。"
      : "从第 " + (+first + 1) + " 章的「" + choices[+first] + "」开始。每次直接干预的 32% 延续到之后每一幕，关系、境遇与数值上限会改变最终结果。",
    recur: "若这十二幕必得再来一次，你还肯落下同一笔吗？",
  };
}
