"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import Markdown from "react-markdown";
import {
  ArrowUp,
  ArrowLeft,
  BookOpen,
  ChevronDown,
  CodeXml,
  FileText,
  Files,
  Lightbulb,
  ListChecks,
  LoaderCircle,
  MessageCircle,
  PanelLeft,
  Paperclip,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Upload,
  X,
  AudioLines,
  Film,
  RefreshCw,
  PenLine,
} from "lucide-react";
import { DEFAULT_SERVER_URL, executeApiCall, type RequestOptions } from "./api";
import type { ApiCallLog, ChatItem, DocumentItem } from "./types";
import { ApiConsoleSection } from "./components/ApiConsoleSection";
import { Brand, CopyButton, Modal } from "./components/Shared";
import { Inspector } from "./components/Inspector";
import type { Inspection, MessageItem } from "./types";
import { Landscape } from "./components/Landscape";

type Panel =
  | "Library"
  | "Settings"
  | "Request log"
  | "Search chats"
  | "Name a chat"
  | "File details";
type Message = Pick<MessageItem, "role" | "content" | "inspection">;
const prompts = [
  {
    label: "Summarize",
    icon: FileText,
    text: "Summarize the main points in my sources.",
  },
  {
    label: "Key insights",
    icon: Lightbulb,
    text: "What are the most important insights from these sources?",
  },
  {
    label: "Study questions",
    icon: ListChecks,
    text: "Create five study questions based on my sources.",
  },
];
const states = {
  DONE: "Ready",
  QUEUED: "Queued",
  PROCESSING: "Indexing",
  FAILED: "Failed",
};
const pending = (d: DocumentItem) =>
  d.status === "QUEUED" || d.status === "PROCESSING";
const message = (e: unknown) =>
  e instanceof Error ? e.message : "Something went wrong. Please try again.";

export default function Home() {
  const [host, setHost] = useState(DEFAULT_SERVER_URL);
  return <Workspace key={host} host={host} changeHost={setHost} />;
}

