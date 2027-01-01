import { part } from "../../internal/parts";
import {
  useLayoutEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useLatestRef } from "../../internal/useLatestRef";
import { useAutoConfig } from "../../core/AutoConfigProvider";
import { useLibraryStyles } from "../../core/dev";
import { useChatScroll } from "./useChatScroll";
import {
  VirtualChatMessages,
  type VirtualChatHandle,
} from "./VirtualChatMessages";
import type { AutoChatLabels, AutoChatMessage, AutoChatProps } from "./types";
import "./chat.css";
export type * from "./types";

const defaultLabels: Required<AutoChatLabels> = {
  conversation: "Conversation",
  empty: "Start a conversation",
  placeholder: "Write a message…",
  composer: "Message",
  send: "Send",
  stop: "Stop",
  sending: "Sending…",
  generating: "Generating…",
  latest: "Back to latest",
  loadOlder: "Load earlier messages",
  loading: "Loading…",
  sendError: "Message could not be sent. Try again.",
  previousSendError: "The previous message could not be sent.",
  loadError: "Earlier messages could not be loaded. Try again.",
  user: "You",
  assistant: "Assistant",
  system: "System",
  tool: "Tool",
  error: "Error",
};

export function AutoChat<T extends AutoChatMessage>(props: AutoChatProps<T>) {
  // React stringifies keys. Keep numeric, string and omitted IDs distinct.
  const id = props.conversationKey;
  return <ChatContent key={`${typeof id}:${String(id)}`} {...props} />;
}

