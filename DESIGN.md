---
name: "Rin Index"
description: "The Amaterasu WebUI system applied to a focused Google Drive file explorer."
colors:
  "ground": "light-dark(oklch(0.955 0 0), oklch(0.118 0 0))"
  "surface": "light-dark(oklch(0.955 0 0), oklch(0.118 0 0))"
  "surface-raised": "light-dark( oklch(0.995 calc(var(--tint) * 0.3) var(--brand-hue)), oklch(0.175 calc(var(--tint) * 1.4) var(--brand-hue)) )"
  "surface-sunken": "light-dark(oklch(0.938 0 0), oklch(0.15 0 0))"
  "surface-nav": "light-dark( oklch(0.948 var(--tint) var(--brand-hue)), oklch(0.132 calc(var(--tint) * 1.3) var(--brand-hue)) )"
  "surface-float": "light-dark( oklch(0.998 0 0), oklch(0.195 calc(var(--tint) * 1.5) var(--brand-hue)) )"
  "hover": "light-dark( oklch(0.935 calc(var(--tint) * 1.4) var(--brand-hue)), oklch(0.215 calc(var(--tint) * 1.6) var(--brand-hue)) )"
  "hover-veil": "light-dark( oklch(0.3 0.03 var(--brand-hue) / 0.045), oklch(1 0 0 / 0.045) )"
  "selected": "light-dark( oklch(0.915 calc(var(--tint) * 2) var(--brand-hue)), oklch(0.245 calc(var(--tint) * 2.4) var(--brand-hue)) )"
  "line": "light-dark(oklch(0.885 0 0), oklch(0.235 0 0))"
  "line-strong": "light-dark(oklch(0.82 0 0), oklch(0.3 0 0))"
  "border": "light-dark( oklch(0.56 calc(var(--tint) * 1.5) var(--brand-hue)), oklch(0.6 var(--tint) var(--brand-hue)) )"
  "edge-light": "light-dark(oklch(1 0 0 / 0.9), oklch(1 0 0 / 0.055))"
  "text": "light-dark( oklch(0.2 0.02 var(--brand-hue)), oklch(0.97 0.006 var(--brand-hue)) )"
  "text-secondary": "light-dark( oklch(0.37 0.02 var(--brand-hue)), oklch(0.83 0.012 var(--brand-hue)) )"
  "text-muted": "light-dark( oklch(0.46 0.018 var(--brand-hue)), oklch(0.72 0.014 var(--brand-hue)) )"
  "accent": "light-dark(oklch(0.16 0 0), oklch(0.98 0 0))"
  "accent-strong": "light-dark(oklch(0 0 0), oklch(1 0 0))"
  "accent-soft": "light-dark(oklch(0.9 0 0), oklch(0.3 0 0))"
  "accent-glow": "light-dark(oklch(0 0 0 / 0.14), oklch(1 0 0 / 0.16))"
  "focus": "light-dark(oklch(0.16 0 0), oklch(0.96 0 0))"
  "button-bg": "light-dark(oklch(0.16 0 0), oklch(0.97 0 0))"
  "button-bg-hover": "light-dark(oklch(0.05 0 0), oklch(1 0 0))"
  "button-text": "light-dark(oklch(0.995 0 0), oklch(0.12 0 0))"
  "success": "light-dark(oklch(0.47 0.12 152), oklch(0.8 0.15 152))"
  "success-soft": "light-dark(oklch(0.94 0.045 152), oklch(0.27 0.05 152))"
  "warning": "light-dark(oklch(0.5 0.11 68), oklch(0.83 0.13 80))"
  "warning-soft": "light-dark(oklch(0.95 0.05 85), oklch(0.28 0.05 75))"
  "danger": "light-dark(oklch(0.5 0.18 25), oklch(0.74 0.16 22))"
  "danger-soft": "light-dark(oklch(0.95 0.035 25), oklch(0.27 0.06 22))"
  "info": "light-dark(oklch(0.48 0.12 240), oklch(0.8 0.1 240))"
  "info-soft": "light-dark(oklch(0.94 0.035 240), oklch(0.27 0.05 240))"
  "tile-ink": "oklch(0.98 0 0)"
  "glow-accent": "light-dark(oklch(0 0 0 / 0.07), oklch(1 0 0 / 0.13))"
  "sheen": "light-dark(oklch(1 0 0 / 0.95), oklch(1 0 0 / 0.11))"
