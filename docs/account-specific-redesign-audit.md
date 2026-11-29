# Account-Specific Redesign — Role, Workspace & Permission Audit

**Repository:** `meesamriyaz-cyber/school-erp`  
**Audit branch:** `feature/beautify-UI`  
**Audit type:** source inspection and design baseline; no application code or authorization changes  
**Platforms:** web and Android/iOS (Expo)  
**Status:** baseline recorded; implementation not yet started

## 1. Purpose and guardrails

This document is the working acceptance inventory for the account-specific redesign. It records the current implementation observed in the branch and separates it from proposed presentation changes.

Non-negotiable constraints:

1. Preserve existing business workflows and API contracts.
2. UI visibility is not authorization. Backend middleware and controller-level tenant, relationship and assignment checks remain authoritative.
3. Do not grant a role additional access merely to make a screen work.
4. Keep platform administration separate from school-tenant administration.
5. Do not represent legacy/unsupported roles as operational workspaces.
6. Treat a successful build or component test as evidence only for what it actually exercises; do not claim end-to-end parity without journey tests.

## 2. Defined account roles

The current `services/api/src/models/User.js` `USER_ROLES` enum contains:

| Role key | Current classification | Workspace status |
|---|---|---|
| `platform_admin` | Platform-wide operator; no tenant association | Supported on web and mobile |
| `school_admin` | School-tenant administrator | Supported on web and mobile |
| `principal` | School-tenant academic/operational leader | Supported on web and mobile |
| `teacher` | School-tenant teaching staff | Supported on web and mobile |
| `student` | Student portal account | Supported on web and mobile |
| `parent` | Guardian/parent portal account | Supported; mobile is currently communication-focused |
| `accountant` | Legacy enum role | No dedicated workspace; new provisioning/assignment blocked in user-management controller |
| `librarian` | Legacy enum role | No dedicated workspace; new provisioning/assignment blocked in user-management controller |
| `transport_manager` | Legacy enum role | No dedicated workspace; new provisioning/assignment blocked in user-management controller |

**Not currently defined:** `receptionist`. Do not add it as a role or imply a receptionist workspace exists without a separately approved product and permission design.

Legacy roles remain in the model and can appear in user-directory filters for cleanup. Their existence in the enum is not evidence of supported product functionality. Existing accounts require a tenant-by-tenant review and an explicit reassignment/suspension decision.

## 3. Current workspace inventory by account

### 3.1 Platform administrator

**Web entry:** `apps/web/src/App.jsx` routes `platform_admin` to `PlatformAdminWorkspace`.  
**Mobile entry:** `apps/mobile/src/app/(app)/index.js` routes `platform_admin` to `PlatformAdminScreen`.

Current web navigation and corresponding mobile sections include:

- Overview / business overview
- Schools directory, school details, school status and subscription details
- Platform user directory, user details, profile, status and role management
- Subscription plans
- Billing / invoices and payment recording or reversal
- Commercial audit/events
- System audit logs and audit outbox, including retry controls

The API routes in `services/api/src/routes/platformRoutes.js` use `platform_admin` authorization (and trusted-origin checks on sensitive operations). This workspace is global and must not be rendered using school-tenant data assumptions.

**Redesign direction:** platform portfolio overview, commercial health, school lifecycle alerts, subscription and payment visibility, operational health, audit traceability. Preserve all existing lifecycle controls and confirmation/reason requirements.

### 3.2 School administrator

**Web entry:** shared school shell in `apps/web/src/App.jsx`; user management is shown only to `school_admin`.  
**Mobile entry:** school administrator branch in `apps/mobile/src/app/(app)/index.js`.

Current web module inventory:

| Area | Existing module / route |
|---|---|
| Overview | `SchoolDashboard` |
| Students | `StudentDirectory` |
| Student records | `StudentDocumentManagement` |
| Guardians | `GuardianDirectory` |
| Staff | `StaffManagement` |
| Communication | `AnnouncementManagement`, `MessagingWorkspace` (admin mode) |
| Academic calendar | `AcademicYearManagement`, `AcademicTermsManagement` |
| Structure | `ClassesManagement`, `SectionsManagement`, `EnrollmentsManagement` |
| Attendance | `AttendanceManagement`, `AttendanceReports` |
| Academic setup | `SubjectManagement`, `ClassCurriculumManagement`, `TeacherAssignments`, `TimetableManagement` |
| Assessment | `ExaminationManagement`, `GradingScaleManagement`, `HomeworkManagement` |
| Finance | `FeeManagement` |
| Identity/access | `SchoolUserDirectory` |

Current mobile modules include Home, Students, Attendance, Timetable, Staff, Enrollments, Admission, Fees, Examinations, Reports, Certificates/Reports, Student Documents and More/profile access.

**Redesign direction:** operational command centre for daily school execution: attendance, admissions, student/staff activity, fee collection, academic operations, urgent work and actionable shortcuts. Do not remove or collapse existing modules into inaccessible destinations.

### 3.3 Principal

**Web entry:** same school shell and much of the same navigation as school administrator.  
**Mobile entry:** shares the school-administrator mobile branch.

Current implementation differentiates principal in at least these ways:

