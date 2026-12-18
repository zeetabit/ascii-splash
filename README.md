# ascii-splash

A Claude Code mod: an animated ASCII scene (digital rain, snowfall, aurora, dusk) as the welcome screen or the full-window terminal background.

![The four scenes: digital rain, snowfall, aurora and acropolis](docs/preview.gif)

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install ascii-splash --marketplace zeetabit/ascii-splash
```

Answer `y` to add the marketplace, then pick a scope. From a shell:

```
claude plugin install ascii-splash --marketplace zeetabit/ascii-splash
```

## Updating

Claude Code does not update plugins from third-party marketplaces unless you turn it on. Either:

- turn on auto-update once: `/plugin` → **Marketplaces** → `ascii-splash` → turn auto-update on. Claude Code then checks a while after the first message of a session (within about ten minutes) and installs a newer version; or
- update by hand: `claude plugin update ascii-splash@ascii-splash`.

A new version loads after `/reload-plugins` or at the next start. Updates follow the `version` in `.claude-plugin/plugin.json`, so each release raises it; the [releases page](https://github.com/zeetabit/ascii-splash/releases) lists what changed.

## What it shows

An animated scene from [ascii-magic-art](https://github.com/kailashsr38/ascii-magic-art) (MIT) in the terminal from session start (or `/clear`) until the first prompt. In fullscreen a painted scene is a dimmed wallpaper between the startup text and the prompt, and a glyph piece is the whole window's background at 30% brightness under the text (dimmed toward black on a dark background, toward white on a light one, where a glyph piece also flips its lightness so its bright glyphs go dark; light or dark is the system's appearance, checked every 10 seconds while the art shows, else Claude's theme); on the main screen it sits in the band above the prompt. It redraws on resize. A resumed session with prompts shows nothing.

The system's appearance is macOS's Dark Mode (`defaults read -g AppleInterfaceStyle`), Ubuntu's GNOME colour scheme (`gsettings get org.gnome.desktop.interface color-scheme`), or Windows' app mode (`AppsUseLightTheme` in the registry, through `reg`, or `reg.exe` under WSL). Other Linux desktops, and any query that fails, fall back to Claude's theme.

## Requirements

- A terminal session; the desktop app, VS Code and mobile show nothing.
- Claude Code's fullscreen interface for the full-window background: `"tui": "fullscreen"` in `settings.json`. Without it, Claude Code runs on the normal terminal screen, which has no layer under the interface, and the art sits in the band above the prompt. There the splash asks about it at most once per Claude Code process: `Turn on fullscreen (recommended by mod)` writes `/tui fullscreen` into the prompt box, Enter to run it (a mod cannot change that setting itself; where the box cannot take it, a toast names the command), `Not now` asks again next time, `Don't ask again` is remembered.

## What it runs and sends

- **Network:** nothing. The mod makes no network calls and sends no data anywhere; the scenes are drawn from code in this repository.
- **Programs:** one read-only command, only to read whether the system is in light or dark mode, run at session start and every 10 seconds while the art shows:
  - macOS: `/usr/bin/defaults read -g AppleInterfaceStyle`
  - Linux: `gsettings get org.gnome.desktop.interface color-scheme`
  - Windows: `reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Themes\Personalize /v AppsUseLightTheme` (`reg.exe` under WSL)
  
  Each command is written out in full in `hooks/splash.ts`; on any other platform none runs.
- **Stored data:** one value, the `Don't ask again` answer to the fullscreen offer, in the mod's own Claude Code plugin store.
- **Hooks:** `session.start` reads Claude's theme, the system's appearance and the terminal focus; `prompt.submit` hides the welcome scene at the first prompt and passes the prompt on unchanged; `config.set` (theme only) and `state.set` (terminal focus only) repaint and pass the event on unchanged; `ui.render` draws the scene into the `Underlay` and `AbovePrompt` components only.
- **Prompt box:** only when you pick `Turn on fullscreen (recommended by mod)` does it write `/tui fullscreen` into the prompt box; nothing runs until you press Enter.
- **Development tools:** the Deno scripts in `tools/` are for building the icon and preview and measuring frame times; Claude Code never runs them.

## Choosing the splash

