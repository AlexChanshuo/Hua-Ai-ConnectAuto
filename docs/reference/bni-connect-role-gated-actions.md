# BNI Connect Role-Gated Actions

## Risk Levels

| Level | Meaning | Confirmation |
|---|---|---|
| R0 read | login/session/read on-screen data | no confirmation if requested |
| R1 export | export/download reports | no confirmation if requested |
| R2 draft | fill form without official submit/save/send | no confirmation before draft |
| R3 submit | submit slip, visitor action, email, invite | always require `confirm` |
| R4 sensitive | membership, renewal, payment, application, delete/unlock/drop | manual-only by default |

## Included In This Repo

| Action | BNI area | Risk | Notes |
|---|---|---:|---|
| Session check | BNI Connect login/home | R0 | Uses saved env credentials unless security verification appears |
| One-to-One slip | Dashboard / Submit Slips | R3 | Draft first, submit after confirmation |
| TYFCB slip | Dashboard / Submit TYFCB | R3 | Draft first, submit after confirmation |
| Provided referral slip | Dashboard / Provided Referral | R3 | Member selector is required; block if not filled |
| CEU slip | Submit CEU | R3 | BNI-related learning only |
| Review submitted slips | Dashboard review cards / reports | R0/R1 | Read/export only |
| Referral tracking | Reports / Referral Tracking | R0/R1 | Read/export only unless future status edits are added |
| Chapter reports | Reports -> Chapter | R0/R1 | Traffic lights, member details, visitor registration, visitor not attended |
| Invite visitor | Operations -> Chapter -> Email Visitor Information | R3 | Send only after confirmation |
| Add visitor | Operations -> Chapter -> Manage Visitors | R3 | Requires valid email and inviter member |
| Mark visitor attendance | Operations -> Chapter -> Manage Visitors | R3 | Save only after confirmation |

## Excluded

- PALMS entry
- PALMS backfill
- PALMS visitor-credit count entry
- PALMS unlock/edit/finalization
- membership, renewal, payment, application, drop, sponsor, or classification changes
