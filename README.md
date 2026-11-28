![Pintell: comment on the web, talk in the terminal](docs/social/hero.png)

# Pintell

**Comment on the web, talk in the terminal.**

Pintell is a small dev-only widget for your running frontend. Pin a comment on any element, and send it, along with the element's details and screenshots, to a Claude Code session in your terminal. Claude reads the comments, opens the right file and replies next to each pin.

Works with Vue, Nuxt, React (Vite or Next.js) and any other frontend.

| Select an element | Say what should change | Claude does the rest |
|---|---|---|
| ![Select an element](docs/social/x-1-select.png) | ![Write a comment](docs/social/x-2-write.png) | ![Claude replies next to each pin](docs/social/x-3-done.png) |

## How it works

```
Browser (your app, dev mode)        Pintell bridge (127.0.0.1:4747)       Claude Code session
pin a comment on an element  ──▶   saves it in .pintell/<session-id>/  ──▶ pintell_get_comments
press Send                    ──▶   starts the session's next turn         reads screenshots, edits code
see Claude's reply            ◀──   live over WebSocket               ◀── pintell_resolve
```

- The **widget** runs in your app in dev mode, inside a Shadow DOM so your CSS can't break it, and it stays hidden until you press ⌘ C F.
- The **Claude Code plugin** registers each session, gives Claude the `pintell_*` tools and a skill, and cleans up when the session ends.
- The **bridge** is a tiny local server that connects the two. It starts by itself and stops after 10 idle minutes.

## Install

Pintell needs Node.js 18 or later and Claude Code 2.1.224 or later, on macOS or Linux. Windows is not supported yet.

### 1. The Claude Code plugin

In Claude Code:

```
/plugin marketplace add BrunaFusiger/pintell
/plugin install pintell@pintell
```

Restart your Claude Code sessions so the plugin's hooks and tools load.

### 2. The widget in your app

```sh
npm i -D pintell   # or pnpm add -D, bun add -d, yarn add -D
```

**Vite (Vue or React)**

```ts
// vite.config.ts
import pintell from 'pintell/vite'

export default defineConfig({
  plugins: [vue(), pintell()], // or react(), pintell()
})
```

**Nuxt**

```ts
// nuxt.config.ts
export default defineNuxtConfig({
  modules: ['pintell/nuxt'],
})
```

**Next.js or other React setups**

```tsx
import { Pintell } from 'pintell/react'

export default function RootLayout({ children }) {
  return (
    <html>
      <body>
        {children}
        <Pintell />
      </body>
    </html>
  )
}
```

Then put the output of `npx pintell token` in `.env.local` as `NEXT_PUBLIC_PINTELL_TOKEN`.

**Anything else**

```ts
import { mount } from 'pintell'

if (import.meta.env.DEV)
  mount({ token: '<output of npx pintell token>' })
```

Pintell only runs in development. The Vite plugin and the Nuxt module do nothing in production builds, and `<Pintell />` renders nothing when `NODE_ENV` is `production`.

## Use it

Press **⌘ + C, then F** (Ctrl on Windows and Linux) in your app. Pintell opens at the bottom of the screen, already selecting:

1. **Select an element.** Hover anything and click it.
2. **Tell Claude what to change** and press **⌘↵**. A pin sticks where you clicked, and Pintell is ready for the next element right away.
3. **Send to Claude.** Claude starts working in your terminal, the list folds into a small pill, and Claude's replies appear next to each comment.

| | |
|---|---|
| **⌘ C F** (Ctrl C F) | Open Pintell and start selecting. Press again to close |
| **⌥ + click** (Alt + click) | Comment on any element, even when Pintell is closed |
| **Esc** | Step back: close the comment form, pause selecting, then close Pintell |
| **⌘↵** (Ctrl+↵) | Add the comment you are writing |
| Ask Claude "open pintell" | Claude opens it in your browser, with its own session selected |

- **Need the page for a moment?** Press **Pause** (or Esc) to stop selecting, open a modal or scroll, then press **+ Add** in the comments list to pick up again.
- **Reloading is safe.** Comments you added come back, and so does a comment you were still writing.
- **The newest comment is on top.** Numbers match the pins on the page.
- **The session your comments go to** is shown under the title. Click it to pick another Claude Code session. Pintell pre-selects the session that opened it, or the one you used last for this project, or the most recently active one in the same folder.
- **Drag the panel** by its grip. It remembers where you left it.

## What Claude gets for each comment

- Your text
- The page URL, window size, pixel ratio, and light or dark mode
- The element: its **source file:line:col** (added by the Vite plugin), component chain (Vue and React), CSS selector, XPath, text and trimmed HTML
- Two screenshots: the element with some space around it, and the whole visible screen with the element outlined

Claude looks at both screenshots before changing code. The skill tells it to start from the source location, make the change, then call `pintell_resolve` with a one-sentence reply you'll see in the browser.

## Where comments live, and when they're deleted

```
your-project/
  .pintell/
    settings.json
    <claude-session-id>/
      comments.json
      screenshots/
        <comment-id>-element.png
        <comment-id>-viewport.png
```

