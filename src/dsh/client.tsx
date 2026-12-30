/**
 * dsh-tweaks — dsh client half (browser bundle).
 *
 * Three responsibilities:
 *
 * 1. The plugin's settings card: one entry in the host's
 *    `plugins.bundle.config` slot under this bundle's package name (the
 *    plugin-manager's bundle detail page renders it in its configuration
 *    section), staged-edit save over the entry's config form
 *    (src/dsh/card.tsx). Registration is gated through
 *    `configForms.whileServed` on this plugin's entry id, so the form shows
 *    wherever the section serves this deployment and nowhere the Host does
 *    not. The form carries no card chrome of its own — the bundle's page
 *    draws the title and one-liner — and renders the host's own stock
 *    settings form, its copy riding this plugin's own locale namespace
 *    (src/dsh/card-locale.ts), registered with the `locale:` slot option so
 *    the framework hands the form a typed `t`.
 *
 * 2. The turn-end alert's eyes: a heartbeat effect reads the selected
 *    session (the `uiSession` scope's current binding key) and the page's
 *    window focus, and pushes both to the node half's route
 *    (src/dsh/index.ts, src/dsh/focus.ts) so the alert can stay silent while
 *    the user is watching the session that ends. The bundle is loaded at
 *    page boot (the loader activates every plugin entry at start), so the
 *    heartbeat runs while chats are open — not just while this card shows.
 *
 * 3. Tweak #2 (the dsh-image-settings incorporation): the claimed
 *    `read_image` tool view — the keyed `tool.call.toolview` slot — renders
 *    the settled result's image refs larger than the stock attachment
 *    gallery (row width instead of the 240px single / 64px tile) and — by
 *    default — auto-unrolled (no expand step). Every size is live from the
 *    entry's `config:` block (a card save or an out-of-band edit re-renders
 *    rows without a page reload: the shared describe mirror reloads on
 *    settings/document-updated and the bound scope re-derives). The slot
 *    contract makes the claim a keyed replacement, so while this view
 *    stands, the host row does not render. The view has no on/off switch of
 *    its own — turning it on or off is the host's built-in plugin
 *    management's job (disabling the plugin deregisters the view and hands
 *    the call back to the host's own `read_image` row). Image bytes ride the
 *    tool-view owner's session-authorized `loadImage` loader (durable ref →
 *    browser URL, host-owned lifecycle) — no sessions-service round trip, no
 *    object-URL bookkeeping.
 */

import { useEffect, useState, useSyncExternalStore } from "react";
import type { CSSProperties } from "react";
import type { Context as ClientContext } from "@deepseek-ai/cordis";
import type { ConfigForm } from "@deepseek-ai/dsh-client-ui-settings/client";
// The module merge that puts `slots` on the cordis Context (the renderer
// owns the SlotRegistry service).
import type {} from "@deepseek-ai/dsh-client-ui-renderer/client";
// The module merge that puts `locale` on the cordis Context (the card's
// copy is registered through it).
import type {} from "@deepseek-ai/dsh-client-locale/client";
// The SlotMap declaration of `tool.call.toolview` + its owner props —
// type-only; the runtime identity comes from the shipped ui-tool row.
import type { ToolCallOwnerProps } from "@deepseek-ai/dsh-client-ui-tool/client";
// The SlotMap declaration of `plugins.bundle.config` (keyed on the
// bundle's package name) — type-only; the runtime slot is declared by the
// host's plugin-manager page.
import type {} from "@deepseek-ai/dsh-client-ui-plugin-manager/client";
import { CardController, DshTweaksCard } from "./card.js";
import { injectCardStyles } from "./card-css.js";
import { en, zh } from "./card-locale.js";
import { FOCUS_HEARTBEAT_MS, FOCUS_PATH, focusPayload } from "./focus.js";
import {
  imageAttachmentRefs,
  imageCaption,
  imageSectionOf,
  readImagePath,
  textBlocksOf,
  type ImageLoader,
  type ReadImageAttachmentRef,
} from "./toolview.js";
import { NAMESPACE, type ImageSettingsSection, type TweakSettingsSection } from "../types.js";