- Web user-management navigation and route rendering are restricted to `school_admin`.
- Backend school user-management and school audit-log routes are restricted to `school_admin`.
- Academic-year rollover is school-admin-only.
- Academic-term create/update is school-admin-only.
- Class-subject mapping deletion is school-admin-only.
- Principal is otherwise included alongside school administrator for many school operational and academic read/write routes.

**Redesign direction:** academic and institutional oversight dashboard: attendance patterns, student performance, examination outcomes, teacher/class activity, enrollment and school reports. Keep shared modules only where backend policy allows them. Do not show school-admin-only identity, audit or lifecycle actions.

**Known UX debt:** shared mobile school-administrator UI currently presents a common navigation and More section; a role-aware navigation map is required before visual implementation.

### 3.4 Teacher

**Web entry:** `TeacherTimetablePortal`.  
**Mobile entry:** `TeacherWorkspaceScreen` plus teacher-specific timetable/home views.

Current web teacher views:

- Overview
- My timetable (weekly/list and print)
- Mark attendance
- Homework & classwork
- My classes
- My students
- Reports
- Examination marks
- Announcements
- Parent messages

Current mobile teacher workspace supports assigned teaching scopes, student roster, attendance, homework and submission review, examination roster/marks, reports, announcements and teacher messaging. Mobile home also provides teaching timetable information.

Backend route evidence shows teacher access is conditional by resource and operation, not a blanket school-admin permission. Examples:
- Teacher may read timetable; timetable create/update is school-admin/principal.
- Teacher may read assigned classes/subjects, assignments and enrollments, subject to controller scoping.
- Teacher may record attendance and access attendance reports, subject to assignment checks.
- Teacher may access examination marks and teacher roster; mark audit is restricted to school-admin/principal.
- Teacher may create/manage homework and review submissions, subject to assignment scoping.
- Teacher may publish/manage announcements under the current route role list, subject to controller rules.
- Teacher messaging is limited to the teacher/parent communication routes and participant checks.
- Teacher must not access school-wide guardian directory/contact data.

**Redesign direction:** teaching-day dashboard with timetable, assigned classes, attendance due, homework/submission review, examination tasks and parent communication. Preserve assignment-level access and do not expose school-wide administration tools.

### 3.5 Student

**Web entry:** `StudentResultsPortal` (shared portal component with role-specific behavior).  
**Mobile entry:** `StudentWorkspaceScreen`.

Current mobile student sections:

- Overview
- My profile
- Learning (homework/submissions)
- Attendance
- Fees
- Results
- Timetable
- Documents
- Notices (including notifications)

Portal API routes permit student and parent roles for profile, documents, attendance, fees, timetable, published results, homework, homework submissions, announcements and child/profile relationships. The controller derives records from the authenticated student or active guardian-child relationship; route permission alone does not imply every parent/student receives the same record set.

**Redesign direction:** personal student landing page, today's timetable, learning tasks, attendance, published results, fee visibility, documents and school notices. All displayed information must remain scoped to the authenticated student identity.

### 3.6 Parent / guardian

**Web entry:** `StudentResultsPortal`, with role-specific branches in the shared component.  
**Mobile entry:** `ParentCommunicationScreen` in the app home, with Notices, Notifications and Messages; current mobile parent path does not render the student workspace sections.

Current parent API scope includes child links/profile, documents, attendance, fees, timetable, published results, homework/submissions, announcements and notifications. Messaging routes allow parent/teacher conversations with participant/relationship checks. The presence of a shared API route does not establish that every data section is currently surfaced in the parent UI.

**Current UI behavior:** both web and mobile parent branches are communication-focused. Web `StudentResultsPortal` explicitly loads only `/portal/announcements` and `/portal/notifications` for parents, with a separate parent messaging view. Mobile `ParentCommunicationScreen` exposes Notices, Notifications and Messages. The shared portal API does define parent-authorized child-data endpoints, but the current parent UI intentionally does not call profile, attendance, fees, timetable, results, homework or documents.

**Redesign direction:** preserve the current communication-only parent product scope unless an explicit product decision authorizes surfacing additional child data. If expanded, reuse existing parent portal APIs and linked-child/portal-access checks; do not treat route-level parent access as automatic approval to expose a new section.

**Parity gap:** parent web and mobile are broadly aligned around communication, but their interaction details, notification states, responsive layouts and messaging journeys still need comparison. The student workspace is a separate role and must not be rendered for parents.

## 4. Backend permission baseline (representative route audit)

The following is a verified representative mapping from current route files, not a substitute for a generated endpoint-by-endpoint permission inventory. Controller-level tenant, assignment, ownership, relationship, status and field-projection checks remain in force.