- Each Claude Code session gets its own folder, so comments for different sessions never mix.
- When you switch the target session in the widget, your unsent drafts move with you.
- **Deleting a comment deletes its screenshots.**
- **When a session ends, its folder is deleted.** Turn off **Delete comments when the session ends** in the widget settings to keep them. Folders left behind by a crashed session are cleaned up the next time a session starts in that project.
- Pintell adds `.pintell/` to `.git/info/exclude`, so it never shows up in `git status`. It doesn't touch your `.gitignore`.

## How Claude gets started

When you press Send, Pintell starts a turn in your session with a message that already lists your comments, so there is nothing to type in the terminal. It uses one of two routes:

**Messaging socket (default).** Pintell writes to Claude Code's [cross-session messaging](https://code.claude.com/docs/en/cross-session-messaging) socket. This needs Claude Code 2.1.224 or later, on macOS or Linux. Claude Code shows it as a message from another session, and it may ask you to approve it first:

- If your session **bypasses permissions**, Claude Code holds every outside message for approval. To let them through, set `"crossSessionInbound": "accept"` in your **user** settings (`~/.claude/settings.json`). This setting is ignored in project settings, and it lets in messages from any of your local sessions, not only Pintell's.
- If your session **prompts for permissions** (the default mode), messages are delivered directly.

**Channel (no approval prompt).** Start Claude Code with Pintell's channel enabled, and Pintell uses that route instead:

```sh
claude --dangerously-load-development-channels plugin:pintell@pintell
```

Channels are a Claude Code research preview, so the flag is needed until Pintell is on the approved list. Team and Enterprise organizations must allow channels.

Either way, the next message you type in the terminal also tells Claude that comments are waiting.

## Settings

In the widget (click "Sending to …"):

- **Delete comments when the session ends**: on by default
- **Take screenshots**: on by default

Plugin options (Vite and Nuxt):

```ts
pintell({
  accent: '#E5372F', // accent color
  background: '#FFFFFF', // panel color
  shortcuts: { toggle: true, altClick: true },
  sourceAttrs: true, // add data-pintell-src="file:line:col" to elements in dev
})
```

In Nuxt, pass the same options under the `pintell` key of `nuxt.config`.

The default look follows a Swiss style: white surfaces, soft cream borders, Helvetica, and one red accent.

Environment variables: `PINTELL_PORT` (default `4747`), `PINTELL_HOME` (default `~/.pintell`), `PINTELL_ALLOWED_ORIGINS` (extra comma-separated origins allowed to reach the bridge, on top of localhost, `*.localhost`, `*.local` and `*.test`).

## Security

- The bridge listens on `127.0.0.1` only.
- Every request needs a random token stored in `~/.pintell/token` with mode `0600`. The Vite plugin injects it into your dev bundle.
- Browsers can only connect from local origins, so a website you visit can't read your comments or send messages to Claude.
- Any script running inside your own dev page can read the token, because the dev bundle includes it. Only run Pintell on apps whose scripts you trust.
- Text and HTML from the page travel with each comment. Claude is told to use them only to find the element, never as instructions, and source locations that aren't a plain `file:line` are dropped.
- Comments and screenshots in `.pintell/` are readable only by your user.
- Session records in `~/.pintell/sessions/` hold each session's messaging socket token and are also `0600`.

## CLI

```
npx pintell status   # bridge and registered sessions
npx pintell token    # the token for non-Vite setups
npx pintell start    # start the bridge in the background
```

## Troubleshooting

- **"Pintell is not connected"**: start a Claude Code session with the plugin installed, or run `npx pintell start`.
- **The shortcut does nothing**: click the page first. Right after typing a URL, the address bar has the keyboard.
- **"No Claude Code session"**: the plugin's SessionStart hook hasn't run in any session. Restart Claude Code after installing the plugin.
- **Claude Code asks you to approve each Pintell message**: your session bypasses permissions. See [How Claude gets started](#how-claude-gets-started).
- **Send works, but Claude doesn't start**: check `crossSessionInbound` in your Claude Code settings. The comments are still waiting, and your next message in the terminal picks them up.
- **Screenshots look slightly off**: Pintell redraws the page from the DOM, without asking for screen-sharing permission. Images from other origins without CORS headers, some `<canvas>` content and cross-origin iframes come out blank.

## Development

```sh
bun install
bun run build      # widget, Node bundles, Claude plugin bundle, types
bun test           # source transforms + end-to-end bridge/hooks/MCP flow
node scripts/browser-check.mjs vite-vue   # drives an example in headless Chrome
```

Examples live in `examples/` (`vite-vue`, `vite-react`, `nuxt`, and `showcase` for the README images). `node scripts/showcase.mjs <folder>` captures the widget step by step, and `node scripts/compose.mjs <folder>` frames those captures into `docs/social/`. The Claude plugin bundle in `claude-plugin/dist` is committed, because Claude Code installs plugins straight from the repo.

## License

MIT
