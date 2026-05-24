# BNI Connect Browser Workflows

This repo is a user-directed browser assistant for BNI Connect.
It is not a background scraper and does not run unattended bulk actions.

## Boundary

- One request maps to one bounded browser action.
- No hidden official submissions.
- No continuous polling of BNI Connect.
- Read, navigate, export, and draft actions can run when requested.
- Submit, Save, Send, and record-changing actions require `confirm` / `確認`.
- PALMS entry/backfill/visitor-credit work is intentionally out of scope for this repo.

## Session

Runtime secrets live outside the repo, normally in `~/.openclaw/secrets/hua-ai-connectauto.env`:

```bash
BNI_CONNECT_LOGIN_URL=https://www.bniconnectglobal.com/web/open/login
BNI_CONNECT_PROFILE_DIR=$HOME/.openclaw/browser-profiles/bni-connect-chrome
BNI_CONNECT_USERNAME=<redacted>
BNI_CONNECT_PASSWORD=<redacted>
BNI_CONNECT_DEFAULT_REFERRAL_PHONE=<optional fallback>
```

Do not commit passwords, tokens, cookies, screenshots with credentials, or personal BNI data.

## Flow

1. Parse intent and fields.
2. Resolve members against the local vault.
3. Open/check Chrome BNI Connect session.
4. Navigate to the correct form/report.
5. Fill draft or read report.
6. For record-changing actions, return a summary and wait for confirmation.
7. On confirmation, submit/save/send and verify the page result.
8. Write an audit record.

## Audit Paths

- Pending drafts: `vault/raw/bni_connect_actions/pending/<draft_id>.json`
- Completed/cancelled audits: `vault/raw/bni_connect_actions/<YYYY-MM-DD>/<timestamp>_<action>.json`
