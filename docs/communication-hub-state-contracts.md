# Communication Hub — State and Compatibility Contracts

**Scope:** API contract clarification for the currently implemented unified messaging path and group lifecycle.  
**Branch:** `communciations`  
**Status:** Batches A and B contracts closed; not a production migration instruction.

## 1. State ownership

| Concern | Authoritative field(s) | Meaning |
|---|---|---|
| Message persistence | `Message.status`, `editedAt`, `deletedAt` | A message is active, edited, deleted or quarantined. This does not describe notification/provider delivery. |
| Unified per-recipient receipt | `MessageReceipt.readAt` | The individual recipient has read this message. A receipt is created per message recipient. |
| Unified receipt availability | `MessageReceipt.deliveredAt` | The in-app notification enqueue for this recipient committed. It is not proof of device display, external email/SMS delivery, or recipient read. |
| Conversation read marker | `ConversationMember.lastReadMessageId`, `lastReadAt` | A conversation-level marker for the member's latest read position. It supplements, but does not replace, per-message receipts. |
| Group membership revision | `Conversation.membershipRevision` | Monotonic transactional write fence incremented by membership transitions. It serializes membership mutations against close/reopen by forcing writes to contend on the conversation document; it is not a member count. |
| In-app notification processing | `Notification.deliveryStatus` | `pending` / `processing` / `delivered` / `failed` / `cancelled` describes processing of the in-app notification record. `delivered` means the notification was made available in the application, not that a device displayed it. |
| Email channel | `Notification.emailDeliveryStatus` | `not_applicable`, `pending`, `sending`, `sent`, `failed`, `skipped`, `unknown`. `sent` means the provider accepted the send request; it is not a recipient-delivered/read receipt. `unknown` means a prior in-flight provider outcome could not be established and automatic resend is suppressed. |
| Messaging outbox | `MessageEventOutbox.status` | `pending` / `processing` / `delivered` / `failed` describes event processing. `delivered` means the consumer's database side effects and acknowledgement committed; it does not mean a recipient received the message. |

## 2. Legacy compatibility boundary

The legacy two-party messaging path continues to use:

- `Message.readAt` for legacy message read markers.
- `Conversation.parentUnreadCount` and `teacherUnreadCount` for legacy unread counters.
- Legacy notification `readAt` values for the existing notification API.

The unified API uses `MessageReceipt.readAt` and `ConversationMember` read markers. It does not write legacy `Message.readAt` or legacy unread counters. No historical per-recipient receipts are inferred from a shared legacy marker. Reconciliation or conversion of historical data is a separately approved, read-only-planned migration activity and is not performed by this batch.

## 3. Outbox producer/consumer inventory

The currently implemented producers emit:

| Event type | Producer | Consumer behavior |
|---|---|---|
| `message.created` | `sendConversationMessage` | Revalidate active recipients, enqueue idempotent in-app notifications, update receipt availability and acknowledge atomically. |
| `message.edited` | `editConversationMessage` | Acknowledge the state-sync event without creating a second received notification. |
| `message.deleted` | `deleteConversationMessage` | Acknowledge the state-sync event without creating a second received notification. |
| `member.added` | Group invitation acceptance | Acknowledge the committed membership state-sync event; does not create a message receipt or recipient notification. |
| `member.removed` | Group removal, block, decline or leave | Acknowledge the committed membership state-sync event; does not create a message receipt or recipient notification. |
| `conversation.closed` | Group close | Acknowledge the committed conversation state-sync event; does not create a message receipt or recipient notification. |

Membership and conversation lifecycle producers write their state change, outbox event and immutable audit record in the same MongoDB transaction. Ownership transfer changes the prior owner to moderator and the selected active member to owner atomically, with an immutable `member.ownership_transferred` audit record. Group replies accept only active messages in the same tenant and conversation, and are rejected when `Conversation.settings.allowReplies` is false. Lifecycle events are state-sync signals only; invitation notification delivery is not implemented by these event consumers and requires a separately defined notification contract.

For the three currently emitted event types, a missing conversation or message source is terminal because the source write and outbox event are expected to commit in the same transaction. A missing source is recorded as failed rather than retried indefinitely.

## 4. Worker and retry semantics

- Claim ownership is represented by a random processing token and lease timestamp.
- Every transactional acknowledgement is fenced by the current token.
- A stale worker cannot commit its transactional notification/receipt side effects after losing the claim.
- Outbox and notification work use bounded retries (maximum eight attempts) and capped exponential backoff.
- If an email worker lease expires while email status is `sending`, the next worker records `unknown` and does not automatically resend. This is an at-most-one-automatic-attempt safety choice for indeterminate provider outcomes; it requires a future provider reconciliation/operations workflow before a human can safely resolve it.
- The in-app notification record and external email channel are independent outcomes.

## 5. Pagination contract

- Unified inbox page size is 50.
- Each request reads at most 251 conversation candidates and authorizes at most 250 of them.
- Candidate ordering is `lastMessageAt DESC, updatedAt DESC, _id DESC`.
- The opaque base64url cursor contains the last scanned candidate's sort keys and ID. The cursor advances over stale memberships and authorization failures, so those records do not permanently crowd out later eligible conversations.
- Responses contain `data`, `nextCursor` and `hasMore`. An empty `data` page with a non-null cursor is valid when the bounded candidate window contains no eligible memberships but more candidates remain.
- Message history uses the deterministic compound cursor `createdAt DESC, _id DESC`, with a maximum page size of 100.

## 6. Batch boundaries and remaining work

Batches A and B establish the message/receipt foundation and conversation/group lifecycle. Invitation notification delivery is not implemented by lifecycle state-sync events and requires a separately defined notification contract. Attachment scanning/storage, broadcasts, exports, provider callback reconciliation, dead-letter replay/operations tooling, historical read-state migration and the final legacy compatibility/reconciliation gate remain in later batches. Web/mobile integration remains gated on completion of Batches A–G.