export const name = "dsh-tweaks";
// The profile entry id the 0.1.7 settings model keys by — this bundle's
// entry `id:` in dsh.cordis.yml, which equals the package name here.
const ENTRY_ID = name;
// Required services (cordis fiber inject): the slot registry (the
// renderer), the settings scope (the ui-settings base), and the locale
// runtime (the card's dictionary registration + the framework-synthesized
// `t` seat).
export const inject = ["slots", "configForms", "locale"];

/* ──────────────────────────────────────────────────────────────────── *
 * Tweak #2 — the read_image tool view (the dsh-image-settings port).
 * ──────────────────────────────────────────────────────────────────── */

/**
 * Wrap the owner's session-authorized loader in the duck-typed
 * {@link ImageLoader}. The host brands the loader's ref parameter
 * (`AttachmentId`); the wire value is structurally the duck-typed ref and
 * the brand is type-level only (it JSON-round-trips away), so the casts at
 * this one boundary are sound. Mirrors the host's own `Object.assign`
 * shape (loader + optional `peek`).
 */
function wrapLoader(loadImage: ToolCallOwnerProps["loadImage"]): ImageLoader {
  return Object.assign(
    (ref: ReadImageAttachmentRef) => loadImage(ref as never),
    loadImage.peek
      ? { peek: (ref: ReadImageAttachmentRef) => loadImage.peek!(ref as never) }
      : {},
  );
}

