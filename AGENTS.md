# Hua-Ai ConnectAuto Instructions

This repo is a focused extraction from BNI-Masta for BNI Connect browser control only.

## Scope

Included:

- BNI Connect login/session checks
- One-to-One, TYFCB, Provided Referral, and CEU slips
- submitted-slip review and referral tracking
- chapter reports
- formal visitor invitation, registration, and attendance marking
- local draft/confirm/cancel/audit workflow

Excluded:

- PALMS entry
- PALMS backfill
- PALMS visitor-credit count entry
- attendance-to-PALMS processing
- member application, renewal, payment, classification, unlock, delete/drop operations

## Safety

- Never commit secrets or BNI member PII.
- Never click official Submit/Save/Send without explicit `confirm` / `確認`.
- `draft_ready` means the browser draft exists; it is not an official BNI record.
- If a required selector or field does not fill, return `field_validation_blocked`.
- If submit is clicked but the form remains visible, return `submit_not_accepted`.

## Source

Seeded from the non-PALMS BNI Connect control scope in BNI-Masta.
Do not modify the original BNI-Masta repo while working here.