| Capability | Platform admin | School admin | Principal | Teacher | Student | Parent |
|---|---:|---:|---:|---:|---:|---:|
| Platform schools, plans, billing, commercial/system audit | Yes | No | No | No | No | No |
| School user directory and user lifecycle | Global platform scope | Yes | No | No | No | No |
| School audit logs | No (separate platform audit) | Yes | No | No | No | No |
| School dashboard / school reports | No (platform overview instead) | Yes | Yes | Limited report routes | Portal only | Portal only |
| Students list | No | Yes | Yes | Yes, scoped | Own portal | Linked-child portal |
| Guardians global directory/detail | No | Yes | Yes | No | No | No |
| Student-guardian link reads | No | Yes | Yes | Route permits, assignment check required | No | Own relationship |
| Staff directory/management | No | Yes | Yes | No general staff admin | No | No |
| Academic structure read | No | Yes | Yes | Selected read routes | Portal schedule | Portal schedule |
| Academic structure mutation | No | Yes | Usually yes; selected actions school-admin-only | No | No | No |
| Timetable read | No | Yes | Yes | Own/scoped timetable | Own timetable | Linked child timetable |
| Timetable create/update | No | Yes | Yes | No | No | No |
| Attendance read/write | No | Yes | Yes | Yes, assignment-scoped | Own attendance read | Linked-child attendance read |
| Examinations and marks | No | Yes | Yes | Teaching/roster-scoped marks | Published results portal | Linked-child published results |
| Homework create/review | No | Yes | Yes | Assignment-scoped | Own submissions | Portal read |
| Fees and fee management | No | Yes | Yes | No | Portal fee read | Linked-child fee read |
| Parent/teacher messaging | No | School oversight routes | School oversight routes | Participant-scoped | No | Participant-scoped |
| Portal notifications | No | No | No | Own notifications | Own notifications | Own notifications |

Important representative route sources inspected:

- `platformRoutes.js`: platform-only platform operations, school lifecycle, users, billing, plans and audit.
- `schoolRoutes.js`: school user management and school audit logs are school-admin-only.
- `guardianRoutes.js`: guardian directory and guardian-wide detail are school-admin/principal only.
- `studentGuardianRoutes.js`: student-scoped guardian listing includes teacher at route level; controller assignment checks and minimal disclosure are required.
- `feeRoutes.js`: school fee management is school-admin/principal only.
- `attendanceRoutes.js`: school-admin/principal/teacher route access; controller assignment scoping remains essential.
- `timetableRoutes.js`: teacher can read; school-admin/principal can create/update.
- `examRoutes.js` and `examMarkRoutes.js`: role and action differ by endpoint; mark audit is restricted.
- `homeworkRoutes.js` and `homeworkSubmissionRoutes.js`: teacher/school roles manage/review within assignment scope; student submits own homework.
- `portalRoutes.js`: student/parent portal endpoints and notification endpoints.
- `messagingRoutes.js`: parent/teacher routes; conversation participation checks are required.

### Explicit authorization invariants

1. Authenticated tenant is derived from the current database user/session, never accepted from an untrusted client selector for ordinary school routes.
2. Platform administrator is not a school-tenant user and must use platform routes.
3. Teacher student/enrollment/attendance/timetable/exam/homework/report/communication access is assignment-scoped where the workflow requires it.
4. Parent records are derived from active guardian-to-student links and portal-access relationship rules.
5. Student records are derived from the authenticated student.
6. UI navigation and hidden buttons are usability controls, not security boundaries.
7. Do not restore teacher access to the global guardian directory or guardian-wide detail endpoints.
8. Principal must not receive school-admin-only user management, school audit, or lifecycle controls.

## 5. Current cross-platform parity gaps

| Account | Web state | Mobile state | Audit/design action |
|---|---|---|---|
| Platform admin | Full dedicated workspace | Dedicated platform screen exists | Inventory all actions and confirm exact action parity |
| School admin | Broad module shell | Broad native modules | Map every web module to mobile route/action; flag true gaps |
| Principal | Shared school shell, role restrictions | Shared admin mobile shell | Separate principal navigation/dashboard without adding authority |
| Teacher | Full multi-view teacher portal | Native teacher tools, plus timetable/home | Compare each action and validate assignment scope |
| Student | Shared portal, role-aware | Dedicated student workspace | Compare each portal section and failure/retry behavior |
| Parent | Shared portal with role-specific behavior | Communication-focused view | Complete parent portal parity only where backend policy supports it |

A feature is not considered mobile parity merely because a similarly named tab exists. Acceptance requires the same permitted user outcome, validation, error handling, data scope and confirmation behavior.

## 6. Redesign target information architecture

The following is a presentation proposal only; it does not grant new permissions.

| Account | Primary landing priorities | Navigation groups |
|---|---|---|
| Platform admin | Business overview, school health, subscription risk, collections, operational alerts | Overview; Schools; Users; Subscriptions & Billing; Audits & Operations |
| School admin | Daily school pulse, admissions, attendance, fee collection, pending tasks | Overview; People; Academics; Attendance; Finance; Communication; Administration |
| Principal | Attendance and academic outcomes, examination performance, teacher/class activity, school reports | Overview; Academics; Attendance; People (read/authorized); Reports; Communication |
| Teacher | Today's periods, assigned classes, attendance due, homework review, marks and parent messages | Home; Teaching; Attendance; Learning; Assessments; Communication |
| Student | Next class, pending learning, attendance, published results, fees and notices | Home; Learning; Schedule; Progress; Fees; Documents; Notices |
| Parent | Child selector, child progress, attendance, fee status, school notices, teacher communication | Family Home; Children; Learning & Progress; Fees; Communication; Documents |

