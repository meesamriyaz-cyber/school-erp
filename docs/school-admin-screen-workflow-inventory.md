# School Administrator — Screen and Workflow Inventory

**Audit baseline:** `feature/beautify-UI`  
**Scope:** Web application, School Administrator and shared Principal workspace  
**Purpose:** Establish the current screen map, nested workflows, data dependencies, role boundaries, and redesign sequence before further UI implementation.

## 1. Executive findings

The School Administrator workspace is a multi-module school operations application, not a single dashboard. The current shell is a single-page application driven by `activePage` in `apps/web/src/App.jsx`. Navigation selects one of 24 top-level destinations; each destination mounts a separate module component. Several destinations also contain substantial nested workflows (details, edit forms, dialogs, imports, payment actions, marks entry, audit history, etc.).

The inventory identifies:

- **24 top-level navigation destinations** for a School Administrator.
- **23 destinations shared with Principal**; User Management is explicitly hidden from Principal.
- **Separate role workspaces** for platform administrator, teacher, student and parent; they do not use this school-admin shell.
- Nested workflows that are not visible as separate sidebar entries, including student profile/edit/guardian management, portal-account linking, academic-year rollover, user creation/details, fee invoice/payment/reversal, examination marks/publishing/audit, and timetable editing.
- Existing functionality is distributed across module-specific components, APIs and tests. Redesign must preserve these contracts and nested flows.

No application implementation changes are made by this inventory.

## 2. Current shell and navigation map

Source of truth: `apps/web/src/App.jsx`.

### Main
1. **Overview** — `SchoolDashboard.jsx`
2. **Students** — `StudentDirectory.jsx`
3. **Student Documents** — `StudentDocumentManagement.jsx`
4. **Guardians** — `GuardianDirectory.jsx`
5. **Teachers & Staff** — `StaffManagement.jsx`
6. **Announcements** — `AnnouncementManagement.jsx`
7. **Messaging Oversight** — `MessagingWorkspace.jsx` in admin mode

### Academics
8. **Academic Years** — `AcademicYearManagement.jsx`
9. **Academic Terms** — `AcademicTermsManagement.jsx`
10. **Classes** — `ClassesManagement.jsx`
11. **Sections** — `SectionsManagement.jsx`
12. **Enrollments** — `EnrollmentsManagement.jsx` (also hosts academic-year rollover)
13. **Attendance** — `AttendanceManagement.jsx`
14. **Attendance Reports** — `AttendanceReports.jsx`
15. **Certificates & Reports** — `CertificatesReports.jsx`
16. **Subjects** — `SubjectManagement.jsx`
17. **Class Curriculum** — `ClassCurriculumManagement.jsx`
18. **Teacher Assignments** — `TeacherAssignments.jsx`
19. **Timetable** — `TimetableManagement.jsx`
20. **Examinations** — `ExaminationManagement.jsx`
21. **Grading Scales** — `GradingScaleManagement.jsx`
22. **Homework & Classwork** — `HomeworkManagement.jsx`

### Finance
23. **Fees & Payments** — `FeeManagement.jsx`

### System
24. **User Management** — `SchoolUserDirectory.jsx`; shown only when `user.role === "school_admin"`.

The current sidebar groups these under MAIN, ACADEMICS, FINANCE and SYSTEM. It is a long vertically scrolling navigation list. The current active page is held in local component state; selecting an item closes the mobile drawer. The topbar includes theme switching, active academic year, a notification affordance, profile identity and sign-out. The academic year is loaded from `/academic-years?status=active` for School Administrator and Principal.

### Role/workspace routing observed in App.jsx

- `platform_admin` → separate `PlatformAdminWorkspace`.
- `teacher` → `TeacherTimetablePortal`.
- `student` and `parent` → `StudentResultsPortal` (parent experience remains communication-only by product/security contract).
- `school_admin` and `principal` → shared school shell with role-aware page controls.
- Other legacy roles are shown an unavailable-workspace message; they do not receive this shell.

Principal is intentionally excluded from School User Management and unfinished school-admin-only system controls. UI gating is not a substitute for API authorization.

## 3. Screen-by-screen workflow inventory

This table records the current implementation surface visible from the mounted components. It is not a claim that every module has been independently re-tested during this audit.

