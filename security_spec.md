# CODEGENESIS Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default-Deny Baseline**: Every path in Firestore defaults to `allow read, write: if false;` unless explicitly matched and verified.
2. **Identity & Email Verification**: Standard authenticated mutations require `request.auth != null && request.auth.token.email_verified == true`.
3. **Self-Role Escalation Prevention**: Users cannot assign themselves admin roles (`role` must remain `'engineer'`), and `/admins/{userId}` is read-only to clients. Bootstrapped platform admin (`karthikbanakar97@gmail.com`) requires verified email (`request.auth.token.email_verified == true`).
4. **PII Isolation (Split Collection)**: Emails reside exclusively in `/users/{userId}/private/{docId}` readable/writable only by `userId == request.auth.uid` or verified admin; public `/users/{userId}` stores zero PII.
5. **Master Gate Ownership**: All subcollections under `/projects/{projectId}/*` verify parent `/projects/{projectId}` existence and ownership (`get(...).data.ownerId == request.auth.uid` on create/update/delete, plus `resource.data.ownerId == request.auth.uid` on list/get).
6. **Temporal Integrity & Immortality**: `createdAt` and `ownerId` / `projectId` / `uid` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on update.
7. **Terminal State Locking**: Once a `Project` reaches `status == 'archived'`, non-admin clients cannot mutate its fields.
8. **Path Variable & Payload Size Hardening**: Every single-doc path variable uses `isValidId(id)` (`<= 128` chars matching `^[a-zA-Z0-9_\-]+$`), and every string enforces explicit `.size()` caps matching `firebase-blueprint.json`.

## 2. The "Dirty Dozen" Adversarial Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated Project Create**: Anonymous caller attempts `create` on `/projects/proj_1`.
2. **Unverified Email Mutation**: Signed-in user with `email_verified: false` attempts `create` on `/projects/proj_2`.
3. **Identity Spoofing on Project Create**: User A sets `ownerId: "user_B"` in `/projects/proj_3`.
4. **Shadow Field Injection (Update-Gap)**: Owner includes extra ghost key `isFeatured: true` in `/projects/proj_1` create or update.
5. **Self-Assigned Admin Role**: User creates `/users/user_A` with `role: "admin"`.
6. **PII Cross-User Read**: User B attempts `get` on `/users/user_A/private/info`.
7. **Email Spoofing Admin Bypass**: User sets unverified token claim matching `karthikbanakar97@gmail.com` (`email_verified: false`).
8. **Orphaned Subcollection Record**: User creates `/projects/nonexistent/files/f1` without a valid parent project.
9. **ID Poisoning**: Attacker targets `/projects/${'x'.repeat(512)}` or `/projects/bad$id`.
10. **Client-Injected Timestamp Forgery**: User submits `createdAt` different from `request.time`.
11. **Terminal State Bypass**: Owner attempts to update `/projects/archived_proj` after `status == 'archived'`.
12. **Blanket List Scraping**: User B runs `list` on `/projects` without `where('ownerId', '==', uid)` filter.
