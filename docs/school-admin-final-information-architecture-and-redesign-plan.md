# School Administrator — Final Information Architecture and Full Redesign Plan

**Status:** Approved planning baseline; ready for screen design and implementation sequencing  
**Branch:** `feature/beautify-UI`  
**Decision:** Hybrid navigation; full redesign of every screen and nested workflow  
**Prerequisite:** The screen/workflow inventory in `docs/school-admin-screen-workflow-inventory.md`

> This document finalizes the target information architecture and screen-by-screen design plan. It does not change application code, styles, routes, API behavior, permissions or data models.

## 1. Product direction

The School Administrator workspace will be redesigned as a coherent school operations application, not as a collection of unrelated forms placed behind a long sidebar.

The supplied SchoolSuite references establish the visual direction:
- Deep navy institutional sidebar with clear brand and school identity.
- Bright, calm workspace canvas with white elevated content surfaces.
- Strong page title and context, clear information hierarchy, restrained accent colors.
- Compact but legible navigation, consistent cards, tables, forms and status indicators.
- A dashboard that summarizes operational health and provides purposeful shortcuts.
- Responsive behavior that retains full functionality on smaller screens.

The reference is a visual direction, not permission to copy its sample data or invent dashboard metrics. All values, counts, trends and statuses must come from the existing authorized data sources.

## 2. Final navigation information architecture

### 2.1 Desktop structure

Use a hybrid navigation model:
1. **Overview** is a persistent primary destination, visually distinct from module groups.
2. **Search all modules** is available near the top of the navigation. It searches the full set of destinations available to the signed-in role, not the underlying records.
3. The remaining destinations are organized into collapsible functional groups.
4. The active destination remains visually prominent, and its group automatically expands when selected.
5. The sidebar can collapse to an icon rail on wide screens; tooltips and accessible labels preserve discoverability.
6. The school identity/switcher visual from the reference is retained as an identity/context display. Do not introduce school switching unless an authorized product/API capability already exists.
7. Support/help remains anchored at the bottom where space permits; it must only be presented as an action if a working destination is verified.

### 2.2 Target groups and exact destination mapping

**Persistent**
- Overview

**People & records**
- Students
- Student Documents
- Guardians
- Teachers & Staff
- User Management — School Administrator only

**Academic setup**
- Academic Years
- Academic Terms
- Classes
- Sections
- Subjects
- Class Curriculum
- Teacher Assignments
- Enrollments

**Teaching & learning**
- Attendance
- Attendance Reports
- Timetable
- Examinations
- Grading Scales
- Homework & Classwork
- Certificates & Reports

**Finance**
- Fees & Payments

**Communication**
- Announcements
- Messaging Oversight

This retains all 24 current destinations and labels. The new groups reflect user tasks and relationships more clearly than the current MAIN/ACADEMICS/FINANCE/SYSTEM split. No destination is removed or silently renamed.

### 2.3 Search behavior

- Search is a command/navigation filter over the authorized module list only.
- Matching results show module name and group.
- Keyboard operation: focus search, type, arrow through results, Enter to navigate, Escape to close/clear.
- Empty and no-match states are explicit.
- Search does not search student, guardian, staff, message or financial records.
- User Management must never appear in Principal results.
- Selecting a result expands its group and sets the active destination.

### 2.4 Collapsed and mobile navigation

- Desktop: expanded sidebar by default; optional compact icon rail.
- Tablet: compact rail or drawer according to available width.
- Mobile: off-canvas drawer with backdrop, close control, focus management and body-scroll handling.
- Groups expand/collapse with accessible disclosure semantics and keyboard support.
- Active item, focus state and hover state must be visually distinct.
- Avoid nested scroll traps; sidebar content scrolls independently while the support area remains reachable.
- Respect reduced-motion preferences.

## 3. Shared application shell

### 3.1 Top bar
- Mobile menu control.
- Breadcrumb: Workspace / current module / nested detail where applicable.
- Academic-year context chip when relevant; clearly distinguish active year from a filter selection.
- Notifications affordance only if its behavior is verified; otherwise do not imply unread notification functionality.
- Theme control.
- Signed-in profile identity and role.
- Sign-out action.

Do not make decorative controls look interactive. The school context must remain tenant-derived from the authenticated session.

### 3.2 Page header
Every module receives a consistent header region:
- Eyebrow/category.
- Page title.
- One-sentence purpose statement.
- Context chips (academic year, class, date or status) only when relevant.
- Primary action, if the role is allowed to perform one.
- Optional secondary actions in a consistent overflow area.

The generic "Manage [page]" subtitle is replaced with screen-specific explanatory copy. Do not add unsupported workflows.

