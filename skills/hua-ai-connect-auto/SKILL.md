---
name: hua-ai-connect-auto
description: User-directed BNI Connect browser control for chapter operations excluding PALMS. Use for BNI Connect login/session checks, One-to-One slips, TYFCB slips, provided referral slips, CEU slips, submitted-slip review, referral tracking, chapter reports, and formal visitor invitation/registration/attendance. The skill opens Chrome, drafts/fills forms, resolves member names against the local vault, and requires explicit confirmation before any submit/send/save that changes official BNI records.
metadata:
  openclaw:
    emoji: "🧾"
    requires:
      env: [BNI_CONNECT_USERNAME, BNI_CONNECT_PASSWORD]
      env_optional: [BNI_CONNECT_LOGIN_URL, BNI_CONNECT_PROFILE_DIR, BNI_CONNECT_REMOTE_DEBUGGING_PORT, BNI_CONNECT_AUTH_API, BNI_CONNECT_AUTHORIZATION, BNI_CONNECT_CLIENT_ID, BNI_CONNECT_DEFAULT_REFERRAL_PHONE, BNI_VAULT_DIR]
      runtime: "node-25+"
      system: ["Google Chrome"]
---

# BNI ConnectAuto

This repo is a focused BNI Connect browser-control capability for member-operated data entry.
It intentionally excludes PALMS entry, PALMS backfill, and PALMS visitor-credit automation.

## Core Rule

For every official record-changing action:

1. Parse the request into structured fields.
2. Resolve member names against `vault/wiki/members/*.md`.
3. Open/check BNI Connect session in Chrome.
4. Fill the form draft, but do not submit.
5. Return a compact summary and draft id.
6. Submit only after the user replies `confirm` / `確認`.

`draft_ready` is not an official BNI result.

## CLI

```bash
node control.mjs session-check
node control.mjs 指南
node control.mjs 自然語言 --text "幫我跟 Lynn 補一張昨天 Zoom 一對一，主題是 onboarding"
node control.mjs 一對一 --member "Lynn" --date yesterday --location Zoom --topic onboarding
node control.mjs 成交感謝 --target "Lynn" --amount 30000 --business-kind repeat --referral-type outside --comments "AI consult closed"
node control.mjs 提供引薦 --member "Lynn" --referral-name "王先生" --phone 0912345678 --comments "網站改版需求"
node control.mjs 教育積分 --title "BNI podcast" --date yesterday --credits 1
node control.mjs review-slips --type all --from 2026-05-01 --to today
node control.mjs referrals --from 2026-05-01 --to today
node control.mjs report --type traffic-lights --from 2026-01-01 --to today --export
node control.mjs visitor-invite --first Thomas --last Liu --email thomas@example.com --date 2026-05-15 --message "Join our chapter meeting"
node control.mjs visitor-add --name "Thomas Liu" --email thomas@example.com --invited-by "Member Name" --date 2026-05-08 --visitor-type first-time
node control.mjs visitor-attendance --name "劉政良 Thomas" --date 2026-05-08
node control.mjs confirm latest
node control.mjs cancel <draft_id>
```

Add `--no-browser` to validate/create a draft without opening BNI Connect.
Add `--json` for machine-readable output.

## Supported Commands

| Phrase | CLI action | Use |
|---|---|---|
| `檢查登入`, `開BNI`, `開Connect` | `session-check` | Open/login/check BNI Connect session |
| `一對一`, `121`, `1對1`, `補一對一` | `draft-one-to-one` | Submit One-to-One slips |
| `成交感謝`, `感謝單`, `TYFCB` | `draft-tyfcb` | Submit Thank You For Closed Business slips |
| `提供引薦`, `送引薦`, `介紹客戶` | `draft-provided-referral` | Submit provided referral slips |
| `教育積分`, `CEU`, `學習積分` | `draft-ceu` | Submit BNI-related learning slips |
| `查單`, `查草稿`, `查點數`, `看不到紀錄` | `review-slips` | Review submitted slips and report rows |
| `轉介追蹤`, `收到引薦` | `referrals` | Open referral tracking |
| `報表`, `紅綠燈`, `traffic lights`, `個人參與報告` | `report` | Open/export chapter reports |
| `邀請來賓` | `visitor-invite` | Send visitor invitation after confirmation |
| `來賓登記`, `新增來賓` | `visitor-add` | Create formal visitor record after confirmation |
| `來賓出席`, `訪客到場` | `visitor-attendance` | Mark prospective visitor attendance after confirmation |
| `確認`, `送出`, `confirm` | `confirm latest` | Submit latest filled draft |
| `取消`, `不要送` | `cancel latest` | Cancel latest pending draft |

## Output Contract

Every command prints a short human summary. With `--json`, it prints one JSON object:

- `ok: true|false`
- `status`: `session_ok`, `draft_ready`, `needs_member_confirmation`, `needs_chapter`, `field_validation_blocked`, `browser_not_filled`, `submit_not_accepted`, `browser_needs_security`, `login_rejected`, `login_bridge_failed`, `submitted`, `cancelled`, or `error`
- `draft_id` when a pending confirmation exists
- `telegram_summary` for chat replies

Pending drafts live in `vault/raw/bni_connect_actions/pending/`.
Audit records live in `vault/raw/bni_connect_actions/<YYYY-MM-DD>/`.