## 7. Shared design-system requirements

- Shared typography, spacing, color, radius, elevation, icon and motion tokens across web and mobile.
- Account-specific navigation configuration with a single source of truth where practical.
- Reusable metric cards, task lists, activity feeds, tables, filters, empty states, error/retry states, confirmation dialogs and profile controls.
- Responsive web layouts for desktop, tablet and narrow/mobile widths.
- Native mobile layouts that use touch-appropriate navigation, safe areas, keyboard handling and accessible controls.
- Loading, empty, partial failure, full failure and retry states for every independently loaded dashboard section.
- Theme support and reduced-motion behavior preserved.
- No fabricated metrics, hard-coded counts or decorative controls that imply unavailable actions.

## 8. Implementation order and release gates

| Phase | Deliverable | Required verification |
|---|---|---|
| A | Complete endpoint-to-role permission inventory | Route/controller/test review; no implied permissions |
| B | Cross-platform module/action inventory | Every current screen and mutation accounted for |
| C | Shared design-system refinement | Web lint/tests/build; mobile lint/type/bundle checks |
| D | Platform administrator workspace | Platform role tests and lifecycle/billing regressions |
| E | School administrator and principal workspaces | Role navigation tests; admin-only action denial |
| F | Teacher workspace | Assignment-scope and teacher workflow regressions |
| G | Student and parent workspaces | Student identity and guardian relationship tests |
| H | Responsive/accessibility pass | Browser/device checks and keyboard/screen-reader review |
| I | Full regression and release review | Backend integration, web tests/build, mobile tests/build, journey checklist |

## 9. Explicit non-goals until approved

- Adding receptionist as a role.
- Implementing accountant, librarian or transport-manager workspaces.
- Changing backend authorization to match a proposed visual navigation.
- Expanding parent visibility beyond existing portal-access rules.
- Expanding teacher access to school-wide records.
- Replacing or removing existing school, academic, fee, communication, subscription, audit or lifecycle workflows.
- Claiming production/mobile release readiness based only on local builds.

## 10. Completion checklist

- [ ] Endpoint-by-endpoint role and controller authorization inventory complete.
- [ ] Every existing web module and action mapped.
- [ ] Every existing mobile screen and action mapped.
- [ ] Parent/student shared web component branches mapped independently.
- [ ] Principal and school administrator navigation/action differences tested.
- [ ] Legacy unsupported-role accounts identified for migration decision.
- [ ] Shared design system approved and regression-tested.
- [ ] All six supported role workspaces redesigned on web.
- [ ] All six supported role experiences redesigned or parity gaps explicitly documented on mobile.
- [ ] Existing business workflows pass regression tests.
- [ ] Tenant, assignment, guardian relationship and platform isolation tests pass.
- [ ] Browser/device journey checks completed.

**Audit conclusion:** six roles have identifiable product workspaces across the current codebase, with significant differences in implementation and platform parity. Three additional enum roles are legacy/unsupported for new provisioning. The next safe step is completing the endpoint/action inventory and role navigation tests before changing workspace presentation.


## 11. Endpoint-family authorization inventory

**Inspection method:** reviewed the mounted route registry in `services/api/src/routes/index.js` and the route modules it mounts, including HTTP methods and `authorizeRoles` middleware. This section records route-level role gates. It does not replace controller-level authorization review, which remains mandatory for tenant, assignment, ownership, linked-child, status and field-projection rules.