| Screen | Current workflow/data surface | Redesign considerations |
|---|---|---|
| Overview | School pulse (attendance and fee collection), student/staff/enrollment/fee KPIs, shortcuts, attendance trend, latest published examination summary. | Executive overview, actionable exceptions, real trend series, activity feed. Only show metrics supported by APIs; avoid duplicate KPIs and decorative charts. |
| Students | Server-paged student directory; search and status filters; create student; student details; mobile record cards. | Directory filters, density, responsive table/card behavior, record detail hierarchy, admission lifecycle actions. |
| Student Documents | Select student, upload document, document register, signature and document-specific actions. | Clear student context, document status/type, upload progress, preview/download affordances and permission-safe actions. |
| Guardians | Search/status filtering, paginated guardian directory, guardian detail, edit contact data, linked students, portal access, photo/signature and email verification flows. | Make linked-child relationships prominent; distinguish contact edits, account linking and verification states. |
| Teachers & Staff | Search/filter staff; create/edit staff records; status changes; employment history; active school users are also queried for role data. | Separate staff profile from login account; employment status/history; avoid implying all staff are system users. |
| Announcements | Create/edit announcements, academic-year and audience targeting (class/section), lifecycle actions. | Compose/preview/publish workflow, audience clarity, status and scheduled/published distinction where supported. |
| Messaging Oversight | Admin-mode messaging oversight, conversations/contacts/messages metadata and conversation status actions. | Privacy-first oversight; preserve the current rule that administrators see metadata, not message content. |
| Academic Years | List/create/edit/activate/deactivate academic years. | Lifecycle state, active-year context, safe transitions and clear downstream impact. |
| Academic Terms | Academic-year-scoped term listing and create/edit operations. | Keep year scope visible; term dates/status and validation feedback. |
| Classes | Academic-year-scoped class list and create/edit/deactivate operations. | Class setup hierarchy and relationship to sections, curriculum and enrollments. |
| Sections | Class-scoped section list and create/edit/deactivate operations. | Capacity and class relationship; avoid losing class scope during edits. |
| Enrollments | Academic-year-scoped enrollment history; create enrollment; complete/transfer/withdraw; transfer history; academic-year rollover with promotion preview. | Lifecycle-first design, immutable history, conflict handling, placement review and explicit destructive-action confirmation. |
| Attendance | Daily attendance with academic year/term/class/section scope; attendance records retrieved and submitted through attendance endpoints. | Fast daily register, clear date/class context, present/late/absent states, bulk workflow and correction feedback. |
| Attendance Reports | Filtered attendance reports by academic year, class and term; report query. | Reporting filters, date range clarity, summaries and export/print only where supported. |
| Certificates & Reports | Certificate register, student/year/enrollment context, issue/void actions, student-history report. | Separate certificate lifecycle from reports; prevent accidental void; present verification/history clearly. |
| Subjects | Search/filter subject list; create/edit/status operations. | Subject catalogue, code/status visibility and clear links to curriculum/assignments. |
| Class Curriculum | Academic year, class and subject selection; class-subject association management. | Curriculum mapping matrix and clear class/year scope; surface missing mappings. |
| Teacher Assignments | Search/filter assignments; teacher, subject, year, class and section selection; create/update/delete assignment. | Assignment matrix and conflict visibility; preserve assignment-scoped teacher access. |
| Timetable | Filtered timetable and weekly/list views; create/edit/delete periods; academic schedule context. | Timetable grid, clash feedback, teacher/class/room context if supported, accessible list fallback. |
| Examinations | Create exam; exam register; subject setup; marks entry; consolidated results; grade distribution/subject analytics; marks audit; status/publish controls. | Multi-step workflow with draft/review/publish states; distinguish absent/pending; immutable audit visibility. |
| Grading Scales | List/create/edit and status changes for grading scales. | Effective scope, grade bands and validation; show where scale is applied. |
| Homework & Classwork | Academic setup and assignments; submissions list; review submission; status changes. | Assignment lifecycle, due dates, submission/review states and teacher ownership context. |
| Fees & Payments | Fee structures; individual invoices; bulk class invoice generation; outstanding report; payment recording; payment history; payment reversal with reason. | Finance command centre, separate structure/invoice/collection views, outstanding ageing only if data supports it, reversal safeguards and receipt history. |
| User Management | Paginated/searchable school-user directory; role/status filters; create user; user details; role update and status changes. | Security-sensitive admin console; role matrix, account state, linked person context and explicit confirmation. School-admin only. |

## 4. Nested workflows and shared subcomponents

These are part of the real screen count even though they do not appear as top-level sidebar destinations.

### Student lifecycle
- `StudentForm.jsx`: create student.
- `StudentDetails.jsx`: student detail view.
- `EditStudentForm.jsx`: edit student.
- `StudentGuardianManagement.jsx`: add/manage additional guardians (including mother/other guardian contacts); guardian photo upload is not part of this subflow.
- `GuardianCommunicationPanel.jsx`: guardian communication context.
- `PortalAccountLink.jsx`: link a student/guardian record to an existing portal account.
- `MotherContactImport.jsx`: import mother contact data.
- Directory pagination, server search/status filtering, retry/error and empty states.

### Guardian lifecycle
- Guardian detail and linked-student list.
- Edit guardian contact details.
- Portal account link.
- Photo/signature upload.
- Email verification send/verify.
- Deactivation confirmation.