typography:
  "page-title": {"fontFamily": "\"Mona Sans Variable\", \"Mona Sans\", ui-sans-serif, system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif", "fontSize": "clamp(1.625rem, 1.3rem + 1vw, 2.125rem)", "fontWeight": 480, "lineHeight": 1.15, "letterSpacing": "-0.03em"}
  "title": {"fontFamily": "\"Mona Sans Variable\", \"Mona Sans\", ui-sans-serif, system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif", "fontSize": "clamp(1.5rem, 1.2rem + 0.9vw, 1.875rem)", "fontWeight": 500, "lineHeight": 1.15, "letterSpacing": "-0.028em"}
  "section": {"fontFamily": "\"Mona Sans Variable\", \"Mona Sans\", ui-sans-serif, system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif", "fontSize": "1.0625rem", "fontWeight": 540, "lineHeight": 1.15, "letterSpacing": "-0.014em"}
  "body": {"fontFamily": "\"Mona Sans Variable\", \"Mona Sans\", ui-sans-serif, system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif", "fontSize": "0.875rem", "lineHeight": 1.55}
  "small": {"fontFamily": "\"Mona Sans Variable\", \"Mona Sans\", ui-sans-serif, system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif", "fontSize": "0.8125rem"}
  "label": {"fontFamily": "\"Mona Sans Variable\", \"Mona Sans\", ui-sans-serif, system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif", "fontSize": "0.8125rem", "fontWeight": 580}
  "caption": {"fontFamily": "\"Mona Sans Variable\", \"Mona Sans\", ui-sans-serif, system-ui, -apple-system, \"Segoe UI\", Roboto, sans-serif", "fontSize": "0.75rem"}
  "mono": {"fontFamily": "ui-monospace, \"SF Mono\", \"Cascadia Mono\", Menlo, Consolas, monospace", "fontSize": "0.875em"}
rounded:
  "xs": "0.375rem"
  "sm": "0.5rem"
  "default": "0.75rem"
  "md": "0.75rem"
  "lg": "1rem"
  "xl": "1.25rem"
  "full": "9999px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "5": "1.25rem"
  "6": "1.5rem"
  "8": "2rem"
  "10": "2.5rem"
  "12": "3rem"
  "16": "4rem"
components:
  "button-primary": {"textColor": "{colors.button-text}", "rounded": "{rounded.sm}", "padding": "0 1rem", "height": "2.75rem"}
  "button-quiet": {"backgroundColor": "transparent", "textColor": "{colors.text-secondary}", "rounded": "{rounded.sm}", "padding": "0 1rem", "height": "2.75rem"}
  "button-danger": {"backgroundColor": "{colors.danger}", "rounded": "{rounded.sm}", "padding": "0 1rem", "height": "2.75rem"}
  "input": {"backgroundColor": "{colors.surface-sunken}", "textColor": "{colors.text}", "rounded": "{rounded.sm}", "padding": "0 0.75rem", "height": "2.75rem"}
  "panel": {"textColor": "{colors.text}", "rounded": "{rounded.lg}"}
  "pill": {"backgroundColor": "{colors.selected}", "textColor": "{colors.text-secondary}", "typography": "{typography.caption}", "rounded": "{rounded.full}", "padding": "0 0.625rem", "height": "1.5rem"}
  "file-row": {"textColor": "{colors.text}", "rounded": "{rounded.lg}", "padding": "0.5rem 0.75rem", "height": "4rem"}