### 3.3 Content patterns
Establish reusable, tested patterns before applying them to all screens:
- Summary metric strip.
- Filter/search toolbar.
- Responsive data table and mobile record cards.
- Empty, loading, error, retry and permission-denied states.
- Detail header and section navigation.
- Form field groups and validation summaries.
- Confirmation dialog for consequential actions.
- Toast/inline feedback with accessible announcements.
- Pagination.
- Audit/history timeline.
- Tabs only when switching between meaningful views of the same entity.
- Charts only when data and aggregation are available and meaningful.

### 3.4 Visual system
- Use existing design tokens for typography, colors, spacing, radii, shadows and focus rings.
- Preserve the reference's navy/blue institutional character and restrained green/amber/red status colors.
- Avoid hard-coded font stacks and one-off color values where tokens exist.
- Avoid accumulating override blocks. Each module stylesheet must have a clear ownership boundary.
- Dark mode must remain legible across tables, forms, dialogs, charts and navigation.
- Responsive layouts must be designed intentionally, not achieved by shrinking desktop tables.
- Keyboard focus, contrast and reduced-motion behavior are acceptance criteria.

## 4. Overview — target screen blueprint

**Purpose:** Answer "How is the school operating, and what needs attention today?"

### Layout
1. Page header: School overview, selected academic year and last-updated context.
2. School pulse hero:
   - Attendance summary for a clearly stated date/scope.
   - Present/late/absent breakdown where source data supports it.
   - Net fee collection and outstanding balance only where the current API supplies comparable figures and definitions.
3. KPI row:
   - Active students.
   - Teaching staff.
   - Active enrollments.
   - Fees outstanding.
   Each KPI has a label, value, meaningful comparison/context and a link to its owning module where authorized.
4. School operations quick access:
   - Students.
   - Attendance.
   - Fees & Payments.
   - Teachers & Staff.
   - Timetable.
   - Announcements.
5. Performance and operations area:
   - Attendance trend with truthful period labels and values.
   - Academic performance/recent examination publication summary.
   - Explicit empty state if no published examination exists.
6. Attention/next-actions area only for actionable conditions supported by current data; do not invent alerts.

### Behavior
- Quick-access cards navigate to the corresponding module.
- Dashboard cards respect role permissions.
- Loading/error/empty states are independent per data panel where practical.
- Date and academic-year scope are explicit.
- Avoid fake or hardcoded sample values and misleading chart interpolation.
- Principal sees leadership-appropriate copy but no additional privileged data.

## 5. Full screen-by-screen redesign plan

Each screen is a complete redesign, including its nested states and workflows. Existing API contracts remain unchanged unless a separate approved backend change is made.

### 5.1 People & records

#### 1. Students
**Primary view:** Student directory.
- Header with student count only when count metadata is reliable; Add student action where permitted.
- Search by supported name/admission fields; status filters.
- Table columns: student identity/admission number, class/section or placement where available, status, guardian summary where authorized, actions.
- Mobile cards retain identity, admission number, status and primary action.
- Pagination, loading, retry, empty and no-results states.
- Keep server-side search/filter/pagination behavior.

**Nested workflows:**
- Add student: grouped form sections (identity, admission/placement, contact and other existing fields); clear validation and save/cancel.
- Student detail: identity summary, placement, contact, guardian relationships and existing available record sections.
- Edit student: preserve all current fields and validation.
- Additional guardian management: add/update/remove relationship according to current behavior; clearly identify relationship and contact details. Do not invent guardian photo upload in this flow.
- Guardian communication panel: preserve current communication actions and privacy boundaries.
- Portal account linking: distinct workflow with account search/selection and linked/unlinked state.
- Mother contact import: file selection, validation/preview, row-level errors and import result; preserve import format/contract.
- Destructive or irreversible actions require clear confirmation.

#### 2. Student Documents
- Student selector/context must remain visible after selection.
- Upload panel with document type and existing metadata fields, file constraints and upload progress.
- Document register with type, filename, upload date, status and permitted actions.
- Signature/photo-signature flow where supported.
- Clear no-student-selected, no-documents, upload-error and success states.
- Preserve document endpoint and signature behavior.

#### 3. Guardians
- Search and status filter toolbar.
- Directory table/cards with guardian identity, contact, linked-student count and portal state.
- Guardian detail view: contact details, linked students and portal account state.
- Edit contact workflow.
- Portal account linking.
- Photo/signature upload.
- Email verification send and verify states.
- Deactivation confirmation and clear status feedback.
- Preserve paginated server-side query behavior and relationship scope.

