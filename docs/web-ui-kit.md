# Web UI kit and theming

Last updated: 2026-12-31

How the web app is themed and which shared building blocks exist: design tokens, light and dark themes, the self-hosted font, `shared/lib` helpers and the `shared/ui` component kit. Pages, routing and data fetching are not covered here; the delivery plan is in [mvp-plan.md](../apps/web/docs/mvp-plan.md).

Entry points:

- `apps/web/src/app/styles/tokens.css` (all design tokens)
- `apps/web/src/app/styles/global.css` (font import, base reset, focus ring)
- `apps/web/index.html` (inline no-flash theme script)
- `apps/web/src/shared/lib/index.ts` (`useTheme`, `getNextStepTone`, `formatNextStepLabel`)
- `apps/web/src/shared/ui/index.ts` (the public API of the UI kit)
- `apps/web/src/app/App.tsx` (mounts `ToastProvider`)
- `apps/web/src/shared/server-wake/ServerWakeNotice.tsx` (notice while the API wakes up, outside the kit)

## Architecture

```
index.html  --inline script-->  <html data-theme="light|dark">
                                      |
global.css --imports--> tokens.css  (:root = light, [data-theme='dark'] = dark)
                                      |  CSS custom properties
                                      v
shared/ui/<Component>/<Component>.module.css   (var(--...) only)
shared/ui/*  --uses-->  shared/lib/theme, shared/lib/next-step

app/App.tsx:  QueryClientProvider > ToastProvider > RouterProvider
```

Layers follow Feature-Sliced Design: `shared/ui` and `shared/lib` import nothing from higher layers. `shared/ui` is built on Radix (`radix-ui` package) for behavior and accessibility, and on Lucide (`lucide-react`) for icons. Styling is plain CSS modules over tokens.

## Tokens and theming

Tokens are CSS custom properties in `apps/web/src/app/styles/tokens.css`:

| Group             | Examples                                                                                                                     | Notes                                                                                                                                                                                                                |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Theme colors      | `--bg`, `--surface`, `--surface2`, `--border`, `--text`, `--muted`, `--accent`, `--danger`, `--warn` (plus `-soft` variants) | Defined twice: light on `:root`, dark on `[data-theme='dark']`.                                                                                                                                                      |
| Stage dots        | `--stage-wishlist` to `--stage-rejected`                                                                                     | Wishlist is teal for contrast. `--stage-rejected` is below 3:1 on purpose because the dot always sits next to the stage name.                                                                                        |
| Shadows and scrim | `--shadow`, `--shadow-overlay`, `--shadow-toast`, `--shadow-drag`, `--shadow-card-hover`, `--overlay`                        | `--shadow` is per theme; the others and `--overlay` are the same in both themes.                                                                                                                                     |
| Logo ground       | `--logo-bg`                                                                                                                  | The light background behind a company logo, the same in both themes.                                                                                                                                                 |
| Typography        | `--font-sans`, `--font-size-body`, `--font-size-label`, `--font-size-chip`, `--font-size-title`, `--font-size-page-title`    | `--font-sans` starts with `Inter Variable`, from `@fontsource-variable/inter` (self-hosted, imported in `global.css`). `--font-size-page-title` is the 24px desktop page title (16px `--font-size-title` on mobile). |
| Shape and spacing | `--radius-sm` to `--radius-pill`, `--space-1` to `--space-5`                                                                 | Theme-independent.                                                                                                                                                                                                   |
| Interaction       | `--focus-ring`, `--focus-ring-offset`, `--control-height` (44px), `--duration`                                               | `--duration` becomes `0ms` under `prefers-reduced-motion: reduce`.                                                                                                                                                   |
| Layout            | `--top-bar-height` (60px)                                                                                                    | The mobile top bar height. The sticky stage tabs of the board sit just below it.                                                                                                                                     |

### Adding a token

1. Theme-dependent color: add `--name: #hex;` to both `:root` and `[data-theme='dark']`. Keep it a plain one-line hex declaration, because `apps/web/src/app/styles/tokens.contrast.test.ts` parses these lines and checks contrast in both themes. If the new color is a text or surface pair that must meet a ratio, add it to that test.
2. Theme-independent value: add it to the last `:root` block ("Theme-independent tokens").
3. Use it as `var(--name)` in a CSS module. Do not hard-code colors, radii or heights in components.

