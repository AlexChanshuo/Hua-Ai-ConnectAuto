# Hua-Ai ConnectAuto

Focused BNI Connect browser automation extracted from BNI-Masta.

This repo only keeps the BNI Connect capabilities we scoped:

- login/session check
- member resolution from a local vault
- One-to-One slips
- TYFCB slips
- Provided Referral slips
- CEU slips
- submitted-slip review
- referral tracking
- chapter reports
- formal visitor invite/add/attendance
- draft, confirm, cancel, and audit records

It intentionally excludes PALMS entry, PALMS backfill, and PALMS visitor-credit automation.

## Layout

```text
skills/hua-ai-connect-auto/
  SKILL.md
  control.mjs
docs/reference/
  bni-connect-browser-workflows.md
  bni-connect-slips-workflows.md
  bni-connect-role-gated-actions.md
vault/
  wiki/members/
  raw/bni_connect_actions/
```

## Setup

Create a secrets file outside the repo:

```bash
mkdir -p ~/.openclaw/secrets
$EDITOR ~/.openclaw/secrets/hua-ai-connectauto.env
```

Required values:

```bash
BNI_CONNECT_USERNAME=<your-login>
BNI_CONNECT_PASSWORD=<your-password>
```

Optional values:

```bash
BNI_CONNECT_LOGIN_URL=https://www.bniconnectglobal.com/web/open/login
BNI_CONNECT_PROFILE_DIR=$HOME/.openclaw/browser-profiles/bni-connect-chrome
BNI_CONNECT_REMOTE_DEBUGGING_PORT=9224
BNI_CONNECT_DEFAULT_REFERRAL_PHONE=<fallback-phone>
BNI_VAULT_DIR=/absolute/path/to/Hua-Ai-ConnectAuto/vault
```

## Commands

```bash
npm run session
npm run guide
node skills/hua-ai-connect-auto/control.mjs 一對一 --member Lynn --date yesterday --location Zoom --topic onboarding
node skills/hua-ai-connect-auto/control.mjs 提供引薦 --member Kevin --referral-name 王先生 --phone 0912345678 --comments 網站改版需求
node skills/hua-ai-connect-auto/control.mjs review-slips --type all --from 2026-05-01 --to today
node skills/hua-ai-connect-auto/control.mjs confirm latest
```

Use `--no-browser` for draft validation without opening BNI Connect.
Use `--json` for machine-readable output.

## Safety

Read/export/draft actions can run directly when requested.
Official record-changing actions only submit after `confirm` / `確認`.

Pending drafts and audits are written under `vault/raw/bni_connect_actions/`.
Do not commit real raw action records, member PII, screenshots, cookies, or secrets.
