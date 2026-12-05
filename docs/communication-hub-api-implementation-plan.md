# Communication Hub API — Coordinated Implementation Plan

**Repository:** `meesamriyaz-cyber/school-erp`  
**Branch:** `communciations`  
**Baseline commit:** `a50704648429a247609be108e515f27c90d31f7f`  
**Status:** Batches A and B completed and CI-verified; Batches C–G remain gated  
**Scope:** API only. Web/mobile integration is explicitly deferred until the API completion gate passes.

## 1. Objective

Complete the Communication Hub API as one coordinated engineering phase. Preserve the existing guardian SMS/WhatsApp/email services and legacy API contracts while establishing a consistent unified messaging domain, lifecycle, delivery model, security boundary, and operational recovery path.

This plan is not authorization to run production migrations, backfills, index changes, or destructive data operations.

## 2. Baseline architecture

The branch already contains:

- Tenant-scoped Conversation, ConversationMember, ConversationPolicy, Message, MessageReceipt, MessageEventOutbox, MessageAttachment and Notification models.
- Unified direct conversation creation, contacts, inbox, message listing/sending, edit/delete and read endpoints.
- Current relationship and membership authorization for the unified messaging path.
- Transactional message, receipt and outbox creation.
- Outbox and notification workers with processing leases, claim tokens, bounded retries and worker health state.
- Existing guardian communication services using Twilio SMS/WhatsApp and Resend email, plus provider webhook handling.
- Read-only messaging baseline audit and membership backfill planner, plus a separately guarded legacy conversation index migration.

The following are not complete end-to-end capabilities yet: group lifecycle, policy enforcement across all operations, attachments, broadcasts, exports, unified provider delivery receipts, complete lifecycle event consumption, and scalable inbox pagination.

## 3. Non-negotiable engineering constraints

1. Preserve existing Twilio, Resend, guardian communication endpoints, and legacy messaging routes during the transition.
2. Do not weaken tenant isolation, current relationship checks, or role authorization.
3. Do not use `syncIndexes()` as a migration mechanism.
4. Do not run production DB migrations, index mutations, backfills, or cleanup jobs without separate explicit approval and a verified backup/maintenance plan.
5. Do not expose attachment upload/download until storage isolation, scanning, authorization, and cleanup are implemented.
6. Do not treat provider acceptance, in-app notification enqueue, provider delivery, and recipient read as the same status.
7. Use real MongoDB replica-set integration tests for transaction and concurrency claims; unit mocks are not sufficient evidence.
8. Keep implementation API-only until all completion gates below pass.
9. Deliver related changes in coherent commits. Avoid isolated corrective commits that create repeated pull/test cycles.
10. Record test evidence accurately: distinguish local user execution, CI evidence, unit tests, and real MongoDB integration tests.

## 4. Canonical contracts to establish first

### 4.1 Message and receipt state

Define separate concepts:

- Message persistence: created, edited, deleted, quarantined.
- In-app receipt: notification queued/available, read.
- External channel: not requested, queued, provider accepted, sent, delivered, failed, skipped, cancelled, unknown.
- Conversation membership: invited, active, left, removed, blocked.
- Outbox processing: pending, processing, completed, failed/dead-letter.

Do not silently reinterpret existing `MessageReceipt.deliveredAt` or `Notification.deliveryStatus`. Preserve old fields for compatibility while introducing explicit fields/contract versioning where needed. Document the exact meaning of legacy fields and provide a controlled transition.

### 4.2 Read-state authority

The legacy two-party `Message.readAt` / unread counters and unified per-recipient `MessageReceipt.readAt` / `ConversationMember.lastReadAt` currently coexist. Establish one authoritative per-recipient read model for the unified API. Provide an explicit legacy compatibility adapter and reconciliation strategy. Do not infer individual historical receipts from a shared legacy read marker.

### 4.3 Policy evaluation

Create a centralized policy evaluator used by message send/edit/delete, group lifecycle, attachment upload/download, broadcast and export operations. It must enforce messaging enablement, role/type permissions, student restrictions, permitted hours with school timezone, posting/reply settings, attachment restrictions, moderation and retention. Defaults must remain backward-compatible and fail closed for explicitly disabled capabilities.

## 5. Coordinated implementation batches

### Batch A — Contract, policy and reliability foundation

**Purpose:** eliminate divergent semantics and close foundational authorization/reliability gaps before adding more features.

Work:
- Define canonical state and API contracts for message, receipt, notification, provider channel and outbox.
- Add centralized policy evaluation and wire it into every existing unified operation.
- Resolve unified read receipt authority and legacy compatibility without destructive conversion.
- Complete outbox event dispatch for every event type that is actually emitted; define terminal handling for missing source records.
- Harden worker lease fencing and duplicate external-send strategy. Use provider idempotency where supported; otherwise document at-least-once semantics and safe reconciliation.
- Add bounded, cursor-based inbox pagination that does not let stale memberships crowd out eligible results.
- Ensure message list pagination has deterministic compound cursors and stable response contracts.

