# BNI Connect Slip Workflows

## One-to-One

Required fields:

- member met with
- date
- location
- topic/comments

Flow:

1. Resolve member.
2. Open dashboard `一對一會面` / One-to-One submit action.
3. Fill member, date, location, topic.
4. Return draft summary.
5. Submit only after `confirm`.

## TYFCB

Required fields:

- target member, `BNI`, or `VISITORS`
- amount
- new/repeat business kind
- inside/outside/tier3 referral type
- comments

Flow:

1. Resolve member unless the target is special.
2. Open `收到的業務交易金額` / Submit TYFCB.
3. Fill target, amount, business kind, referral type, comments.
4. Return draft summary.
5. Submit only after `confirm`.

Dashboard wording matters: when a member submits TYFCB to another member, it credits that other member as the source/provider of the submitter's received business.

## Provided Referral

Required fields:

- recipient member
- referral contact name
- phone, or `BNI_CONNECT_DEFAULT_REFERRAL_PHONE`
- need/comments

Defaults:

- referral type: `INSIDE`
- referral status: card given

Flow:

1. Resolve recipient member.
2. Open provided referral form.
3. Fill member selector, contact name, type, status, phone/email/company/address/comments.
4. Block submission if required fields failed to fill.
5. Submit only after `confirm`.

## CEU

Required fields:

- BNI-related title/activity
- date
- credits/hours

The script rejects CEU drafts whose title does not clearly look BNI-related.

## Review Submitted Slips

Use `review-slips` for `all`, `tyfcb`, `referrals`, `one_to_ones`, or `ceu`.
The current parser focuses on One-to-One and TYFCB dashboard review cards and report iframe text.