`/config` → **Splash**: `matrix` (digital rain in the film's half-width katakana, digits and a few symbols, drawn by `hooks/rain.ts`, our own version of the vendored piece with its palette and drops that paints one window-high strip of rain a frame and repeats it across the window, each copy with its columns shifted, and re-encodes only the cells that change; the default), `acropolis` (Acropolis Hill Dusk), `aurora` (Aurora Cabin Snowfall), `snowfall` (Snowfall Valley, drawn by `hooks/snow.ts`, our own version of the vendored piece that draws its mountains and pines once) or `random` (a new pick each time the mod loads). Stored in `settings.json` under `pluginConfigs.ascii-splash.options.splash`.

`/config` → **Splash: pause when unfocused** (on by default): the animation stops while the terminal window is not focused and resumes on focus. Off, it keeps running in the background. Stored under `pluginConfigs.ascii-splash.options.pauseWhenUnfocused`.

`/config` → **Splash: show**: `welcome` (the default) shows the scene until the first prompt; `always` keeps it in fullscreen as the window's background for the whole session, resumed sessions included. The welcome scene animates at 15 frames a second and the session background at 8, which cuts the CPU Claude Code spends redrawing it by about a third. On the normal screen there is no background layer, so `always` changes nothing there and the band still goes at the first prompt. Stored under `pluginConfigs.ascii-splash.options.show`.

`/config` → **Splash: background brightness** (`10%` to `50%`, `30%` by default): how bright the scene is behind the transcript after the first prompt with **show** on `always`; a painted scene dims to it from its 50% welcome wallpaper. Stored under `pluginConfigs.ascii-splash.options.backgroundBrightness`.

## Adding a splash

1. Pick a piece on https://www.ascii-magic.com/ascii.
   - `cell: "square"` in its `meta` (painted scenes): scaled and cropped to the window.
   - Anything else (glyph pieces such as the digital rain): drawn as its own characters and colours, tiled to fill the window.
2. Copy `pieces/<slug>.js` from the repo into `hooks/vendor/ascii-magic/pieces/`, unmodified, and give it a `<slug>.d.ts` copied from one of the others. `lib/` is already vendored whole; `lib/kit.d.ts` declares only what our own renderers import from it.
3. Add it to `PIECES` in `hooks/piece.ts` and its name to the `splash` field's `options` in `.claude-plugin/plugin.json`. For a painted scene, `keep` is the vertical band the fullscreen crop must never cut, as fractions of the scene height (`top` 0 is the top edge, `bottom` 1 the bottom edge); left out, the middle 65%.
4. `claude plugin test .` from the mod folder: the vendored-pieces test fails for a piece that cannot be drawn, or whose warm frame (the median of several, after one warm-up frame) takes longer than the frame budget, `1000 / FPS` with `FPS` from `hooks/splash.ts`.
5. A glyph piece over the budget gets its own renderer, as `hooks/rain.ts` and `hooks/snow.ts` do: draw what never moves once, paint each frame into typed arrays, and write cells through `putCell`, which re-encodes only the cells that changed. Before writing one, find where the frame time goes: in the vendored pieces it is mostly the `Grid` and string building, not the noise. Set it as the piece's `render` and add a test that it draws exactly what the vendored piece draws through the generic path, at several sizes, dimmings and times, with a `timeoutMs` long enough for the slow generic path.

## Measuring

Deno scripts in `tools/`, run from the mod folder; the module's runtime in Claude Code is several times slower than Deno, so compare numbers between runs, not with a live session.

Timings in `claude plugin test` follow the machine's load: one frame can take twice as long on a busy machine (check `uptime` against the core count). The painted scenes sit closest to the budget, so they are the first to fail the speed test when the machine is busy; re-run on a quiet machine before treating a failure as a slow piece. Their frame time is the vendored piece's own drawing plus `toCells`, which reads the frame into flat typed arrays with the colours cached per palette; keep it that way, as reading the frame into nested arrays of strings tripled its cost.

- `deno run --no-check --no-config --sloppy-imports tools/bench.ts`: time per frame, share of a core at 15 fps, bytes per frame and share of cells changed per frame, for every piece in the pane and in fullscreen, dark and light.
- `deno run --no-check --no-config --sloppy-imports --allow-read=/tmp --allow-write=/tmp tools/golden.ts record` before a renderer change and `… tools/golden.ts check` after it: the drawn frames must stay identical (the reference is kept in `/tmp`, too large for git).

- `deno run --no-check --no-config --sloppy-imports --allow-write=/tmp tools/icon.ts [file] [time]`: writes the icon as an HTML page, a digital rain frame at `time` under a pixel `>_`; `.claude-plugin/icon.png` is its 1024×1024 headless Chrome screenshot (`--headless --hide-scrollbars --window-size=1024,1024 --screenshot=…`).
- `deno run --no-check --no-config --sloppy-imports --allow-read --allow-write --allow-run tools/preview.ts [file] [chrome]`: renders `docs/preview.gif`, each scene for 2.5 seconds on a 120×34 terminal grid, through headless Chrome and `ffmpeg`.

The test suite checks that `hooks/rain.ts` draws exactly what the vendored digital rain draws with the film glyphs, and `hooks/snow.ts` exactly what the vendored snowfall draws.

Vendored from commit `b324cb0c60b38cadbf02659b1d3d9d6af2d0a4e1`; licence and notice in `hooks/vendor/ascii-magic/`.

## Licence

MIT, see `LICENSE`. The vendored ascii-magic-art scenes keep their own MIT licence and notice.