### Staff and school-user lifecycle
- Staff create/edit form, employment status and history.
- School user create form.
- School user detail and role update.
- User status update.
- Staff record and login-account record must not be conflated.

### Academic lifecycle
- Academic year rollover is embedded in Enrollments, not a separate sidebar item.
- Rollover has source/target academic-year selection, promotion preview and execution; execution is School Administrator-only.
- Enrollment transfers have reason capture and transfer history.
- Timetable has weekly and detailed list presentations.
- Examinations include subject setup, marks entry, consolidated results, publish/status transitions and marks audit.

### Finance lifecycle
- Fee structure creation.
- Single invoice issue and bulk invoice generation.
- Outstanding report.
- Payment capture and payment history.
- Payment reversal requires an explanation/reason.

## 5. API/data dependency map observed in module source

Endpoint names below are taken from current frontend component source. They are included to protect existing contracts during redesign; this is not a backend route authorization audit.

| Domain | Observed endpoints |
|---|---|
| Dashboard | Dashboard component owns school overview data retrieval; verify exact dashboard endpoint contracts during its dedicated redesign pass. |
| Students | `/students` with query parameters; student detail/update/document subflows are nested under student records. |
| Student documents | `/students`, `/students/:id/documents`, `/students/:id/documents/signature`, document-specific routes. |
| Guardians | `/guardians`, guardian detail/update, `/photo-signature`, `/email-verification/send`, `/email-verification/verify`. |
| Staff | `/staff`, `/staff/:id/status`, `/staff/:id/history`, plus `/school/users` for active role-linked users. |
| School users | `/school/users`, `/school/users/:id/status`, user detail and `/role`. |
| Academic setup | `/academic-years`, `/academic-terms`, `/classes`, `/sections`. |
| Enrollment | `/enrollments`, `/enrollments/:id`, `/enrollments/:id/transfer`, `/enrollments/:id/transfers`, `/enrollments/promotion-preview`, `/enrollments/rollover`. |
| Attendance | `/attendance`, `/attendance/reports`. |
| Curriculum | `/subjects`, `/class-subjects`, `/teacher-assignments`, `/academic-schedule`, `/timetable`. |
| Examinations | `/examinations`, `/:id/marks`, `/:id/results`, `/:id/marks/audit`, `/:id/subjects`, `/:id/status`, `/:id/publish`. |
| Homework | `/homework`, `/:id/submissions`, submission review and status routes. |
| Communications | `/announcements`, `/messaging/oversight`, `/messaging/conversations`, contacts/messages/read/close routes. |
| Finance | `/fees/structures`, `/fees/invoices`, `/fees/invoices/bulk`, `/fees/outstanding`, invoice payment and payment reversal routes. |
| Certificates | `/certificates`, `/certificates/:id/void`, `/reports/student-history`. |

## 6. Role and security constraints to preserve

1. Tenant context must continue to come from the authenticated session/database, not a client-controlled school selector.
2. Platform Administrator remains a separate workspace and route family.
3. School Administrator and Principal share parts of the operational shell, but Principal must not gain School User Management or unfinished school-admin-only controls.
4. School User Management is explicitly rendered only for `school_admin`.
5. Academic-year rollover execution is School Administrator-only; preview and enrollment workflows have their own role rules.
6. Teacher access remains assignment-scoped. A visual redesign must not broaden teacher access to students, guardians, attendance, timetable, exams, homework, reports or communications.
7. Parent portal remains communication-only; do not introduce results, attendance, fee or document access through UI redesign.
8. Student portal remains limited to the student's own identity/data.
9. Administrator messaging oversight is metadata-only; do not expose message body content.
10. UI visibility is not authorization. Preserve and test server-side authorization and tenant scoping.
11. Preserve the distinction between staff employment records and user login accounts.
12. Preserve audit trails, immutable transfer reasons, marks history, payment history and payment reversal reasons.

## 7. Current test inventory and known coverage gaps

Test files present in `apps/web/src/tests` include:
- App shell/navigation and role routing: `App.test.jsx`.
- Student directory and lifecycle pieces: `StudentDirectory.test.jsx`, `StudentDetails.test.jsx`, `StudentForm.test.jsx`, `EditStudentForm.test.jsx`, `StudentGuardianManagement.test.jsx`, `PortalAccountLink.test.jsx`.
- Guardian directory: `GuardianDirectory.test.jsx`.
- Staff/user administration: `SchoolUserDirectory.test.jsx`, `SchoolUserCreation.test.jsx`, `SchoolUserDetails.test.jsx`.
- Academic setup and lifecycle: `AcademicYearManagement.test.jsx`, `AcademicYearRollover.test.jsx`, `ClassesManagement.test.jsx`, `SectionsManagement.test.jsx`, `EnrollmentsManagement.test.jsx`.
- Curriculum/scheduling: `TimetableManagement.test.jsx`.
- Examinations: `ExaminationManagement.test.jsx`, `examinationMarks.test.js`, `GradingScaleManagement.test.jsx`.
- Communications: `AnnouncementManagement.test.jsx`, `MessagingWorkspace.test.jsx`.
- Other: `CertificatesReports.test.jsx`, `HomeworkManagement.test.jsx`, `SchoolDashboard.test.jsx`, `PlatformAdminWorkspace.test.jsx`, typography/CSS contract tests.

