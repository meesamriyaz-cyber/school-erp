# Communication Hub — Batch C: Secure attachments

API-only implementation. Web/mobile cutover remains deferred until the complete A–G gate.

## Runtime
- Start ClamAV: docker compose -f services/api/docker-compose.clamav.yml up -d
- Configure CLAMAV_HOST and CLAMAV_PORT (defaults 127.0.0.1:3310).
- Mount a durable private writable volume at MESSAGING_ATTACHMENT_ROOT (default /var/lib/school-erp/messaging-attachments). It must not be web-served.
- Configure school ConversationPolicy.attachmentsEnabled=true; student uploads additionally require studentAttachmentsEnabled=true.

## Contract
POST /api/v1/messaging/unified/conversations/:conversationId/attachments accepts raw binary application/octet-stream plus X-File-Name and X-File-Mime headers. Maximum 10 MiB; only signature-verified PDF, JPEG and PNG. Returns 202 with pending scan status.
GET /api/v1/messaging/unified/conversations/:conversationId/attachments/:attachmentId is authenticated, tenant scoped, membership revalidated, and only serves clean active files.
DELETE on the same path is limited to the uploader and unlinked uploads. Sending a message accepts an optional `attachmentIds` array (maximum 10); the message, attachment links, receipts and outbox event commit in the same MongoDB transaction. Only clean files uploaded by the sender into that conversation can be linked. Deleting a message marks its linked attachments deleted in the same transaction and removes their private files after commit.

## Security
Opaque random tenant-namespaced storage keys are server generated. No public URL is returned. ClamAV scanner failures keep files pending; only an explicit clean scan unlocks download. Rejected content is quarantined. Download uses no-store, nosniff and attachment disposition.

## Retention and cleanup
The maintenance worker applies each tenant policy retentionDays value to attachments and removes abandoned unlinked uploads older than 24 hours. Message deletion marks linked attachments deleted transactionally and removes private files after commit. Failed physical deletions remain represented as deleted records and are retried by maintenance. Scan claims have a 60-second recovery lease; scanner outages leave attachments pending.

## Operational boundary
Do not configure production exposure until private volume durability, backup/restore, ClamAV health monitoring and operational alerting are verified. No production migration, index mutation or web/mobile cutover is included.