#### 4. Teachers & Staff
- Staff directory with search, staff category and employment-status filters.
- Identity, employee code, designation/category and employment status columns.
- Create/edit staff profile in a structured form.
- Staff detail/history view with employment history and status transitions.
- Clearly distinguish a staff employment record from a school login account.
- Keep active user lookup and current staff APIs intact.
- Do not imply that a staff member has portal access merely because a staff record exists.

#### 5. User Management — School Administrator only
- Security-sensitive directory, searchable and filterable by role/status.
- Show only safe public account fields; never expose internal identifiers/secrets.
- Create user workflow with role-aware field requirements and validation.
- User details view with identity, assigned role and account status.
- Role update workflow with explicit explanation/confirmation.
- Status changes with confirmation and outcome.
- Preserve supported roles and provisioning restrictions; do not add accountant/librarian/transport_manager provisioning or receptionist.
- This destination and all its nested controls are excluded from Principal navigation and search.

### 5.2 Academic setup

#### 6. Academic Years
- Year list with start/end dates, status and active marker.
- Create/edit form with date validation and clear lifecycle states.
- Activate/deactivate actions only as currently supported and authorized.
- Show active-year context consistently across dependent modules.
- Explain downstream impact before consequential state transitions.

#### 7. Academic Terms
- Academic-year selector/context.
- Term list with name, dates and status.
- Create/edit form and date validation.
- Empty state prompts the user to select or configure an academic year.
- Preserve academic-year-scoped queries.

#### 8. Classes
- Academic-year context and class register.
- Class name/level and status fields supported by current model.
- Create/edit and status actions.
- Show section/enrollment relationships where available without duplicating management controls.
- Maintain selected year when navigating back from a nested action.

#### 9. Sections
- Class and academic-year context.
- Section list with section identity and capacity/occupancy only if source data supports it.
- Create/edit/deactivate workflow.
- Keep class selection visible and prevent accidental editing in the wrong class context.

#### 10. Subjects
- Searchable/filterable subject catalogue.
- Subject name/code and status.
- Create/edit/status workflow.
- Clear relationship to class curriculum and teacher assignments without mixing those management tasks into the subject form.

#### 11. Class Curriculum
- Academic year and class selectors.
- Curriculum mapping workspace showing assigned subjects and available subjects.
- Add/remove mapping actions using existing class-subject contract.
- Empty state for unconfigured classes.
- Show missing mappings without inventing mandatory curriculum rules.

#### 12. Teacher Assignments
- Filterable assignment register by academic year, teacher, class, section and subject where supported.
- Create/edit assignment workflow with dependent selectors.
- Clear assignment summary and status.
- Conflict/error feedback from the API.
- Preserve assignment-scoped teacher authorization; never use this redesign to broaden teacher visibility.

#### 13. Enrollments
- Academic-year context and enrollment register.
- Student, class/section, enrollment state and placement details.
- Create enrollment workflow with dependent student/class/section selectors.
- Lifecycle actions: complete, transfer and withdraw, with action-specific confirmation.
- Transfer reason required and retained as immutable history.
- Transfer history view showing previous/next placement and reason.
- Handle duplicate enrollment, capacity and transition conflicts without losing entered context.

**Nested academic-year rollover:**
- Source and target academic-year selection.
- Promotion preview before execution.
- Placement review and validation.
- Execution remains School Administrator-only.
- Preview visibility follows existing authorization.
- Explicit confirmation, progress/result and failure recovery.
- No silent mass promotion or implicit placement decisions.

### 5.3 Teaching & learning

#### 14. Attendance
- Daily register with explicit date, academic year/term, class and section scope.
- Summary counts by present/late/absent where data supports.
- Student roster with clear status controls and optional note.
- Fast marking interaction; accessible keyboard operation.
- Save state, validation, conflict/error and retry feedback.
- Preserve existing attendance read/write endpoints and teacher assignment scope.

#### 15. Attendance Reports
- Filter bar for academic year, term, class and supported date scope.
- Summary strip and detailed report table.
- Clear denominator and calculation definitions where available.
- No-data state distinct from load failure.
- Export/print controls only if a supported implementation exists; do not add inert buttons.

#### 16. Timetable
- Academic year and relevant class/section/teacher filters.
- Weekly timetable grid as primary desktop view.
- Detailed list view as accessible and mobile-friendly alternative.
- Add/edit period form with existing academic scope and fields.
- Delete/edit confirmation and clear validation.
- Show clash/error feedback if returned by existing service; do not invent scheduling rules.
- Keep selected filters and view mode stable through edits.