The current test directory listing did **not** contain dedicated tests named for:
- `AttendanceManagement`
- `AttendanceReports`
- `FeeManagement`
- `StaffManagement`
- `StudentDocumentManagement`
- `SubjectManagement`
- `ClassCurriculumManagement)

This is a file-presence observation, not proof that these modules have zero coverage elsewhere. These areas should receive focused workflow tests before or alongside their redesign. Some existing tests are narrow component tests rather than full end-to-end workflow coverage.

## 8. Redesign work plan and dependencies

### Phase 0 — Inventory and decisions (this document)
- Confirm every route, nested workflow, API dependency and role boundary.
- Agree on navigation grouping and page-family patterns.
- Identify missing tests and workflows needing explicit acceptance criteria.
- No product behavior changes.

### Phase 1 — Shared application information architecture
- Decide whether navigation groups are collapsible, searchable and/or use a compact icon rail.
- Preserve all 24 destinations and current labels until route mapping is verified.
- Define active-page, breadcrumbs, page title/subtitle, responsive drawer, keyboard and focus behavior.
- Confirm Principal-specific visibility before implementing.

### Phase 2 — Page-family design system
- Directory pattern: filters, table/cards, pagination, row actions, detail/edit.
- Operations pattern: date/scope selectors, work queue, status actions.
- Academic setup pattern: academic-year context, relationship selectors, configuration tables.
- Workflow pattern: stepwise forms, validation, review, confirmation and history.
- Finance pattern: structures, invoices, collections, outstanding and reversals.
- Reporting pattern: filter bar, summary, chart/table, export only if supported.

### Phase 3 — Screen implementation order
1. Overview (executive summary and actionable attention centre).
2. Students and nested student/guardian workflows.
3. Guardians and Teachers & Staff.
4. Student Documents and portal account linking.
5. Academic Years/Terms, Classes/Sections and Enrollments/rollover.
6. Attendance and Attendance Reports.
7. Subjects, Curriculum and Teacher Assignments.
8. Timetable.
9. Examinations and Grading Scales.
10. Homework & Classwork.
11. Fees & Payments.
12. Announcements and Messaging Oversight.
13. Certificates & Reports.
14. User Management (School Administrator only).

This order is provisional; dependencies and user priorities may adjust it. Shared page patterns should be implemented before duplicating them across many modules.

### Phase 4 — Validation
For each screen:
- Existing API request/response shape unchanged unless a separately approved backend change is made.
- Existing create/read/update/status/close/publish/reverse actions remain functional.
- Loading, error, retry, empty, success and conflict states are designed.
- Desktop, tablet and mobile layouts are checked.
- Role and tenant access are tested at both UI and API boundaries.
- Keyboard operation, focus visibility and reduced motion are checked.
- Regression tests are run; do not infer a pass from source inspection.

## 9. Audit limitations and items to verify before implementation

- This is a frontend source inventory, not a full backend authorization or data-model audit.
- The exact dashboard endpoint and all dashboard response fields must be rechecked when redesigning Overview.
- The notification control and help/support panel appear in the shell; their complete action behavior should be verified before redesign.
- Some component-level screens have no dedicated test file in the current test directory; add coverage before making risky workflow changes.
- Current generic page heading/subtitle copy is generated from `activePage`; screen-specific explanatory context may need to be designed without changing route semantics.
- Existing CSS is distributed across `App.css`, `workspace-foundation.css`, module stylesheets and `Phase7Management.css`; map ownership per page before consolidating or deleting styles.
- Navigation grouping shown in the supplied screenshots is the current MAIN/ACADEMICS/FINANCE/SYSTEM organization. Any regrouping should be validated against the complete workflow inventory, not inferred from visual grouping alone.

## 10. Sign-off checklist before the first redesign implementation

- [ ] All 24 top-level destinations accounted for.
- [ ] Principal-only exclusions and School Administrator-only actions confirmed.
- [ ] Nested workflows included in page plans.
- [ ] Existing API contracts recorded for the first screen being redesigned.
- [ ] Missing workflow tests prioritized.
- [ ] Navigation hierarchy approved.
- [ ] Page-family patterns approved.
- [ ] No functionality is removed or hidden without an explicit product decision.
