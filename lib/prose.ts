import type { World, Dim } from "@/lib/world";
import { moodWord, type SimResult, type Frame } from "@/lib/sim";

const CONN = [
  "",
  "然而笔不肯停。",
  "他知道自己正在被时间追赶。",
  "都灵的钟声照常响起，无人知晓。",
  "一种近乎残酷的清醒笼罩着他。",
  "他既是作者，也是自己即将写完的注脚。",
];

export type ProseBlock =
  | { kind: "lead"; text: string }
  | { kind: "prose"; who?: string; text: string }
  | { kind: "conn"; text: string }
  | { kind: "emerge"; text: string }
  | { kind: "micro"; items: string[] };

// Build the chapter prose as structured blocks (ported from chapterProse).
export function chapterProse(world: World, idx: number, res: SimResult): ProseBlock[] {
  const mw = moodWord(res.worldMood);
  const blocks: ProseBlock[] = [];
  blocks.push({ kind: "lead", text: `在这一幕的${mw}里，他的笔比身体更先燃烧，也更先衰老。` });
  res.actors.forEach((a, k) => {
    let text = [a.action, a.action2].filter(Boolean).map(x => /[。！？…]$/.test(x) ? x : x + "。").join("");
    const ms = [a.monologue, a.monologue2].filter(Boolean);
    if (ms.length) text += ms.map((x, i) => (i === 0 ? `他心里默念：「${x}」` : `又想：「${x}」`)).join("，");
    blocks.push({ kind: "prose", who: a.name, text });
    if (k === 0 && CONN[idx % CONN.length]) blocks.push({ kind: "conn", text: CONN[idx % CONN.length] });
  });
  if (res.emergent) blocks.push({ kind: "emerge", text: res.emergent });
  if (res.micro && res.micro.length) blocks.push({ kind: "micro", items: res.micro.slice(0, 6) });
  return blocks;
}

export const _dims = (w: World): Dim[] => (w.dims || []).map((d) => ({ k: d.k, name: d.name }));

// Original prose written for the local experiment, paired by direction of change.
const consequence: Record<string, [string, string]> = {
  health: ["身体又向他讨还一夜的债，墨迹在指间发颤。", "他把病榻留在身后，第一次走过了整条长街。"],
  fame: ["寄出去的书沉入了静默，门外连脚步声都没有。", "名字先于他走遍街巷，他却要从别人的嘴里认出自己。"],
  solitude: ["他给来客留了一把椅子。连沉默也有了听众。", "他关上门，让山谷做他唯一的听众。"],
  thought: ["新的一页空在那里，昨日的断言终于得以歇息。", "一个念头撞开另一个，纸页又成了他的战场。"],
  will: ["锤子从他手中垂下。他允许自己有一个无须战斗的黄昏。", "他把犹疑留在门外，又一次举起了那柄锤子。"],
  love: ["他把信折好，收起了那句几乎写下的称呼。", "他在信的开头写下那个人的名字，笔锋忽然轻了。"],
  suffering: ["痛暂时松开了手，窗外的光第一次不再刺眼。", "痛又坐回他的桌旁，要为每一句格言索取代价。"],
  freedom: ["道路渐渐缩成一条，再没有任他拐弯的岔口。", "他走过原先该停下的路口，让脚步替他回答。"],
};

export function branchProse(world: World, current: Frame, original: Frame) {
  const changes = world.dims.map(d => ({ ...d, delta: current.state[d.k] - original.state[d.k] }))
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  const main = changes[0];
  if (Math.abs(main.delta) < 0.05) return "这一幕的八维变化已不足 0.1，原来的脚步声又近了。";
  return consequence[main.k][main.delta > 0 ? 1 : 0] + "（" + main.name + "较原线"
    + (main.delta > 0 ? "+" : "") + main.delta.toFixed(1) + "）";
}
