# GYMAIQ Security Specification (Payload-First TDD)

## 1. Data Invariants
1. A user profile (`/users/{userId}`) can only be read, created, or updated by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`), and `list` is strictly denied.
2. Every subcollection document (`/workouts`, `/nutritionLogs`, `/measurements`, `/coachMessages`, `/plans`) requires the parent `/users/{userId}` document to exist (or owner match), enforces `data.userId == request.auth.uid`, and enforces `isValidId()` on document IDs.
3. Timestamps (`createdAt`, `updatedAt`) are strictly validated against `request.time` (`createdAt == request.time` on create; `createdAt` immutable and `updatedAt == request.time` on update).
4. All string lengths, numeric ranges, and array sizes are strictly bounded to prevent resource exhaustion ("Denial of Wallet").
5. Shadow fields and arbitrary keys are blocked via `data.keys().hasAll(...)` + `data.keys().hasOnly(...)` on create and `affectedKeys().hasOnly(...)` + `isValid[Entity](incoming())` on update.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Profile Read**: Anonymous client attempts `get(/users/uid1)`. Must return `PERMISSION_DENIED`.
2. **Cross-User Profile Read**: `uid2` attempts `get(/users/uid1)`. Must return `PERMISSION_DENIED`.
3. **Unverified Email Write**: Authenticated user with `email_verified: false` creates `/users/uid1`. Must return `PERMISSION_DENIED`.
4. **Identity Spoofing on Create**: `uid1` creates `/users/uid1/workouts/w1` with `userId: "uid2"`. Must return `PERMISSION_DENIED`.
5. **Shadow Field Injection**: `uid1` creates `/users/uid1` with extra key `isAdmin: true`. Must return `PERMISSION_DENIED`.
6. **ID Poisoning**: `uid1` creates `/users/uid1/workouts/../../evil` or 200-char ID. Must return `PERMISSION_DENIED`.
7. **Timestamp Spoofing**: `uid1` creates `/users/uid1/workouts/w1` with a backdated `createdAt` not equal to `request.time`. Must return `PERMISSION_DENIED`.
8. **Immutable Field Tampering**: `uid1` updates `/users/uid1` attempting to mutate `userId` or `createdAt`. Must return `PERMISSION_DENIED`.
9. **Array Exhaustion**: `uid1` updates `/users/uid1` with 100 items in `equipment`. Must return `PERMISSION_DENIED`.
10. **String Overflow**: `uid1` creates `/users/uid1/coachMessages/m1` with `content` > 4000 chars. Must return `PERMISSION_DENIED`.
11. **Value Poisoning on Update**: `uid1` updates `/users/uid1` setting `xp: -500` or `theme: "neon"`. Must return `PERMISSION_DENIED`.
12. **Subcollection Enumeration Leak**: `uid2` executes `list` query on `/users/uid1/workouts`. Must return `PERMISSION_DENIED`.
