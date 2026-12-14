# Security Specification — LernOS Cloud Firestore

## 1. Data Invariants
1. All persistent cloud collections live strictly under `/users/{userId}/...`, where `{userId}` MUST equal `request.auth.uid` and `request.auth.token.email_verified == true`.
2. Every document created or updated under `/users/{userId}/...` MUST carry `ownerId == request.auth.uid` (or `uid == request.auth.uid` on `/users/{userId}`), and that ownership field is immutable after creation.
3. Subcollection `/users/{userId}/mappen/{mappeId}/notes/{noteId}` MUST verify the parent `/users/{userId}/mappen/{mappeId}` exists (via `exists(...)`) and belongs to `request.auth.uid` (via `get(...).data.ownerId == request.auth.uid`).
4. `createdAt` is immutable on update and equals `request.time` on create; `updatedAt` equals `request.time` on create and update.
5. Every string field is strictly bounded by `.size()` and validated with `.matches(...)` where patterns apply; unknown/ghost fields are blocked on create via `keys().hasOnly(...)` and on update via `affectedKeys().hasOnly(...)`.

## 2. Adversarial "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Cross-user read/write on `/users/otherUid/scannedDocs/doc1` -> Denied (`userId != request.auth.uid`).
2. Unverified email (`email_verified: false`) writing `/users/{uid}/scheduleEntries/e1` -> Denied.
3. Identity spoofing on create: `ownerId: "victimUid"` inside `/users/{uid}/scannedDocs/doc1` -> Denied.
4. Ghost/shadow field injection on create: `{ ..., isAdmin: true }` -> Denied (`hasOnly` check).
5. Ghost/shadow field injection on update: updating `ownerId` or adding `extraField` -> Denied (`affectedKeys().hasOnly(...)` + immutability).
6. Resource poisoning via oversized document ID (`150` chars or invalid `/` characters) -> Denied (`isValidId`).
7. Oversized `subject` (> 120 chars) or `content` (> 100000 chars) -> Denied (`.size()` checks).
8. Invalid time string (`"25:99"`) or out-of-range `day` (`9`) in `scheduleEntries` -> Denied.
9. Client-forged `createdAt` or `updatedAt` timestamp != `request.time` -> Denied.
10. Orphaned note creation under non-existent `mappeId` -> Denied (`exists(...)` parent check).
11. Unauthenticated `list` query on `/users/{uid}/scannedDocs` -> Denied (`isSignedIn()` + `resource.data.ownerId == request.auth.uid`).
12. Modifying immutable `createdAt` or `mappeId` during note update -> Denied.
