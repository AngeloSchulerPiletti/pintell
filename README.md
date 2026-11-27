# Pintell

**Comment on the web, talk in the terminal.**

Pintell is a small dev-only widget for your running frontend. Pin a comment on any element, and send it, along with the element's details and screenshots, to a Claude Code session in your terminal. Claude reads the comments, opens the right file and replies next to each pin.

Works with Vue, Nuxt, React (Vite or Next.js) and any other frontend.

![Pintell panel with two comments, pinned on the page](docs/screenshot.png)

## How it works

```
Browser (your app, dev mode)        Pintell bridge (127.0.0.1:4747)       Claude Code session
pin a comment on an element  ──▶   saves it in .pintell/<session-id>/  ──▶ pintell_get_comments
press Send                    ──▶   starts the session's next turn         reads screenshots, edits code
see Claude's reply            ◀──   live over WebSocket               ◀── pintell_resolve
```

- The **widget** runs in your app in dev mode, inside a Shadow DOM so your CSS can't break it, and it stays hidden until you call it.
- The **Claude Code plugin** registers each session, gives Claude the `pintell_*` tools and a skill, and cleans up when the session ends.
- The **bridge** is a tiny local server that connects the two. It starts by itself and stops after 10 idle minutes.

## Install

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

Open your app, then open Pintell any of these ways:

| | |
|---|---|
| **⌘⇧.** (Ctrl+Shift+. on Windows and Linux) | Show or hide Pintell |
| **⌥ + click** (Alt + click) | Comment on any element right away |
| **C C** (press C twice outside a text field) | Start picking an element |
| Ask Claude: "open pintell" | Claude opens it in your browser, with its own session selected |

1. Pick an element and write what should change. Press **⌘↵** to save. Add as many comments as you like.
2. Check the session at the top. It is pre-selected for you: the session that opened Pintell, or the one you used last for this project, or the most recently active one in the same folder.
3. Press **Send to Claude**. Claude starts working right away, and its replies appear next to each comment.

The small ⚡ button tells Claude to read the comments again at any time, for example after you edit one.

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

When you press Send, the bridge starts a turn in your session through Claude Code's [cross-session messaging](https://code.claude.com/docs/en/cross-session-messaging) socket, so there is nothing to type in the terminal.

- This needs Claude Code 2.1.224 or later, on macOS or Linux. Windows has not been tested yet.
- If your `crossSessionInbound` setting is `hold`, Claude Code asks you to approve the message first. If it is `refuse`, nothing is delivered.
- If the session can't be reached that way, Pintell falls back to the plugin's [channel](https://code.claude.com/docs/en/channels), which only works when Claude Code was started with channels enabled.
- In any case, the next message you type in the terminal tells Claude that new comments are waiting.

## Settings

In the widget (⚙):

- **Delete comments when the session ends**: on by default
- **Start Claude when sending**: on by default
- **Take screenshots**: on by default

Plugin options (Vite and Nuxt):

```ts
pintell({
  accent: '#C98A55', // glowing accent color
  background: '#0E2A26', // panel color
  shortcuts: { toggle: true, altClick: true, doubleC: true },
  sourceAttrs: true, // add data-pintell-src="file:line:col" to elements in dev
})
```

In Nuxt, pass the same options under the `pintell` key of `nuxt.config`.

Environment variables: `PINTELL_PORT` (default `4747`), `PINTELL_HOME` (default `~/.pintell`), `PINTELL_ALLOWED_ORIGINS` (extra comma-separated origins allowed to reach the bridge, on top of localhost, `*.localhost`, `*.local` and `*.test`).

## Security

- The bridge listens on `127.0.0.1` only.
- Every request needs a random token stored in `~/.pintell/token` with mode `0600`. The Vite plugin injects it into your dev bundle.
- Browsers can only connect from local origins, so a website you visit can't read your comments or send messages to Claude.
- Session records in `~/.pintell/sessions/` hold each session's messaging socket token and are also `0600`.

## CLI

```
npx pintell status   # bridge and registered sessions
npx pintell token    # the token for non-Vite setups
npx pintell start    # start the bridge in the background
```

## Troubleshooting

- **"Bridge offline"**: start a Claude Code session with the plugin installed, or run `npx pintell start`.
- **"No Claude Code session"**: the plugin's SessionStart hook hasn't run in any session. Restart Claude Code after installing the plugin.
- **Send works, but Claude doesn't start**: check `crossSessionInbound` in your Claude Code settings. The comments are still waiting, and your next message in the terminal picks them up.
- **Screenshots look slightly off**: Pintell redraws the page from the DOM, without asking for screen-sharing permission. Images from other origins without CORS headers, some `<canvas>` content and cross-origin iframes come out blank.

## Development

```sh
bun install
bun run build      # widget, Node bundles, Claude plugin bundle, types
bun test           # source transforms + end-to-end bridge/hooks/MCP flow
node scripts/browser-check.mjs vite-vue   # drives an example in headless Chrome
```

Examples live in `examples/` (`vite-vue`, `vite-react`, `nuxt`). The Claude plugin bundle in `claude-plugin/dist` is committed, because Claude Code installs plugins straight from the repo.

## License

MIT