/** Row-level look (inline plain elements — no CSS pipeline in the bundle). */
const toolViewStyle: Record<string, CSSProperties> = {
  row: { margin: "2px 0", fontSize: 13, lineHeight: 1.4 },
  header: { display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" },
  title: { fontWeight: 600 },
  path: { fontSize: 12, opacity: 0.8, wordBreak: "break-all" },
  running: { fontSize: 12, opacity: 0.6, fontStyle: "italic" },
  failed: { fontSize: 12, opacity: 0.8, fontStyle: "italic" },
  toggle: {
    fontSize: 12,
    padding: "1px 8px",
    borderRadius: 10,
    border: "1px solid rgba(127,127,127,0.4)",
    background: "transparent",
    color: "inherit",
    cursor: "pointer",
  },
  envelope: {
    margin: "6px 0",
    padding: "6px 8px",
    fontSize: 12,
    whiteSpace: "pre-wrap",
    wordBreak: "break-word",
    background: "rgba(127,127,127,0.1)",
    borderRadius: 6,
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  imageList: { display: "flex", flexWrap: "wrap", gap: 10, margin: "6px 0" },
  figure: { margin: 0 },
  caption: { fontSize: 11, opacity: 0.7, marginTop: 2 },
  imageStatus: { fontSize: 12, opacity: 0.7, fontStyle: "italic" },
};

/**
 * The image's box: standard replaced-element behavior — natural size when
 * small (never upscaled), capped by the section's `maxWidth` / `maxHeight`
 * (`maxWidth: null` = the row's available width, `maxHeight: null` = no cap).
 * Aspect kept (object-fit contain — a tool result has no crop-to-fit intent).
 */
function imgStyle(section: ImageSettingsSection): CSSProperties {
  return {
    display: "block",
    width: "auto",
    height: "auto",
    objectFit: "contain",
    borderRadius: 6,
    ...(section.maxWidth === null ? { maxWidth: "100%" } : { maxWidth: section.maxWidth }),
    ...(section.maxHeight === null ? {} : { maxHeight: section.maxHeight }),
  };
}

/**
 * One content-addressed image ref, loaded through the owner's
 * session-authorized loader (the host owns the returned URL's lifecycle —
 * the same posture the stock attachment gallery takes).
 */
function ReadImageFigure({
  image,
  loader,
  section,
}: {
  image: ReadImageAttachmentRef;
  loader: ImageLoader;
  section: ImageSettingsSection;
}) {
  const [url, setUrl] = useState<string | null>(() => loader.peek?.(image) ?? null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    loader(image)
      .then((u) => {
        if (live) setUrl(u);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
    };
    // The loader wrapper is re-created every render, so the effect keys on
    // the ref identity + retry attempt, not the wrapper: a row re-render
    // (settings edit, sibling turn) must not re-fetch a loaded image.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [image.attachmentId, attempt]);
  const caption = imageCaption(image);
  if (failed) {
    return (
      <div style={toolViewStyle.imageStatus}>
        {caption} — image unavailable{" "}
        <button type="button" style={toolViewStyle.toggle} onClick={() => setAttempt((a) => a + 1)}>
          retry
        </button>
      </div>
    );
  }
  if (url === null) {
    return <div style={toolViewStyle.imageStatus}>{caption} — loading…</div>;
  }
  return (
    <figure style={toolViewStyle.figure}>
      <img src={url} alt={caption} style={imgStyle(section)} />
      <figcaption style={toolViewStyle.caption}>{caption}</figcaption>
    </figure>
  );
}

/** Register the settings card, the focus heartbeat, and the read_image view. */
export function apply(ctx: ClientContext): void {
  // One config form per plugin activation. The shared describe mirror
  // (owned by the ui-settings base) reloads on the forwarded
  // settings/document-updated event, so this form re-derives for settings
  // changes made anywhere — this page, another tab, or an out-of-band edit
  // of the profile's patch.
  const scope: ConfigForm<TweakSettingsSection> = ctx.configForms.get<TweakSettingsSection>(ENTRY_ID);

  injectCardStyles();
  ctx.effect(
    () => ctx.locale.register(NAMESPACE, { en, zh }),
    "dsh-tweaks: settings card dictionary",
  );

  // Tweak #1 — the focus-state heartbeat: which session the UI is showing
  // (the `uiSession` scope's current binding key IS the session id) and
  // whether this page has window focus, pushed to the node half's route so
  // the turn-end alert can stay silent while the user is watching.
  // `uiSession` is provided by the host's session service in ITS OWN fiber
  // (a sibling of this plugin's — a plain property read from here can never
  // see it, the same sibling-fiber wall the node half's webServer hit), so
  // the heartbeat lives in a dependent fiber: `ctx.inject(["uiSession"], …)`
  // starts a fiber that waits for the service and runs when it appears.
  // Any absence — no session service in this composition, a non-browser
  // host, a refused fetch — leaves the feature inert and the alerts fail
  // open. The fixed cadence doubles as the liveness signal: a closed or
  // stale page stops pushing, its "focused" claim goes stale at the node,
  // and alerts resume. (Background-tab timer throttling only works in our
  // favor: a hidden tab's focused claim is false anyway.)
  (ctx as unknown as {
    inject: (names: string[], cb: (uiCtx: ClientContext) => void) => unknown;
  }).inject(["uiSession"], (uiCtx: ClientContext) => {
    const current = (
      uiCtx as unknown as {
        uiSession?: {
          adapter?: {
            current?: { getSnapshot: () => { key?: string | undefined } | undefined };
          };
        };
      }
    ).uiSession?.adapter?.current;
    if (typeof current?.getSnapshot !== "function") return;
    const push = (): void => {
      try {
        const key = current.getSnapshot()?.key ?? null;
        const focused = document.hasFocus() && document.visibilityState === "visible";
        void fetch(FOCUS_PATH, {
          method: "POST",
          body: JSON.stringify(focusPayload(key, focused)),
          keepalive: true,
        }).catch(() => {
          /* a failed push is invisible: the state simply goes stale */
        });
      } catch {
        /* as above */
      }
    };
    uiCtx.effect(() => {
      push();
      const interval = setInterval(push, FOCUS_HEARTBEAT_MS);
      return () => clearInterval(interval);
    }, "dsh-tweaks: focus-state heartbeat");
  });

  // Tweak #2 — the view reads the live section through the same form the
  // card edits: schema-resolved on the host; the lenient fill-in below is a
  // drift guard for a section the host has not accepted yet.
  const subscribe = (listener: () => void) => scope.subscribe(listener);
  const getSnapshot = () => scope.getSnapshot();
  const useImageSection = (): ImageSettingsSection => {
    const snapshot = useSyncExternalStore(subscribe, getSnapshot);
    return imageSectionOf(snapshot.value);
  };

  /** The claimed read_image row: standard row look + envelope + images. */
  const ReadImageView = (props: ToolCallOwnerProps) => {
    const section = useImageSection();
    const { block } = props;
    const [expanded, setExpanded] = useState(false);
    // The owner's loader, wrapped once per render in the duck-typed shape
    // the figure consumes (the cast lives in wrapLoader, in one place).
    const loader = wrapLoader(props.loadImage);
    // The settled (or running) call's path from its raw JSON arguments; the
    // host shapes: a settled node nests the call head under `call` (null
    // when window truncation dropped the call), a running node carries
    // `argsRaw` at the top level.
    const settled = "kind" in block ? block : null;
    const argsRaw = "kind" in block ? (block.call?.argsRaw ?? undefined) : block.argsRaw;
    const content = settled?.content ?? [];
    const images = imageAttachmentRefs(content);
    const envelope = settled === null ? "" : textBlocksOf(content);
    const path = readImagePath(argsRaw);
    const running = settled === null;
    const failed = settled !== null && settled.isError === true;
    const open = section.autoOpen || expanded;
    return (
      <div style={toolViewStyle.row} data-dsh-tweaks="read-image-row">
        <div style={toolViewStyle.header}>
          <span style={toolViewStyle.title}>read_image</span>
          {path !== undefined ? <code style={toolViewStyle.path}>{path}</code> : null}
          {running ? <span style={toolViewStyle.running}>reading…</span> : null}
          {failed ? <span style={toolViewStyle.failed}>failed</span> : null}
          {!running && !section.autoOpen ? (
            <button type="button" style={toolViewStyle.toggle} onClick={() => setExpanded((v) => !v)}>
              {open ? "Hide image" : "Show image"}
            </button>
          ) : null}
        </div>
        {open ? (
          <>
            {section.showEnvelope && envelope !== "" ? <pre style={toolViewStyle.envelope}>{envelope}</pre> : null}
            {images.length > 0 ? (
              <div style={toolViewStyle.imageList}>
                {images.map((image, index) => (
                  <ReadImageFigure
                    key={`${image.attachmentId}:${index}`}
                    image={image}
                    loader={loader}
                    section={section}
                  />
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </div>
    );
  };

  const cardController = new CardController(scope);
  // The stock model subscribes to the scope; release it with the plugin.
  ctx.effect(() => () => cardController.dispose(), "dsh-tweaks: form subscription");
  ctx.effect(
    () =>
      ctx.configForms.whileServed([ENTRY_ID], () =>
        ctx.slots.inject("plugins.bundle.config", () =>
          ctx.slots.register(
            {
              name: "plugins.bundle.config",
              key: name,
              locale: NAMESPACE,
              registrant: name,
              inject: () => cardController.inject(),
            },
            DshTweaksCard,
          ),
        ),
      ),
    "dsh-tweaks: settings card (while the Host serves the section)",
  );

  // The view registers unconditionally — on/off is the host's built-in
  // plugin management (disabling the plugin unmounts this client half, which
  // is how the view steps aside and the host's own `read_image` row takes
  // the call back). priority: -1 shadows the host's built-in read_image row
  // (it registers at the default 0): same key + same priority throws, and
  // "lowest renders", so -1 deterministically wins the cell instead of racing
  // the host at 0.
  ctx.slots.inject("tool.call.toolview", () =>
    ctx.slots.register(
      { name: "tool.call.toolview", key: "read_image", priority: -1, registrant: name },
      ReadImageView,
    ),
  );
}