#### 17. Examinations
- Examination register with year/term/class context and status.
- Create/edit examination workflow.
- Examination detail with subject setup.
- Marks entry view with student roster, marks, absent/pending distinction and validation.
- Consolidated results view.
- Class grade distribution and subject performance analytics when complete data exists.
- Marks audit history.
- Draft/review/publish/status transitions with explicit confirmation.
- Published results must not be silently changed; preserve existing audit and backend safeguards.

#### 18. Grading Scales
- Grading scale register with scope/status.
- Create/edit scale with grade bands and thresholds.
- Validation for overlap/gaps according to existing business rules only.
- Status change confirmation.
- Make clear where the scale is applied if the API provides that relationship.

#### 19. Homework & Classwork
- Assignment register with filters supported by current component.
- Create/edit assignment with academic year, class, section, subject and assignment details.
- Assignment detail and submissions view.
- Submission review workflow and status transitions.
- Due date and submission state hierarchy.
- Preserve teacher ownership and assignment-scoped access; avoid exposing unrelated student work.

#### 20. Certificates & Reports
- Separate certificate register and report-generation/history areas within the module.
- Certificate issuance context: student, enrollment and academic year.
- Certificate detail and void workflow with explicit irreversible-action confirmation.
- Student history report with clear source context.
- Preserve certificate status and history; do not label a voided certificate as deleted.

### 5.4 Finance

#### 21. Fees & Payments
Design as a finance workspace with distinct internal views:
1. **Overview:** fee collection/outstanding summary only where calculations and API definitions are reliable.
2. **Fee structures:** list, create and edit structures.
3. **Invoices:** student invoices and invoice details.
4. **Bulk generation:** class/section/year scope, preview/count where supported, confirmation before issue.
5. **Outstanding report:** filterable balances and clear scope.
6. **Record payment:** amount, date and transaction/reference details supported by API.
7. **Payment history:** transaction list and invoice context.
8. **Reverse payment:** separate guarded workflow requiring a reason, with clear impact and outcome.

Preserve all existing invoice/payment endpoints and validation. Never treat a payment reversal as a normal delete. No unsupported accounting ledger, tax, refund or ageing model should be invented.

### 5.5 Communication

#### 22. Announcements
- Announcement register with status and audience context.
- Compose/edit workflow.
- Audience targeting by the existing academic year/class/section fields.
- Preview audience and content before publishing where the current data supports it.
- Draft/publish/archive or other current lifecycle actions represented explicitly.
- Preserve existing announcement audience and lifecycle contracts.

#### 23. Messaging Oversight
- Admin overview of conversation metadata and status only.
- Conversation list with supported filters and participant context.
- Detail view may show metadata required for oversight.
- Do not render message bodies or provide message-content search to administrators.
- Preserve conversation status/read/close behavior only as currently authorized.
- Clear privacy statement in the screen design so future UI changes do not accidentally expand oversight.

### 5.6 Persistent landing destination

#### 24. Overview
Counted as a top-level destination and designed in Section 4. It is always one click away and not hidden inside a collapsible group.

## 6. Principal experience

Principal uses the same design system and the 23 permitted operational destinations, but not the School Administrator's full system console.

- User Management is absent from sidebar, navigation search, quick access and all contextual links.
- Any school-admin-only action remains hidden/disabled according to existing role rules and must also remain denied by the API.
- Academic-year rollover execution remains School Administrator-only.
- Principal dashboard uses leadership-oriented labels but only data the Principal is authorized to see.
- Do not expose tenant settings, user administration or unfinished system controls through alternate routes or dashboard shortcuts.
- Shared module components must retain role-aware behavior and must not assume the user is a School Administrator.

## 7. Cross-screen workflow and interaction standards

### Directory screens
- Page header → search/filter row → result count/context → table/cards → pagination.
- Keep filters in view and provide a clear reset.
- Use row actions with labels/tooltips and safe confirmation for destructive transitions.
- Mobile cards expose the same actions and key information as desktop tables.

### Detail screens
- Identity/context header with status.
- Primary action area.
- Related records and history grouped into meaningful sections.
- Back navigation returns to the originating list and preserves filters/page where feasible.
- No duplicate data fetching or unauthorized related-record expansion.

### Forms and dialogs
- Group related fields, mark required fields, provide inline and summary validation.
- Preserve entered values on recoverable server errors.
- Disable duplicate submission while a request is pending.
- Confirm only consequential actions; do not add needless confirmation to routine navigation.
- Focus enters and returns from dialogs correctly; Escape behavior is consistent.

