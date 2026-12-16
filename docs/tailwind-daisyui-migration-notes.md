# Tailwind and daisyUI migration: combined notes

These notes summarise how the app's UI was moved to Tailwind CSS v4 and daisyUI v5, in seven phases. They merge the report written at the end of each phase and sort it by topic. Where a later phase changed or undid something an earlier one reported, only the final state is described.

After the migration, the same branch gained a second layout mode, Grid, next to the existing Flow. It is described in [Layout modes](#layout-modes-added-after-the-migration).

## Status

All seven phases are done on the branch `tailwind-daisyui`, as of 2026-12-16. The Grid layout followed in four commits (`b70acd4` to `432ea57`) and a documentation commit.

| Phase | Commit | What it did |
| --- | --- | --- |
| 0 + 1 | `247b1dd` | Baseline screenshots (not in the repo); build script, the 38 themes as daisyUI themes, `themes.json`, old CSS moved to `legacy.css` |
| 2 | `ca413bd` | Theming done by daisyUI only; `templates/*.css`, `/api/theme` and the CSS parser removed |
| 3 | `3a33897` | Header, footer, search box, engine menu, suggestions and popup |
| 4 | `9479d6c` | Cards and modules, plus two fixes from review: the square timer and the engine menu indent |
| 5 | `59b29ad` | Preferences, preference lists and edit dialogs |
| 5 (follow-up) | `f7d96be` | Wider number inputs in preferences, a fix from review |
| 6 | `2df1f62` | Timer, graph, drag-and-drop and layout CSS moved to `components.css` |
| 7 | `a33143f` | `legacy.css` deleted, dead code removed, service worker and README updated |

Each phase ended with `go vet`, `go test` and `go build` passing, and with a rebuild of `static/css/app.css` giving an identical file. The last check also ran on a clean checkout without the Tailwind tools.

## What changed

### Build and tooling
- `scripts/build-css.sh` downloads Tailwind 4.3.5 and daisyUI 5.8.3 into the git-ignored `.tools/`, checks their checksums and builds `static/css/app.css`. It needs bash and curl, has a `--watch` mode, and has download lines for Linux and macOS on x64 and arm64. There is no npm.
- The CSS sources are in `web/`: `app.css` (entry point), `themes.css` (themes) and `components.css` (the custom parts). The built `static/css/app.css` is committed, so `go build` is still the only step needed to build the app.
- daisyUI classes have the prefix `d-` (`d-btn`, `d-card`). Without it, 11 class names already in use would have collided.

### Themes
- **One way to theme.** All 38 themes are daisyUI themes in `web/themes.css`. `templates/*.css`, `/api/theme`, the CSS parser in `main.go`, and the theme `<style>` and its fetch are gone.
- **Two new themes.** daisyUI's own `light` and `dark` were added as a "daisyUI" entry in the Theme dropdown, making 40.
- **Saved data unchanged.** The two dropdowns and the `template` and `scheme` storage keys are unchanged, so saved settings and exported configs need no migration. After phase 2, an existing installation was upgraded and kept its saved configs and theme.
- **`static/themes.json`** lists the 40 themes. The theme dropdown, the hidden scheme menu and `/api/schemes` are built from it. `/api/schemes` returns the same JSON as before for every old template.
- **Effects.** Each theme's font, glows, gradients, blur, page background, card look and timer shape are `--app-*` variables. The defaults are in `web/app.css`. Most values are derived from the theme's colours, so light schemes needed no extra rules.
- **First paint.** A script in `<head>` sets `data-theme` before the page draws. If the saved scheme doesn't exist for its template, it uses that template's first scheme. An unknown template uses `nordic-default`. This answered the fallback question from phase 1.
- **`themes.css` and `themes.json` are now edited by hand.** The one-off script that generated them is lost.
- **Renamed variable.** The app's old colour variable `--border` is now `--app-border`, because daisyUI uses `--border` for border width.

### Page shell (header, footer, search, popup)
- The header and footer use daisyUI and utilities. The footer and engine buttons are small daisyUI buttons, the shortcut keys are `d-kbd` badges, and the search box is a daisyUI input. Each theme's button look and the search focus glow come from a few `app-*` classes in `components.css`.
- The engine menu is a daisyUI menu, styled to look like the old one (see [Fixes from review](#fixes-from-review)).
- The suggestions are styled with utilities.
- The sync icon uses daisyUI colour classes. The colours are the same as before.
- The popup is a daisyUI modal and no longer injects its own `<style>`. Its ids and its `show` class are unchanged.

### Cards
- Shared helpers in `core.js` (`CARD_CLASS`, `cardHeaderHTML` and others) build card headers, key/value rows, stat grids, status icons and notes. All 13 modules and the cards in `index.html` use them. Each module also has a lookup object for its own parts. No static inline styles are left in card markup.
- Status colours (`text-status-success`, `-warning`, `-error`) mix the theme colour with the text colour, replacing fixed Nord hex values.
- Todo priority is a daisyUI badge, and the todo checkboxes are daisyUI checkboxes.

### Preferences and dialogs
- Preferences is a daisyUI modal with daisyUI tabs, including the Search sub-tabs.
- Every preference list, the generic edit dialog, and the Speedplane and DNSPlane dialogs share one set of helpers in `core.js` (`PREF_CLASS`, `editDialogHTML` and others). Every class name the scripts rely on was kept.
- The unused `createModuleListItem` was rewritten as a shared row helper. The events list uses it.

### Custom parts
- The timer, graphs and graph tooltip, card drag styles, drop zones, layout grid and slots, and `.span-*` are in `components.css`, using daisyUI's colour variables. No class names changed.
- The migration left no `!important` rules in the app. The Grid layout added three, all in `components.css`: the narrow-screen override of each card's inline grid place, `pointer-events: none` on card contents in edit mode, and the rule that hides controls for the other layout mode. Apart from those, Tailwind's own `[hidden]` rule is the only one in the built file.

### Clean-up
- `web/legacy.css` is deleted, with its reset undo and the old colour variable names. Nothing used them any more. The page-wide rules it still held are in a small `page` layer at the end of `web/app.css`: the page height, the body font, background, colour and glow, and the scrollbars.
- `data-template` and `data-scheme` are no longer set on `<html>`.
- The service worker precaches `app.css`, and its cache is renamed so browsers pick up the new files: `homepage-static-v5` in phase 7, then `homepage-static-v6` when `layout-grid.js` was added to the list.
- About 500 lines of dead code are gone:
  - `monitoring.js`: the old monitor list and form, including a first `initMonitoring` that never ran because a second one replaced it;
  - `layout.js`: the layout and height editors, their helpers, and every call to `renderLayoutEditor`.
- The README describes the CSS build, the project structure, the 40 themes, `/api/schemes`, and how to add a theme or a module.

## What looks different

### Everywhere
- Components have daisyUI's shapes: buttons, inputs, selects, toggles, tabs, modals.
- Dark themes have dark form controls (inputs, dropdowns, checkboxes, date pickers), where they used to be white.
- The page no longer flashes white while it loads.
- Card heading icons use the theme's accent colour in every theme, and the search box shows an accent focus ring.

### Theme touches that were dropped in phase 2
- Matrix's rotated square brand dot, and the 45° rotation of its timer. The square timer came back after phase 4, but not the diamond.
- YouTube's red search-engine button and heading underline.
- Alien's uppercase title.
- The hover lift on cards, and per-theme padding.

### Header and footer
- Buttons are slightly smaller: 12 px text instead of 14 px.
- The shortcut keys are daisyUI key badges.
- The popup is a little wider, with rounder buttons. It keeps the old 2 px blur behind it.
- The engine menu stops at 70% of the screen height and scrolls. The old one was 1,274 px tall and ran off the screen.
- On a phone the title truncates to leave room for the search box, and suggestions span the screen. The old header was wider than a phone screen.

### Cards
- Status colours and the network dot follow each theme, which reads much better in light themes.
- Text meant to be muted or an error now is. Those classes never had CSS before.
- The RAM "Total / Used / Free" legend is no longer extra-faded. It was below 3:1 in 14 themes.
- Todo rows show full titles with priority badges, so the todo card is a little taller. A few other cards are 4 to 7 px taller.
- Cards are slightly shorter in Matrix and in the themes with 2 px borders, so the dashboard packs them in a different order there.
- Icon-only links in cards no longer have a stray underline.
- Bar graphs: the empty part of each bar is a faint tint of the text colour instead of white, so it shows on light themes.
- While dragging, the large position numbers are a text-colour tint. On light themes they used to be invisible (about 1.0:1) and are now as faint as on dark themes (about 1.3:1).
- The "Insert before/after" label changed colour only in daisyUI `light` (8.3 → 6.8:1) and `dark` (3.4 → 4.1:1).
- The RSS image preview lost a 5 px gap under its image, so its padding is now even.

### Preferences
- On/off checkboxes are toggle switches. Todo checkboxes stay checkboxes.
- Preferences works on a phone: no tab is wider than the screen. Before, the Modules tab was 1,230 px too wide on a phone, and its third column ran 81 px off a desktop screen.
- Layouts adapt to the width: one column on small screens, then 2, 3 or 4. Module rows move their controls under the name when space is tight.
- Number inputs for intervals and timeouts are 96 px wide, so values aren't cut off when the browser shows its spinner.
- The RSS "Articles" field is a real 80 px input. The old 60 px width was set on the row, so it had no effect and the field was 140 px.
- Empty required fields get the theme's error border instead of a fixed red.
- The Save button in the Speedplane and DNSPlane dialogs is the primary colour, and those dialogs fit on a phone.

## Behaviour changes

These are intended. Everything else was checked to behave as before.

| Change | Phase | Notes |
| --- | --- | --- |
| Escape and a backdrop click close the Speedplane and DNSPlane dialogs | 5 | Decided at the start of phase 5. Before, only X and Cancel closed them. |
| The page behind preferences no longer scrolls | 5 | daisyUI's modal locks page scrolling |
| Clicking a label in preferences toggles or focuses its control | 5 | Labels now have `for=` |
| The suggestion picked with the arrow keys is highlighted | 3 | Before, it looked the same as the others |
| The engine menu scrolls instead of running off the screen | 3 | |
| `/api/theme` is gone | 2 | Planned |
| `data-template` and `data-scheme` are gone from `<html>` | 7 | Nothing read them |

## Where the code departed from the plan

- **Phase 1:** the theme `<style>` went before `app.css`, not after, so the page CSS kept winning ties. `/api/theme` got an extra parameter so browsers wouldn't reuse a cached copy. Both became moot when phase 2 deleted them.
- **Phase 2:** daisyUI's theme plugin cuts values at commas, which broke the Matrix font list and every multi-part shadow. So each theme's `--app-*` variables sit in a separate `[data-theme=…]` rule after its daisyUI block (trap 18). The theme fallbacks went only into the `<head>` script; `preferences.js` was left alone.
- **Phase 3:** daisyUI 5 puts its components inside the `utilities` layer, so `components.css` had to be imported there too (trap 19).
- **Phase 5:** `createModuleListItem` had never been called, and four renderers were dead because their containers aren't in the page. Phase 7 deleted the dead ones.
- **Phase 6:** some rules the plan said to move were dead or repeated another rule, so they were deleted instead. Among them was `.layout-slot.drag-over .card`, which held 2 of the 5 `!important`s.
- **Phase 7:** the plan put the page rules in `@layer base`, where daisyUI's own root styles would have beaten them. They went into a `page` layer just above `base`, where `legacy` was, so the cascade is unchanged.

## Fixes from review

These problems were found by trying the new build after a phase was finished.

| Problem | Fix | Commit |
| --- | --- | --- |
| The refresh timer was round in Alien and Matrix, which used to have a square one | New `--app-timer-radius` variable: 0 in Matrix, 2 px in Alien, a circle elsewhere | Phase 4 (`9479d6c`) |
| The square timer's fill left the corners empty | The fill has no rounding of its own; the timer clips it, so it reaches the corners | Phase 4 (`9479d6c`) |
| The engine menu had lost the indent of its options under the group headings | `ENGINE_MENU_CLASS` in `search.js`: 11 px uppercase muted headings, engines indented 20 px at 13 px, 35 px rows | Phase 4 (`9479d6c`) |
| Number inputs in preferences cut off their values | Interval, timeout and spacing inputs are 96 px wide (from 64 px and 80 px) | `f7d96be` |

## Regressions caught and fixed before each commit

- **Phase 1:** date inputs were 2 px off.
- **Phase 3:**
  - daisyUI's styles beat the theme styles, so the footer buttons lost their border and the search box got a white outline. Fixed by the layer change above.
  - The reset undo gave the engine menu's buttons browser borders, and the popup title default margins.
  - The engine menu was shown with `display: block`, which broke its layout.
- **Phase 4:**
  - The CPU Info L2/L3 rows showed a literal `${label}`.
  - The GitHub card dropped its header link when no URL was saved.
  - A line-height override made Matrix card headers 2 px shorter.
- **Phase 5:** inactive preference tabs were too faint in light themes. They now use the muted colour the old build used.

## How it was checked

Each phase ran the old build (the previous commit) and the new one side by side with Playwright in headless Chromium. The same scripted steps ran against both builds, and the results were compared step by step. The tests used a fixed clock, seeded storage and mocked API responses. The test scripts and screenshots were kept outside the repository and are not part of it.

| Phase | Compared with | What the scripts covered | Result |
| --- | --- | --- | --- |
| 1 | `d0afb7c` | 150 screenshots; dragging, dialogs, the Escape order, height modes, columns, theme switching, config export | 109 screenshots identical; the rest differ only in dark form controls and the focus ring |
| 2 | `247b1dd` | All 40 themes at first paint; saved and stale theme pairs; both dropdowns; dragging; stacked Escape; graph tooltip; config export and import | Same |
| 3 | `ca413bd` | Engine menu by click, `E`, click outside and choosing; suggestions with arrows and Escape; popup alert and confirm, focus trap, Escape, OK, Cancel, backdrop; sync icon states; 40 themes; phone | Same |
| 4 | `3a33897` | Card drag swap and insert zone; monitor columns 1–3; Quick Links layouts; todos (tick, move, edit, drag, delete, add); card "add" buttons; month and week navigation; World Clock calculator; contrast of every card text in 40 themes; phone | Only card heights and timing differed |
| 5 | `9479d6c` | Preferences opened and closed every way; every tab and setting; add (with empty-save checks), edit and delete in every list; event form; drag reorder; stacked Escape; contrast in 40 themes; desktop and phone | Only the intended changes differed |
| 6 | `f7d96be` | Drag onto cards and insert zones; all height modes; 1–4 columns and spans; line and bar graphs, grid lines, tooltip; timer refresh and shape; 3 themes and phone; computed colours in 40 themes | Only the bar and number colours differed |
| 7 | `2df1f62` | Computed style and position of every element in every state, desktop and phone; root and body styles in 40 themes; module toggle; monitor add, edit and delete; GitHub delete; theme selects with nothing saved; scheme change; the live service worker | Only the removed attributes and the RSS preview gap differed |

Phases 2 to 7 also compared the phase 0 screenshot set for layout and readability, and the browser console. The console only ever showed the expected service worker error under Playwright.

## Not verified

- Browsers other than Chromium (Firefox, Safari), real phones, and touch dragging. Moving and resizing in Grid mode was tested with emulated touch, but not on a real device.
- The build script on macOS or ARM.
- Live data from real servers: monitors, SNMP, RSS, Speedplane and DNSPlane all ran against mocks. Disk cards, and filled-in RAM, firmware, system and baseboard cards, had no data on the test machine.
- Adding an ICS calendar (blocked by an old bug, below) or a disk module.
- Config export and import after phase 5 converted preferences. They were checked in phases 1 and 2. Downloading a stored server config was never checked.
- Search history delete and clear: neither build changed any saved data, so the test proved nothing.
- A real sync error or offline state. The icon states were set by script.
- Quick Links favicons: the seeded links use icons instead.
- Upgrading from the old service worker cache to the new one. The two builds ran on different ports, which the browser treats as separate sites.
- Whether the derived look of each theme is pleasing. That is a judgement to make by eye.

## Old problems left alone

All of these were already present before the migration, in the old build as well.

- **"Add ICS Calendar" opens several dialogs.** Each time preferences opens, `initICSCalendars` adds another click handler, so the button then opens one dialog per opening.
- **Escape with a popup over an edit dialog** closes the edit dialog underneath first.
- **Escape doesn't close preferences** while the cursor is in the event-title field.
- **Dragging a world clock zone** in preferences does nothing. The up and down buttons work.
- **Phone width.** The dashboard keeps the saved column count (3 by default), so cards are about 80 px wide. Their headings, timers and drag handles are cut off, cards can't be dragged, and the todo checkbox can't be clicked. This is still so in Flow mode. Grid mode shows one column on narrow screens.
- **Pressing on a timer and moving the mouse** starts a card drag, although `layout.js` tries to prevent it.
- **The service worker's precache list** misses `popup.js`, `dnsplane.js`, `speedplane.js`, `websocket.js` and `worldclock.js`. They are still cached when first loaded.
- **minimal-green and minimal-orange** have low-contrast primary-coloured text: today's date, week events, links, the active tab, Save buttons and the "Insert" label, at 2.4 to 2.8:1. Their primary colour is the same as their old accent, so this would be fixed in the theme colours.
- **daisyUI 5.8.3 with a prefix** breaks its `rotator` keyframes. That only affects `d-text-rotate`, which the app doesn't use.

## Layout modes (added after the migration)

The dashboard has two layout modes, chosen in Preferences > Layout. Flow is the old layout and is unchanged. Grid lets you put each card where you want it.

| Commit | What it did |
| --- | --- |
| `b70acd4` | Grid mode: saved places, display, copying the Flow layout on the first switch, the mode switch, Tidy up and Reset grid in the Layout tab, one column on narrow screens |
| `c4c080f` | Backend: store the current layout format (see below) |
| `f010c32` | Edit mode: move and resize cards with the pointer, live push-down, Tidy up in the footer, Escape, double-click to fit the height |
| `432ea57` | The edit-mode look, and a smooth edge on the resize handle |
| (docs) | Service worker, README and these notes |

### How it works
- **Saved data.** Grid extends the existing `layoutConfig` key with `mode` (`flow` or `grid`; missing means `flow`) and `grid` (`{moduleId: {x, y, w, h}}` in cells). Each mode keeps its own data, so switching back and forth loses nothing. Config export and import already included the key.
- **Display.** In Grid mode `#moduleGrid` is a CSS grid of 12 columns and 20 px rows with the usual 16 px gap. Each slot gets an inline `grid-column` and `grid-row`, and the card fills it and scrolls its content. The browser handles window resizes; the Flow height logic and its observers don't run.
- **Placement rules** are in `static/js/layout-grid.js`, with no page access: push down (the moved card wins, cards in the way move below it), tidy up, first free spot, copying from Flow, and reading order. `layout.js` does everything that touches the page.
- **First switch to Grid** copies each card's Flow column, span, top and height, rounded to cells, so nothing appears to move. A card with no saved place, or whose place is taken, goes to the first free spot.
- **Edit mode** uses pointer events, so mouse, touch and pen work. Moving and resizing preview the result live and save once on drop. Flow keeps its HTML5 drag-and-drop; Grid doesn't bind it.
- **Narrow screens** (under 640 px of grid width) show one column in reading order, without changing the saved places, and hide Edit layout.

### Fixed along the way
- **The layout never reached the server.** Since `dc5e800` (masonry layout), the server checked `layoutConfig` against the old rows format and rejected the current `{maxWidth, columns, modules}` format. So the layout was only ever kept in the browser it was made in. `c4c080f` adds a check for the current format (`ValidateModulesLayoutConfig`, with tests) and keeps the old check for the rows format.
- **Saves bouncing between browsers.** Once the server accepted layouts, two open browsers saved back and forth, up to 213 times for one mode switch. Three causes, all fixed in `b70acd4`:
  - `renderLayout` saved twice in the middle of its clean-up; it now saves once at the end.
  - The comparison that skips unchanged saves used `JSON.stringify`. Go returns object keys sorted, so the server's copy never compared equal. Keys are now sorted before comparing.
  - Cards that were re-added (monitoring, SNMP) were put back in page order, which differed from the saved order. They now go back in their saved order.
- Now a mode switch saves once, and a reload two or three times.

### Traps
- **Top-level functions are already `window` globals.** The scripts are classic scripts, so `function loadLayoutConfig` already makes `window.loadLayoutConfig`. A wrapper assigned to `window.loadLayoutConfig` replaced the original and then called itself, endlessly. The plan had listed missing exports of `loadLayoutConfig` and `renderLayout` as a bug, but there was none. The guard against re-rendering mid-drag went into `loadLayoutConfig` itself.
- **A hard gradient stop isn't antialiased.** The handle's triangle was `linear-gradient(135deg, transparent 50%, primary 50%)`. Column widths are rarely whole pixels, and at some fractional positions Chrome drew the diagonal in 2 px steps. It is now a `clip-path` on a `::before`, whose edge Chrome antialiases. The handle itself stays a full square, so the whole corner still starts a resize.
- **`dblclick` doesn't fire on the handle.** Pointer capture and the re-render after each press stop the browser from pairing the clicks, so `layout.js` detects two presses within 400 ms itself.
- **Measure Flow after it settles.** Reset grid copies from Flow, and the calendar card grows after its first paint. The copy waits a frame and 250 ms.

### How it was checked
Playwright in headless Chromium against the running app, with seeded storage and mocked APIs, as in the migration phases.

| Check | Result |
| --- | --- |
| Flow compared with `b8ab8c7` at 1600, 1000 and 390 px wide, with 1, 2 and 4 columns, including a drag swap | Identical |
| Grid display: switching modes both ways, copying from Flow (within one row), reloading, Tidy up, Reset grid, which controls each mode shows, narrow screens | 24 checks pass |
| Edit mode: moving, resizing and their limits, push-down, Tidy up, Escape mid-drag and to leave, links blocked only while editing, double-click to fit, one save per drop, reloading, modules turned off and on, added and removed, emulated touch, narrow screens | 40 checks pass |
| Two browsers open at once | The change shows in the other browser, with no repeated saves |
| The edit look in all 40 themes, measured from screenshot pixels and on a contact sheet | Visible in every theme; see below |

The handle is the theme's primary colour on the card. It reaches 3:1 or more in 37 themes. It is weaker in minimal-green (2.5:1), minimal-orange (2.8:1) and forest-light (2.0:1), from the same primary colours as the text contrast problem above. The dashed outlines are the primary colour at 65%, the strength chosen by eye, and measure between 1.2:1 and 6.6:1. On dark themes, the darker shade around the edit area barely differs from the page, so the dashed outline is what marks the area there.

Not covered: moving cards with the keyboard; Firefox and Safari; real touch devices.

## Open decisions

- **Matrix timer:** the old one was rotated 45° into a diamond. Should that come back? It's a one-line change.
- **minimal-green and minimal-orange:** should their primary colours change for better contrast? forest-light's resize handle has the same weakness.
- **Old problems:** should any of the list above be fixed, as separate commits?
- **Phone width in Flow mode:** Grid mode now shows one column on narrow screens. Should Flow do the same?
- **The branch:** it is ready for a pull request into `main`.
