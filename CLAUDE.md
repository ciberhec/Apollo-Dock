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

**Known gaps / next roadmap blocks** (user feedback after testing the MVP).
Tracked on the [Apollo dock updates project](https://github.com/users/ciberhec/projects/1)
(the user's general backlog for the whole app — Writing Assistant issues
live alongside Domain Agent ones there, not a separate board). Full context
for each is captured here too, so work can start straight from this file
without round-tripping to GitHub:

- **[#13](https://github.com/ciberhec/Apollo-Dock/issues/13) — snippet
  triggers should work in any text field, not just this tool's textbox.**
  Today, typing `/trigger` + a delimiter only expands inside the Writing
  Assistant panel's own `<textarea>` (`panel.js`'s `input` handler calling
  into `core/trigger-parser.js`). The user wants this to work system-wide
  (Slack, browser chat widgets, email, etc.) — this is roadmap "option 2"
  (global keystroke capture) scoped specifically to snippet expansion, not
  full grammar checking. Design constraints already agreed on:
  - `trigger-parser.js`'s `parseTriggerAtCursor`/`expandTriggerInText` are
    pure/DOM-free and UMD-wrapped *specifically* so they can be
    `require()`'d from a new main-process global listener with no rewrite —
    reuse them as-is, don't reimplement the parsing.
  - Needs macOS "Input Monitoring" permission (distinct from the
    Accessibility permission option 1 would need — option 1 is still out of
    scope).
  - No direct API to edit text in an arbitrary foreign app — the expansion
    has to simulate N backspaces + type/paste the replacement via
    synthesized OS-level key events.
  - Should read/write the same snippet store as the in-panel version
    (`core/snippet-store.js`) — one source of truth, not a second list.

- **[#14](https://github.com/ciberhec/Apollo-Dock/issues/14) — holistic
  whole-text correction, not just word-level matches.** LanguageTool
  (`core/languagetool-client.js`) returns matches as individual
  word/phrase-level spans (offset + length + message) — that's inherent to
  how a rule-based checker works, it doesn't rewrite. The user wants
  suggestions that consider the entire textbox content holistically (a full
  corrected paragraph), which is realistically an LLM job, not
  LanguageTool's. **Blocked**: same constraint as the style-rewrite
  buttons — Claude API use isn't approved internally yet. When it is, the
  natural extension point is the existing stub/IPC plumbing
  (`core/style-rewrite.js`, `writing-assistant:rewrite-style`) — e.g. a 5th
  action ("Corregir todo") requesting a full rewrite instead of/alongside
  the 4 style presets. Still undecided: whether LanguageTool's word-level
  pass stays as a fast first-pass check once holistic correction ships, or
  gets replaced entirely.

- **[#12](https://github.com/ciberhec/Apollo-Dock/issues/12) — deduplicate
  theme CSS + Domain Agent light-theme support** (deferred, low priority,
  aesthetic only — see Conventions below for the underlying gap).

## Working with GitHub issues

How this project uses issues/Projects day to day, so future sessions follow
the same pattern instead of inventing a new one:

- Repo is `ciberhec/Apollo-Dock` (personal GitHub, not the user's Apollo.io
  work account — see the user's GitHub-identity memory if using `gh`/`git`
  here from a fresh session).
- **One backlog, not one board per feature.** All issues — regardless of
  which tool they're about — get added to the single existing
  [Apollo dock updates project](https://github.com/users/ciberhec/projects/1).
  Don't create a new Project per feature/tool; that fragments the backlog.
  `gh project item-add <project-number> --owner ciberhec --url <issue-url>`
  after filing.
- **File issues eagerly for anything explicitly deferred.** If work
  surfaces a follow-up, a "later" decision, or a gap that isn't being fixed
  right now (a bug noticed in passing, an aesthetic cleanup, a scoped-out
  feature), open a GitHub issue for it immediately rather than only
  mentioning it in conversation — that's the only way it survives past the
  current session. This is how #12, #13, #14 came to exist.
- **Mirror functional context into this file, not just the issue body.**
  Every tracked issue relevant to a tool should have its "why/what/blocked
  on" context summarized in this CLAUDE.md (see the Writing Assistant gaps
  above) — not just live on GitHub — so a future session can start work
  directly from this file without round-tripping to the tracker. Update
  this section whenever an issue is filed or its scope changes.
- **`gh` CLI can't configure Project views** (Board/Table/Roadmap layouts) —
  that's a browser-UI-only step. Don't attempt it via `gh project` commands;
  tell the user to do it manually if a specific view is wanted.
- **Git: commit locally, don't push without being asked.** Work gets
  committed to `main` as it's completed (so it's tracked and diffable), but
  is not pushed to `origin/main` unless the user explicitly says to push —
  confirm before pushing, per the repo's default posture on shared/visible
  actions.

## Distribution / code signing — [#16](https://github.com/ciberhec/Apollo-Dock/issues/16), BLOCKED

Testers updating macOS started seeing a hard **"Malware Blocked and Moved to
Trash"** dialog when opening the installed app — not the older "unidentified
developer" warning, no right-click → Open bypass. Root cause confirmed by
inspecting the actual built artifacts: the app has never been signed with a
real Developer ID or notarized. `package.json`'s `build.mac` has no
`identity`/`notarize` config plus explicit `hardenedRuntime: false` and
`gatekeeperAssess: false`; `dist/mac-arm64/Apollo Dock.app` carries only
Apple's mandatory ad-hoc signature (`spctl -a -vv` already reports
"notarization indicates this code has been revoked"), and the x64 build is
fully unsigned. `launcher/install.sh:155-158`'s post-install message
("macOS will warn... unidentified developer. Right-click the app → Open →
Open.") describes the old flow and no longer matches what testers hit.

**Blocked**: fixing this for real needs an Apple Developer Program
membership ($99/yr, signing + notarization) — confirmed as of 2026-08-04
that none exists yet (personal or Apollo.io org). `electron-builder`
24.13.3 (already pinned) auto-notarizes via `@electron/notarize` (already a
transitive dep) once a real identity + `APPLE_ID`/`APPLE_APP_SPECIFIC_PASSWORD`/
`APPLE_TEAM_ID` env vars are present — no custom `afterSign.js` needed for
the standard case. Also needs `hardenedRuntime: true` (required for
notarization, currently `false`). No reliable interim workaround exists for
already-blocked testers beyond recovering the `.app` from Trash and running
`xattr -cr` before relaunching, and even that isn't guaranteed to survive
the next relaunch.

**Confirmed reinstalling doesn't help (2026-08-05):** rebuilt from a clean
`dist/` and reinstalled via `launcher/install.sh` end-to-end — identical
`spctl`/`codesign` result every time (deterministic, not a stale-artifact
fluke). Installed a fresh, non-quarantined copy (`xattr -p com.apple.quarantine`
confirmed no quarantine attribute at all) and ran `open` on it directly: the
`.app` was deleted from `~/Applications` within ~3 seconds — the block fires
on first launch regardless of quarantine/download origin, not just for
testers who downloaded a zip. Documented as a comment on #16.

**Status: standing by on management approval (as of 2026-08-11).** Filed
[#17](https://github.com/ciberhec/Apollo-Dock/issues/17) requesting the
actual budget/procurement sign-off, separate from #16's technical writeup.
To build the business case for leadership:
- Added three sections to the Apollo Dock Platform Documentation Google Doc
  (`1843VxdHx9fbWM51ka3zyb-ufTY8rmQKF0oq3gCOxQkg`, see the doc-update
  workflow below): "Action Required — Apple Developer Program Enrollment"
  (why/impact/practical value/the ask), its "Validation Process — What
  Happens Once Approved" subsection (the non-technical step-by-step once
  approved), and "Tester Survey Results — Round 1 (Domain Agent)" (real
  numbers, see below).
- Built and shipped a Google Form, "Apollo Dock — Tester Feedback Survey"
  (id `1DKX5ngtZh8SrdQouAaNTzxQ_30RUBZwp4MRmwjgXSNs`, responses linked to a
  Sheet, id `1XbbjXbcuPu_Gcujm-V-t1a9FpuAMH3cUarxHzFeiYFs`) via the Forms
  API — created with `claude-mcp/create-tester-survey.js`. This needed two
  one-time manual steps that aren't scriptable: enabling the Forms API and
  the Sheets API for the same Google Cloud project the Docs integration
  already uses (`console.developers.google.com/apis/api/<api>.googleapis.com/overview?project=871790994944`),
  and linking the form's Responses tab to a Sheet from the Forms UI (no
  REST endpoint for that). `claude-mcp/auth.js`'s `SCOPES` now also
  includes `forms.body` and `forms.responses.readonly` alongside the
  existing `documents`/`drive` scopes — re-running it re-authorizes all of
  them at once, no separate token files per API.
- Round 1 results (n=8, collected 2026-08-06): 100% of testers report
  Apollo Dock cutting handle time on domain-authentication tickets (half
  5+ min/ticket, half 1–5 min/ticket, zero "no change"/"worse"); 4.9/5
  average satisfaction; a direct tester quote naming Apollo Dock as more
  useful than DMARCian/MXToolBox specifically. This is the first
  quantified evidence behind the doc's Value Proposition section (7) and
  the Apple Dev Program ask itself.
- Sent context/ask messages to testers (survey invite) and to AI
  Enablement/Engineering Management/Support Management (what Apollo Dock
  is, the tech stack, why it's safe, the Round 1 numbers above, the
  Apple Dev Program ask and what happens without it) — English, Slack
  mrkdwn (single `*bold*`/`_italic_`, no code-fence when actually pasting
  since Slack renders fenced content as a literal, unformatted code block).

Nothing to build until the budget is approved — next action on this is
external (management decision), not code.

## Conventions worth following
- New main-process network/business logic goes in `core/*.js` under the
  tool's folder, required directly into `main.js` — never inline in
  `main.js` itself.
- IPC responses that can fail use `{ ok: true, ... }` / `{ ok: false, error }`
  envelopes (see `domain-agent:analyze`, `writing-assistant:*`).
- Don't hand-copy the theme CSS variable block into a new tool's stylesheet
  if the tool is `panel` mode — it inherits `dock.css`'s variables for free.
  `window` mode tools currently do hand-copy it (pre-existing gap, see #12).
