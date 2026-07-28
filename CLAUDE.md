# Apollo Dock — CLAUDE.md

Floating macOS Electron launcher for Apollo.io's Product Advocate / Technical
Support team. See `README.md` for user-facing install/usage docs; this file
is architecture/dev context for working in the codebase.

## Architecture

- `src/main.js` — main process. Owns the dock `BrowserWindow` (frameless,
  transparent, always-on-top), settings persistence (`app.getPath('userData')/settings.json`),
  the static tool registry (`config/tools-registry.json`), and all `ipcMain`
  handlers.
- `src/dock/` — the dock's own renderer: `dock.html` (single static file,
  all "screens" — bubble, sidebar, settings, and any panel-mode tool —
  coexist in one document, toggled via the `hidden` attribute), `dock.js`,
  `dock.css` (theme variables: `--bg`, `--fg`, `--accent`, etc., dark via
  `body.theme-dark` / light via `body.theme-light`).
- `src/preload.js` — one shared preload for the dock window. Exposes
  `contextBridge` namespaces per concern: `apolloDock` (dock-wide), plus one
  namespace per tool (`domainAgent`, `domainAge`, `writingAssistant`, ...).
- `src/tools/<tool-id>/` — one folder per tool. `core/*.js` holds
  main-process-only business logic (required directly into `main.js`,
  `fs`/`electron` APIs allowed). Two tool launch modes, set via
  `windowMode` in the registry:
  - **`window`** (default, e.g. Domain Agent): `openTool()` in `main.js`
    opens a brand-new `BrowserWindow` loading `tool.entry`. Fully isolated,
    has its own preload-free HTML/CSS/JS, currently always dark (no theme
    class applied — known gap, see Follow-ups).
  - **`panel`** (Writing Assistant): the tool's markup lives directly inside
    `dock.html` as another top-level `hidden` div (no iframe — Electron's
    preload doesn't attach to child frames without extra plumbing, and
    dock.html has no templating). The dock window itself resizes in place
    via `applyToolPanelSize()` in `main.js` (captures/restores literal
    window bounds — mode-agnostic, works from bubble or sidebar) instead of
    opening a second window. The panel's JS/CSS still live under
    `src/tools/<tool-id>/panel/`, loaded via `<script>`/`<link>` in
    `dock.html`, and inherit the dock's theme variables for free since they
    share the same document.
- Stub-integration pattern for APIs pending internal approval (currently
  used for Anthropic Claude everywhere it appears): a `core/*.js` module
  with a heavy doc-comment describing the expected input/output shape and
  the eventual `@anthropic-ai/sdk` call (commented out), whose exported
  function currently just `throw`s. The IPC channel is wired end-to-end
  regardless, so the renderer already handles the real response shape —
  flipping it on later needs no renderer changes. See
  `tools/domain-agent/core/ai-integration.js` and
  `tools/writing-assistant/core/style-rewrite.js`.

## Tools

### Domain Agent (`window` mode)
DNS/email-authentication checker (SPF/DKIM/DMARC/blacklist). See README for
user-facing details. Claude-powered remediation write-up is stubbed
(`ai-integration.js`) pending API approval.

### Writing Assistant (`panel` mode) — in progress
Grammarly-style tool: snippet manager + grammar/style textbox, expands the
dock window in place. Part of a longer 3-option roadmap the user is building
toward (only option 3 below is built so far):
1. macOS Accessibility API — read focused text field system-wide (not built).
2. Global keystroke capture — system-wide, works regardless of a11y support,
   more invasive/privacy-sensitive (not built).
3. **In-dock panel (built, this is the current MVP)** — snippet CRUD +
   textbox, scoped to the tool's own UI.

**Current state (MVP shipped):**
- Snippet CRUD persisted to `app.getPath('userData')/writing-assistant-snippets.json`
  (`core/snippet-store.js`), duplicate triggers (case-insensitive) rejected.
- Trigger expansion (typing `/trigger` + delimiter) works **only inside the
  tool's own textbox**. Parsing logic is deliberately DOM-free/pure
  (`core/trigger-parser.js`, UMD-wrapped so it's `require()`-able from a
  future main-process global listener too) — the panel's `input` handler is
  the only thing touching `textarea.value`/`selectionStart`.
- Grammar/spelling checking via LanguageTool (`core/languagetool-client.js`),
  public free endpoint by default (`LANGUAGETOOL_BASE_URL` env var swaps in
  a self-hosted instance later), proxied through main process (untested CORS
  from a contextIsolated renderer, plus keeps API/auth details server-side).
  Debounced ~700ms, stale-response discarding via a monotonic request-id.
- Style rewrite (Profesional/Amigable/Conciso/Extender) — Claude stub only,
  see `core/style-rewrite.js`. UI always shows "not yet available"; no API
  key, no config UI exposed to the user.
- Draft textbox content is cleared when the panel closes (no persistence).

**Known gaps / next roadmap blocks** (user feedback after testing the MVP):
1. **Snippets need to work in any text field system-wide**, not just this
   tool's textbox — i.e. bring forward roadmap option 2 (global keystroke
   listener) scoped specifically to snippet expansion, reusing
   `trigger-parser.js` as-is.
2. **Grammar suggestions are word/phrase-level only** (inherent to how
   LanguageTool returns matches) — user wants whole-textbox holistic
   correction instead. Likely needs Claude (blocked on approval) rather than
   LanguageTool for this; the existing style-rewrite stub/IPC plumbing is
   the natural place to extend once unblocked.
3. Tracking issue #12 (deferred, low priority): `dock.css` and
   `domain-agent/style.css` duplicate the same theme-variable block, and
   Domain Agent has no light-theme support at all.

A GitHub Project (Roadmap view) tracking blocks 1–2 above is planned but not
yet created — blocked on the user refreshing their `gh` auth with the
`project`/`read:project` scopes (interactive device-code flow, must be run
by the user, not from an agent session).

## Conventions worth following
- New main-process network/business logic goes in `core/*.js` under the
  tool's folder, required directly into `main.js` — never inline in
  `main.js` itself.
- IPC responses that can fail use `{ ok: true, ... }` / `{ ok: false, error }`
  envelopes (see `domain-agent:analyze`, `writing-assistant:*`).
- Don't hand-copy the theme CSS variable block into a new tool's stylesheet
  if the tool is `panel` mode — it inherits `dock.css`'s variables for free.
  `window` mode tools currently do hand-copy it (pre-existing gap, see #12).