Files likely involved:
- `services/api/src/models/MessageReceipt.js`
- `services/api/src/models/Notification.js`
- `services/api/src/models/MessageEventOutbox.js`
- `services/api/src/services/messagingAuthorizationService.js`
- `services/api/src/services/messagingMessageService.js`
- `services/api/src/services/messagingMessageLifecycleService.js`
- `services/api/src/services/messagingEventOutboxService.js`
- `services/api/src/services/notificationDeliveryService.js`
- `services/api/src/controllers/unifiedMessagingController.js`
- Related model/service/controller tests.

Exit criteria:
- All emitted outbox event types have a documented consumer or intentional terminal policy.
- Policy tests cover each relevant role, conversation type and disabled setting.
- Read state is consistent through the unified API and legacy adapter.
- Inbox pagination is bounded and deterministic.
- Replica-set tests prove rollback, competing claims, stale-token fencing, lease expiry, retry exhaustion and idempotent enqueue.

#### Batch A closure record — 4 December 2026

**Status: COMPLETE.** The Batch A exit criteria are satisfied for the currently implemented unified messaging API.

Evidence at branch commit `44847d983b00077360fa175daf3e72b2ce422c8d`:

- GitHub Actions run `47357376898`: Backend Tests and MongoDB Integration **success**; Frontend Tests and Build **success**.
- Backend suite: **116 test files passed; 1,012 tests passed**.
- Replica-set integration coverage includes transaction rollback of message/receipt/outbox writes, competing claims, expired-lease reclaim, stale-token fencing, retry exhaustion and idempotent notification enqueue.
- Policy evaluation is centralized for the currently implemented send/edit operations; administrator-only posting remains send-specific. Role/type eligibility remains enforced by the authorization service.
- Unified read state uses per-recipient `MessageReceipt` records and conversation membership markers; legacy `Message.readAt`, unread counters and notification read markers remain untouched by the unified read operation.
- Outbox consumers are implemented for every event type currently emitted (`message.created`, `message.edited`, `message.deleted`). Reserved membership/close event names have no current producers and are deliberately not claimed until Batch B supplies their lifecycle implementation.
- Inbox candidate scanning is bounded to 250 candidates per request, ordered deterministically and cursor-advanced across stale memberships. Message history retains its deterministic compound cursor.
- State ownership, legacy compatibility and delivery-status meanings are recorded in `docs/communication-hub-state-contracts.md`.

No production migration, index mutation, backfill or destructive operation was performed. Web/mobile integration remains deferred until the full Batches A–G API completion gate.

### Batch B — Conversation and group lifecycle

**Purpose:** complete group conversations using the existing membership model.

**Implementation and closure (5 December 2026):** Batch B is **COMPLETE**. Group types are intentionally limited to `staff_group` and `class_group`. Group creation, invitations and response, membership management, moderator changes, ownership transfer, close/archive/reopen, reply validation, transactional audit records and lifecycle outbox consumption are implemented. Staff-group participants are checked against active school accounts and eligible staff records; class-group participants are checked against active class membership, student enrollment or teacher assignment. State changes, lifecycle outbox events and immutable audit records share a MongoDB transaction. Membership mutations use a conversation-level `membershipRevision` write fence; close/reopen and membership changes contend on the conversation record. Archive is idempotent. Closed conversations permit historical reads only where explicitly authorized; writes require an open group. Replica-set tests cover group creation, invitation accept/decline, remove/block/leave, member counts, moderator restrictions, ownership transfer, archive idempotency, tenant isolation, class eligibility, closed-group read/write authorization, concurrent invitation acceptance and invitation-versus-close races. Message replies are restricted to active targets in the same tenant and conversation, and disabled when `allowReplies` is false. Removed/blocked memberships are excluded by current authorization and recipient eligibility checks. GitHub Actions run **#2688** (run ID `47462943264`, latest branch verification) passed both **Backend Tests and MongoDB Integration** and **Frontend Tests and Build**. Invitation notifications are deliberately not emitted by lifecycle state-sync events; a separate notification contract remains future work and is not represented as completed in Batch B.

- Create group conversations transactionally with validated owner/moderator/member set.
- Add invitation and acceptance/decline flow.
- Add member removal, voluntary leave, moderator assignment/revocation and eligible rejoin rules.
- Enforce immutable tenant/conversation/user identity and role-at-join checks.
- Enforce posting/reply settings and membership state transitions.
- Implement close, archive and reopen rules.
- Emit and consume member-added, member-removed and conversation-closed events.
- Audit every privileged membership and settings change. Ownership transfer is atomic: the prior owner becomes moderator and the selected active member becomes owner, with a dedicated immutable audit action.