---

# Design System: Rin Index

## Overview

**Rin Index file explorer**

Rin Index uses the Amaterasu WebUI design system with a dark default, a light mode, and an always-dark navigation rail. Its mark is a faceted ruby and black ribbons on a burgundy tile, inspired by Rin Tohsaka. Mona Sans, restrained headings, lit edges and quiet inset controls make dense file work readable.

The system supports public browsing and administrator work in the same frame. The user-requested sidebar footer presents sign-in or the current session with sign-out. The top bar searches files within the current folder scope; Ctrl+F focuses and selects its search input. Crimson appears in the logo. Interface colours continue to communicate state. Existing shared tokens and primitives determine new screens.

**Key Characteristics:**

- Monochrome brand with semantic state colors.
- Dark default and a light counterpart with an inked sidebar.
- Mona Sans, tabular figures, luminous panel edges and lit icon tiles.
- Keyboard access, visible focus, reduced motion and touch-sized controls.

This record adapts the upstream Amaterasu design supplied for this project. Provenance: [.reference/AMATERASU-DESIGN.md](.reference/AMATERASU-DESIGN.md) and [.reference/web_ui_README.md](.reference/web_ui_README.md). Current implementation authority is [tokens.css](ui/src/styles/tokens.css), [app.css](ui/src/styles/app.css), [components.css](ui/src/styles/components.css), [shell.css](ui/src/styles/shell.css), [index.css](ui/src/styles/index.css), and [ui/src/ui](ui/src/ui). The upstream structure derives from Trestle; Amaterasu supplies the monochrome identity and Blackflare mark.

Frontmatter preserves the actual CSS syntax, including OKLCH, light-dark() and CSS variable expressions. Light values are first, dark values second. CSS remains the runtime source of truth; refresh this record when the implementation changes. The sidecar extends the frontmatter with motion, shadows, breakpoints and renderable component examples. The sidecar tonal ramps are synthetic swatch-panel metadata, not additional runtime palette tokens. This is source extraction, not a claim that browser accessibility or every state has passed verification.

## Colors

The brand is ink on paper in light theme and paper on ink in dark theme. Brand knobs remain zero: brand-hue, brand-chroma and tint.

### Primary

- **Ink / Paper accent:** accent, accent-strong and accent-soft establish action and selection hierarchy.
- **Primary action pair:** button-bg and button-text supply the contrasting action pair; the actual button uses the shared primary gradient material.
- **Focus ink:** focus marks keyboard position independently of hover.

### Neutral

- **Ground and surface:** the page canvas.
- **Raised and floating surfaces:** panels and overlays.
- **Sunken and navigation surfaces:** fields, recessed areas and the navigation rail.
- **Main, secondary and muted text:** reading hierarchy without colored decoration.
- **Lines, control border and edge light:** panel separation, control boundaries and luminous material edges.
- **Hover, hover veil and selection:** pointer and selection states. The hover veil is a wash over the existing fill.

### Semantic states

Success, warning, danger and information each have a foreground and soft background pair. They communicate operation results, quota warnings and actionable failures. They are not brand accents.

**The Semantic Color Rule.** Use the semantic CSS properties in pages. Hue is reserved for success, warning, danger and information, always accompanied by words.

**The Inverted Region Rule.** Keep the sidebar in data-scheme="dark" in both themes. Use data-scheme to re-resolve a subtree palette rather than manually choosing contrasting colors.

## Typography

**Display and body font:** self-hosted Mona Sans Variable with the installed Mona Sans and system sans fallbacks recorded above. The font is shared across headings, labels, tables, navigation and controls.

**Mono font:** the system monospace stack, used for code and copyable technical values. File names remain in the text face.

### Hierarchy

