# Security Specification — Информационная система планирования расписания (Firestore Security Rules)

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Every user document (`/users/{userId}`) contains PII (`email`) and is strictly readable and writable only by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. **Master Gate Relational Sync**: Categories, events, and reminders under `/users/{userId}/...` require the parent `/users/{userId}` document to exist on create and update, and enforce `ownerId == userId == request.auth.uid`.
3. **Immutable Audit & Identity Fields**: `ownerId`, `uid`, and `createdAt` can never be mutated after document creation; timestamps must equal `request.time`.
4. **Strict Key & Size Enforcement**: Every entity validates exact required and allowed keys (`hasAll` + `hasOnly`), string length bounds matching `firebase-blueprint.json`, ID regex `^[a-zA-Z0-9_\-]+$`, and bounded array length (`reminderMinutes.size() <= 5`).
5. **Terminal State Locking**: Once an event reaches `status == 'cancelled'` or a reminder reaches `status == 'dismissed'` or `status == 'done'`, further updates are blocked (only deletion is permitted).
6. **Secure List Queries**: Every `allow list` verifies `isOwner(userId) && resource.data.ownerId == request.auth.uid`.

## 2. The "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Read `/users/u1/events/e1` with `auth == null`.
2. **Unverified email write**: Create `/users/u1/events/e1` with `email_verified: false`.
3. **Cross-user PII read**: User `u2` attempts `get` on `/users/u1`.
4. **Identity spoofing on create**: User `u1` creates event under `/users/u1/events/e1` with `ownerId: "u2"`.
5. **Shadow field injection (Ghost field)**: Create event with extra field `isAdmin: true`.
6. **ID poisoning**: Create event at `/users/u1/events/bad$id!with*chars` or >128 chars.
7. **String resource exhaustion**: Create event with `title` length > 140 or `description` > 2000.
8. **Unbounded array / bad element type**: Create event with `reminderMinutes: [1,2,3,4,5,6]` or `["fifteen"]`.
9. **Client timestamp forgery**: Create event with `createdAt` set to a past timestamp instead of `request.time`.
10. **Immutable field mutation**: Update event attempting to change `ownerId` or `createdAt`.
11. **Terminal state bypass**: Update an event whose existing `status` is `'cancelled'`, or update a reminder whose existing `status` is `'dismissed'`.
12. **Orphaned subcollection write**: Create event under `/users/u1/events/e1` when parent `/users/u1` does not exist.
