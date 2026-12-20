# Security Specification — JurisControle

## 1. Data Invariants
1. Every document in `cases`, `installments`, and `users` belongs exclusively to a single authenticated lawyer (`ownerId == request.auth.uid`, with `request.auth.token.email_verified == true`).
2. `cases` holds client PII (`clientCpf`, `clientAddress`, `clientPhone`). Therefore `get` and `list` are strictly restricted to `resource.data.ownerId == request.auth.uid`.
3. `installments` cannot exist without a corresponding `cases/{caseId}` owned by the same `request.auth.uid` (verified via `getAfter()` to support atomic batch creation and prevent orphaned records).
4. Document IDs must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
5. All writes enforce strict key allowlists (`hasAll` + `hasOnly` on create, `affectedKeys().hasOnly(...)` on update), type checks, boundary limits, and server timestamps (`request.time`).
6. `ownerId`, `caseId`, and `createdAt` are immutable after creation.
7. Once a `LegalCase` reaches the terminal status `"Encerrado"`, further updates are blocked.
8. `users/{userId}` forbids `list` queries and restricts `get`, `create`, and `update` strictly to `request.auth.uid == userId`.

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. **Identity Spoofing on Case Create**: `{ ownerId: "other-uid", ...validCase }`
2. **Shadow Field Injection on Case Create**: `{ ...validCase, isAdmin: true }`
3. **Unverified Email Write**: valid payload with `email_verified: false`
4. **Malformed CPF**: `{ ...validCase, clientCpf: "12345678900" }`
5. **Javascript URL Injection**: `{ ...validCase, processUrl: "javascript:alert(1)" }`
6. **Negative Financial Amount**: `{ ...validCase, caseValue: -1000 }`
7. **Oversized Document ID (ID Poisoning)**: `doc(db, "cases", "a".repeat(200))`
8. **Orphaned Installment**: creating `/installments/inst_1` referencing a non-existent `caseId`
9. **Cross-Owner Installment Attachment**: creating `/installments/inst_2` referencing another user's `caseId`
10. **Immutable Field Mutation**: updating `ownerId` or `createdAt` on an existing case or installment
11. **Terminal State Mutation**: updating a case whose existing `status` is `"Encerrado"`
12. **Blanket List Query Without Owner Scope**: querying `collection(db, "cases")` or `collection(db, "installments")` without `where("ownerId", "==", auth.uid)`

## 3. Red Team Audit Checklist
- Shadow Update Test: Blocked via `affectedKeys().hasOnly(...)` + `isValid[Entity]()`.
- Email Spoofing Test: Enforced via `request.auth.token.email_verified == true`.
- PII Blanket Test: `cases` `get`/`list` strictly require `existing().ownerId == request.auth.uid`.
- Query Trust Test: All `allow list` rules explicitly evaluate `existing().ownerId == request.auth.uid`.
- Value Poisoning Test: Every `allow update` begins with `isValid[Entity](incoming())`.
