# Web CSS Import and Ownership Map

**Branch:** `feature/beautify-UI`  
**Repository:** `meesamriyaz-cyber/school-erp`  
**Purpose:** establish the verified stylesheet loading order and ownership boundaries before consolidating legacy CSS. This is a source-level map; it does not claim browser-computed style results.

## 1. Entry-point load order

The web entry point is `apps/web/src/main.jsx`:

1. `index.css`
2. `App.jsx`

The application module imports global styles in this order:

1. `theme/tokens.css`
2. `App.css`
3. `components/ui/ui.css`
4. `components/Phase7Management.css`
5. `workspace-foundation.css`

The order matters: later global imports can override earlier declarations when selector specificity and importance permit it. Component stylesheets are additionally imported by their component modules, so the effective cascade is not limited to the five imports above.

## 2. Verified ownership map

| Stylesheet | Import owner | Intended responsibility | Current risk / boundary |
|---|---|---|---|
| `index.css` | `main.jsx` | Entry-level reset, root sizing, focus-visible and baseline typography | Root/body/font defaults overlap with declarations in App and workspace foundation |
| `theme/tokens.css` | `App.jsx` | Shared design tokens and theme variables | Should become the canonical source for color, spacing, typography and theme values |
| `App.css` | `App.jsx` | Legacy application shell and broad historical module styling | Oversized global stylesheet with repeated selectors; broad selectors can leak into role workspaces |
| `components/ui/ui.css` | `App.jsx` | Shared UI primitives | Must remain limited to genuinely reusable controls and primitives |
| `components/Phase7Management.css` | `App.jsx` | Phase 7 management module styling | Global import expands its selectors beyond the owning module unless scoped |
| `workspace-foundation.css` | `App.jsx` | Shared workspace shell/foundation presentation | Contains overlapping root, form, table, dashboard, role and responsive rules; token namespaces are mixed |
| `components/PlatformAdminWorkspace.css` | `PlatformAdminWorkspace.jsx` | Platform administrator workspace | Correctly component-owned; review for global selectors before any layer migration |
| `components/SchoolDashboard.css` | `SchoolDashboard.jsx` | Shared school-admin/principal dashboard presentation | Contains role-specific presentation branches; do not import into Teacher or other workspaces |
| `components/TeacherTimetablePortal.css` | `TeacherTimetablePortal.jsx` | Teacher portal and teacher-owned overview/timetable presentation | Accumulated duplicate generations and repeated overrides remain; cleanup must be selector-by-selector |
| `components/StudentResultsPortal.css` | `StudentResultsPortal.jsx` | Student/Parent portal presentation | Shared component has distinct student and parent content branches; preserve their communication/academic separation |
| `components/SchoolUserDirectory.css` | `SchoolUserDirectory.jsx` | School user directory | Component-owned; verify modal/detail child styles separately |
| `components/SchoolUserCreation.css` | `SchoolUserCreation.jsx` | User creation form | Component-owned; nested under school user directory |
| `components/SchoolUserDetails.css` | `SchoolUserDetails.jsx` | User detail/edit surface | Component-owned; nested under school user directory |
| `components/MessagingWorkspace.css` | `MessagingWorkspace.jsx` | Messaging surfaces for its supported modes | Shared component has admin/teacher/parent modes; scope mode-specific differences explicitly |
| Other `components/*Management.css` and portal CSS | Corresponding component modules | Feature-specific forms, tables and workflows | Keep styles with their feature; inspect for unscoped element or shared legacy class selectors before consolidation |

The table is a verified ownership classification for the stylesheets inspected during this pass, not an exhaustive generated inventory of every CSS file in the repository.

## 3. Role/workspace boundaries

- Platform Administrator: `PlatformAdminWorkspace.jsx` owns its workspace stylesheet and must remain separate from tenant school shell styling.
- School Administrator and Principal: `App.jsx` owns the shared authenticated school shell; `SchoolDashboard.jsx` owns the current shared dashboard component. The role-specific content/permission distinction must remain explicit in JSX and authorization, not be simulated only by CSS.
- Teacher: `TeacherTimetablePortal.jsx` owns its stylesheet. The Teacher portal no longer imports `SchoolDashboard.css`; its overview structure uses `teacher-overview-*` classes. This isolation was validated by the user's passing `TeacherTimetablePortal.test.jsx` run.
- Student and Parent: `StudentResultsPortal.jsx` owns a shared portal stylesheet, but the content and data scopes remain distinct. Parent remains communication-only in the current UI; do not expose student academic sections by styling or shared selectors.
- Mobile: native workspace styling is outside this web CSS map and requires a separate native stylesheet ownership inventory.

## 4. Baseline declarations to consolidate carefully
The token entry point `apps/web/src/theme/tokens.css` imports `@school-erp/design-system/tokens.css`. The generated shared token file defines `--se-font-sans: "Manrope", "Segoe UI", sans-serif` and `--se-font-display: "Plus Jakarta Sans", "Segoe UI", sans-serif`, and also supplies the light/dark color, radius, spacing and motion tokens. The workspace foundation's base body and heading font declarations now reference these canonical variables rather than hard-coding parallel font stacks. This keeps the existing resolved font choices while making the shared token package authoritative.


- `index.css`, `App.css` and `workspace-foundation.css` all participate in root/body typography or baseline styling. Choose one canonical owner for each global declaration before deleting duplicates.
- `theme/tokens.css` should own canonical design tokens. Migrate legacy `--ss-*` and `--se-*` usage only after checking the token definitions and all consuming stylesheets.
- `App.css` contains broad legacy selectors. Do not mass-delete or globally rename them until JSX usage, route/workspace reachability and computed styles have been inspected.
- `workspace-foundation.css` mixes shared primitives with shell/role-specific styles. Split by responsibility only after the exact selectors and consumers are mapped.
- Component stylesheets should not rely on another role's complete stylesheet. Shared primitives belong in the shared UI layer; workspace composition and visual identity remain with the owning workspace.

## 5. Safe consolidation sequence

1. Keep this map as the baseline and complete the remaining import inventory from the repository checkout (including all nested component imports).
2. Inventory global selectors in `App.css` and classify each as shell, shared primitive, feature legacy, or obsolete only after tracing its consumers.
3. Confirm the canonical token definitions and remove duplicate body/font declarations without changing the selected typography.
4. Separate shared primitives from workspace-specific composition; do not move selectors merely because their names look reusable.
5. Introduce cascade layers only after browser support, bundler import behavior and component-level imports have been verified.
6. Consolidate one stylesheet at a time, beginning with a contained component stylesheet rather than the global app stylesheet.
7. For each pass, preserve current rendered states and interactions, run the focused component test, then the complete web suite, and inspect light/dark at desktop/tablet/mobile widths.
8. Keep authorization, API requests, data projections and role navigation unchanged during visual-only cleanup.

## 6. Explicit non-goals

- No role or permission changes.
- No API, endpoint, data-fetching or tenant-boundary changes.
- No removal of legacy selectors based only on duplicate-name counts.
- No claim that source inspection alone proves the browser's computed cascade.
- No global CSS rewrite in a single commit.