function Workspace({
  host,
  changeHost,
}: {
  host: string;
  changeHost: (host: string) => void;
}) {
  const [chats, setChats] = useState<ChatItem[]>([]);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [active, setActive] = useState("");
  const [links, setLinks] = useState<string[]>([]);
  const [lines, setLines] = useState<Message[]>([]);
  const [topK, setTopK] = useState(5);
  const [draft, setDraft] = useState("");
  const [operation, setOperation] = useState("");
  const [error, setError] = useState("");
  const [online, setOnline] = useState<boolean | null>(null);
  const [syncError, setSyncError] = useState("");
  const [panel, setPanel] = useState<Panel | null>(null);
  const [details, setDetails] = useState<DocumentItem>();
  const [filter, setFilter] = useState("");
  const [logs, setLogs] = useState<ApiCallLog[]>([]);
  const [collapsed, setCollapsed] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const syncId = useRef(0);
  const busy = !!operation;
  const title = chats.find((c) => c.id === active)?.title || "New chat";
  const sources = docs.filter((d) => links.includes(d.id));
  const indexing = docs.some(pending);
  const waiting = sources.some(pending);
  const open = (value: Panel | null) => {
    setPanel(value);
    setFilter("");
    setDrawer(false);
    setError("");
  };

  const call = useCallback(
    async <T,>(endpoint: string, options: RequestOptions = {}) => {
      const result = await executeApiCall(
        host,
        "/api/" + endpoint,
        options,
        (log) => setLogs((old) => [log, ...old].slice(0, 50)),
      );
      const data = result.data as {
        success?: boolean;
        message?: string;
        error?: string;
      } | null;
      if (!result.ok || !data?.success) {
        throw new Error(
          data?.message ||
            (result.status === 0
              ? "Could not reach the server. Open Settings to check your connection."
              : "Unexpected server response. Check the request log in Settings."),
        );
      }
      return data as T;
    },
    [host],
  );

  const refresh = useCallback(async () => {
    const id = ++syncId.current;
    let connected = false;
    try {
      await call("health");
      connected = true;
      if (id !== syncId.current) return;
      setOnline(true);
      const [list, files] = await Promise.all([
        call<{ chats: ChatItem[] }>("chats"),
        call<{ documents: DocumentItem[] }>("documents"),
      ]);
      if (id !== syncId.current) return;
      setChats(list.chats);
      setDocs(files.documents);
      setSyncError("");
    } catch (e) {
      if (id !== syncId.current) return;
      setSyncError(message(e));
      setOnline(connected);
    }
  }, [call]);

  useEffect(() => {
    const timer = setTimeout(refresh, 0);
    return () => clearTimeout(timer);
  }, [refresh]);
  useEffect(() => {
    if (!indexing && !syncError) return;
    let stopped = false;
    const poll = async () => {
      await refresh();
      if (!stopped) timer = setTimeout(poll, 5000);
    };
    let timer = setTimeout(poll, 5000);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [indexing, syncError, refresh]);
  useEffect(() => {
    end.current?.scrollIntoView({ block: "end" });
  }, [lines, operation]);
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 761px)");
    const closeDrawer = () => setDrawer(false);
    desktop.addEventListener("change", closeDrawer);
    function shortcuts(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawer(false);
      if (
        (e.ctrlKey || e.metaKey) &&
        e.key.toLowerCase() === "k" &&
        !busy &&
        !panel
      ) {
        e.preventDefault();
        open("Search chats");
      }
    }
    window.addEventListener("keydown", shortcuts);
    return () => {
      window.removeEventListener("keydown", shortcuts);
      desktop.removeEventListener("change", closeDrawer);
    };
  }, [busy, panel]);

  async function run(label: string, task: () => Promise<void>) {
    if (busy) return;
    setOperation(label);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(message(e));
    } finally {
      setOperation("");
    }
  }
  function switchChat(id = "", messages: Message[] = [], ids: string[] = []) {
    open(null);
    setActive(id);
    setLines(messages);
    setLinks(ids);
    setDraft("");
  }
  function selectChat(id: string) {
    void run("Opening chat", async () => {
      const { chat } = await call<{ chat: ChatItem }>(
        "chats/" + encodeURIComponent(id),
      );
      switchChat(
        id,
        chat.messages,
        chat.chatDocuments?.map((l) => l.documentId),
      );
    });
  }
  async function createChat(title: string) {
    const { chat } = await call<{ chat: ChatItem }>("chats", {
      method: "POST",
      body: { title },
    });
    setChats((old) => [chat, ...old]);
    return chat.id;
  }
  function attach(doc: DocumentItem) {
    void run("Adding file", async () => {
      const id = active || (await createChat(doc.name.slice(0, 40)));
      if (!active) setActive(id);
      await call("chats/" + encodeURIComponent(id) + "/documents", {
        method: "POST",
        body: { documentId: doc.id },
      });
      setLinks((old) => [...old, doc.id]);
      open(null);
    });
  }
  function upload(file?: File) {
    if (!file) return;
    void run("Uploading " + file.name, async () => {
      if (file.size > 50 * 1024 * 1024)
        throw new Error("Choose a file smaller than 50 MiB.");
      if (!file.size) throw new Error("This file is empty.");
      const body = new FormData();
      body.append("document", file);
      const result = await call<{ chatId: string; documentId: string }>(
        active ? "upload/chat/" + encodeURIComponent(active) : "upload",
        { method: "POST", body, isFormData: true },
      );
      setActive(result.chatId);
      setLinks((old) => [...old, result.documentId]);
      open(null);
      await refresh();
    });
  }
  function send() {
    const text = draft.trim();
    if (!text || busy || waiting) return;
    if (
      !active &&
      online &&
      !syncError &&
      !docs.some((d) => d.status === "DONE")
    ) {
      open("Library");
      return;
    }
    void run("Thinking", async () => {
      const response = await call<{ answer: string; chatId: string; inspection?: Inspection }>(
        active ? "chat/" + encodeURIComponent(active) : "chat",
        { method: "POST", body: { message: text, topK } },
      );
      setLines((old) => [
        ...old,
        { role: "USER", content: text },
        { role: "ASSISTANT", content: response.answer, inspection: response.inspection },
      ]);
      if (!active) {
        setActive(response.chatId);
        setLinks(docs.filter((d) => d.status === "DONE").map((d) => d.id));
        void refresh();
      }
      setDraft("");
    });
  }
  const chatList = (query: string) =>
    chats
      .filter((c) => c.title.toLowerCase().includes(query.toLowerCase()))
      .map((c) => (
        <button
          className={"navItem " + (c.id === active ? "selected" : "")}
          key={c.id}
          disabled={busy}
          onClick={() => selectChat(c.id)}
        >
          <MessageCircle />
          <span>{c.title}</span>
        </button>
      ));
  const sending = operation === "Thinking";
  const conversation = !!lines.length || sending;
  const notice = error || (online && syncError) || "";
  const issue = notice && (
    <div role="alert" className="notice">
      {notice}
      <button
        className="icon"
        aria-label={error ? "Dismiss" : "Retry"}
        onClick={() => (error ? setError("") : refresh())}
      >
        {error ? <X /> : <RefreshCw />}
      </button>
    </div>
  );

  return (
    <div
      className={
        `shell ` + (collapsed ? "compact " : "") + (drawer ? "drawer" : "")
      }
    >
      {drawer && (
        <button
          aria-label="Close menu"
          className="shade"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside>
        <div className="row">
          <Brand />
          <button
            className="icon"
            aria-label="Collapse sidebar"
            onClick={() => {
              setCollapsed(true);
              setDrawer(false);
            }}
          >
            <PanelLeft />
          </button>
        </div>
        <button
          className="solid new"
          disabled={busy}
          onClick={() => {
            switchChat();
            editor.current?.focus();
          }}
        >
          <Plus />
          New chat
        </button>
        <button
          className="navItem"
          disabled={busy}
          onClick={() => open("Search chats")}
        >
          <Search />
          Search chats<kbd>Ctrl K</kbd>
        </button>
        <button
          className="navItem"
          disabled={busy}
          onClick={() => open("Library")}
        >
          <Files />
          File library<span className="count">{docs.length}</span>
        </button>
        <div className="row recent">
          Recent chats
          <button
            className="icon"
            title="Create a named chat"
            aria-label="Create a named chat"
            disabled={busy}
            onClick={() => open("Name a chat")}
          >
            <PenLine />
          </button>
        </div>
        <div className="chatList">
          {chatList("")}
          {!chats.length && (
            <p className="quiet">
              {online === false
                ? "Connect to load your chats."
                : "Your chats will appear here."}
            </p>
          )}
        </div>
        <div className="asideBottom">
          <Link className="navItem" href="/api-reference">
            <CodeXml />
            API reference
          </Link>
          <button
            className="navItem"
            disabled={busy}
            onClick={() => open("Settings")}
          >
            <Settings2 />
            Settings
          </button>
        </div>
      </aside>
      <main className="workspace" inert={drawer}>
        <header className="top">
          <button
            className="icon reveal"
            aria-label="Open sidebar"
            onClick={() => {
              setCollapsed(false);
              setDrawer(window.innerWidth <= 760);
            }}
          >
            <PanelLeft />
          </button>
          <span className="title">{title}</span>
          <button
            disabled={busy}
            className="connection"
            onClick={() => open("Settings")}
          >
            <i className={online === null ? "" : online ? "on" : "off"} />
            {online === null ? "Connecting" : online ? "Connected" : "Offline"}
          </button>
          <button
            className="icon mobile"
            disabled={busy}
            aria-label="New chat"
            onClick={() => switchChat()}
          >
            <Plus />
          </button>
        </header>
        <section className={conversation ? "stage conversation" : "stage"}>
          {conversation ? (
            <div className="history">
              <div className="column" role="log">
                {[
                  ...lines,
                  ...(sending ? [{ role: "USER" as const, content: draft }] : []),
                ].map((m, i) =>
                  m.role === "USER" ? (
                    <div key={i} className="userLine">
                      {m.content}
                    </div>
                  ) : (
                    <article key={i}>
                      <div className="assistant">
                        <Sparkles />
                        Folio
                      </div>
                      <div className="answer">
                        <Markdown skipHtml components={{ img: () => null }}>
                          {m.content}
                        </Markdown>
                      </div>
                      {m.inspection && <Inspector data={m.inspection} />}
                      <CopyButton value={m.content} label="Copy answer" />
                    </article>
                  ),
                )}
                {sending && (
                  <div className="assistant">
                    <LoaderCircle className="spin" />
                    Reading your sources&hellip;
                  </div>
                )}
                <div ref={end} />
              </div>
            </div>
          ) : (
            <div className="hero">
              <Landscape />
              <h1>
                {sources.length
                  ? "What would you like to know?"
                  : "Ask your files anything"}
              </h1>
              <p>
                {sources.length
                  ? "Ask about your sources or add another file."
                  : "Upload a file or choose from your library to get started."}
              </p>
            </div>
          )}
          <div className="column composerWrap">
            {!panel && issue}
            <div
              className={"composer " + (drag ? "drag" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                setDrag(true);
              }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                upload(e.dataTransfer.files[0]);
              }}
            >
              {!!sources.length && (
                <div className="sources">
                  {sources.map((d) => (
                    <button
                      key={d.id}
                      disabled={busy}
                      onClick={() => open("Library")}
                    >
                      <FileText />
                      <span>{d.name}</span>
                      {d.status !== "DONE" && states[d.status]}
                    </button>
                  ))}
                </div>
              )}
              <textarea
                ref={editor}
                rows={2}
                aria-label="Question"
                placeholder={
                  drag
                    ? "Drop a file here"
                    : "Ask a question about your files..."
                }
                value={sending ? "" : draft}
                disabled={busy}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (
                    e.key === "Enter" &&
                    !e.shiftKey &&
                    !e.nativeEvent.isComposing
                  ) {
                    e.preventDefault();
                    send();
                  }
                }}
              />
              <div className="tools">
                <input
                  hidden
                  ref={input}
                  type="file"
                  onChange={(e) => {
                    upload(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <button
                  className="attach"
                  disabled={busy}
                  onClick={() => input.current?.click()}
                >
                  <Paperclip />
                  Attach file
                </button>
                <button
                  className="scope"
                  disabled={busy}
                  onClick={() => open("Library")}
                >
                  <BookOpen />
                  {active ? "Sources" : "All files"}
                  <ChevronDown />
                </button>
                <label className="topK" title="Maximum passages to retrieve for the next question">
                  Top K
                  <select value={topK} disabled={busy} onChange={e => setTopK(Number(e.target.value))}>
                    {Array.from({ length: 10 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}
                  </select>
                </label>
                <button
                  className="send"
                  disabled={!draft.trim() || busy || waiting}
                  aria-label="Send question"
                  onClick={send}
                >
                  {busy || waiting ? (
                    <LoaderCircle className="spin" />
                  ) : (
                    <ArrowUp />
                  )}
                </button>
              </div>
            </div>
            <div aria-live="polite" className="feedback">
              {(!sending && operation) ||
                (waiting
                  ? "Indexing your file. You can draft a question while you wait."
                  : sources.some((d) => d.status === "FAILED")
                    ? "A file failed to index. Try uploading it again."
                    : "")}
            </div>
            {!conversation && !busy && !waiting && (
              <div className="prompts">
                {prompts.map((p) => (
                  <button
                    key={p.label}
                    onClick={() => {
                      setDraft(p.text);
                      editor.current?.focus();
                    }}
                  >
                    <p.icon />
                    {p.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>
      </main>

      {panel && (
        <Modal
          title={panel}
          close={() => setPanel(null)}
          wide={panel === "Request log"}
        >
          {panel === "Settings" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const value = String(new FormData(e.currentTarget).get("host"))
                  .trim()
                  .replace(/\/+$/, "");
                if (!/^https?:\/\//i.test(value)) {
                  setError("Use an HTTP or HTTPS address.");
                  return;
                }
                if (host === value) void refresh();
                changeHost(value);
                open(null);
              }}
            >
              <label>
                Server address
                <input
                  className="field"
                  name="host"
                  type="url"
                  defaultValue={host}
                  required
                />
              </label>
              <p className="quiet">
                Use a trusted server. Switching servers resets this workspace
                until you reload the page.
              </p>
              <div className="row">
                <button
                  type="button"
                  className="outline"
                  onClick={() => open("Request log")}
                >
                  <CodeXml />
                  Request log
                </button>
                <button className="solid">Connect</button>
              </div>
            </form>
          )}
          {panel === "Request log" && (
            <ApiConsoleSection logs={logs} onClearLogs={() => setLogs([])} />
          )}
          {panel === "Name a chat" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const name = String(
                  new FormData(e.currentTarget).get("name"),
                ).trim();
                if (name)
                  void run("Creating chat", async () =>
                    switchChat(await createChat(name)),
                  );
              }}
            >
              <input
                name="name"
                className="field"
                aria-label="Chat name"
                placeholder="Chat name"
                required
              />
              <button disabled={busy} className="solid">
                Create chat
              </button>
            </form>
          )}
          {(panel === "Search chats" || panel === "Library") && (
            <input
              autoFocus
              className="field"
              placeholder={
                panel === "Library" ? "Search files" : "Search chats"
              }
              aria-label={panel === "Library" ? "Search files" : "Search chats"}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
          )}
          {panel === "Search chats" &&
            (chatList(filter).length ? (
              chatList(filter)
            ) : (
              <p className="quiet">No matching chats.</p>
            ))}
          {panel === "Library" && (
            <>
              <button
                disabled={busy}
                className="dropzone"
                onClick={() => input.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  upload(e.dataTransfer.files[0]);
                }}
              >
                <Upload />
                Upload a file
                <small>
                  PDF, Office, text, audio or video &middot; 50 MiB max
                </small>
              </button>
              <div className="row">
                <span className="quiet">
                  {active
                    ? "Add files to this chat"
                    : "Choose a file to start a chat"}
                </span>
                <button
                  className="icon"
                  onClick={refresh}
                  title="Refresh files"
                  aria-label="Refresh files"
                >
                  <RefreshCw />
                </button>
              </div>
              {docs
                .filter((d) =>
                  d.name.toLowerCase().includes(filter.toLowerCase()),
                )
                .map((d) => (
                  <div className="fileRow" key={d.id}>
                    {d.filetype.startsWith("video") ? (
                      <Film />
                    ) : d.filetype.startsWith("audio") ? (
                      <AudioLines />
                    ) : (
                      <FileText />
                    )}
                    <button
                      className="filename"
                      disabled={busy}
                      onClick={() =>
                        run("Opening file", async () => {
                          const { document } = await call<{
                            document: DocumentItem;
                          }>("documents/" + encodeURIComponent(d.id));
                          setDetails(document);
                          setPanel("File details");
                        })
                      }
                    >
                      <span>{d.name}</span>
                      <small>
                        {states[d.status]} &middot; {d._count?.chunks || 0}{" "}
                        chunks
                      </small>
                    </button>
                    {links.includes(d.id) ? (
                      <small>Added</small>
                    ) : (
                      d.status === "DONE" && (
                        <button
                          className="outline"
                          disabled={busy}
                          onClick={() => attach(d)}
                        >
                          {active ? "Add" : "Chat"}
                        </button>
                      )
                    )}
                  </div>
                ))}
              {!docs.some((d) =>
                d.name.toLowerCase().includes(filter.toLowerCase()),
              ) && (
                <p className="quiet">
                  {filter
                    ? "No matching files."
                    : "No files yet. Upload one to begin."}
                </p>
              )}
            </>
          )}
          {panel === "File details" && details && (
            <>
              <button className="outline" onClick={() => setPanel("Library")}>
                <ArrowLeft />
                Library
              </button>
              <h3>{details.name}</h3>
              <p>
                {states[details.status]} &middot; {details.chunks?.length}{" "}
                chunks
              </p>
              <details>
                <summary>File metadata</summary>
                <pre>{JSON.stringify(details, null, 2)}</pre>
              </details>
            </>
          )}
          {busy && <p role="status">{operation}&hellip;</p>}
          {issue}
        </Modal>
      )}
    </div>
  );
}