Exit criteria:
- Every transition has authorization, tenant, state-machine and concurrency tests.
- Duplicate invitations and repeated transitions are idempotent or return a deterministic conflict.
- Removed/blocked members cannot read or post after revocation.
- Group recipient fan-out only includes currently eligible active members.

### Batch C — Secure attachment lifecycle and moderation

**Purpose:** turn the metadata model into a secure feature.

Work:
- Define storage adapter and tenant-scoped opaque storage keys.
- Implement upload authorization, strict file size/type validation and safe filename handling.
- Add scan queue, pending/clean/rejected states and quarantine.
- Attach clean files to messages transactionally.
- Authorize every download against current conversation membership and attachment/message state.
- Add deletion, orphan cleanup and retention integration.
- Apply student attachment policy separately from general attachment policy.
- Record upload, scan, download and delete audit events.

Exit criteria:
- No unscanned or rejected attachment can be downloaded.
- Cross-tenant and revoked-member access tests fail closed.
- Storage keys never become public identifiers or direct unauthenticated paths.
- Failed uploads and abandoned pending records are recoverable and cleaned safely.

### Batch D — Broadcast workflow

**Implementation record:** Dedicated `Broadcast` and `BroadcastRecipient` records, audience preview, role/class/section/selected-student targeting, bounded 10,000-recipient snapshots, 500-record idempotent notification fan-out, scheduled dispatch worker, cancellation before dispatch, and tenant-scoped summary endpoints have been added to the API. Existing Announcement APIs remain unchanged. Provider delivery uses the existing notification worker. Dispatch snapshots are resumable after worker interruption; unique recipient/event keys prevent duplicate notification creation. CI and integration verification remain required before closure.


**Purpose:** provide controlled school-wide or targeted one-to-many communication without misusing group chat.

Work:
- Define broadcast, recipient snapshot and per-recipient delivery records.
- Support audience targeting by role, class, section, student/guardian relationship and explicit selection.
- Preview audience and exclusion reasons before dispatch.
- Revalidate recipient eligibility at dispatch.
- Support draft, scheduled, dispatching, completed, partially failed and cancelled states.
- Implement idempotent fan-out, bounded batches, retry and cancellation.
- Reuse notification/provider adapters rather than create another sender.
- Add authorization, audit and delivery summary endpoints.

Exit criteria:
- No cross-tenant recipient can enter a broadcast.
- Repeated dispatch cannot duplicate recipient records.
- Cancellation and schedule races are covered by concurrency tests.
- Delivery reports distinguish accepted, delivered, failed and skipped.

### Batch E — Secure export

**Purpose:** allow authorized export without bypassing message access rules.

Work:
- Define export job model and lifecycle.
- Enforce conversation-level authorization and tenant scope.
- Support bounded date ranges and deterministic ordering.
- Include attachment metadata or securely packaged files only where authorized.
- Use private temporary storage and expiring download access.
- Audit request, generation, download and expiry.
- Enforce retention and cleanup.

Exit criteria:
- Cross-tenant, non-member and revoked-member export attempts are denied.
- Export generation is bounded and cannot exhaust memory on large conversations.
- Expired exports are inaccessible and cleanup is tested.

**Batch D closure:** GitHub Actions run #2695 passed after Batch D was pulled by the user.\n\n### Batch E — Secure export\n\n**Implementation record:** Added tenant-scoped export jobs, active conversation-member authorization at request and download time, a 90-day maximum date range, a 50,000-message ceiling, deterministic streamed JSONL generation, attachment metadata limited to clean attachments, private filesystem storage, a 24-hour expiry, authenticated requester-only downloads, lifecycle audit records, and a background generation/expiry worker. No production migration, index mutation or backfill is part of this change. Full CI and replica-set integration verification are required before closure.\n\n### Batch F — Provider delivery integration and operations

**Purpose:** unify status correlation and operational recovery while preserving current providers.

Work:
- Adapt existing Twilio/Resend provider services behind a shared channel adapter.
- Persist provider request/message IDs and per-channel status history.
- Correlate callbacks to the correct tenant, notification, recipient and channel.
- Verify signatures, account identity, timestamp/replay protection and idempotency.
- Handle out-of-order callbacks without status regression.
- Keep provider acceptance separate from delivery and read.
- Add dead-letter inspection/replay with authorization and audit.
- Add queue age, backlog, retry, failure and worker-lag metrics/health signals.

Exit criteria:
- Callback replay, duplicate and out-of-order tests pass.
- Provider IDs cannot update unrelated tenants or recipients.
- Provider failure does not incorrectly mark in-app notification delivery as failed, and vice versa.
- Operators can diagnose and safely recover failed work.