### How theme switching works

- Theme logic lives in `apps/web/src/shared/lib/theme/`. `Theme` is `'light' | 'dark'`. `ThemeChoice` is what the user picked: a `Theme`, or `'system'` for "Auto", which means nothing is stored and the system preference decides.
- The effective theme is the stored choice (`localStorage` key `jt-theme`, exported as `THEME_STORAGE_KEY`) or, until the user chooses, the `prefers-color-scheme` media query. `resolveTheme`, `getEffectiveTheme` and `applyTheme` (sets `document.documentElement.dataset.theme`) are in `theme.ts`. Storage access is wrapped in `try`/`catch`, so blocked storage only means the choice lasts for the page.
- `useTheme()` (`use-theme.ts`) returns `{ theme, choice, toggleTheme, setChoice }` through `useSyncExternalStore`. `theme` is the effective theme; `choice` is the stored `ThemeChoice` (`'system'` when nothing is stored). `toggleTheme` stores the opposite theme as the explicit choice. `setChoice(choice)` stores a theme, or for `'system'` removes the stored value; it applies the theme and notifies subscribers in the same tab, so every mounted consumer (the sidebar `ThemeToggle` and the mobile menu's Appearance choice) updates together. The hook also reacts to system preference changes (only while nothing is stored) and to `storage` events from other tabs.
- `readThemeChoice()`, `clearStoredTheme()` and `storeTheme()` are the storage helpers in `theme.ts`; all three wrap `localStorage` in `try`/`catch`.
- No-flash script: `apps/web/index.html` has an inline `<script>` in `<head>` that repeats the same resolution logic and sets `data-theme` before the first paint, so dark mode does not flash. It cannot import modules because it runs before any module loads, so the key and logic are duplicated. `theme-script.test.ts` keeps the script and `theme.ts` in sync.
- CSP note: the production `Content-Security-Policy` (`script-src 'self'` in `apps/web/vercel.json`) blocks inline scripts. The one inline script is allowed by its hash (`'sha256-...'` of the script text, LF line endings). Any edit to the script changes its hash: update the hash in `apps/web/vercel.json`, or the hosting tests in `apps/web/test/hosting/` fail. Do not add `'unsafe-inline'` to `script-src`.

## Key modules

### shared/lib

| Module                               | Purpose                                        | Main exports                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Depends on                   |
| ------------------------------------ | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `apps/web/src/shared/lib/theme`      | Theme state and persistence                    | `useTheme`, `THEME_STORAGE_KEY`, types `Theme` and `ThemeChoice` (the module index); helpers such as `applyTheme` are internal to the module                                                                                                                                                                                                                                                                                                                                                                                                                                                   | `localStorage`, `matchMedia` |
| `apps/web/src/shared/lib/next-step`  | Tone and label of the next step date for cards | `getNextStepTone(nextStepAt, now)`, `formatNextStepLabel(nextStepAt, now)`, `formatShortDate(date)` (plain date, such as `Nov 6`), `formatDateWithYear(date)` (such as `Nov 3, 2026`), `formatNextStepCountdown(date, now)` (chip text: `Overdue`, `Today`, `Tomorrow`, `In {n} days`), `formatNextStepDateLine(date, now)` (such as `Wednesday, Nov 11 · 14:00`), `formatNextStepShortLine(date, now)` (the same with the short weekday, such as `Wed, Nov 11 · 14:00`, for the dialog), `formatNextStepTile(date)` (month and day), type `NextStepTone` (`overdue`, `soon`, `later`, `none`) | `Intl.DateTimeFormat`        |
| `apps/web/src/shared/lib/initials`   | Up to two initials for a text avatar           | `getInitials(text)`: first letter or digit of the first two words, uppercased; falls back to the first character when no word has one                                                                                                                                                                                                                                                                                                                                                                                                                                                          | none                         |
| `apps/web/src/shared/lib/date-input` | Local date and time values of the form inputs  | `toDateTimeInputs(date)` gives `{ date: 'YYYY-MM-DD', time: 'HH:mm' or '' }`; `fromDateTimeInputs(date, time)` gives a `Date` or `null` (built from local parts, never `new Date('YYYY-MM-DD')`); `readNativeInputValue(value, ref)` gives a malformed value for a half-typed native input (`badInput`), so a schema reports it                                                                                                                                                                                                                                                                | none                         |
| `apps/web/src/shared/lib/web-link`   | Safe display of a user-supplied web link       | `parseWebLink(value)` gives a `URL` only for an absolute http or https link without a user name or password, else `null`, so such a value is shown as plain text and never becomes an href; `formatWebLinkText(url)` gives the host, path, query and hash without the scheme, with a lone `/` dropped and an internationalised host as punycode                                                                                                                                                                                                                                                | `URL`                        |

`next-step` compares calendar days in the local time zone (built from local year, month and day), so a 23 or 25 hour DST day still counts as one day. `overdue` is before today, `soon` is today up to two days ahead, `later` is after that. Labels: `Overdue · Nov 6`, `Today`, `Tomorrow`, a weekday plus date within six days, otherwise the date, and `No next step` for `null`. Both functions take `now` as an argument, which keeps them testable.

`date-input` follows the same local calendar. The API has no "has time" flag, so a next step without a time is stored as local midnight: `toDateTimeInputs` gives an empty time for local 00:00:00.000, and a deliberate 00:00 reads back as the date only. This is an accepted limitation. In a zone whose DST starts at local midnight (for example America/Santiago) that midnight does not exist, so the browser gives 01:00 and a date-only next step on that day reads back with that time; this is not handled. A time inside a spring-forward gap on the same day (for example 02:30 in a zone that moves its clock at 02:00) is shifted to 03:30 by `fromDateTimeInputs`, which returns null only when the shift crosses midnight. The next step dialog does not shift such a time: it rejects it on Save with a message and sends nothing (`chosenNextStepAt` in `pages/application-detail/model`, which reads the time back). The create and edit application forms still save 03:30; this is documented, not handled there.

### shared/ui

All components are exported from `apps/web/src/shared/ui/index.ts`; each lives in its own folder with a CSS module and a test.

| Component                                                                        | Purpose                                       | Props at a glance                                                                                                                                                                               | Built on                 |
| -------------------------------------------------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------ |
| `Button`                                                                         | Action button                                 | `variant` (`primary`, `secondary`, `ghost`, `danger`), `loading`, native button props, `ref`; `type` defaults to `button`                                                                       | native, Lucide `Loader2` |
| `FormField`                                                                      | Label, hint and error around one control      | `label` (a node, so part of it can be styled), `hint`, `error`, `required`, `labelAside`, `describedBy`, `footer`, `children: (controlProps) => ReactNode` (render prop)                        | native                   |
| `StatusBadge`                                                                    | Text with a colored dot                       | `label`, `tone` (`neutral`, `teal`, `blue`, `violet`, `green`, `muted`)                                                                                                                         | native                   |
| `DateChip`                                                                       | Next step chip                                | `tone: NextStepTone`, `label`                                                                                                                                                                   | Lucide                   |
| `Dialog`                                                                         | Modal, center or bottom sheet                 | `title` (required), `description`, `icon`, `children`, `footer`, `open`, `onOpenChange`, `trigger`, `placement` (`center`, `bottom-sheet`), `closeLabel`, `initialFocusRef`, `onCloseAutoFocus` | Radix Dialog             |
| `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`                                 | Tabs                                          | Radix props (`value`, `onValueChange`, `defaultValue`) plus `className`; `TabsList` takes `variant` (`segmented` default, `pills`)                                                              | Radix Tabs               |
| `DropdownMenu`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuSeparator` | Action menu                                   | `trigger`, `align`, `open`, `onOpenChange`, `onCloseAutoFocus` (for an item that opens a dialog and must keep the focus); item: `icon`, `tone` (`default`, `danger`), `disabled`, `onSelect`    | Radix Dropdown Menu      |
| `Select`                                                                         | Single choice list                            | `options` (`value`, `label`, `disabled`, `icon`), `value`, `onValueChange`, `placeholder`, `prefix` (decorative text before the value), `disabled`, `name`, `id`, `aria-*`                      | Radix Select             |
| `ToastProvider`, `useToast`                                                      | Transient notifications                       | `useToast().show({ title, description, action, tone, duration })`; provider: `dismissLabel`, `viewportLabel`                                                                                    | Radix Toast              |
| `ThemeToggle`                                                                    | Icon button switching light and dark          | none                                                                                                                                                                                            | `useTheme`, Lucide       |
| `SideSheet`                                                                      | Panel sliding in from the right edge          | `open`, `onOpenChange`, `title` (accessible name, not shown), `children`, `onCloseAutoFocus`, `panelProps` and `scrimProps` (pointer handlers, inline styles)                                   | Radix Dialog             |
| `FullScreenDialog`                                                               | Layer covering the screen, grown from a point | `open`, `onOpenChange`, `title` (accessible name), `trigger`, `reveal` (`{ x, y, radius }` in viewport pixels), `initialFocusRef`, `onCloseAutoFocus`, `children`                               | Radix Dialog             |
| `ButtonLink`                                                                     | Navigation styled as a `Button`               | `to` and other router `Link` props, `variant` (as `Button`), `className`                                                                                                                        | React Router `Link`      |
| `VisuallyHidden`                                                                 | Text for screen readers only                  | native `span` props; pass `aria-live` to announce changes                                                                                                                                       | native                   |

Behavior notes:

- `FormField` calls its child with `{ id, 'aria-invalid', 'aria-describedby' }`; spread them on the control. It works with react-hook-form, for example `(props) => <input {...props} {...register('company')} />`. `label` takes a node, so a part of it can be styled (the reschedule dialog mutes "(optional)"). The `required` prop only adds a visual asterisk; set `required` on the control itself. `labelAside` is shown in the label's line but outside the `<label>`, so it is not part of the control's name; pass `null` to keep that line while there is nothing to show. `footer` is shown below the hint and the error. `Select` accepts the same props, so the label points at its trigger.
- `StatusBadge` is domain-free: it knows tones, not application statuses. `entities/application` maps a status to a tone with `APPLICATION_STATUS_TONES`. `DateChip` likewise receives the tone and label computed by `shared/lib/next-step`.
- `Select` option values must not be empty strings (Radix reserves them).
- `Select` `prefix` is decorative and hidden from assistive technology, so the trigger is named with `aria-label` and its value is read once (the detail page shows the word "Stage" this way).
- `ButtonLink` is for navigation only: it renders a router `Link` with the `Button` styles. Actions (saving, moving, deleting) stay `Button`s.
- `FullScreenDialog` is a Radix Dialog for a whole-screen layer. Its reveal animation stops under `prefers-reduced-motion`.
- `TabsList variant="segmented"` (default) is the boxed control of the sign-in page. `variant="pills"` is a row that scrolls sideways without a visible scrollbar, with a bottom border and an accent-soft active tab; use it for the stage tabs of the mobile board. Its focus ring is drawn inside the row padding, so the scroll area does not cut it off.
- `ToastProvider` is mounted once in `apps/web/src/app/App.tsx`. `useToast` throws outside the provider.

### Accessibility

- Touch targets: `--control-height` is 44px and is used for buttons, form controls, the select trigger and options, menu items, the dialog close button, toast actions and dismiss, and `ThemeToggle`. The segmented tabs trigger is the exception at `min-height: 40px`. The `pills` tabs are 40 px high, and a pseudo-element extends each target to 44 px.
- `FormField`: the label is tied to the control with `htmlFor`; hint and error ids go into `aria-describedby`, after the ids passed in `describedBy` (for texts inside `labelAside` or `footer`, which are not linked on their own); the error is `role="alert"` and sets `aria-invalid` on the control.
- `Button` with `loading`: shows a spinner, sets `aria-busy` and `aria-disabled` but not native `disabled`, so keyboard focus stays; the click handler calls `preventDefault`, which also blocks form submission (including Enter in a field).
- `StatusBadge` and `DateChip`: the text carries the meaning. The dot is `aria-hidden`; `DateChip` uses a different icon per tone, so tone is not conveyed by color alone.
- `Dialog`: `title` is the accessible name; `description` is the accessible description (without one, `aria-describedby` is explicitly cleared); the close button is named by `closeLabel`. Focus trapping and Escape come from Radix.
- `Toast`: errors (`tone: 'error'`) use Radix `type="foreground"`, so they are announced immediately, stay 8 seconds and show an alert icon. Other toasts use `background` (announced at the next pause) and stay 5 seconds. Actions get `altText` (defaults to the label); the region is named by `viewportLabel`.
- `ThemeToggle`: `aria-label` is "Switch to light theme" or "Switch to dark theme" depending on the current theme; the icon is decorative.
- `SideSheet`: `title` is the accessible name of the dialog and is visually hidden. The panel is mounted only while open (plus its exit animation), so a closed sheet adds nothing to the DOM. Escape and a press on the scrim call `onOpenChange(false)`; focus is trapped and returns on close, and `onCloseAutoFocus` can take over where focus goes. Its animations stop under `prefers-reduced-motion`.
- Motion and focus: `--duration` is `0ms` when the user prefers reduced motion; a global `:focus-visible` ring is defined in `global.css`.

### ServerWakeNotice

`ServerWakeNotice` (`apps/web/src/shared/server-wake/`) tells the user that the API may be waking up. It is not in `shared/ui`, because everything about the cold start stays in one folder that can be deleted; see [Waiting for a sleeping API](./authentication-flow.md#waiting-for-a-sleeping-api).

- Mounted once, in `RootLayout`, next to the loader or the page, so it works on every route, including `/login`. It takes no props.
- It shows while a `waitForServer` call has been running for 3 s or more, and disappears when the last such wait ends, for any reason.
- The `role="status"` region is always in the DOM and empty until then, so screen readers announce the text when it appears.
- It is a fixed layer at the bottom of the screen (bottom right from 768px) with `z-index: 30`: above the page, the mobile top bar and the new application button, below dialogs, menus and toasts (50 and up). It has `pointer-events: none`, so clicks pass through.
- It renders nothing unless the app is built with `VITE_API_COLD_START=true`.

## Data flow

1. First paint: the inline script in `index.html` sets `data-theme` from `jt-theme` or the system preference.
2. React starts: `useTheme` reads the same value through `getEffectiveTheme`, so the state matches what is already painted.
3. The user clicks `ThemeToggle`: `toggleTheme` writes `jt-theme`, sets `data-theme` and notifies subscribers; the CSS custom properties switch at once.
4. A feature shows feedback by calling `useToast().show(...)`, and `ToastProvider` renders it in the viewport.

## Theme controls in the app shell (phase 15)

The app shell (`widgets/app-shell`) has two theme controls, and both use `useTheme` and nothing else:

- The sidebar renders `<ThemeToggle />` (import from `@/shared/ui`). It needs no props and no extra provider, because `useTheme` keeps its state outside React.
- The mobile menu has an "Appearance" choice with three buttons, Light, Dark and Auto. It reads `choice` and calls `setChoice(...)` from `useTheme`; Auto is `'system'`.

Do not call `applyTheme` yourself and do not add a third control with its own state.

The desktop layout is read by `useIsDesktop()`, `subscribeToDesktop(listener)` and `DESKTOP_QUERY` (`(min-width: 768px)`) in `shared/lib/viewport` (`@/shared/lib`). The mobile menu and the mobile search close when it reaches the desktop layout, and focus then goes to the page, because their buttons are hidden there.

`useMediaQuery(query)` in the same folder is exported for a breakpoint that only one page needs; the page keeps the query and its hook in its own `model` folder. The contacts page does this: `useIsTwoPane()` and `TWO_PANE_QUERY` (`(min-width: 1249px)`, `pages/contacts/model/use-is-two-pane.ts`) decide whether the table and the detail panel sit side by side. Use `useIsDesktop()` for everything that follows the app shell.

`useHasCoarsePointer()` and `COARSE_POINTER_QUERY` (`(pointer: coarse)`) in the same folder tell whether the primary input is a touch screen. The stage select of the detail page uses both hooks: below 768px with a coarse pointer it is a native `<select>` (`NativeStageSelect`), otherwise the kit's `Select`. The native select stays in `pages/application-detail/ui` and is not part of the kit, because only that page uses it and it knows the application stages (`STAGE_OPTIONS`, `StageDot`), which `shared/ui` cannot import.

The board page renders one of two branches from `useIsDesktop()`: the stage columns on desktop, or `StageTabs` on mobile (`pages/board/ui`). The mobile branch shows one stage at a time: a row of pill tabs with the unfiltered counts (sticky below the top bar, `--top-bar-height`), and one panel with that stage's cards. Only the selected tab names its panel in `aria-controls`. The selected stage lives in the URL as `?stage=` (`applied` is the default and is left out). On a touch screen a horizontal swipe on the stage panel moves to the next stage (left) or the previous one (right): at least 50 px and 1.5 times the vertical movement, not within 24 px of a screen edge, and not while pinch-zoomed. The tabs stay the way to change the stage without a gesture. The swipe is `useStageSwipe` in `pages/board/model`, and the panel has `touch-action: pan-y pinch-zoom`. While a touch moves clearly sideways, the stage's content follows the finger: after 10 px, at 1:1, and at a quarter of the distance past the first or the last stage. A swipe that passes the threshold slides the new stage in from the side the swipe came from (about 35% of the panel width, with a fade, 220 ms ease-out). A short swipe, a swipe past an end, a cancelled touch or a second finger moves the content back to rest in 200 ms. Under reduced motion there is no follow and no slide, and the stage change still works; a tab tap does not slide.

The desktop board (`BoardColumns`, `pages/board/ui`) is one `DndContext` around the stage columns, with a drag copy in a `DragOverlay`. Each stage is a droppable (id = status) and each card a sortable item (`SortableCard`: the list item carries the listeners, the link stays a plain link). Cards are dragged by mouse or touch only; there is no keyboard drag, and the `Move` button (16.6) is the way to move a card without a pointer: it opens `StagePicker` (a `Dialog`, centred on desktop and a bottom sheet on mobile) and moves the card to the end of the chosen stage. The collision, drop target and announcements are in `pages/board/model`. A drag stops the click that its release leaves behind for 50 ms (`drag-click-guard.ts`); clicks without a pointer always pass. The Stages region is the hit boundary: a stage scrolled out of its visible part is not a drop target. While a card is dragged, the region shows the grabbing cursor and its links take no pointer events; the drag overlay lets the pointer through, so a sideways wheel reaches the region (a manual check, not a test). The slot follows the height of the pointer inside a stage, also in the header, in the gaps and below the last card. All stages have the same height: the board fills the window (`--page-fill-height`, at least 320 px for the stages), and each stage scrolls its own cards under a fixed header, so only the visible part of a list gives a slot. The cards make room inside the stage of the dragged card. Another stage shows a 2 px accent insertion line in the gap where the card would land (or below its last card at the end slot), and the stage under the pointer gets an accent-soft background with a dashed accent outline (also the stage the card came from, while the card is over it). The overlay copy is lifted: an accent border, a drag shadow and a 2° tilt. A drop changes the cached board at once and is then saved (`useMoveApplication`); a failed save puts the card back and shows an error toast with Retry. While a move is being saved the card is at 80% opacity, and a card that was put back has a red border for 2 s (`moveState` of `ApplicationCard`, set on its root). On mobile each card is one frame with the link and the `Move` strip inside it, so that border goes around the strip too. Focus after a move, a failed save or a card that changes column follows one rule in `pages/board/model/use-stage-picker.ts`, and the live region announces a move from the picker.

## External dependencies

- `radix-ui`: Dialog, Tabs, Dropdown Menu, Select and Toast primitives.
- `lucide-react`: icons.
- `@fontsource-variable/inter`: self-hosted Inter variable font.
- Dev: `@testing-library/user-event` for interaction tests.

## Related

- [mvp-plan.md](../apps/web/docs/mvp-plan.md): phase 12 (this kit) and phase 15 (app shell)
- [data-model.md](data-model.md): the statuses that `StatusBadge` tones will represent