| API family | Route-level roles and operations | Important scope / distinction |
|---|---|---|
| `/auth` | Login, refresh, logout, password reset and change-password are authentication flows, not role-specific workspace APIs | Trusted-origin and rate-limit middleware apply as configured; change-password also authenticates the caller |
| `/platform` | `platform_admin` for schools, school status, users/roles, plans, subscriptions, invoices, payments, commercial events, operations, audit logs and audit-outbox actions | Platform-wide only; never substitute tenant-scoped school routes |
| `/school` | `school_admin` for user CRUD/status/role and school audit logs; authenticated active-tenant context for `/context` | Principal is intentionally excluded from school user management and school audit logs |
| `/students` | `school_admin`/`principal` create, update, link account, bulk mother contacts and documents; `school_admin`/`principal`/`teacher` list/detail | Teacher access requires controller assignment scoping; student documents remain admin/principal |
| `/students/:studentId/guardians` | GET: `school_admin`/`principal`/`teacher`; POST/PATCH: `school_admin`/`principal` | Teacher GET has explicit active enrollment + assignment validation and omits relationship audit trail; retain this protection |
| `/guardians` | Directory/list/create/detail/update, account linking, photo signature and email verification: `school_admin`/`principal` | No teacher access to global directory or guardian-wide detail |
| `/academic-years` | GET list/detail: `school_admin`/`principal`/`teacher`; POST/PATCH: `school_admin` | School-admin-only mutation |
| `/academic-terms` | GET: `school_admin`/`principal`/`teacher`; POST/PATCH: `school_admin` | School-admin-only mutation |
| `/class-subjects` | GET: `school_admin`/`principal`/`teacher`; PUT mapping: `school_admin`/`principal`; DELETE mapping: `school_admin` | Delete is narrower than create/update |
| `/classes`, `/sections` | GET: `school_admin`/`principal`/`teacher`; POST/PATCH: `school_admin`/`principal` | Teacher read must remain assignment-aware where applicable |
| `/enrollments` | GET list/detail: `school_admin`/`principal`/`teacher`; create/end/transfer/history: `school_admin`/`principal`; rollover POST: `school_admin`; promotion preview: `school_admin`/`principal` | Rollover is explicitly school-admin-only; teacher reads are assignment-scoped |
| `/attendance` | GET roster, GET reports, PUT attendance: `school_admin`/`principal`/`teacher` | Teacher read/write must be restricted to active assigned enrollments |
| `/subjects` | GET list/detail: `school_admin`/`principal`/`teacher`; POST/PATCH: `school_admin`/`principal` | Teacher read only |
| `/teacher-assignments` | GET: `school_admin`/`principal`/`teacher`; POST/PATCH: `school_admin`/`principal` | Teacher sees own permitted assignment scope; cannot manage assignments |
| `/timetable` | GET: `school_admin`/`principal`/`teacher`; POST/PATCH: `school_admin`/`principal` | Teacher read scope is personal/assignment-based |
| `/academic-schedule` | GET: `school_admin`/`principal`/`teacher`; PUT: `school_admin`/`principal` | Read and mutation differ |
| `/examinations` | GET list/detail: `school_admin`/`principal`/`teacher`; results GET, create, publish, status and subject mutations: `school_admin`/`principal` | Teachers do not manage examination lifecycle or publish results |
| `/examinations/:id/marks` | Teacher roster GET: `teacher`; marks GET/POST: `school_admin`/`principal`/`teacher`; marks audit GET: `school_admin`/`principal` | Teacher marks operations must validate teaching assignment and permitted roster |
| `/grading-scales` | GET list/active: `school_admin`/`principal`/`teacher`; POST/PATCH/status: `school_admin`/`principal` | Teacher read only |
| `/portal` | Student/parent: children, profile, documents, attendance, fees, timetable, results, homework, homework submissions, announcements; notifications/read actions also allow teacher | Student resolves to own record; parent resolves to active linked children with portal access; teacher notifications are self-scoped |
| `/homework` | GET/POST/status: `school_admin`/`principal`/`teacher` | Teacher operations remain assignment-scoped |
| `/homework` submissions | List/review: `school_admin`/`principal`/`teacher`; submit: `student` | Student can submit only own assigned homework; reviewer must be authorized for assignment |
| `/fees` | All fee structures, invoices, outstanding, payments and reversals: `school_admin`/`principal` | No accountant role; fee portal reads are separate student/parent portal routes |
| `/staff` | All staff directory, history, create/update/status and linkable users: `school_admin`/`principal` | No teacher access to general staff administration |
| `/announcements` | GET/POST/detail/PATCH/publish/archive: `school_admin`/`principal`/`teacher` | Teacher authoring must remain subject to controller/assignment rules |
| `/notifications` | Delivery listing: `school_admin`/`principal` | Separate from self-service `/portal/notifications` |
| `/messaging` | Contacts/conversations/messages/read/close: `parent`/`teacher`; create conversation: `parent`; oversight: `school_admin`/`principal` | Participant, guardian-child and teacher-assignment checks remain essential |
| `/guardian-communications` | Student guardian communication list/send: `school_admin`/`principal` | Separate from parent/teacher messaging |
| `/certificates` | Verify code is public; list/issue/void: `school_admin`/`principal` | Public verification must remain read-only and narrowly projected |
| `/reports` | Dashboard and fee report: `school_admin`/`principal`; student history and enrollment strength: `school_admin`/`principal`/`teacher` | Teacher report access remains assignment-scoped |

### Route-level findings that affect the design

1. The school-admin/principal distinction is not merely visual. School user management, school audit logs, academic-year and academic-term mutation, class-subject deletion and academic-year rollover have narrower school-admin gates.
2. Teachers are included in several GET and selected write route role lists. The route list alone is not sufficient: assignment checks in controllers/utilities must remain intact.
3. Parent and student share portal route families, but the controller resolves the authenticated identity differently and applies guardian portal-access filtering.
4. Parent UI is intentionally communication-only on both platforms. Web `StudentResultsPortal` branches early for parents and loads only announcements and notifications plus parent messaging; mobile renders `ParentCommunicationScreen` with notices, notifications and messages. The portal API separately supports parent-authorized linked-child data, but those endpoints are not currently surfaced in the parent UI. Do not describe this as an existing UI capability or expose it without an explicit scope decision.
5. Mobile school administrator and principal currently share the school-administrator tab configuration. The mobile More section exposes operational links to both roles; this requires a role-specific screen/action audit, especially for user management and school-admin-only lifecycle actions.
6. The school mobile workspace currently does not expose the web School User Directory as a corresponding mobile management screen. This is a parity gap to document, not a reason to loosen API access.
7. The platform mobile screen has dedicated school/user directories, role management, billing and audit sections; action-by-action parity still needs verification against the web workspace.
8. Notifications have two distinct surfaces: school-level delivery oversight (`/notifications`, school-admin/principal) and self-service notifications (`/portal/notifications`, student/parent/teacher). They must not be conflated in navigation or data services.