### Batch F — Provider delivery integration and operations\n\n**Implementation record:** Existing Twilio and Resend send adapters are retained. Notification email sends now tag the notification and tenant, record provider acceptance separately from final delivery, and receive purpose-routed callbacks. Signed provider callbacks are transactionally deduplicated in a provider event ledger; callbacks are correlated to tenant-scoped resources and stale/out-of-order states cannot regress terminal delivery outcomes. The Resend webhook distinguishes verification, direct guardian communication, and school notification events, preventing school-notification events from overwriting OTP delivery fields. Twilio callbacks require the configured account SID. School administrators and principals receive tenant-scoped queue/provider metrics and an audited retry action for failed in-app notification jobs; an unknown email outcome is not automatically resent. No new SMS/WhatsApp notification fan-out was introduced. Full CI and replica-set verification are required before closure.\n\n### Batch G — Compatibility, reconciliation and completion gate

**Purpose:** prove the API is ready for web/mobile integration.

Work:
- Run read-only baseline and membership planning reports in the approved test/staging environment.
- Compare legacy and unified conversation, message, unread and notification behaviour.
- Add explicit compatibility adapters where required.
- Validate index definitions and migration preconditions without applying production changes.
- Review every route for authentication, active tenant, role, ownership and current relationship authorization.
- Review all queries and background jobs for tenant scoping and bounded processing.
- Run full API suite and all MongoDB integration tests.
- Produce a final API contract and migration/rollout runbook.

Exit criteria:
- No unresolved P0/P1 security or correctness findings.
- Full API suite passes.
- Replica-set integration suite passes.
- Legacy compatibility tests pass.
- Security/tenant matrix passes.
- Performance and worker recovery checks pass.
- API completion report is signed off before any web/mobile cutover.

## 6. Consolidated regression-test matrix

| Area | Required cases |
|---|---|
| Tenant isolation | Foreign tenant IDs, foreign memberships, attachment keys, provider IDs, export IDs and broadcast IDs |
| Identity/eligibility | Inactive user, revoked guardian link, changed enrollment, changed teacher assignment, inactive staff |
| Membership | Invited, active, left, removed, blocked, role mismatch, repeated transition, concurrent transition |
| Policy | Messaging disabled, student messaging disabled, group disabled, permitted-hours boundary/timezone, post restrictions, replies disabled, attachment restrictions, retention |
| Message | Empty/oversized body, duplicate client ID, edit/delete ownership, deleted message visibility, reply target validity |
| Read state | Per-recipient read, repeated read, concurrent read/send, legacy adapter parity, unread reconciliation |
| Outbox | Atomic write, transaction rollback, duplicate event, two workers, stale token, expired lease, retry/backoff, max attempts, missing source |
| Notification | Idempotent enqueue, inactive recipient cancellation, channel preference, independent in-app/email outcomes |
| Provider | Accepted versus delivered, invalid signature, replay, duplicate callback, out-of-order callback, account mismatch, unknown provider ID |
| Attachments | MIME spoof, extension mismatch, oversize, scan pending/rejected, cross-tenant access, revoked membership, orphan cleanup |
| Broadcast | Audience preview, recipient snapshot, revalidation, schedule/cancel race, repeated dispatch, partial failure |
| Export | Unauthorized request, large range, deterministic order, expiry, download audit, cleanup |
| Operations | Worker stopped/stale/degraded, backlog, retry exhaustion, dead-letter replay, safe diagnostics |
| Compatibility | Legacy route response, legacy read markers, unread counters, duplicate notification prevention, provider behaviour |

## 7. Data and migration approval boundaries

The following are separate operational actions and are not part of normal code deployment:

- Legacy conversation index replacement.
- Backfilling conversation type.
- Conversation membership backfill.
- Historical receipt/read-state reconciliation.
- Attachment metadata/storage migration.
- Cleanup of orphaned records.

For each operation, require a read-only report, explicit expected database confirmation, duplicate/exception review, verified backup, maintenance/rollback plan and explicit approval. Do not run these operations against production from this implementation phase.

## 8. Delivery and review discipline

- Group changes by the batches above; a batch should be reviewable and internally complete.
- Add tests with the implementation, not as an afterthought.
- Run relevant unit tests after each batch and the full suite at integration gates.
- Run MongoDB integration tests only against the explicitly configured `school-erp-test` replica-set database.
- Do not claim tests passed unless the actual local/CI result is available.
- Do not ask the user to pull every intermediate commit. Accumulate related work into a coherent batch and request one pull/test cycle at a meaningful gate.
- If a batch cannot be completed safely without an architectural choice or operational approval, stop at that boundary and state the exact decision required.

## 9. API completion definition

The Communication Hub API is complete only when Batches A–G satisfy their exit criteria, legacy behaviour remains supported through the transition, all security and tenant tests pass, and the final API completion report is produced. Web/mobile integration begins only after that gate.
