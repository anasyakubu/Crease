import { useEffect, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import {
  ArrowDown,
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  FolderOpen,
  Layers,
  Plus,
  Search,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import type { Clip } from "@crease/contracts";
import "@fontsource/barlow-condensed/latin-800.css";
import "@fontsource/dm-sans/latin-400.css";
import "@fontsource/dm-sans/latin-700.css";
import { examples } from "./examples";
import Wordmark from "./Wordmark";
import "./style.css";

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...options,
    headers: { "X-Crease-Request": "board", ...options?.headers },
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || data === null)
    throw new Error(data?.error || "The workspace API is unavailable.");
  return data;
}
function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    const old = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      d.close();
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-label={title}
    >
      <header className="modal-head">
        <h2>{title}</h2>
        <button className="icon" onClick={close} aria-label="Close dialog">
          <X />
        </button>
      </header>
      {children}
    </dialog>
  );
}
function SaveForm({ onSave }: { onSave: (c: Clip) => void }) {
  const [file, setFile] = useState<File | null>(null),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [url, setUrl] = useState("");
  useEffect(() => {
    if (!file) {
      setUrl("");
      return;
    }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if (!file && !String(data.get("source")).trim()) {
      setErr("Choose a section image or enter its source URL.");
      return;
    }
    if (file && file.size > 10485760) {
      setErr("Choose an image under 10 MB.");
      return;
    }
    if (file) data.set("image", file);
    else data.delete("image");
    if (!data.get("preferred")) data.delete("preferred");
    setBusy(true);
    setErr("");
    try {
      onSave(await request<Clip>("/api/clips", { method: "POST", body: data }));
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>
        <p>
          Save a section screenshot for a visual breakdown and a ready-to-copy
          prompt.
        </p>
        <label className="upload">
          {url ? <img src={url} alt="Selected section" /> : <Upload />}
          <span>{file ? file.name : "Choose a section image"}</span>
          <small>JPG, PNG or WebP · up to 10 MB</small>
          <input
            type="file"
            name="image"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
        </label>
        <label>
          Reference title
          <input
            name="title"
            required
            maxLength={120}
            placeholder="e.g. Studio portfolio hero"
          />
        </label>
        <label>
          Source URL
          <input
            name="source"
            type="url"
            placeholder="https://"
            maxLength={2048}
          />
          <small>
            Links from Dribbble, Pinterest or any website. URL-only capture
            requires ScreenshotOne.
          </small>
        </label>
        <div className="pair">
          <label>
            Section
            <select name="section">
              {[
                "Hero",
                "Gallery",
                "Case study",
                "Navigation",
                "About",
                "Contact",
                "Full page",
                "Other",
              ].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label>
            Analyze with
            <select name="preferred">
              <option value="">Automatic fallback</option>
              <option value="openai">OpenAI first</option>
              <option value="anthropic">Anthropic first</option>
              <option value="deepseek">DeepSeek first</option>
            </select>
          </label>
        </div>
        <label>
          Design notes <small>(optional)</small>
          <textarea
            name="notes"
            maxLength={4000}
            rows={2}
            placeholder="Details to pay attention to…"
          />
        </label>
      </fieldset>
      {err && (
        <p role="alert" className="error">
          {err}
        </p>
      )}
      <button className="primary" disabled={busy}>
        <Sparkles size={16} />
        {busy ? "Saving and analyzing…" : "Save & analyze"}
      </button>
    </form>
  );
}
function Detail({
  clip,
  update,
}: {
  clip: Clip;
  update: (clip: Clip) => void;
}) {
  const [tab, setTab] = useState("Breakdown"),
    [msg, setMsg] = useState(""),
    [busy, setBusy] = useState(false);
  const a = clip.analysis;
  async function retry() {
    setBusy(true);
    setMsg("");
    try {
      update(
        await request<Clip>("/api/clips/" + clip.id + "/analyze", {
          method: "POST",
        }),
      );
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(a!.prompt);
      setMsg("Prompt copied.");
    } catch {
      setMsg("Select the prompt text and copy it manually.");
    }
  }
  return (
    <div className="detail">
      <img className="detail-img" src={clip.image} alt={clip.title} />
      <div className="details-meta">
        {clip.section} · {clip.provider || "Saved reference"}{" "}
        {clip.source && (
          <a href={clip.source} target="_blank" rel="noreferrer">
            Open source <ArrowUpRight size={14} />
          </a>
        )}
      </div>
      {a ? (
        <>
          <div className="switch">
            {["Breakdown", "Design prompt"].map((t) => (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => {
                  setTab(t);
                  setMsg("");
                }}
              >
                {t}
              </button>
            ))}
          </div>
          {tab === "Breakdown" ? (
            <>
              <div className="palette">
                {a.palette.map((c, i) => (
                  <span key={i}>
                    <i style={{ background: c }} />
                    {c}
                  </span>
                ))}
              </div>
              <dl>
                {(
                  [
                    "layout",
                    "typography",
                    "spacing",
                    "imagery",
                    "components",
                    "responsive",
                  ] as const
                ).map((k) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{a[k]}</dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <>
              <textarea
                className="prompt"
                aria-label="Design prompt"
                readOnly
                value={a.prompt}
              />
              <button className="primary" onClick={copy}>
                <Copy size={16} />
                Copy prompt
              </button>
            </>
          )}
        </>
      ) : (
        <>
          <p>{clip.error}</p>
          <button className="primary" disabled={busy} onClick={retry}>
            {busy ? "Analyzing…" : "Retry analysis"}
          </button>
        </>
      )}
      <p role="status">{msg}</p>
    </div>
  );
}
function App() {
  const [clips, setClips] = useState<Clip[]>([]),
    [active, setActive] = useState<Clip | null>(null),
    [adding, setAdding] = useState(false),
    [view, setView] = useState("Board"),
    [query, setQuery] = useState(""),
    [section, setSection] = useState("All sections"),
    [storage, setStorage] = useState(""),
    [version, refresh] = useState(0);
  const [stars, setStars] = useState<string[]>(() => {
    try {
      const s = JSON.parse(localStorage.getItem("crease:stars") || "[]");
      return Array.isArray(s) ? s : [];
    } catch {
      return [];
    }
  });
  useEffect(() => {
    const c = new AbortController();
    request<Clip[]>("/api/clips", { signal: c.signal })
      .then((data) => {
        setClips(data);
        setStorage("");
      })
      .catch(() => {
        if (!c.signal.aborted)
          setStorage(
            "Saved library offline. Starter references are available.",
          );
      });
    return () => c.abort();
  }, [version]);
  function pin(id: string) {
    const next = stars.includes(id)
      ? stars.filter((s) => s !== id)
      : [...stars, id];
    setStars(next);
    try {
      localStorage.setItem("crease:stars", JSON.stringify(next));
    } catch {
      setStorage("Pins will last for this session.");
    }
  }
  const all = [...clips, ...examples];
  const visible = all.filter(
    (c) =>
      (view !== "Pinned" || stars.includes(c.id)) &&
      (section === "All sections" || c.section === section) &&
      (c.title + " " + c.section + " " + c.source)
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  function navigate(v: string) {
    setView(v);
    setQuery("");
    setSection("All sections");
    document.getElementById("board")?.scrollIntoView();
  }
  function saved(c: Clip) {
    setClips((old) => [c, ...old.filter((x) => x.id !== c.id)]);
    setAdding(false);
    setActive(c);
    setStorage("");
    setView("Board");
    setSection("All sections");
    setQuery("");
  }
  return (
    <div className="sheet">
      <a className="skip" href="#board">
        Skip to board
      </a>
      <header className="bar">
        <a className="brand" href="#" aria-label="Crease home">
          <span className="brand-icon">
            <Layers size={18} />
          </span>
          crease
        </a>
        <nav>
          {["Board", "Pinned"].map((v) => (
            <button
              key={v}
              className={view === v ? "nav-active" : ""}
              aria-pressed={view === v}
              onClick={() => navigate(v)}
            >
              {v === "Board" ? (
                <FolderOpen size={15} />
              ) : (
                <Bookmark size={15} />
              )}{" "}
              {v}
            </button>
          ))}
        </nav>
        <button className="save" onClick={() => setAdding(true)}>
          <Plus size={16} />
          Save inspiration
        </button>
      </header>
      <main>
        <section className="hero" data-enter>
          <div className="snap left" aria-hidden="true">
            <img src="/plates/play.jpg" alt="" />
          </div>
          <div className="snap right" aria-hidden="true">
            <img src="/plates/tandem.jpg" alt="" />
          </div>
          <div className="hero-inner">
            <div className="hand">my design archive</div>
            <h1>
              <Wordmark />
            </h1>
            <span className="sticker mint">WEB CLIPPINGS</span>
            <span className="sticker pink">✳</span>
            <p>
              Save the section. <strong>Keep the details.</strong>
            </p>
            <a href="#board" className="down">
              <ArrowDown size={14} /> Explore the board
            </a>
          </div>
        </section>
        <section id="board">
          <div className="board-top">
            <div className="board-title">
              <span className="foldertab" />
              <h2>
                {view === "Pinned" ? "PINNED REFERENCES" : "INSPIRATION BOARD"}
              </h2>
              <span className="count">
                {String(visible.length).padStart(2, "0")}
              </span>
            </div>
            <div className="tools">
              <label className="search">
                <Search size={15} />
                <input
                  aria-label="Search references"
                  placeholder="Search references"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                />
              </label>
              <label className="filter">
                <select
                  aria-label="Filter by section"
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                >
                  {["All sections", ...new Set(all.map((c) => c.section))].map(
                    (x) => (
                      <option key={x}>{x}</option>
                    ),
                  )}
                </select>
                <ChevronDown size={14} />
              </label>
            </div>
          </div>
          <div className="cards">
            {visible.map((c, i) => (
              <article key={c.id} className={"card tone" + (i % 3)}>
                <div className="cardtop">
                  <span>
                    <i />
                    {c.section}
                  </span>
                  <button
                    className="pin"
                    aria-pressed={stars.includes(c.id)}
                    aria-label={
                      (stars.includes(c.id) ? "Unpin " : "Pin ") + c.title
                    }
                    onClick={() => pin(c.id)}
                  >
                    <Bookmark
                      size={16}
                      fill={stars.includes(c.id) ? "currentColor" : "none"}
                    />
                  </button>
                </div>
                <button className="open-card" onClick={() => setActive(c)}>
                  <span className="mat">
                    <img src={c.image} alt="" />
                  </span>
                  <span className="cardfoot">
                    <span>
                      <small>
                        {c.example
                          ? "Starter collection"
                          : c.source
                            ? new URL(c.source).hostname
                            : "Uploaded image"}
                      </small>
                      <b>{c.title}</b>
                    </span>
                    <ArrowUpRight size={21} />
                  </span>
                </button>
              </article>
            ))}
          </div>
          {!visible.length && (
            <div className="empty">
              <Bookmark />
              <h3>
                {view === "Pinned" && !stars.length
                  ? "Your pinned references appear here."
                  : "No matching references."}
              </h3>
              <p>
                {view === "Pinned" && !stars.length
                  ? "Use the bookmark on a card to pin it."
                  : "Try another search or section."}
              </p>
            </div>
          )}
          {storage && (
            <p className="offline" role="status">
              {storage}{" "}
              <button onClick={() => refresh((x) => x + 1)}>Reconnect</button>
            </p>
          )}
        </section>
      </main>
      <footer>
        <Layers size={16} /> Crease <span>Personal design archive</span>
      </footer>
      {adding && (
        <Modal title="Save inspiration" close={() => setAdding(false)}>
          <SaveForm onSave={saved} />
        </Modal>
      )}
      {active && (
        <Modal title={active.title} close={() => setActive(null)}>
          <Detail
            clip={active}
            update={(c) => {
              setActive(c);
              setClips((old) => old.map((x) => (x.id === c.id ? c : x)));
            }}
          />
        </Modal>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