## 12. Corrected platform parity details

The role-specific portal review refines the earlier high-level parity summary:

| Account | Web | Mobile | Confirmed gap |
|---|---|---|---|
| Parent | Communication-focused branch of `StudentResultsPortal`; announcements, notifications and parent messaging | Notices, notifications and messages | Keep both communication-focused; compare messaging/notification workflows. Any child-data expansion requires an explicit product decision and portal-access validation |
| Student | Student branch of `StudentResultsPortal` | `StudentWorkspaceScreen` with profile, learning, attendance, fees, results, timetable, documents and notices | Verify each section's refresh/error behavior and web parity |
| School administrator | Full school module shell including User Management | Native operations screens and More menu | User directory and remaining web-only actions require explicit parity decision |
| Principal | Shared shell with school-admin-only user management hidden | Shared school-admin mobile navigation | Ensure school-admin-only actions are absent or inaccessible in the principal UI |
| Teacher | Ten-view teacher portal | Teaching workspace plus timetable/home | Verify every action and scoped read/write parity |
| Platform administrator | Seven-section dedicated workspace | Dedicated native platform screen | Verify all platform lifecycle/billing/audit actions and confirmations on both |

## 13. Revised immediate implementation gate

Before changing dashboard components, complete these focused checks:

- [ ] Add/extend role-navigation tests for all six supported roles on web.
- [ ] Add/extend mobile role-navigation tests for all six supported roles.
- [ ] Explicitly test principal cannot see or invoke school-admin-only user/audit/rollover controls.
- [ ] Explicitly test parent and student resolve different identity scopes in web and mobile.
- [ ] Decide and document which web parent portal sections must be exposed in mobile; reuse only existing portal APIs and preserve linked-child checks.
- [ ] Test teacher assignment scoping for attendance, enrollment, guardian, timetable, exam marks, homework, reports and messaging.
- [ ] Map every mounted API route family to its consuming web/mobile component and each user-visible action.
- [ ] Only then start shared visual components and account-specific dashboard implementations.


## 14. Existing role/workspace test coverage reviewed

### Web

- `apps/web/src/tests/App.test.jsx` covers unauthenticated/login rendering, platform-admin routing, school-admin dashboard navigation, teacher and student exclusion from the school-admin shell, and principal hiding of User Management/unfinished Settings.
- The same App test verifies school-admin navigation into representative modules and User Management.
- `apps/web/src/tests/StudentResultsPortal.test.jsx` explicitly verifies the parent web portal shows only Notices, Notifications and Messages; does not show Profile or Results; loads parent announcements/notifications; opens parent-teacher messaging; and marks notifications read.
- The parent portal test confirms the communication-only UI scope; it does not establish that all parent-authorized portal API endpoints should be exposed in the UI.

### Mobile

- `apps/mobile/tests/foundation.test.js` verifies platform-admin mobile section/source contracts, school administrator overview/navigation source contracts, teacher mobile feature/API source contracts, student section refresh failure behavior and parent/teacher messaging API usage.
- These are source-level contract tests, not rendered React Native role-navigation or end-to-end user journeys.
- The school-administrator mobile test currently checks the shared `school_admin`/`principal` condition rather than proving distinct navigation/action permissions for the two roles.
- Parent mobile tests verify messaging API integration, but there is no equivalent rendered-flow coverage shown for parent notices, notifications and account-role routing in this test file.
- Student mobile coverage includes section refresh behavior, but the inspected test does not establish complete screen/action parity against the web student portal.
- Platform mobile tests verify source-level sections and role-management strings; action-by-action parity and confirmation behavior remain to be tested.

### Test gaps to close before visual redesign

1. Add web role-matrix tests for all six supported roles, including parent/student portal branch assertions and principal-only restrictions.
2. Add mobile role-matrix tests that assert visible navigation and permitted screen actions separately for school_admin and principal.
3. Add mobile parent screen tests for notices, notifications/read state, and parent-teacher messaging; assert no student-only workspace sections appear.
4. Add mobile student workspace tests for each section's loading, empty, failure, retry and mutation states.
5. Add rendered journey tests for platform school lifecycle, billing/payment reversal, and platform user role/status changes.
6. Add web/mobile parity checklists for all current module mutations, including validation, confirmation, error handling and refresh behavior.
7. Keep backend integration tests as the authorization source of truth; UI tests must never be used as proof of API security.

**Coverage conclusion:** there is meaningful web role routing and parent communication coverage, plus mobile source-contract coverage for important modules. It is not yet a complete six-role, two-platform rendered journey suite. This is a pre-implementation test gap, not a reason to change backend permissions.
## 13. Account-boundary regression baseline added before UI changes

The first implementation gate adds regression assertions without changing application behavior:

- Web `App.test.jsx`: verifies school user administration remains visible to `school_admin` and hidden from `principal`, while principal operational navigation remains available.
- Mobile `foundation.test.js`: verifies all six supported role branches remain distinct, platform administration stays on its dedicated screen, parent communication remains separate from the student academic workspace, and principal/school-admin shared navigation does not introduce school user administration.
- Existing web parent portal tests continue to assert communication-only data loading, parent/teacher messaging and notification read behavior.
- Existing mobile tests continue to cover teacher assignment-aware workspace functions, student partial-refresh handling, parent messaging and platform administrator lifecycle controls.

