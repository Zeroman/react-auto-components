import { useText, useDemoLog, type Text } from "../i18n";
import { useEffect, useRef, useState } from "react";
import {
  AutoChat,
  type AutoChatHandle,
  type AutoChatMessage,
} from "@zeroman.yang/react-auto-components";

type Msg = AutoChatMessage & { seq: number };

function makeMessages(t: Text, count: number, start = 0): Msg[] {
  return Array.from({ length: count }, (_, i) => {
    const n = start + i;
    const long = n % 89 === 0;
    return {
      id: `m-${n}`,
      seq: n,
      role: n % 2 === 0 ? "user" : "assistant",
      content: long
        ? `${t("Long message #{0}", n)}\n${t("Paragraph").repeat(80)}\n${"🚀".repeat(40)}\n${"x".repeat(2000)}`
        : t("Message #{0}", n),
    };
  });
}

export function ChatStress() {
  const t = useText();
  const chat = useRef<AutoChatHandle>(null);
  const [count, setCount] = useState(10_000);
  const [messages, setMessages] = useState(() => makeMessages(t, 10_000));
  const [session, setSession] = useState(0);
  const [generating, setGenerating] = useState(false);
  const [log, setLog] = useDemoLog();
  const [mounted, setMounted] = useState(0);
  const pending = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const seq = useRef(0);

  const clearTimer = () => {
    if (timer.current) clearInterval(timer.current);
    timer.current = null;
  };
  useEffect(() => () => clearTimer(), []);
  useEffect(() => {
    const el = chat.current?.getScrollElement();
    if (!el) return;
    const measure = () =>
      setMounted(el.querySelectorAll("[data-chat-id]").length);
    measure();
    const obs = new MutationObserver(measure);
    obs.observe(el, { childList: true, subtree: true });
    return () => obs.disconnect();
  }, [session]);

  const reload = (n = count) => {
    clearTimer();
    setGenerating(false);
    // Invalidate outstanding sends without ever reusing a ticket.
    pending.current += 1;
    setMessages(makeMessages(t, n));
    setSession((s) => s + 1);
    setLog("Reloaded {0} messages", n);
  };

  const flood = () => {
    const batch = makeMessages(t, 500, messages.length);
    setMessages((rows) => [...rows, ...batch]);
    setLog("Appended 500 · total {0}", messages.length + 500);
  };

  const stream = () => {
    if (generating) {
      clearTimer();
      setGenerating(false);
      setMessages((rows) =>
        rows.map((row) =>
          row.streaming
            ? {
                ...row,
                streaming: false,
                content: `${row.content} [${t("Stopped")}]`,
              }
            : row,
        ),
      );
      setLog("Stream interrupted");
      return;
    }
    const id = `stream-${++seq.current}`;
    setMessages((rows) => [
      ...rows,
      {
        id,
        seq: rows.length,
        role: "assistant",
        content: "",
        streaming: true,
      },
    ]);
    setGenerating(true);
    let i = 0;
    timer.current = setInterval(() => {
      i += 1;
      setMessages((rows) =>
        rows.map((row) =>
          row.id === id
            ? {
                ...row,
                content: `${row.content}token${i} `,
                streaming: i < 80,
              }
            : row,
        ),
      );
      if (i >= 80) {
        clearTimer();
        setGenerating(false);
        setLog("Stream finished");
      }
    }, 30);
  };

  return (
    <div>
      <header className="page-head">
        <h1>AutoChat</h1>
        <p>
          {t(
            "Test long conversations, streaming replies and drafts across session changes.",
          )}
        </p>
      </header>
      <div className="toolbar">
        <label>
          {t("Messages")}{" "}
          <select
            value={count}
            onChange={(e) => setCount(Number(e.target.value))}
          >
            {[1_000, 10_000, 50_000].map((n) => (
              <option key={n} value={n}>
                {n.toLocaleString("en-US")}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="primary" onClick={() => reload()}>
          {t("Rebuild conversation")}
        </button>
        <button type="button" onClick={flood}>
          {t("Append 500")}
        </button>
        <button type="button" onClick={stream}>
          {generating ? t("Interrupt stream") : t("Start streaming")}
        </button>
        <button
          type="button"
          onClick={() => {
            chat.current?.scrollToBottom();
            setLog("Scrolled to latest");
          }}
        >
          {t("Scroll to latest")}
        </button>
        <span className="metric">{t("{0} mounted messages", mounted)}</span>
      </div>
      <div className="panel chat-frame">
        <AutoChat
          ref={chat}
          height="100%"
          virtual
          estimatedMessageHeight={72}
          overscan={8}
          conversationKey={session}
          messages={messages}
          generating={generating}
          onStop={() => {
            clearTimer();
            setGenerating(false);
            setLog("Stream interrupted");
          }}
          onSend={async (text) => {
            const ticket = ++pending.current;
            setLog("Sending #{0} · {1}", ticket, text.slice(0, 40));
            await new Promise((r) => setTimeout(r, 400 + (ticket % 3) * 200));
            if (ticket !== pending.current) return;
            setMessages((rows) => [
              ...rows,
              {
                id: `user-${Date.now()}-${ticket}`,
                seq: rows.length,
                role: "user",
                content: text,
              },
              {
                id: `bot-${Date.now()}-${ticket}`,
                seq: rows.length + 1,
                role: "assistant",
                content: t("Echo #{0} · {1}", ticket, text),
              },
            ]);
            setLog("Sent #{0}", ticket);
          }}
          onSendError={(err) => setLog("Send failed · {0}", String(err))}
        />
      </div>
      {log && <pre className="log">{log}</pre>}
      <p className="note">
        {t(
          "Send A, rebuild the conversation, send B and type a new draft. Only B should be echoed and the draft should survive.",
        )}
      </p>
    </div>
  );
}