### Feedback states
Every data-driven screen must define:
- Initial loading.
- Empty (no records configured).
- No search/filter results.
- Load failure and retry.
- Validation failure.
- Mutation pending.
- Mutation success.
- Conflict/authorization failure.
- Aborted/unmounted request behavior where relevant.

## 8. Implementation sequence and dependencies

Full redesign is approved, but delivery should be incremental so that each group can be reviewed and tested without destabilizing the application.

### Stage A — Shared foundation and navigation
1. Audit and define CSS ownership for shell versus module styles.
2. Build hybrid sidebar, module search, collapsible groups and compact rail.
3. Build topbar, breadcrumbs, page header and responsive drawer.
4. Add shell tests for all destinations, keyboard behavior, search, active state and role filtering.
5. Confirm all current App routing and navigation tests remain valid.

### Stage B — Shared screen patterns
1. Directory/table/card and pagination patterns.
2. Filter toolbar and search.
3. Detail/section navigation.
4. Form layout and validation.
5. Confirmation dialog, feedback and history patterns.
6. Responsive and accessibility regression coverage.

### Stage C — Overview and people
1. Overview.
2. Students and all nested student flows.
3. Guardians and all nested guardian flows.
4. Teachers & Staff.
5. Student Documents.
6. User Management (School Administrator only).

### Stage D — Academic setup and enrollment
1. Academic Years and Terms.
2. Classes and Sections.
3. Subjects and Class Curriculum.
4. Teacher Assignments.
5. Enrollments, transfers and rollover.

### Stage E — Daily teaching and learning
1. Attendance.
2. Attendance Reports.
3. Timetable.
4. Examinations and Grading Scales.
5. Homework & Classwork.
6. Certificates & Reports.

### Stage F — Finance and communication
1. Fees & Payments.
2. Announcements.
3. Messaging Oversight.

This sequence is based on shared data dependencies and risk. It is not a reduction in the approved full scope.

## 9. Acceptance criteria for every redesigned screen

A screen is not complete merely because it looks different. It must satisfy all applicable criteria:

1. Every existing supported workflow remains available.
2. Existing API paths, methods, payloads and response assumptions remain unchanged unless separately approved.
3. Role and tenant boundaries remain intact at UI and API layers.
4. Loading, empty, error, retry, success and conflict states are covered.
5. Desktop, tablet and mobile layouts are reviewed.
6. Keyboard navigation, visible focus, labels and dialog focus management work.
7. Reduced-motion and dark-mode behavior remain usable.
8. Existing tests pass and new tests cover changed behavior.
9. No inert buttons, fake data, decorative metrics or misleading chart values.
10. No hidden functionality or changed permission is introduced under the guise of visual redesign.

## 10. Test strategy and baseline gates

Before each screen implementation:
- Read the component, its stylesheet, tests and all child components.
- Trace its API calls and role conditions.
- Identify existing test coverage and add missing focused tests for high-risk workflows.
- Record the expected UI states and actions.

After each screen:
- Run its focused Vitest tests.
- Run related shared-shell/CSS ownership tests when shared styles change.
- Run broader web tests at the end of a coherent stage.
- Ask the project owner to run local build/device/browser checks where repository tools cannot verify them.
- Never report a test or build as passing until its execution result is observed.

High-risk workflows needing explicit tests include enrollment transfer/rollover, payment reversal, marks publishing/audit, guardian account linking/verification, role changes and administrator messaging privacy.

## 11. Explicit non-goals and safeguards

- No backend/API redesign in this UI program.
- No role expansion or permission changes.
- No new receptionist role or provisioning for unsupported legacy roles.
- No parent access to results, attendance, fees or student documents.
- No administrator access to message bodies through Messaging Oversight.
- No tenant selector that can override authenticated tenant context.
- No fabricated dashboard figures, notification counts, charts or activity.
- No deletion of existing module functionality to simplify a screen.
- No wholesale CSS reset or deletion of legacy styles without a cascade/ownership audit.
- No assumption that every reference screenshot element has an existing functional backend action.

## 12. Readiness and first implementation gate

The information architecture and full screen plan are now defined. Before Stage A application-code changes, use the following gate:

- [x] Hybrid navigation selected.
- [x] Full redesign of all screens and nested workflows selected.
- [x] All 24 current destinations mapped into target groups.
- [x] Principal versus School Administrator visibility recorded.
- [x] Shared shell and reusable page patterns defined.
- [x] All screens have a target layout/workflow plan.
- [x] Delivery stages and acceptance criteria defined.
- [ ] Owner reviews and approves this finalized plan as the implementation baseline.

**First code change after approval:** Stage A shared navigation shell only. No individual module redesign should begin before the new shell architecture and regression tests are in place.