- **Page title:** the larger responsive heading recorded as page-title; it stays light in weight.
- **Title:** the shared heading scale used by base headings and panel contexts.
- **Section:** compact, medium-weight section headings.
- **Body:** dense interface text; the actual body uses the UI size.
- **Small / label / caption:** row metadata, field labels, storage notes and supporting text. Labels are sentence case.
- **Figures:** tabular numerals for bytes, dates, counts, progress and keyboard shortcuts.

Weights generally sit between 420 and 600. Keep light headings rather than replacing them with heavy dashboard typography. Page descriptions remain within 62ch. Long file names truncate in desktop rows and wrap on phones.

## Layout

The desktop shell is a two-column grid: a sticky navigation rail (16.5rem) and a flexible work area. A sticky top bar (4rem minimum) contains folder breadcrumbs, a file-search form and theme control. Content uses the available width, fluid gutters and a four-pixel spacing rhythm. Page groups use the existing page, cluster, spread, split, panel and row helpers.

The navigation rail always re-resolves dark tokens. It includes the original mark, application destinations, real Drive quota state and an authentication card. The card offers sign-in when signed out and current-session information plus sign-out when signed in. The top bar contains a real file-search input. Submitting it navigates to the scoped Search page; Ctrl+F focuses the input and selects its existing value. At 60rem and below, it becomes a horizontally scrolling navigation strip beneath the top bar. The brand moves to the top bar; sidebar footer widgets disappear. Keep the file-search input usable as the top bar reflows on narrow screens.

Dialogs become bottom sheets at 40rem and below, retaining safe-area padding and reachable actions. Default dialogs are bounded by 32rem; wide dialogs by 50rem. Shared split layouts collapse at 64rem; preview composition also resolves to one column on narrow screens. Respect the existing cascade rather than adding contradictory breakpoints.

Default control height is 2.75rem (44px). Fine pointers at 60rem and above use 2.375rem (38px) inside dense work content. Coarse-pointer row actions retain 44px minimum targets. Preserve safe-area insets, horizontal containment, text wrapping and visible focus. Product accessibility requires text contrast of at least 4.5:1; verify it in rendered states rather than assuming token names prove compliance.

Explorer, search, preview, upload and sign-in compositions are recorded separately in [.impeccable/surfaces/index.md](.impeccable/surfaces/index.md). They are task surfaces within this shared system.

## Elevation & Depth

This is a layered, softly lit material. Panels combine a diagonal gradient fill, a luminous one-pixel gradient edge and the existing shadow-card token. Light theme adds soft offset shadows. Dark theme relies primarily on tonal steps and edge light. Inset controls, lit squircle tiles, primary action glow and a single ambient light over the work area share the same light source.

The shadow vocabulary is small: shadow-sm for minor lift, shadow-card for resting panels and controls, shadow-float for floating surfaces, and shadow-modal for modal elevation. Exact values live in the sidecar extensions and runtime tokens. The canvas beam and ambient wash remain restrained and monochrome.

**The Edge Light Rule.** Use the existing layered fills and one-pixel luminous edges for surfaces; do not substitute a new card material.

Motion explains state and location. Fast color/focus changes use ease-out; arrivals use the critically damped spring without overshoot; large sheets use ease-sheet. The small bounce curve is reserved for earned completion feedback. Reduced motion removes animation duration. Keep the shell steady when changing page content.

## Shapes

Controls use small rounded corners; panels and dialogs use larger rounded corners; inset rows and navigation use the default radius. Pills and mobile navigation selection are fully rounded. Icon tiles use the existing squircle proportions. The Rin Index logo has a rounded burgundy tile and keeps the same colours across themes.

Borders are one pixel. Keyboard focus is a two-pixel outline offset by two pixels, with a dedicated field focus treatment. Roundedness expresses component role, not a different identity on each screen.

## Components

### Buttons

The shared Svelte Button uses $props and snippets, with primary, quiet, danger, icon and link variants. Plain native buttons receive the shared secondary material. Primary actions have the lit gradient, contrasting text and soft glow. Quiet actions have no resting fill; destructive actions use danger. Labels wrap when needed and disabled controls dim. Pointer press scales to 0.97 with the existing short transition.

