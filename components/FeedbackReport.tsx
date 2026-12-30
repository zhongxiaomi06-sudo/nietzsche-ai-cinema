"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useI18n } from "@/lib/i18n";
import { displayFeedback, validScore, type Fb } from "@/lib/input";
import { DRAFT_KEY } from "@/lib/session";
import type { Report } from "@/lib/ai";
import { useFocus } from "./useFocus";

const roles = ["哲学入门者", "学生/研究者", "爱好者", "创作者/产品人", "其他"];
const blank = { role: roles[0], score: 0, text: "" };
function readDraft(): typeof blank {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) ?? "null");
    if (d && roles.includes(d.role) && validScore(d.score) && typeof d.text === "string" && d.text.length <= 500) return d;
  } catch {}
  return blank;
}

export function FeedbackModal({open, chapter, onClose}: {open: boolean; chapter: number; onClose: () => void}) {
  const {t} = useI18n();
  const ref = useFocus<HTMLDivElement>(open, onClose);
  const [draft, setDraft] = useState(readDraft);
  const [message, setMessage] = useState("");
  const [wall, setWall] = useState<Fb[] | null>(null);
  const [wallError, setWallError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(true);
  const lock = useRef(false);
  const reading = useRef<AbortController | null>(null);
  const change = (patch: Partial<typeof draft>) => {
    setDraft(prev => ({...prev, ...patch}));
    setMessage("");
  };
  useEffect(() => {
    try {
      if (draft === blank) return;
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      setSaved(true);
    } catch { setSaved(false); }
  }, [draft]);
  const load = useCallback(async () => {
    reading.current?.abort();
    const ctl = new AbortController();
    reading.current = ctl;
    setWallError(false);
    try {
      const response = await fetch("/api/feedback", {cache:"no-store", signal: AbortSignal.any([ctl.signal, AbortSignal.timeout(7500)])});
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error();
      if (!ctl.signal.aborted) setWall(displayFeedback(data));
    } catch { if (!ctl.signal.aborted) setWallError(true); }
  }, []);
  useEffect(() => {
    if (open) void load();
    return () => reading.current?.abort();
  }, [open, load]);

  const submit = async () => {
    if (lock.current) return;
    if (!draft.text.trim()) { setMessage(t("fb.needText")); return; }
    lock.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/feedback", {
        method: "POST", headers: {"Content-Type":"application/json"}, signal: AbortSignal.timeout(8500),
        body: JSON.stringify({...draft, text:draft.text.trim(), chapter}),
      });
      if (!response.ok || (await response.json()).ok !== true) throw new Error();
      setDraft(blank);
      try { localStorage.removeItem(DRAFT_KEY); } catch { setSaved(false); }
      setMessage("已提交反馈。");
      void load();
    } catch {
      setMessage("未确认提交成功，草稿已保留。请检查反馈墙后重试。");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  if (!open) return null;
  return <div className="modal show" onClick={e => e.target === e.currentTarget && onClose()}>
    <div className="m-box" ref={ref} role="dialog" aria-modal="true" aria-label="读者反馈">
      <button className="modal-close" aria-label="关闭" onClick={onClose}>✕</button>
      <h3>{t("fb.title")}</h3>
      <p className="m-sub">提交后将在反馈墙公开，请勿填写隐私信息。草稿仅保存在本机。</p>
      <div className="fb-form">
        <label htmlFor="fb-role">{t("fb.role")}</label>
        <select id="fb-role" value={draft.role} disabled={busy} onChange={e => change({role:e.target.value})}>
          {roles.map(role => <option key={role}>{role}</option>)}
        </select>
        <label>{t("fb.score")}</label>
        <div className="fb-stars">
          {[1,2,3,4,5].map(v => <button key={v} className={v <= draft.score ? "on":""} disabled={busy} aria-label={v+" 星"}
            aria-pressed={v === draft.score} onClick={() => change({score:v === draft.score ? 0 : v})}>★</button>)}
        </div>
        <label htmlFor="fb-text">{t("fb.text")}</label>
        <textarea id="fb-text" data-focus maxLength={500} value={draft.text} disabled={busy}
          onChange={e => change({text:e.target.value})} placeholder={t("fb.placeholder")} />
        <div className="actions">
          <button className="btn fork" onClick={submit} disabled={busy}>{busy ? "提交中…" : t("fb.submit")}</button>
          <button className="btn" onClick={load}>{t("fb.wall")}</button>
        </div>
        {message && <p role="status">{message}</p>}
        {!saved && <p role="alert">本机存储不可用，刷新可能丢失草稿。</p>}
      </div>
      {wallError && <p className="m-sub" role="status">反馈墙暂不可用，可稍后重试。</p>}
      <div className="fb-wall">
        {wall?.length === 0 && !wallError && <p>{t("fb.empty")}</p>}
        {wall?.map((f,i) => <div className="fb-item" key={i}>
          <div className="fb-meta">{f.role} · {"★".repeat(f.score)}{"☆".repeat(5-f.score)}</div>
          <div className="fb-text">{f.text}</div>
        </div>)}
      </div>
    </div>
  </div>;
}

export function ReportModal({loading, failed, report, model, onClose, onGenerate}: {
  loading:boolean; failed:boolean; report:Report; model:boolean; onClose:()=>void; onGenerate:()=>void;
}) {
  const ref = useFocus<HTMLDivElement>(true, onClose);
  return <div className="modal show" onClick={e => e.target === e.currentTarget && onClose()}>
    <div className="m-box" ref={ref} role="dialog" aria-modal="true" aria-label="终幕复盘">
      <button className="modal-close" aria-label="关闭" onClick={onClose}>✕</button>
      <h3 className="rep-title">{report.title || "终幕复盘"}</h3>
      <p className="source-tag">{model ? "模型生成" : "本地规则"} · 虚构思想实验</p>
      <div className="rep-summary">{report.summary}</div>
      {report.themes?.slice(0,5).map((th,i) => <div className="rep-theme" key={i}><b>{th.name}</b><span>{th.note}</span></div>)}
      {report.why && <p className="rep-line">{report.why}</p>}
      {report.forkMeaning && <p className="rep-line">{report.forkMeaning}</p>}
      {report.recur && <p className="rep-line">{report.recur}</p>}
      {(report.ending || report.closing) && <div className="rep-closing">{[report.ending,report.closing].filter(Boolean).join(" — ")}</div>}
      {failed && <p role="status">模型不可用或内容不完整，已切回本地复盘。</p>}
      <button className="btn" disabled={loading} onClick={onGenerate}>{loading ? "生成中…" : "请求模型复盘"}</button>
    </div>
  </div>;
}