**Execution status:** the regression tests have been committed to the branch. No GitHub Actions run was associated with the test commit at audit time, so these tests are not yet reported as passing. Run the web and mobile test commands in the project checkout before starting visual component changes.

**Next gate:** resolve any failing assertions first; then add/verify rendered role-specific navigation coverage for mobile, especially the school-admin/principal distinction and the separate student/parent journeys. Only after that gate passes should the shared visual foundation be changed.


## 14. Account-specific redesign implementation progress

**Status:** visual implementation underway; no authorization or API changes in this phase.

Completed implementation passes on `feature/beautify-UI`:

- Shared web foundation: responsive workspace surfaces, navigation, controls, typography, dark-theme token alignment.
- Platform Administrator: executive-console hierarchy, summary cards, directories and forms.
- School Administrator / Principal: role-specific blue and teal presentation accents; shared institutional analytics refinement; School Administrator user-directory refinement.

Role/permission guardrails retained:

- The existing web shell continues to serve only `school_admin` and `principal`.
- User Management remains rendered and navigable only for `school_admin`.
- Principal presentation changes do not add school-admin-only controls.
- Institutional dashboard data and existing API requests are unchanged.
- Parent communication scope and student academic portal separation remain unchanged.

**Validation note:** these commits are source implementation only. Web/mobile test suites and device/browser visual checks must be run against the pulled branch before treating the pass as verified.

**Next:** teacher workspace, followed by distinct student and parent experiences; then mobile role-specific refinement and cross-workspace regression.


### Follow-up: distinct school administrator and principal presentation

The initial color-only distinction was insufficient and has been corrected in a follow-up pass:

- `school_admin` retains an operational command-centre composition: school operations identity, attendance/fee pulse, operational KPI cards, then analytical panels.
- `principal` now has a separate leadership identity and dashboard composition: leadership-specific heading/copy, institutional attendance pulse, academic/attendance analytical panels before the KPI strip, and a distinct teal surface treatment.
- Sidebar branding, workspace caption, school identity surface, active navigation treatment, welcome banner and dashboard surfaces now use role-specific visual tokens.
- The existing navigation inventory is retained; principal still cannot see User Management. No school-admin-only permission or action has been added.
- Dashboard report requests and data projections remain unchanged; the role prop changes presentation only.
- Added web regression assertions for the two distinct shell classes, role captions and User Management visibility.

This is a first structural separation of the two workspaces, not a claim that every underlying management module has a different feature set. Remaining module-level differences are still governed by the existing authorization matrix.

**Next:** continue the sample-led redesign through Teacher, Student and Parent, then apply corresponding role-specific native mobile layouts and complete cross-platform regression.


### Teacher workspace redesign pass

- Added a teacher-specific visual identity with a rich indigo/violet header, role-specific navigation treatment, and coordinated page background, KPI cards, schedule panels and quick actions.
- Refined the teacher overview hierarchy and timetable cards for desktop and mobile breakpoints; dark-theme surfaces use the existing theme tokens.
- All ten teacher workspace views remain present: overview, timetable, attendance, homework/classwork, classes, students, reports, examination marks, announcements and parent messages.
- Existing timetable and active teacher-assignment requests, teacher roster/attendance/examination/homework/report components, messaging and announcement actions are unchanged.
- No global student/guardian directory or unassigned school-wide data surface was added. Existing assignment-based component inputs and backend authorization remain the boundary.
- Added structural regression assertions for the teacher portal header, tab navigation and content frame.

**Validation:** source changes are committed; run the teacher portal test and the full web suite after pulling. Browser/device review remains required.


## CSS cascade and stylesheet ownership audit

**Audit scope:** current `feature/beautify-UI` web source. This is a source-level cascade audit; browser computed-style inspection and visual regression still need to be run locally.

### Confirmed findings

1. **Global stylesheet is oversized and contains repeated generations of rules.**
   - `apps/web/src/App.css`: 4,410 lines, 654 selector blocks, 237 distinct literal hex colors, 12 `!important` declarations.
   - Repeated selector blocks include `.student-toolbar-actions` (7), `.topbar` (6), `.topbar-actions` (6), `.page-content` (6), `.logout-button` (5), `.student-directory` (5), `.student-toolbar` (5), `.erp-shell .topbar` (4), and several more.
   - Workspace shell styles are appended at multiple distant locations, so later declarations silently supersede earlier ones.

2. **The shared foundation is not a single source of truth yet.**
   - `apps/web/src/workspace-foundation.css`: 682 lines, 88 selector blocks, 110 distinct hex colors, 3 `!important` declarations.
   - It contains two `:root` blocks and duplicate rules for dashboard, table, form and mobile surfaces.
   - School Admin/Principal role styles appear in more than one section (around lines 521-536 and 541-678), including duplicate Principal heading/panel selectors.
   - The foundation uses `--ss-*` tokens in its initial rules, while later sections use `--se-*` tokens. This mixes two token namespaces and fallback conventions.

