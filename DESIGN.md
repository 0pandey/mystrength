# MyStrength Design System

Canonical design specification for **MyStrength**. Linked directly to [src/index.css](src/index.css), [src/components/ui/index.tsx](src/components/ui/index.tsx), and [src/i18n/index.ts](src/i18n/index.ts).

## 1. Quality Bar & Core Framework
- **Core Reference Screens**: `Home`, `Active Workout`, `Program`, `Progress`, and `History`.
- **Supporting Screens**: `More` (+ sub-views), `Exercise Library`, `Check-in`, `Weekly Report`, and `Workout Summary` follow the exact same tokens and primitives.
- **Quality Gate (Reuse → Adapt → Create)**: Before introducing any new component, verify whether an existing primitive in `src/components/ui/index.tsx` can perform the job or be cleanly extended.

## 2. Color Semantics & Themes
Defined in `src/index.css` as CSS variables and mapped to Tailwind `@theme inline`:
- **Light Mode**: Clean neutral canvas (`--bg: #f4f4f6`), crisp elevated surface (`--surface: #ffffff`), inset surface (`--surface-2: #f0f0f3`), subtle hairline (`--line: #e3e3e8`), high-contrast ink (`--ink: #111114`, `--ink-2: #4f4f58`, `--ink-3: #6b6b75`).
- **Dark Mode**: Calm near-black canvas (`--bg: #0b0b0d`), subtly differentiated elevated surfaces (`--surface: #151517`, `--surface-2: #1e1e21`), hairline border (`--line: #2b2b30`), crisp ink (`--ink: #f4f4f5`, `--ink-2: #b0b0b9`, `--ink-3: #8b8b95`). Avoid blue-tinted panels.
- **Brand & Semantics**:
  - `--brand` (`#2563eb` light / `#3b82f6` dark): Primary actions, active navigation, selected states.
  - `--success`: Confirmed completion, personal bests, positive progression.
  - `--warn`: Cautions, recovery schedule advisories, unverified assumptions.
  - `--danger`: Errors, destructive actions, pain reports.
  - Semantic colors are never used for decoration, and status is always paired with an icon or text label.

## 3. Typography, Numerals & Units
- System UI stack (`-apple-system`, `SF Pro Text`, `Inter`, `Noto Sans Thai`, `Sarabun`).
- Sentence case everywhere; avoid excessive uppercase labels.
- `.tabular-nums` on all weights, reps, timers, sets, and charts.
- `.nowrap-unit` keeps numbers and units together (`20 kg`, `5 km`) so units never wrap onto a lone line.
- Thai (`:lang(th)`): `line-height: 1.6`, `line-break: strict`, `word-break: normal`.

## 4. Spacing, Radii & Surfaces
- `--radius-card`: `1rem` (`16px`) for `Card` and `ListGroup`.
- `--radius-control`: `0.75rem` (`12px`) for `Button`, `Input`, `Select`, `Stepper`, `Segmented`.
- Pills (`Chip`, `StatusBadge`, `Toast`) use `rounded-full`.
- Maximum 1 level of card nesting (`Card` + `inset` sub-blocks or `ListGroup` dividers).

## 5. Canonical Primitives (`src/components/ui/index.tsx`)
- **Buttons**: `Button` (`primary`, `secondary`, `ghost`, `danger`, `success`; `sm` `min-h-10`, `md` `min-h-11`, `lg` `min-h-12`) and `IconButton` (`44×44px`).
- **Inputs & Steppers**: `Input`, `Select`, `Textarea`, `SearchField` (with clear button), `Stepper` (`–` / numeric input / `+` with `>= 16px` font size to prevent iOS zoom).
- **Cards & Lists**: `Card`, `Section`, `PageHeader`, `ListGroup`, `ListRow`.
- **Selection**: `Chip` / `ChipRow` (horizontal scroll, `no-scrollbar`), `Segmented`.
- **Feedback & Status**: `StatusBadge`, `Notice`, `ProgressBar`, `Stat`, `InfoTip` (contextual expandable help), `ToastHost`.
- **Empty & Loading**: `EmptyState` (icon + title + explanation + relevant CTA), `Skeleton`.
- **Modals & Bottom Sheets**: `Sheet` (portal, Escape-to-close, focus trap, `overscroll-contain`, `safe-bottom` footer) and `ConfirmDialog`.

## 6. Navigation & Responsive Layout (`320px–1440px`)
- **Mobile & Tablet (`< 1024px`)**: Fixed bottom navigation bar (`--nav-h: 3.75rem`, `safe-bottom`) with 5 equal touch targets.
- **Desktop (`>= 1024px`)**: Fixed left sidebar rail (`w-60`) with brand, 5 primary destinations, and active-workout resume card (`--nav-h: 0px`).
- **Active Workout Mini-Bar**: Shown on `< 1024px` when an active workout is minimized on non-Home tabs (`--mini-h: 4.25rem` added to `.page-pad-bottom` so the last scrollable item is never obscured). Never duplicated on Home.
- **Touch Targets & Safe Areas**: Interactive targets `>= 44×44px` (`min-h-11`), `env(safe-area-inset-top)` / `env(safe-area-inset-bottom)` respected, zero horizontal page overflow across `320px`–`1440px`.

## 7. Motion & Accessibility
- Short purposeful transitions (`120–200ms` via `.press`, `.anim-fade`, `.anim-sheet`, `.anim-pop`).
- `@media (prefers-reduced-motion: reduce)` disables all transitions and animations.
- `:focus-visible` outlines on all interactive controls; `aria-pressed`, `aria-current="page"`, `aria-modal="true"`, and screen-reader labels on icon-only buttons.

## 8. Writing Guidelines (English & Thai)
- Natural, concise gym-friendly phrasing; avoid developer jargon (`IndexedDB`, `Auto-Saved`, `Epley`, `Uncalibrated`).
- Proper singular/plural (`1 set` vs `3 sets`).
- Natural Thai written for Thai lifters (`วันพักฟื้น`, `น้ำหนักแผ่น (กก.)`, `แรงที่เหลือ (RIR)`).