function ChatContent<T extends AutoChatMessage>({
  messages,
  renderMessage,
  renderActions,
  header,
  footer,
  empty,
  height = "100%",
  classNames,
  styles,
  className = "",
  style,
  size,
  density,
  messageLayout = "role",
  labels: overrides,
  autoFollow = true,
  virtual = false,
  estimatedMessageHeight = 120,
  overscan = 6,
  composer = true,
  value,
  defaultValue = "",
  onValueChange,
  onSend,
  onSendError,
  onStop,
  generating = false,
  disabled = false,
  sendOnEnter = true,
  composerExtra,
  hasMore = false,
  loadingOlder = false,
  loadOlderThreshold,
  onLoadOlder,
  onLoadError,
  ref,
}: AutoChatProps<T>) {
  const services = useAutoConfig();
  useLibraryStyles();
  const labels = Object.fromEntries(
    Object.entries(defaultLabels).map(([key, fallback]) => [
      key,
      overrides?.[key as keyof AutoChatLabels] ??
        services.t(`chat.${key}`, fallback),
    ]),
  ) as unknown as Required<AutoChatLabels>;
  const [local, setLocal] = useState(defaultValue);
  const draft = value ?? local;
  const draftRef = useLatestRef(draft);
  // A later draft may contain the exact same text as the submitted one.
  const draftRevision = useRef(0);
  const [sendFailure, setSendFailure] = useState<"current" | "previous" | null>(
    null,
  );
  useLayoutEffect(() => {
    draftRevision.current++;
    setSendFailure(null);
  }, [value]);
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const pendingSend = useRef(false);
  const pendingLoad = useRef(false);
  const inHistoryZone = useRef(false);
  const alive = useRef(true);
  const composing = useRef(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const errorId = useId();
  const historyErrorId = useId();
  const virtualList = useRef<VirtualChatHandle>(null);
  // Destructured so the Compiler sees plain handlers and values here; the
  // element and follow refs only feed ref attributes and the virtual list.
  const {
    viewport: viewportRef,
    content: contentRef,
    following: followingRef,
    showLatest,
    scrollToBottom,
    onScroll,
    pause,
  } = useChatScroll(autoFollow, virtual);
  useLayoutEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  useImperativeHandle(ref, () => ({
    scrollToBottom,
    scrollToMessage: (id) => {
      const index = messages.findIndex((message) => message.id === id);
      if (index < 0) return false;
      pause();
      if (virtual) virtualList.current?.scrollToIndex(index);
      else {
        const row = contentRef.current?.children[index];
        const el = viewportRef.current;
        if (row && el)
          el.scrollTop +=
            row.getBoundingClientRect().top - el.getBoundingClientRect().top;
      }
      return true;
    },
    focusComposer: () => editor.current?.focus(),
    getScrollElement: () => viewportRef.current,
  }));

  const change = (next: string) => {
    draftRevision.current++;
    if (value === undefined) {
      draftRef.current = next;
      setLocal(next);
    }
    onValueChange?.(next);
    setSendFailure(null);
  };
  const submit = async () => {
    if (
      !onSend ||
      disabled ||
      generating ||
      pendingSend.current ||
      !draftRef.current.trim()
    )
      return;
    const submitted = draftRef.current;
    const revision = draftRevision.current;
    pendingSend.current = true;
    setSending(true);
    setSendFailure(null);
    try {
      await onSend(submitted);
      if (alive.current && draftRevision.current === revision) change("");
    } catch (error) {
      if (alive.current) {
        setSendFailure(
          draftRevision.current === revision ? "current" : "previous",
        );
        onSendError?.(error);
      }
    } finally {
      pendingSend.current = false;
      if (alive.current) setSending(false);
    }
  };
  const loadOlder = async () => {
    if (!onLoadOlder || pendingLoad.current || loadingOlder) return;
    pendingLoad.current = true;
    setLoading(true);
    setLoadFailed(false);
    pause();
    try {
      await onLoadOlder();
    } catch (error) {
      if (alive.current) {
        setLoadFailed(true);
        onLoadError?.(error);
      }
    } finally {
      pendingLoad.current = false;
      if (alive.current) setLoading(false);
    }
  };

  const renderRow = (message: T, index: number) => (
    <article
      key={message.id}
      data-chat-id={message.id}
      {...part({ classNames, styles }, "message", "auto-chat-message")}
      data-role={message.role}
      aria-busy={message.streaming || undefined}
    >
      {message.avatar != null && (
        <div className="auto-chat-avatar">{message.avatar}</div>
      )}
      <div className="auto-chat-message-main">
        <div className="auto-chat-message-meta">
          <strong>{message.author ?? labels[message.role]}</strong>
          {message.meta}
          {message.streaming && (
            <span
              className="auto-chat-streaming"
              aria-label={labels.generating}
            >
              ●
            </span>
          )}
        </div>
        <div
          {...part({ classNames, styles }, "body", "auto-chat-message-body")}
        >
          {renderMessage ? (
            renderMessage(message, { index })
          ) : typeof message.content === "string" ? (
            <div className="auto-chat-text">{message.content}</div>
          ) : (
            message.content
          )}
        </div>
        {renderActions && (
          <div className="auto-chat-message-actions">
            {renderActions(message, { index })}
          </div>
        )}
      </div>
    </article>
  );

  return (
    <section
      {...part(
        { classNames, styles },
        "root",
        `auto-root auto-chat ${className}`.trim(),
        { height, ...style },
      )}
      data-size={size ?? services.size}
      data-density={density ?? services.density}
      data-message-layout={messageLayout}
      aria-label={labels.conversation}
    >
      {header != null && (
        <header {...part({ classNames, styles }, "header", "auto-chat-header")}>
          {header}
        </header>
      )}
      <div className="auto-chat-history-shell">
        <div
          ref={viewportRef}
          {...part({ classNames, styles }, "history", "auto-chat-history")}
          role="log"
          aria-label={labels.conversation}
          aria-live="off"
          tabIndex={0}
          onScroll={(event) => {
            const atBottom = onScroll();
            const nearTop =
              loadOlderThreshold !== undefined &&
              loadOlderThreshold >= 0 &&
              !atBottom &&
              event.currentTarget.scrollTop <= loadOlderThreshold;
            const entered = nearTop && !inHistoryZone.current;
            inHistoryZone.current = nearTop;
            if (entered && hasMore && !loadFailed) void loadOlder();
          }}
          onWheel={(event) => {
            if (event.deltaY < 0) pause();
          }}
        >
          {hasMore && onLoadOlder && (
            <div className="auto-chat-history-start">
              <button
                data-rac-button=""
                type="button"
                onClick={() => {
                  void loadOlder();
                }}
                aria-describedby={loadFailed ? historyErrorId : undefined}
                disabled={loading || loadingOlder}
              >
                {loading || loadingOlder ? labels.loading : labels.loadOlder}
              </button>
            </div>
          )}
          {!messages.length && (
            <div className="auto-chat-empty">{empty ?? labels.empty}</div>
          )}
          {virtual ? (
            <VirtualChatMessages
              ref={virtualList}
              messages={messages}
              viewport={viewportRef}
              content={contentRef}
              following={followingRef}
              autoFollow={autoFollow}
              estimate={Math.max(24, estimatedMessageHeight)}
              overscan={Math.max(0, overscan)}
              renderRow={renderRow}
            />
          ) : (
            <div ref={contentRef} className="auto-chat-messages">
              {messages.map(renderRow)}
            </div>
          )}
        </div>
        {/* Keep retry feedback out of the anchored scroll content. */}
        {loadFailed && (
          <p id={historyErrorId} className="auto-error" role="alert">
            {labels.loadError}
          </p>
        )}
        {showLatest && (
          <div className="auto-chat-latest-bar">
            <button
              data-rac-button=""
              type="button"
              className="auto-chat-latest"
              onClick={scrollToBottom}
            >
              {labels.latest} ↓
            </button>
          </div>
        )}
      </div>
      <div className="auto-chat-status" role="status">
        {generating ? labels.generating : sending ? labels.sending : ""}
      </div>
      {composer && onSend && (
        <form
          {...part({ classNames, styles }, "composer", "auto-chat-composer")}
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <textarea
            ref={editor}
            rows={3}
            value={draft}
            disabled={disabled}
            aria-label={labels.composer}
            placeholder={labels.placeholder}
            aria-describedby={sendFailure === "current" ? errorId : undefined}
            onChange={(event) => change(event.target.value)}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            onKeyDown={(event) => {
              if (
                sendOnEnter &&
                event.key === "Enter" &&
                !event.shiftKey &&
                !event.ctrlKey &&
                !event.altKey &&
                !event.metaKey &&
                !composing.current &&
                !event.nativeEvent.isComposing &&
                event.keyCode !== 229
              ) {
                event.preventDefault();
                void submit();
              }
            }}
          />
          {sendFailure && (
            <p id={errorId} className="auto-error" role="alert">
              {sendFailure === "current"
                ? labels.sendError
                : labels.previousSendError}
            </p>
          )}
          <div className="auto-chat-composer-actions">
            <div>{composerExtra}</div>
            {generating && onStop ? (
              <button
                data-rac-button=""
                type="button"
                onClick={onStop}
                disabled={disabled}
              >
                {labels.stop}
              </button>
            ) : (
              <button
                data-rac-button=""
                type="submit"
                className="auto-primary"
                disabled={disabled || sending || generating || !draft.trim()}
              >
                {sending ? labels.sending : labels.send}
              </button>
            )}
          </div>
        </form>
      )}
      {footer != null && (
        <footer {...part({ classNames, styles }, "footer", "auto-chat-footer")}>
          {footer}
        </footer>
      )}
    </section>
  );
}
