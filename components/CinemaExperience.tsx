"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BRANCHES, loadWorld, type World } from "@/lib/world";
import { firstGodIdx, simTrajectory } from "@/lib/sim";
import { branchProse, chapterProse } from "@/lib/prose";
import { callTwin, localReport, parseReport } from "@/lib/ai";
import { editStory, emptyStory, Pending, restoreStory, SESSION_KEY, undoStory, worldVersion, type Snapshot } from "@/lib/session";
import { SidePanel } from "./SidePanel";
import { GodModal, DialogModal } from "./Modals";
import { FeedbackModal, ReportModal } from "./FeedbackReport";
import { useI18n } from "@/lib/i18n";

export default function CinemaExperience() {
  const [world, setWorld] = useState<World | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    loadWorld(controller.signal).then(w => {
      if (!controller.signal.aborted) setWorld(w);
    }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  if (world) return <Reader world={world} />;
  return <main className="world-loading" role="status">
    {failed ? <>
      <h1>这一幕没能载入</h1>
      <p>世界文件缺失、损坏或读取超时。已保存的分支不会被清空。</p>
      <button className="btn" onClick={() => { setFailed(false); setAttempt(n => n + 1); }}>重新载入</button>
    </> : "正在进入《尼采 · 最后的十二年》…"}
  </main>;
}

function Reader({world}: {world: World}) {
  const { t, locale, setLocale } = useI18n();
  const version = useMemo(() => worldVersion(world), [world]);
  const [initial] = useState(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      const saved = raw ? restoreStory(raw, version) : null;
      return { saved, notice: raw && !saved ? "旧记录损坏或版本不同，已打开原线。" : "" };
    } catch { return {saved: null, notice: "本机未启用存储，仅在当前页面保留。"}; }
  });
  const [story, setStory] = useState(initial.saved ?? emptyStory());
  const [notice, setNotice] = useState(initial.notice);
  const [entered, setEntered] = useState(!!initial.saved);
  const [layer, setLayer] = useState<"edit" | "dialogue" | "report" | "feedback" | "panel" | null>(null);
  const [pending, setPending] = useState<Record<string, "loading" | "fail">>({});
  const jobs = useRef(new Pending());
  const content = useRef<HTMLDivElement>(null);
  const { chapter: cur, choices: god, lines, chat, report } = story.current;
  const dims = world.dims;
  const total = world.chronology.length;
  const base = useMemo(() => simTrajectory(world, dims, {}), [world, dims]);
  const ch = useMemo(() => simTrajectory(world, dims, god), [world, dims, god]);
  const chr = world.chronology[cur];
  const c = ch[cur];
  const first = firstGodIdx(god, total);
  const blocks = chapterProse(world, cur, c.res);
  const titles = chr.event.match(/《[^》]+》/g);

  useEffect(() => {
    if (!entered) return;
    try { localStorage.setItem(SESSION_KEY, JSON.stringify({version, ...story})); }
    catch { setNotice("未能写入本机，请在关闭页面前保留你的选择。"); }
  }, [story, entered, version]);
  useEffect(() => {
    const queue = jobs.current;
    return () => queue.invalidate();
  }, []);
  useEffect(() => {
    if (entered) content.current?.focus({ preventScroll: true });
  }, [cur, entered]);

  const update = useCallback((patch: (s: Snapshot) => Partial<Snapshot>) => {
    setStory(prev => ({...prev, current: {...prev.current, ...patch(prev.current)}}));
  }, []);
  const close = () => setLayer(null);
  const invalidate = (from = 0) => {
    jobs.current.invalidate(from);
    setPending(p => Object.fromEntries(Object.entries(p).filter(([k]) => +k < from)));
  };
  const apply = (v: string) => {
    const next = editStory(story, cur, v);
    if (next !== story) {
      if (notice.startsWith("旧记录")) setNotice("");
      invalidate(cur);
      setStory(next);
      content.current?.scrollTo(0, 0);
    }
    close();
  };
  const undo = () => {
    invalidate();
    setStory(undoStory);
    content.current?.scrollTo(0, 0);
  };
  const go = (chapter: number) => {
    if (chapter < 0 || chapter >= total || chapter === cur) return;
    update(() => ({chapter}));
  };
  const generate = async (task: "rewrite" | "dialogue" | "finale", question?: string) => {
    const key = task === "rewrite" ? cur : task;
    const job = jobs.current.start(key);
    setPending(p => ({...p, [key]: "loading" as const}));
    if (task === "rewrite") update(s => {
      const next = {...s.lines};
      delete next[cur];
      return {lines:next};
    });
    if (question) update(s => ({chat: [...s.chat.slice(-22), {role:"u", text:question}]}));
    const answer = await callTwin(task, task === "finale" ? total - 1 : cur, god, job.signal, {question});
    if (!job.current()) return;
    const review = task === "finale" ? parseReport(answer) : null;
    const success = task === "finale" ? !!review : !!answer;
    setPending(p => {
      const next = {...p};
      if (success) delete next[key];
      else next[key] = "fail";
      return next;
    });
    if (task === "rewrite" && answer) {
      update(s => ({lines:{...s.lines, [cur]:answer}}));
    } else if (task === "dialogue") {
      update(s => ({chat:[...s.chat.slice(-23), {role:"a",text:answer ?? t("dialog.silent")}]}));
    } else if (task === "finale") {
      update(() => ({report:review ?? undefined}));
    }
  };

  const langs = <div className="lang-switch">
    <button className={locale === "zh-CN" ? "on" : ""} onClick={() => setLocale("zh-CN")}>中</button>
    <button className={locale === "en-US" ? "on" : ""} onClick={() => setLocale("en-US")}>EN</button>
  </div>;
  if (!entered) return <main className="intro">
    {langs}
    <div className="kicker">{t("intro.kicker")}</div>
    <h1>{t("intro.title")}</h1>
    <p className="sub">{t("intro.sub")}</p>
    <button className="enter" onClick={() => setEntered(true)}>{t("intro.enter")}</button>
    <small>本地思想实验 · 种子 1888 · 本机保留进度</small>
    {notice && <p role="status">{notice}</p>}
  </main>;

  const forked = !!god[cur];
  const influenced = first !== -1 && first <= cur;
  const advance = cur === total - 1 ? "终幕复盘" : "下一幕 →";
  const next = () => cur === total - 1 ? setLayer("report") : go(cur + 1);
  return <>
    <main className="reader" aria-hidden={!!layer}>
      {langs}
      <section key={cur} data-i={cur} className={`scene view ${forked ? "forked" : ""}`}>
        <div className="bg" style={{backgroundImage:`url('scenes/act${cur}.png')`}} />
        <div className="scrim" />
        <div ref={content} tabIndex={-1} className="content no-scrollbar">
          <div className="ch-index">{t("ch.of",{i:cur+1,n:total})} · {chr.date}</div>
          <h1 className="ch-title">{chr.label}</h1>
          <div className="actions primary">
            <button className="btn fork" onClick={() => setLayer("edit")}>{t("act.edit")}</button>
            <button className="btn compare" onClick={() => setLayer("panel")}>八维对照</button>
            {story.undo.length > 0 && <button className="btn" onClick={undo}>撤销上次改写</button>}
          </div>
          {notice && <p role="status">{notice}</p>}
          {influenced && <div className="gdone" role="status">
            {forked ? <>
              <span className="gd-tag">{t("fork.badge")} · 虚构分支</span>
              <div className="gd-text">「{god[cur]}」</div>
              <div className="gd-deltas">本幕直接干预 {dims.filter(d => c.godDeltas[d.k]).map(d =>
                <b key={d.k} className={c.godDeltas[d.k] > 0 ? "up":"down"}> {d.name}{c.godDeltas[d.k] > 0 ? "+":""}{c.godDeltas[d.k]} </b>)}</div>
              <button className="an-regen" onClick={() => apply("")}>清空本幕</button>
            </> : <span className="gd-tag">第 {first + 1} 章起的选择仍在影响这一幕</span>}
            <p className="branch-copy">本地推演 · {branchProse(world,c,base[cur])}</p>
          </div>}
          {lines[cur] && <div className="ai-narr"><div className="an-tag">模型改写 · 虚构</div><p className="an-text">{lines[cur]}</p></div>}
          {pending[cur] && <p role="status" className="an-tag">{pending[cur] === "loading" ? t("ai.rewriting") : t("ai.unavail")}</p>}
          <div className="source-tag">{cur === 8 ? "传闻 · 都灵抱马的真实性有争议" : "生平背景 · 据项目年表改述"}</div>
          <p className="prose-lead">{chr.event}</p>
          {titles && <div className="source-tag">原著书名 · {titles.join("、")}（本幕不摘引原文）</div>}
          <div className="source-tag">文学虚构 · 场景与内心独白均非原著引文</div>
          {blocks.map((b,k) => b.kind === "micro" ? <div className="micro-foot" key={k}>
            {b.items.map((x,j) => <span key={j}>{x}</span>)}
          </div> : <p key={k} className={b.kind === "emerge" ? "prose emerge" : "prose"}>
            {b.kind === "prose" && b.who && <span className="who">{b.who} · </span>}{b.text}
          </p>)}
          <div className="actions">
            <button className="btn" disabled={pending[cur] === "loading"} onClick={() => generate("rewrite")}>{t("act.ai")}</button>
            <button className="btn" onClick={() => content.current?.scrollTo({top:0})}>{t("act.top")}</button>
          </div>
        </div>
      </section>
      <nav className="reader-nav" aria-label="章节">
        <button onClick={() => go(cur - 1)} disabled={cur === 0}>← 上一幕</button>
        <select value={cur} onChange={e => go(+e.target.value)} aria-label="选择章节">
          {world.chronology.map((chapter,i) => <option key={i} value={i}>第 {i+1} 章{god[i] ? " ✦":""}</option>)}
        </select>
        <button onClick={next}>{advance}</button>
      </nav>
      <div className="fabs">
        <button className="fab" title={t("fab.dialog")} aria-label={t("fab.dialog")} onClick={() => setLayer("dialogue")}>对话</button>
        <button className="fab" title={t("fab.feedback")} aria-label={t("fab.feedback")} onClick={() => setLayer("feedback")}>反馈</button>
      </div>
    </main>
    {layer === "panel" && <>
      <div className="panel-scrim show" onClick={close} />
      <SidePanel open world={world} dims={dims} idx={cur} ch={ch} base={base} firstFork={first} onClose={close}
        onBranch={k => apply(BRANCHES[cur][k].v)} onApplyGambit={apply} />
    </>}
    {layer === "edit" && <GodModal open idx={cur} initial={god[cur] ?? ""} onCancel={close} onApply={apply} />}
    {layer === "dialogue" && <DialogModal open log={chat} busy={pending.dialogue === "loading"} onClose={close} onSend={q => generate("dialogue",q)} />}
    <FeedbackModal open={layer === "feedback"} chapter={cur} onClose={close} />
    {layer === "report" && <ReportModal loading={pending.finale === "loading"} failed={pending.finale === "fail"}
      onGenerate={() => generate("finale")} report={report ?? localReport(world,ch,base,god)} model={!!report} onClose={close} />}
  </>;
}