3. **School dashboard styling is appended in successive passes.**
   - `SchoolDashboard.css`: 447 lines, 60 selector blocks, 81 distinct hex colors, 1 `!important`.
   - Repeated rules include `.school-dashboard-stat` (3), and repeated heading, stats, panels, pulse-finance and dark-theme state selectors.
   - The pulse is hard-coded to the administrator blue gradient in the shared component stylesheet; Principal-specific CSS then overrides it elsewhere. This is a symptom of sharing one presentation component and repairing differences with cascade overrides.

4. **Teacher stylesheet has accumulated conflicting iterations.**
   - `TeacherTimetablePortal.css`: 908 lines, 120 selector blocks, 146 distinct hex colors, 21 `!important` declarations.
   - Repeated selectors include `.teacher-timetable-page` (5), `.teacher-portal-header .portal-account` (4), `.teacher-overview .school-dashboard-stat` (3), `.teacher-workspace-tabs` (3), and multiple header/tab/summary selectors.
   - Its own portal styles are followed by the newly added visual redesign block, so the older declarations remain active wherever the newer selectors do not fully replace them.

5. **Teacher imports the School Dashboard stylesheet directly.**
   - `TeacherTimetablePortal.jsx` imports both `TeacherTimetablePortal.css` and `SchoolDashboard.css`.
   - Teacher overview reuses `.school-dashboard-*` selectors. This couples a teacher workspace to the School Admin/Principal dashboard's structural and visual contract.
   - Shared low-level primitives can be shared, but role-specific dashboard layout and theme ownership should not depend on importing another role's complete stylesheet.

6. **Global cascade/import order is broad.**
   - `main.jsx` loads `index.css`, then `App.jsx`.
   - `App.jsx` imports theme tokens, the 4,410-line `App.css`, shared UI CSS, `Phase7Management.css`, then `workspace-foundation.css`.
   - Component stylesheets are also imported by their components. The final cascade is therefore a mixture of app-global rules, shared foundation rules and component-level rules, rather than an explicit layer/ownership model.
   - `index.css` sets global typography/body defaults, `workspace-foundation.css` resets body typography again, and `App.css` also declares body typography. The font stack changes between DM Sans and Manrope/Plus Jakarta Sans.

### Impact

- A role-specific rule can appear correct in isolation but lose to a later global or more-specific selector.
- A CSS-only Principal/Admin distinction cannot fix the shared JSX information architecture or navigation inventory.
- Teacher inherits school-dashboard-specific styles, making role changes prone to collateral visual effects.
- Repeated mobile breakpoints and appended responsive rules make it difficult to predict which layout wins at a given viewport.
- Hard-coded colors and multiple token namespaces make theme changes inconsistent and increase the chance of light-theme surfaces leaking into dark mode.

### Remediation plan — audit first, then controlled consolidation

1. Freeze additional CSS append-only changes while the cascade is being mapped.
2. Inventory every stylesheet import and identify global, shell, role-workspace and component ownership.
3. Establish one token namespace mapped to the existing design-system tokens; remove competing body/font declarations.
4. Introduce explicit CSS cascade layers (reset/tokens, primitives, shell, role workspace, component, utilities) only after verifying browser support and import order.
5. Split the school-admin operational dashboard and principal leadership dashboard into separate React compositions with separately owned CSS. Do not use card-order overrides to simulate separate products.
6. Extract reusable dashboard primitives (stat tile, chart surface, live indicator) without sharing role-specific layout styles.
7. Remove the Teacher import of `SchoolDashboard.css`; give Teacher its own dashboard composition and retain only genuinely shared primitives.
8. Consolidate duplicate rules in `App.css`, `workspace-foundation.css`, `SchoolDashboard.css` and `TeacherTimetablePortal.css` in small, reviewable commits. Do not mass-delete blocks until selector usage and computed styles are checked.
9. Scope remaining role and component selectors under explicit workspace roots; avoid broad element selectors and new `!important` declarations.
10. Validate light/dark themes and desktop/tablet/mobile widths with role screenshots, CSS/build tests and existing role/permission regression tests.

**Status:** findings documented; no stylesheet cleanup has been applied yet. The next change should be the import/selector ownership map and separate School Admin/Principal dashboard structures, followed by stylesheet consolidation. This avoids hiding structural problems under another layer of overrides.


### First stylesheet ownership correction — Teacher overview

- Removed the Teacher portal's direct import of `SchoolDashboard.css`.
- Replaced Teacher overview's `school-dashboard-*` structural classes with `teacher-overview-*` classes, including its heading, status indicator, KPI cards, panels and empty states.
- Added a self-contained Teacher overview style section to `TeacherTimetablePortal.css`, including responsive and dark-theme treatments.
- Updated Teacher portal regression assertions to target the Teacher-owned structure.
- Existing timetable and assignment API calls, teacher tab destinations, attendance/homework/exam/report components, announcement and parent messaging integrations were left unchanged.

**Validation status:** changes are committed to the branch. Tests have not been executed in the user's local checkout; run the Teacher portal test and the full web suite after pulling. This is the first isolation step, not the full stylesheet consolidation. The remaining duplicate Teacher CSS blocks and broad legacy app selectors still require staged cleanup.