### Fields

Native input and textarea elements use shared field classes and semantic tokens. Per the user's refinement, controls have quiet resting edges; active fields lift through an internal light wash and diffused monochrome shadow instead of a hard white stroke. Composite search owns one shared focus treatment, with no nested input ring. Sorting and search filters use the ported Amaterasu Select with the same focus material: a rounded, checked option menu with arrow/typeahead navigation, Escape dismissal and predictable Tab focus. Menus use a shared viewport-aware portal. Mobile fields use 16px text and touch controls provide at least 44px targets. Windows forced-colors mode retains a system Highlight outline. The Index does not currently contain the InputField or Feedback wrappers listed in the upstream README.

### Panels, rows and file identity

Panels use shared material and large corners. File rows have a selection checkbox for every visitor, a type tile, linked file name, metadata and explicit actions. The shared Checkbox preserves native semantics behind an inset squircle and Lucide check/minus marks. Hit areas occupy their own column without crowding the file identity. Selected rows receive a quiet wash, without bright outline strokes. List and grid are views of the same data. Grid thumbnails use lazy-loaded content and fall back to the type icon. On phones, the list becomes compact divided rows with one secondary-action menu instead of a separate action strip per file. Selection mode replaces the standard explorer toolbar: count, primary Download, copy/save links and clear are grouped in the existing header; permitted administrators also receive bulk Move and Trash. Download starts separate eligible-file transfers and skips folders/restricted files, with browser-permission guidance after starting. Partial selection uses the select-all checkbox's indeterminate state.

### Navigation and file search

The selected navigation link owns its lit fill and aria-current; no separate moving or resizing overlay is used. Public visitors see Files and administrator sign-in; upload management appears for permitted administrator sessions. Search is available through the top bar, without a duplicate sidebar destination. Ctrl+F focuses and selects its field. Loaded folder matches appear immediately, with a 160ms debounced complete-folder query and a 30-second bounded cache. Arrow keys select suggestions; Enter opens a selected item or the full results page; Escape closes suggestions. Full results retain name/type/size and subfolder filters.

### Pills, feedback and progress

Pills have a quiet selected fill and compact sentence-case text. Semantic variants pair the appropriate foreground and soft fill. Inline feedback uses the feedback class with data-tone and alert/status semantics appropriate to the message. Server errors remain inline until resolved; successful actions may use the shared dismissible toast region. Progress bars expose their label and bounded value through progressbar semantics.

### Dialogs and empty states

Modal uses native dialog and showModal(), a labelled heading, initial field focus, Escape/backdrop dismissal and focus restoration. At 40rem and below it is a bottom sheet, with safe-area padding and reduced-motion support. Management dialogs keep operation-specific errors beside the action. Empty states use a lit icon tile, a clear title, one helpful explanation and an action only when available. Loading, empty, unavailable and failed are distinct states. Phone summaries form a compact three-column strip so the explorer remains close to the first viewport; text previews align to the top and long upload names wrap.

## Do's and Don'ts

### Do:

- **Do** compose the shared shell, primitives and semantic tokens.
- **Do** use the Rin Index gemstone mark for the app, generator, and favicons.
- **Do** reserve the primary button for the main action of a view.
- **Do** put server errors inline, keep their text, and offer a relevant recovery action.
- **Do** use words alongside status color and represent unavailable values honestly.
- **Do** preserve keyboard operation, visible focus and reduced-motion behavior.

### Don't:

- **Don't** introduce a new logo, accent hue or font pairing.
- **Don't** use eyebrow labels, gradient text, emoji icons or invented numbers.
- **Don't** put raw colors in page styles or hand-pick inverted-region colors.
- **Don't** replace persistent errors with transient toasts.
- **Don't** bring the upstream FastAPI/Jinja serving model into this Hono/Vite application.
