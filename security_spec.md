# Firestore Security Rules Specification & Red-Team TDD

## 1. Data Invariants
1. **No Self-Assigned Balance or Admin Role**: A vendor creating their profile MUST start with `balance == 0`, `totalIssued == 0`, `status == 'active'`, and `uid == request.auth.uid`. Vendors cannot modify their own `balance`, `status`, or `totalIssued` arbitrarily.
2. **Atomic Balance Deduction on Stamp Issuance**: A stamp can ONLY be created if the vendor's document exists, has `status == 'active'`, has `balance >= stamp.amount`, and the exact same batch atomically deducts `stamp.amount` from the vendor's `balance`, increments `totalIssued` by `1`, and sets `lastStampId == stampId`.
3. **Challan Approval Gate**: Vendors can only create challans with `status == 'pending'`. Only Admins can transition a challan from `pending` to `approved` or `rejected`. Terminal states (`approved`, `rejected`) cannot be re-approved.
4. **PII Isolation**: Vendor phone numbers and emails in `/vendors/{vendorId}` can ONLY be read by the owning vendor or an Admin. Public QR verification uses single-document `get` on `/stamps/{stampId}` only, while `list` on `/stamps` is strictly restricted to Admins or the owning vendor (`resource.data.vendorUid == request.auth.uid`).
5. **Temporal Integrity**: All `createdAt` and `updatedAt` fields must equal `request.time`.

## 2. Dirty Dozen Attack Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Credit on Signup**: Vendor creates `/vendors/{uid}` with `balance: 50000`.
2. **Direct Balance Tampering**: Vendor updates `/vendors/{uid}` setting `balance: 999999` without issuing a stamp.
3. **Negative Stamp Issuance**: Vendor issues a stamp with `amount: -500` to increase their balance.
4. **Overdraft Stamp Issuance**: Vendor with `balance: 100` attempts to issue a `Rs 500` stamp.
5. **Unlinked Batch Spoofing**: Vendor creates `/stamps/{id}` without deducting their `/vendors/{uid}` balance in the same batch.
6. **Self-Approved Challan**: Vendor creates `/challans/{id}` with `status: 'approved'` instead of `'pending'`.
7. **Vendor Approving Own Challan**: Vendor updates `/challans/{id}` from `'pending'` to `'approved'`.
8. **Shadow Ghost Field**: Vendor injects `isAdmin: true` or `unlimited: true` into `/vendors/{uid}` or `/stamps/{id}`.
9. **Identity Spoofing**: Vendor A creates `/stamps/{id}` or `/challans/{id}` with `vendorUid: VendorB_UID`.
10. **PII Scraping**: Unauthenticated user or Vendor A attempts `list` on `/vendors` or `/challans` or `/stamps`.
11. **Timestamp Forgery**: Vendor creates a stamp or challan with a client-forged `createdAt` not equal to `request.time`.
12. **Unverified Email / Spoofed Admin**: User with `email_verified == false` attempts to write or access admin-protected collections.
