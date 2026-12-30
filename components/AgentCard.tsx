"use client";
import { callTwin } from "@/lib/ai";
import { useFocus } from "./useFocus";
import { useEffect, useRef, useState } from "react";
import type { Agent } from "@/lib/world";
import { useI18n } from "@/lib/i18n";

// Inner-world card for a relation-graph agent — surfaces the deep psyche data,
// plus a "let them speak" CTA that voices one AI line in-character.
export function AgentCard({ agent, chapter, onClose }: { agent: Agent | null; chapter: number; onClose: () => void }) {
  const { t } = useI18n();
  const [voiceState, setVoiceState] = useState<"idle" | "loading" | "done" | "fail">("idle");
  const [line, setLine] = useState("");

  const ref = useFocus<HTMLDivElement>(true, onClose);
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  if (!agent) return null;
  const p = agent.psyche || {};
  const rows: { k: string; label: string; v?: string }[] = [
    { k: "archetype", label: t("psy.archetype"), v: p.archetype },
    { k: "desire", label: t("psy.desire"), v: p.desire },
    { k: "fear", label: t("psy.fear"), v: p.fear },
    { k: "contradiction", label: t("psy.contradiction"), v: p.contradiction },
    { k: "mask", label: t("psy.mask"), v: p.mask },
    { k: "truth", label: t("psy.truth"), v: p.truth },
    { k: "wound", label: t("psy.wound"), v: p.wound },
    { k: "innerConflict", label: t("psy.innerConflict"), v: p.innerConflict },
  ].filter((r) => r.v);

  const speak = async () => {
    setVoiceState("loading");
    setLine("");
    active.current?.abort();
    const job = new AbortController();
    active.current = job;
    const answer = await callTwin("voice", chapter, {}, job.signal, {agentId: agent.id});
    if (job.signal.aborted) return;
    setLine(answer ?? "");
    setVoiceState(answer ? "done" : "fail");
  };

  return (
    <div className="agent-scrim" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} className="agent-card" role="dialog" aria-modal="true">
        <button className="agent-close" onClick={onClose} aria-label="close">
          ✕
        </button>
        <div className="agent-head">
          <div className="agent-initials">{agent.initials || agent.name.slice(0, 1)}</div>
          <div>
            <div className="agent-name">{agent.name}</div>
            <div className="agent-role">{agent.role}</div>
          </div>
        </div>

        {agent.relToN && agent.id !== "nietzsche" && (
          <div className="agent-rel">
            <span>{t("psy.relToN")}</span>
            {agent.relToN}
          </div>
        )}
        {agent.bio && <p className="agent-bio">{agent.bio}</p>}

        {agent.traits && agent.traits.length > 0 && (
          <div className="agent-tags">
            {agent.traits.map((x, i) => (
              <span key={i}>{x}</span>
            ))}
          </div>
        )}

        {/* AI voice — let this figure speak one line */}
        <div className="agent-voice">
          <p className="source-tag">角色心理与独白为文学虚构，非原著引文</p>
          {voiceState === "done" && line && (
            <div className="agent-line">
              <span className="agent-quote">“</span>
              {line}
            </div>
          )}
          {voiceState === "fail" && <div className="agent-voice-fail">{t("voice.fail")}</div>}
          <button className="agent-voice-btn" onClick={speak} disabled={voiceState === "loading"}>
            {voiceState === "loading" ? t("voice.loading") : voiceState === "done" ? t("voice.again") : t("voice.cta", { name: agent.name })}
          </button>
        </div>

        <div className="agent-psyche">
          <div className="agent-sec">{t("psy.title")}</div>
          {rows.map((r) => (
            <div className="agent-prow" key={r.k}>
              <b>{r.label}</b>
              <span>{r.v}</span>
            </div>
          ))}
          {agent.voice && (
            <div className="agent-prow">
              <b>{t("psy.voice")}</b>
              <span>{agent.voice}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
