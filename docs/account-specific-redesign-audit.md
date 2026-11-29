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

**Redesign direction:** parent-first family workspace. Prioritize linked-child selection and child-specific information, notices, unread notifications, and teacher communication. Only expose child attendance, fees, results, homework, timetable or documents where the current backend relationship checks and portal-access rules explicitly permit it. Do not silently widen access while redesigning the screen.

**Parity gap:** mobile parent UI is materially narrower than the mobile student workspace and web shared portal. Record each parent portal section as implemented, API-supported, UI-exposed, and regression-tested separately.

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
