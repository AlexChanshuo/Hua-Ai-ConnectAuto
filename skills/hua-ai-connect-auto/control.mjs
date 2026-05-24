#!/usr/bin/env node
// hua-ai-connect-auto — supervised BNI Connect browser assistant for Hua-Ai.
//
// This CLI is intentionally conservative: it can open/login, resolve names,
// draft form data, fill likely BNI Connect fields, and create confirmation
// records. It never clicks submit/send/save until `confirm <draft_id>`.

import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, renameSync } from "node:fs";
import { join, basename, dirname } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const DEFAULT_VAULT = join(process.cwd(), "vault");
const DEFAULT_SECRETS = "/Users/alex/.openclaw/secrets/hua-ai-connectauto.env";
const OPENCLAW_JSON = "/Users/alex/.openclaw/openclaw.json";
const DEFAULT_LOGIN_URL = "https://www.bniconnectglobal.com/web/open/login";
const DEFAULT_CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const DEFAULT_AUTH_API = "https://api.bniconnectglobal.com/auth-api/authenticate";
const DEFAULT_CONNECT_AUTHORIZATION = "Basic SURFTlRJVFlfUE9SVEFMOkdjVlN2JE1vODk1d0I2XjRTNA==";
const DEFAULT_CONNECT_CLIENT_ID = "IDENTITY_PORTAL";

function loadEnvFile(p = DEFAULT_SECRETS) {
  if (!existsSync(p)) return;
  for (const rawLine of readFileSync(p, "utf8").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const m = line.match(/^(?:export\s+)?([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    if (!process.env[m[1]]) process.env[m[1]] = expandHome(value);
  }
}

function expandHome(value) {
  return String(value || "")
    .replace(/^\$HOME\b/, process.env.HOME || "/Users/alex")
    .replace(/^~\b/, process.env.HOME || "/Users/alex");
}

loadEnvFile();

const VAULT = expandHome(process.env.BNI_VAULT_DIR || DEFAULT_VAULT);
const LOGIN_URL = process.env.BNI_CONNECT_LOGIN_URL || DEFAULT_LOGIN_URL;
const AUTH_API = process.env.BNI_CONNECT_AUTH_API || DEFAULT_AUTH_API;
const CONNECT_AUTHORIZATION = process.env.BNI_CONNECT_AUTHORIZATION || DEFAULT_CONNECT_AUTHORIZATION;
const CONNECT_CLIENT_ID = process.env.BNI_CONNECT_CLIENT_ID || DEFAULT_CONNECT_CLIENT_ID;
const DEFAULT_REFERRAL_PHONE = process.env.BNI_CONNECT_DEFAULT_REFERRAL_PHONE || "";
const PROFILE_DIR = expandHome(process.env.BNI_CONNECT_PROFILE_DIR || "~/.openclaw/browser-profiles/bni-connect-chrome");
const REMOTE_PORT = Number(process.env.BNI_CONNECT_REMOTE_DEBUGGING_PORT || 9224);
const CHROME = process.env.BNI_CONNECT_CHROME_PATH || DEFAULT_CHROME;

const ACTION_DIR = join(VAULT, "raw/bni_connect_actions");
const PENDING_DIR = join(ACTION_DIR, "pending");

const COMMAND_ALIASES = new Map(Object.entries({
  "help": "guide",
  "指南": "guide",
  "幫助": "guide",
  "使用指南": "guide",
  "BNI指南": "guide",
  "BNI Connect指南": "guide",
  "怎麼用": "guide",
  "可以做什麼": "guide",
  "有哪些功能": "guide",
  "功能列表": "guide",
  "副主席例行工作": "guide",
  "來賓登記指南": "guide",
  "來賓操作指南": "guide",
  "visitor guidance": "guide",
  "教學": "guide",
  "用法": "guide",
  "自然語言": "from-text",
  "執行": "from-text",
  "幫我處理": "from-text",
  "檢查登入": "session-check",
  "開BNI": "session-check",
  "開bni": "session-check",
  "開Connect": "session-check",
  "開connect": "session-check",
  "登入BNI": "session-check",
  "登入Connect": "session-check",
  "登入": "session-check",
  "找會員": "resolve-member",
  "確認會員": "resolve-member",
  "一對一": "draft-one-to-one",
  "一對一單": "draft-one-to-one",
  "1對1": "draft-one-to-one",
  "1-1": "draft-one-to-one",
  "1to1": "draft-one-to-one",
  "one-to-one": "draft-one-to-one",
  "one to one": "draft-one-to-one",
  "補一對一": "draft-one-to-one",
  "登一對一": "draft-one-to-one",
  "送一對一": "draft-one-to-one",
  "補121": "draft-one-to-one",
  "121": "draft-one-to-one",
  "成交感謝": "draft-tyfcb",
  "感謝成交": "draft-tyfcb",
  "成交單": "draft-tyfcb",
  "感謝單": "draft-tyfcb",
  "送成交感謝": "draft-tyfcb",
  "補成交感謝": "draft-tyfcb",
  "登成交感謝": "draft-tyfcb",
  "closed business": "draft-tyfcb",
  "thank you": "draft-tyfcb",
  "TYFCB": "draft-tyfcb",
  "提供引薦": "draft-provided-referral",
  "送引薦": "draft-provided-referral",
  "引薦": "draft-provided-referral",
  "引薦單": "draft-provided-referral",
  "提供轉介": "draft-provided-referral",
  "送轉介": "draft-provided-referral",
  "轉介紹": "draft-provided-referral",
  "介紹客戶": "draft-provided-referral",
  "推薦客戶": "draft-provided-referral",
  "給引薦": "draft-provided-referral",
  "給轉介": "draft-provided-referral",
  "補引薦": "draft-provided-referral",
  "登引薦": "draft-provided-referral",
  "送推薦": "draft-provided-referral",
  "推薦給": "draft-provided-referral",
  "介紹給": "draft-provided-referral",
  "referral slip": "draft-provided-referral",
  "referral": "draft-provided-referral",
  "教育積分": "draft-ceu",
  "分會教育單位": "draft-ceu",
  "補教育積分": "draft-ceu",
  "登教育積分": "draft-ceu",
  "學習積分": "draft-ceu",
  "教育單位": "draft-ceu",
  "CEU": "draft-ceu",
  "查單": "review-slips",
  "查slips": "review-slips",
  "查slip": "review-slips",
  "已提交": "review-slips",
  "查已提交": "review-slips",
  "查草稿": "review-slips",
  "查積分": "review-slips",
  "查點數": "review-slips",
  "查紀錄": "review-slips",
  "查記錄": "review-slips",
  "有沒有送出": "review-slips",
  "看不到紀錄": "review-slips",
  "Slips Audit": "review-slips",
  "轉介追蹤": "referrals",
  "收到的引薦": "referrals",
  "引薦追蹤": "referrals",
  "收到引薦": "referrals",
  "網路追蹤": "referrals",
  "referral tracking": "referrals",
  "報表": "report",
  "匯出報表": "report",
  "紅綠燈": "report",
  "traffic lights": "report",
  "個人參與報告": "report",
  "參與報告": "report",
  "副主席月報": "report",
  "VP Report": "report",
  "邀請來賓": "visitor-invite",
  "查來賓": "report",
  "來賓名單": "report",
  "本週來賓": "report",
  "來賓報表": "report",
  "訪客報表": "report",
  "visitor report": "report",
  "邀來賓": "visitor-invite",
  "寄來賓邀請": "visitor-invite",
  "來賓邀請": "visitor-invite",
  "邀請訪客": "visitor-invite",
  "寄訪客邀請": "visitor-invite",
  "visitor invite": "visitor-invite",
  "新增來賓": "visitor-add",
  "會後新增來賓": "visitor-add",
  "加入來賓": "visitor-add",
  "補來賓": "visitor-add",
  "登記來賓": "visitor-add",
  "來賓登記": "visitor-add",
  "新增訪客": "visitor-add",
  "訪客登記": "visitor-add",
  "補訪客": "visitor-add",
  "record visitor": "visitor-add",
  "add visitor": "visitor-add",
  "來賓出席": "visitor-attendance",
  "標記來賓出席": "visitor-attendance",
  "來賓有來": "visitor-attendance",
  "訪客出席": "visitor-attendance",
  "標記訪客出席": "visitor-attendance",
  "來賓到場": "visitor-attendance",
  "訪客到場": "visitor-attendance",
  "mark visitor attended": "visitor-attendance",
  "visitor attendance": "visitor-attendance",
  "確認": "confirm",
  "確認送出": "confirm",
  "送出": "confirm",
  "confirm": "confirm",
  "submit": "confirm",
  "取消": "cancel",
  "不要送": "cancel",
  "cancel": "cancel",
}));

const ACTION_META = {
  one_to_one: {
    label: "One-to-One slip",
    risk: "R3 submit",
    dashboardCard: {
      labels: ["一對一會面", "One-to-One", "One to One"],
      buttons: ["提交", "Submit"],
    },
    nav: [
      ["Operations", "Submit Slips", "Online Slips"],
      ["Enter One to Ones", "Enter One-to-Ones", "One to Ones", "One-to-One", "1-2-1", "121"],
    ],
    submitCandidates: ["Save and Quit", "Save & Quit", "Submit", "Save", "提交"],
  },
  tyfcb: {
    label: "TYFCB slip",
    risk: "R3 submit",
    dashboardCard: {
      labels: ["收到的業務交易金額", "Received TYFCB", "Thank You For Closed Business"],
      buttons: ["Submit TYFCB", "提交"],
    },
    nav: [
      ["Operations", "Submit Slips", "Online Slips"],
      ["Submit TYFCB Slips", "TYFCB", "Thank You For Closed Business"],
    ],
    submitCandidates: ["Save and Quit", "Save & Quit", "Submit", "Save", "提交"],
  },
  provided_referral: {
    label: "Provided referral slip",
    risk: "R3 submit",
    nav: [
      ["Operations", "Submit Slips", "Online Slips"],
      ["Submit Referral Slips", "Provide Referral", "Provided Referral", "Referrals", "提供引薦"],
      ["Submit", "提交"],
    ],
    submitCandidates: ["Save and Quit", "Save & Quit", "Submit", "Save", "提交"],
  },
  ceu: {
    label: "CEU slip",
    risk: "R3 submit",
    nav: [
      ["Operations", "Submit Slips", "Online Slips"],
      ["Submit CEU", "CEU", "Chapter Education Units", "Educational Units"],
    ],
    submitCandidates: ["Submit", "Save and Quit", "Save & Quit", "Save"],
  },
  review_slips: {
    label: "Review submitted slips",
    risk: "R0/R1 read/export",
    nav: [["Operations", "Reports", "Submit Slips"], ["Review Submitted Slips", "Submitted Slips"]],
    submitCandidates: ["Go", "Run", "Search", "Export", "Download"],
  },
  referrals: {
    label: "Referral tracking",
    risk: "R0/R1 read/export; R3 if status update",
    nav: [["Operations", "Reports"], ["Referral Tracking Sheet", "Referral Tracking", "Referrals"]],
    submitCandidates: ["Go", "Run", "Search", "Export", "Download"],
  },
  report: {
    label: "Chapter report",
    risk: "R0/R1 read/export",
    nav: [["Reports", "Operations"], ["Chapter Reports", "Chapter"]],
    submitCandidates: ["Go", "Run", "Search", "Export", "Download", "Print"],
  },
  visitor_invite: {
    label: "Invite visitor",
    risk: "R3 submit",
    nav: [
      ["Operations"],
      ["Chapter"],
      ["Create Email", "Email"],
      ["Email Visitor Information", "Visitor Information", "Invite Visitor"],
    ],
    submitCandidates: ["Send", "Submit", "Save"],
  },
  visitor_add: {
    label: "Add visitor after meeting",
    risk: "R3 submit",
    nav: [
      ["Operations"],
      ["Chapter"],
      ["Manage Visitors", "Visitors"],
      ["Record A Visitor", "Add Visitor", "Visitor"],
    ],
    submitCandidates: ["Save", "Submit", "Record Visitor"],
  },
  visitor_attendance: {
    label: "Mark prospective visitor attendance",
    risk: "R3 submit",
    nav: [["Operations"], ["Chapter"], ["Manage Visitors", "Visitors"]],
    submitCandidates: ["Save", "Submit", "Mark Attended", "Attended"],
  },
};

const REQUIRED_FILL_FIELDS = {
  one_to_one: ["member", "date", "location", "topic"],
  tyfcb: ["target", "amount", "business_kind", "referral_type", "comments"],
  provided_referral: ["member", "referral_name", "referral_type", "referral_status", "phone", "comments"],
  ceu: ["date", "credits", "title"],
  visitor_invite: ["first", "last", "email"],
  visitor_add: ["email", "name"],
  visitor_attendance: ["visitor"],
};

function blockingFillFailures(action, fills = []) {
  const required = new Set(REQUIRED_FILL_FIELDS[action] || []);
  return fills
    .filter(([name, result]) => required.has(name) && result && result.ok === false)
    .map(([name, result]) => ({ field: name, reason: result.reason || result.error || "not filled" }));
}

function formatFillFailures(failures = []) {
  return failures.map(f => `${f.field}: ${f.reason}`).join("; ");
}

function taipeiDate(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

function timestamp() {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Taipei",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date());
  return parts.replace(" ", "T").replace(/[-:]/g, "");
}

function normalizeDate(input) {
  if (!input) return null;
  const s = String(input).trim().toLowerCase();
  const now = new Date();
  if (s === "today" || s === "今天") return taipeiDate(now);
  if (s === "yesterday" || s === "昨天") {
    const d = new Date(now);
    d.setDate(d.getDate() - 1);
    return taipeiDate(d);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const md = s.match(/^(\d{1,2})[/-](\d{1,2})$/);
  if (md) return `${new Date().getFullYear()}-${String(md[1]).padStart(2, "0")}-${String(md[2]).padStart(2, "0")}`;
  return input;
}

function parseArgs(argv) {
  const out = { _: [], flags: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const eq = a.indexOf("=");
      if (eq !== -1) {
        out.flags[a.slice(2, eq)] = a.slice(eq + 1);
      } else {
        const key = a.slice(2);
        const next = argv[i + 1];
        if (next && !next.startsWith("--")) out.flags[key] = argv[++i];
        else out.flags[key] = true;
      }
    } else {
      out._.push(a);
    }
  }
  return out;
}

function canonicalCommand(cmd) {
  if (!cmd) return cmd;
  return COMMAND_ALIASES.get(cmd) || COMMAND_ALIASES.get(String(cmd).trim()) || cmd;
}

function requireFlags(flags, names) {
  const missing = names.filter(n => flags[n] === undefined || flags[n] === "");
  if (missing.length) throw new UserError(`missing required flag(s): ${missing.map(n => `--${n}`).join(", ")}`, 2);
}

class UserError extends Error {
  constructor(message, code = 1, extra = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

function parseFrontmatter(text) {
  const m = String(text).match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  const fm = {};
  for (const raw of m[1].split(/\r?\n/)) {
    const mm = raw.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
    if (!mm) continue;
    let [, key, value] = mm;
    value = value.trim();
    if (value === "null") fm[key] = null;
    else if (value === "true" || value === "false") fm[key] = value === "true";
    else if (/^-?\d+(\.\d+)?$/.test(value)) fm[key] = Number(value);
    else if (value.startsWith("[") && value.endsWith("]")) {
      try {
        fm[key] = JSON.parse(value);
      } catch {
        fm[key] = value.slice(1, -1).split(",").map(x => x.trim().replace(/^["']|["']$/g, "")).filter(Boolean);
      }
    } else {
      fm[key] = value.replace(/^["']|["']$/g, "");
    }
  }
  return fm;
}

function loadMembers() {
  const dir = join(VAULT, "wiki/members");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter(f => f.endsWith(".md"))
    .map(file => {
      const p = join(dir, file);
      const fm = parseFrontmatter(readFileSync(p, "utf8"));
      const name = fm.name || basename(file, ".md");
      const aliases = Array.isArray(fm.aliases) ? fm.aliases.map(String) : [];
      return {
        name,
        file: p,
        index: fm.index === null || fm.index === undefined ? null : String(fm.index).padStart(3, "0"),
        chapter: fm.chapter || "華AI分會",
        expertise: fm.expertise || "",
        status: fm.status || "",
        joined: fm.joined || fm.joined_at || fm.joined_date || null,
        aliases,
        searchText: [name, fm.index, fm.chapter, fm.expertise, ...aliases].filter(Boolean).join(" ").toLowerCase(),
      };
    });
}

function compactMember(m) {
  return {
    name: m.name,
    index: m.index,
    chapter: m.chapter,
    expertise: m.expertise,
    joined: m.joined,
    aliases: m.aliases,
  };
}

function scoreMember(query, member) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return 0;
  const names = [member.name, member.index, ...member.aliases].filter(Boolean).map(x => String(x).toLowerCase());
  if (names.some(x => x === q)) return 100;
  if (names.some(x => x.replace(/\s+/g, "") === q.replace(/\s+/g, ""))) return 98;
  if (member.searchText.includes(q) && q.length >= 2) return 85;
  let best = 0;
  for (const n of names) {
    if (n.includes(q) || q.includes(n)) best = Math.max(best, 78);
    if (/^[a-z]+$/.test(q) && /^[a-z]+$/.test(n)) {
      const dist = levenshtein(q, n);
      const maxLen = Math.max(q.length, n.length);
      if (maxLen > 0) best = Math.max(best, Math.round(70 * (1 - dist / maxLen)));
    }
  }
  return best;
}

function levenshtein(a, b) {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

function resolveMember(query, opts = {}) {
  const members = loadMembers();
  const scored = members
    .map(m => ({ ...m, score: scoreMember(query, m) }))
    .filter(m => m.score >= 55)
    .sort((a, b) => b.score - a.score || String(a.index || "").localeCompare(String(b.index || "")));

  if (!scored.length) {
    if (!opts.chapter) {
      return {
        status: "needs_chapter",
        query,
        telegram_summary: `找不到「${query}」的本分會會員。請提供分會/地區，或給我更完整的姓名/公司。`,
      };
    }
    return {
      status: "external_member",
      query,
      chapter: opts.chapter,
      telegram_summary: `「${query}」不在本地華AI名單；將以跨分會搜尋處理。分會/地區：${opts.chapter}`,
    };
  }

  const top = scored[0];
  const close = scored.filter(m => top.score - m.score <= 8).slice(0, 5);
  const exact = top.score >= 98 && close.length === 1;
  if (exact || (top.score >= 90 && close.length === 1)) {
    return { status: "resolved", member: compactMember(top) };
  }
  return {
    status: "needs_member_confirmation",
    query,
    candidates: close.map(compactMember),
    telegram_summary: [
      `Need member confirmation for "${query}":`,
      ...close.map((m, i) => `${i + 1}. ${m.name}${m.index ? ` #${m.index}` : ""} / ${m.chapter} / ${m.expertise || ""}`),
      "Reply with the number, or provide chapter/region for a cross-chapter search.",
    ].join("\n"),
  };
}

function safeJsonParse(input) {
  if (!input) return {};
  if (existsSync(input)) return JSON.parse(readFileSync(input, "utf8"));
  return JSON.parse(input);
}

function ensureDir(p) {
  mkdirSync(p, { recursive: true });
}

function writeJson(p, value) {
  ensureDir(dirname(p));
  writeFileSync(p, JSON.stringify(value, null, 2));
}

function readJson(p) {
  return JSON.parse(readFileSync(p, "utf8"));
}

function draftPath(id) {
  return join(PENDING_DIR, `${id}.json`);
}

function writeDraft(draft) {
  ensureDir(PENDING_DIR);
  writeJson(draftPath(draft.id), draft);
  return draft;
}

function readDraft(id) {
  if (id === "latest") id = latestDraftId();
  const p = draftPath(id);
  if (!existsSync(p)) throw new UserError(`draft not found: ${id}`, 2);
  return readJson(p);
}

function latestDraftId() {
  if (!existsSync(PENDING_DIR)) throw new UserError("no pending BNI Connect drafts", 2);
  const files = readdirSync(PENDING_DIR)
    .filter(f => f.endsWith(".json"))
    .map(f => {
      const p = join(PENDING_DIR, f);
      try {
        const j = readJson(p);
        return { id: j.id || basename(f, ".json"), created_at: j.created_at || "", path: p };
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((a, b) => (Date.parse(b.created_at || 0) - Date.parse(a.created_at || 0)) || String(b.id).localeCompare(String(a.id)));
  if (!files.length) throw new UserError("no pending BNI Connect drafts", 2);
  return files[0].id;
}

function moveDraftToAudit(draft, outcome) {
  const day = taipeiDate();
  const action = draft.action || "bni_connect";
  const audit = {
    ...draft,
    outcome,
    audited_at: new Date().toISOString(),
  };
  const p = join(ACTION_DIR, day, `${timestamp()}_${action}.json`);
  writeJson(p, audit);
  if (existsSync(draftPath(draft.id))) {
    const archived = join(ACTION_DIR, day, `${timestamp()}_${draft.id}.pending.json`);
    ensureDir(dirname(archived));
    renameSync(draftPath(draft.id), archived);
  }
  return p;
}

function bodyStillShowsSubmitForm(action, body = "") {
  const text = String(body || "").toLowerCase();
  if (!text) return false;
  if (action === "one_to_one") return text.includes("一對一") && text.includes("提交並新建") && text.includes("關閉");
  if (action === "tyfcb") return text.includes("bni® 感謝單") || (text.includes("選擇感謝你至") && text.includes("提交並新建"));
  if (action === "provided_referral") return text.includes("bni® 引薦單") || (text.includes("引薦狀態") && text.includes("提交並新建"));
  return text.includes("提交並新建") && text.includes("關閉");
}

function writeAudit(action, payload) {
  const day = taipeiDate();
  const p = join(ACTION_DIR, day, `${timestamp()}_${action}.json`);
  writeJson(p, {
    action,
    ...payload,
    created_at: new Date().toISOString(),
  });
  return p;
}

function omitSecrets(obj) {
  return JSON.parse(JSON.stringify(obj, (k, v) => /password|token|secret|cookie/i.test(k) ? "<redacted>" : v));
}

function getTelegramBotToken() {
  if (process.env.BNI_TELEGRAM_BOT_TOKEN) return process.env.BNI_TELEGRAM_BOT_TOKEN;
  if (process.env.TELEGRAM_BOT_TOKEN) return process.env.TELEGRAM_BOT_TOKEN;
  try {
    const cfg = JSON.parse(readFileSync(OPENCLAW_JSON, "utf8"));
    return cfg.channels?.telegram?.accounts?.bnimasta?.botToken || null;
  } catch {
    return null;
  }
}

function getTelegramChatId() {
  return process.env.ALEX_TELEGRAM_ID || process.env.ALEX_TELEGRAM_CHAT_ID || "";
}

async function sendTelegramStatus(text) {
  const token = getTelegramBotToken();
  const chatId = getTelegramChatId();
  if (!token || !chatId) return { ok: false, reason: "missing Telegram token or chat id" };
  const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: String(text || "").slice(0, 4096),
      disable_web_page_preview: true,
    }),
  });
  if (!r.ok) return { ok: false, status: r.status, body: (await r.text()).slice(0, 300) };
  const data = await r.json().catch(() => ({}));
  return { ok: true, message_id: data.result?.message_id };
}

async function maybeNotifyTelegram(result, flags, cmd) {
  const wantsNotify = flags.telegram || flags["notify-telegram"];
  if (!wantsNotify) return result;
  const text = [
    "Hua-Ai ConnectAuto status",
    result.telegram_summary || `${result.ok ? "OK" : "FAILED"} ${result.status || ""}`.trim(),
    result.draft_id ? `draft_id: ${result.draft_id}` : "",
    result.marker_path ? `marker: ${result.marker_path}` : "",
  ].filter(Boolean).join("\n");
  result.telegram_notify = await sendTelegramStatus(text);
  return result;
}

class CdpPage {
  constructor(wsUrl, target) {
    this.wsUrl = wsUrl;
    this.target = target;
    this.id = 0;
    this.pending = new Map();
  }

  async connect() {
    this.ws = new WebSocket(this.wsUrl);
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("CDP websocket timeout")), 8000);
      this.ws.addEventListener("open", () => { clearTimeout(timeout); resolve(); }, { once: true });
      this.ws.addEventListener("error", err => { clearTimeout(timeout); reject(err.error || err); }, { once: true });
    });
    this.ws.addEventListener("message", evt => {
      const msg = JSON.parse(evt.data);
      if (msg.method === "Page.javascriptDialogOpening") {
        const message = String(msg.params?.message || "");
        const shouldAccept = /一對一|已被記錄|繼續|already|duplicate|continue|提交|送出|確定|confirm|submit/i.test(message);
        this.send("Page.handleJavaScriptDialog", { accept: shouldAccept }).catch(() => {});
        return;
      }
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
    await this.send("Runtime.enable");
    await this.send("Page.enable");
    await this.send("Page.setLifecycleEventsEnabled", { enabled: true }).catch(() => {});
    return this;
  }

  async send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return await new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.pending.has(id)) {
          this.pending.delete(id);
          reject(new Error(`CDP timeout: ${method}`));
        }
      }, 15000);
    });
  }

  async eval(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || "Runtime.evaluate failed");
    }
    return result.result?.value;
  }

  async navigate(url) {
    await this.send("Page.navigate", { url });
    await this.waitForReady();
  }

  async wait(ms) {
    await new Promise(r => setTimeout(r, ms));
  }

  async waitForReady(timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      try {
        const state = await this.eval("document.readyState");
        if (state === "interactive" || state === "complete") return true;
      } catch {}
      await this.wait(400);
    }
    return false;
  }

  async snapshot() {
    return await this.eval(`(() => {
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const text = el => (el.innerText || el.value || el.getAttribute("aria-label") || el.textContent || "").replace(/\\s+/g, " ").trim();
      const links = [...document.querySelectorAll("a,button,input[type=button],input[type=submit]")]
        .filter(visible)
        .slice(0, 80)
        .map(el => ({ text: text(el), href: el.href || null, type: el.tagName.toLowerCase() }));
      const inputs = [...document.querySelectorAll("input,textarea,select")]
        .filter(visible)
        .slice(0, 80)
        .map(el => ({
          type: el.type || el.tagName.toLowerCase(),
          name: el.name || "",
          id: el.id || "",
          placeholder: el.placeholder || "",
          aria: el.getAttribute("aria-label") || "",
          value: el.type === "password" ? "<password>" : (el.value || ""),
        }));
      return {
        url: location.href,
        title: document.title,
        body: (document.body?.innerText || "").replace(/\\s+/g, " ").slice(0, 3000),
        links,
        inputs,
      };
    })()`);
  }

  async screenshot(label = "bni-connect") {
    const shot = await this.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }).catch(() => null);
    if (!shot?.data) return null;
    const day = taipeiDate();
    const safe = String(label).replace(/[^a-z0-9_-]+/gi, "-").slice(0, 80) || "bni-connect";
    const p = join(ACTION_DIR, day, `${timestamp()}_${safe}.png`);
    ensureDir(dirname(p));
    writeFileSync(p, Buffer.from(shot.data, "base64"));
    return p;
  }

  async clickByText(candidates) {
    return await this.eval(`(() => {
      const candidates = ${JSON.stringify(candidates.map(String))};
      const norm = s => String(s || "").replace(/\\s+/g, " ").trim().toLowerCase();
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const label = el => norm(el.innerText || el.value || el.getAttribute("aria-label") || el.title || el.textContent);
      const els = [...document.querySelectorAll("a,button,input[type=button],input[type=submit],li,span,div")]
        .filter(visible)
        .filter(el => label(el));
      for (const mode of ["exact", "includes"]) {
        for (const candRaw of candidates) {
          const cand = norm(candRaw);
          if (!cand) continue;
          const found = els.find(el => mode === "exact" ? label(el) === cand : label(el).includes(cand));
          if (found) {
            found.scrollIntoView({ block: "center", inline: "center" });
            found.click();
            return { ok: true, clicked: label(found), mode };
          }
        }
      }
      return { ok: false, candidates };
    })()`);
  }

  async clickFormAction(candidates) {
    return await this.eval(`(() => {
      const candidates = ${JSON.stringify(candidates.map(String))};
      const norm = s => String(s || "").replace(/\\s+/g, " ").trim().toLowerCase();
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const label = el => norm(el.innerText || el.value || el.getAttribute("aria-label") || el.title || el.textContent);
      const controls = [...document.querySelectorAll("button,a,input[type=button],input[type=submit],[role=button]")]
        .filter(visible)
        .map((el, index) => ({
          el,
          index,
          text: label(el),
          inForm: Boolean(el.closest("[role=dialog],.MuiDialog-root,form"))
        }))
        .filter(x => x.text);
      for (const mode of ["exact", "includes"]) {
        const matches = [];
        for (const candRaw of candidates) {
          const cand = norm(candRaw);
          if (!cand) continue;
          for (const x of controls) {
            if (mode === "exact" ? x.text === cand : x.text.includes(cand)) matches.push({ ...x, mode });
          }
        }
        if (matches.length) {
          matches.sort((a, b) => Number(b.inForm) - Number(a.inForm) || b.index - a.index);
          const hit = matches[0];
          hit.el.scrollIntoView({ block: "center", inline: "center" });
          hit.el.click();
          return { ok: true, clicked: hit.text, mode: hit.mode, in_form: hit.inForm, index: hit.index };
        }
      }
      return { ok: false, candidates };
    })()`);
  }

  async clickCardAction(cardLabels, buttonLabels) {
    return await this.eval(`(() => {
      const cardLabels = ${JSON.stringify(cardLabels.map(String))};
      const buttonLabels = ${JSON.stringify(buttonLabels.map(String))};
      const norm = s => String(s || "").replace(/\\s+/g, " ").trim().toLowerCase();
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const label = el => norm(el.innerText || el.value || el.getAttribute("aria-label") || el.title || el.textContent);
      const cards = [...document.querySelectorAll(".MuiCard-root,[class*=Card],section,article,div")]
        .filter(visible)
        .filter(el => {
          const txt = label(el);
          return txt && cardLabels.some(c => txt.includes(norm(c)));
        })
        .sort((a, b) => (a.getBoundingClientRect().width * a.getBoundingClientRect().height) - (b.getBoundingClientRect().width * b.getBoundingClientRect().height));
      for (const card of cards) {
        const controls = [...card.querySelectorAll("a,button,input[type=button],input[type=submit],span,div")]
          .filter(visible)
          .filter(el => label(el));
        for (const mode of ["exact", "includes"]) {
          for (const raw of buttonLabels) {
            const want = norm(raw);
            const found = controls.find(el => mode === "exact" ? label(el) === want : label(el).includes(want));
            if (found) {
              found.scrollIntoView({ block: "center", inline: "center" });
              found.click();
              return { ok: true, card: label(card).slice(0, 160), clicked: label(found), mode };
            }
          }
        }
      }
      return { ok: false, cardLabels, buttonLabels };
    })()`);
  }

  async clickDashboardReviewCard(cardLabels) {
    return await this.eval(`(() => {
      const cardLabels = ${JSON.stringify(cardLabels.map(String))};
      const norm = s => String(s || "").replace(/\\s+/g, " ").trim().toLowerCase();
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const label = el => norm(el.innerText || el.value || el.getAttribute("aria-label") || el.title || el.textContent);
      const cards = [...document.querySelectorAll(".MuiCard-root,[class*=Card],section,article,div")]
        .filter(visible)
        .filter(el => {
          const txt = label(el);
          return txt && cardLabels.some(c => txt.includes(norm(c)));
        })
        .sort((a, b) => (a.getBoundingClientRect().width * a.getBoundingClientRect().height) - (b.getBoundingClientRect().width * b.getBoundingClientRect().height));
      for (const card of cards) {
        const controls = [...card.querySelectorAll("a,button,input[type=button],input[type=submit],span,div")]
          .filter(visible)
          .filter(el => label(el));
        const found = controls.find(el => label(el) === norm("審查"))
          || controls.find(el => label(el).includes("review"));
        if (found) {
          found.scrollIntoView({ block: "center", inline: "center" });
          found.click();
          return { ok: true, card: label(card).slice(0, 160), clicked: label(found) };
        }
      }
      return { ok: false, cardLabels };
    })()`);
  }

  async fetchLatestReportFrame(resourcePattern) {
    return await this.eval(`(async () => {
      const pattern = ${JSON.stringify(String(resourcePattern || ""))};
      const resources = performance.getEntriesByType("resource").map(e => e.name);
      const url = [...resources].reverse().find(name => name.includes(pattern));
      if (!url) return { ok: false, reason: "resource_not_found", pattern, resources: resources.slice(-30) };
      const outerResponse = await fetch(url, { credentials: "include" });
      const outer = await outerResponse.text();
      const match = outer.match(/src="([^"]*secureWebReport[^"]+)"/);
      if (!match) return { ok: false, reason: "iframe_not_found", status: outerResponse.status, url, outer_excerpt: outer.slice(0, 1200) };
      const frameUrl = new URL(match[1].replaceAll("&amp;", "&"), location.origin).href;
      const response = await fetch(frameUrl, { credentials: "include" });
      const html = await response.text();
      const text = html
        .replace(/<script[\\s\\S]*?<\\/script>/gi, " ")
        .replace(/<style[\\s\\S]*?<\\/style>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\\s+/g, " ")
        .trim();
      return {
        ok: response.ok,
        status: response.status,
        url,
        frame_url: frameUrl,
        text,
        text_excerpt: text.slice(0, 4000),
      };
    })()`);
  }

  async fillField(labels, value, opts = {}) {
    return await this.eval(`(() => {
      const labels = ${JSON.stringify(labels.map(String))};
      const value = ${JSON.stringify(String(value ?? ""))};
      const typeHint = ${JSON.stringify(opts.typeHint || "")};
      const norm = s => String(s || "").replace(/[_-]/g, " ").replace(/\\s+/g, " ").trim().toLowerCase();
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const labelFor = el => {
        const parts = [
          el.getAttribute("aria-label"),
          el.name,
          el.id,
          el.placeholder,
          el.title,
        ];
        if (el.id) {
          const lab = document.querySelector(\`label[for="\${CSS.escape(el.id)}"]\`);
          if (lab) parts.push(lab.innerText);
        }
        const parentLabel = el.closest("label");
        if (parentLabel) parts.push(parentLabel.innerText);
        const row = el.closest("tr,.form-group,.row,.field,div");
        if (row) parts.push(row.innerText?.slice(0, 200));
        return norm(parts.filter(Boolean).join(" "));
      };
      const els = [...document.querySelectorAll("input,textarea,select")].filter(visible);
      const scored = [];
      for (const el of els) {
        if (el.type === "hidden" || el.disabled || el.readOnly) continue;
        const hay = labelFor(el);
        let score = 0;
        for (const raw of labels) {
          const l = norm(raw);
          if (!l) continue;
          if (hay === l) score = Math.max(score, 100);
          else if (hay.includes(l)) score = Math.max(score, 75);
        }
        if (typeHint && norm(el.type || el.tagName).includes(norm(typeHint))) score += 5;
        if (score > 0) scored.push({ el, score, hay });
      }
      scored.sort((a, b) => b.score - a.score);
      const hit = scored[0];
      if (!hit) return { ok: false, labels };
      const el = hit.el;
      el.scrollIntoView({ block: "center", inline: "center" });
      el.focus();
      if (el.tagName === "SELECT") {
        const options = [...el.options];
        const desired = norm(value);
        const opt = options.find(o => norm(o.textContent) === desired || norm(o.value) === desired)
          || options.find(o => norm(o.textContent).includes(desired) || desired.includes(norm(o.textContent)));
        if (opt) el.value = opt.value;
        else return { ok: false, labels, found: hit.hay, reason: "select option not found" };
      } else {
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (setter) setter.call(el, value);
        else el.value = value;
      }
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true, labels, found: hit.hay, value: el.type === "password" ? "<password>" : value };
    })()`);
  }

  async fillByName(names, value) {
    return await this.eval(`(() => {
      const names = ${JSON.stringify(names.map(String))};
      const value = ${JSON.stringify(String(value ?? ""))};
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const els = [...document.querySelectorAll("input,textarea,select")]
        .filter(visible)
        .filter(el => names.includes(el.name || "") || names.includes(el.id || ""));
      const el = els[0];
      if (!el || el.disabled || el.readOnly) return { ok: false, names };
      el.scrollIntoView({ block: "center", inline: "center" });
      el.focus();
      if (el.tagName === "SELECT") {
        const opt = [...el.options].find(o => o.value === value || o.textContent.trim() === value);
        if (opt) el.value = opt.value;
        else return { ok: false, names, reason: "select option not found" };
      } else {
        const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
        if (setter) setter.call(el, value);
        else el.value = value;
      }
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true, names, found: el.name || el.id || el.tagName, value };
    })()`);
  }

  async fillDate(value) {
    return await this.eval(`(() => {
      const raw = ${JSON.stringify(String(value ?? ""))};
      const m = raw.match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
      const value = m ? \`\${m[3]}/\${m[2]}/\${m[1]}\` : raw;
      const dateObj = m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const norm = s => String(s || "").replace(/[_-]/g, " ").replace(/\\s+/g, " ").trim().toLowerCase();
      const tight = s => norm(s).replace(/\\s+/g, "");
      const labelFor = el => {
        const parts = [el.getAttribute("aria-label"), el.name, el.id, el.placeholder, el.title];
        if (el.id) {
          const lab = document.querySelector(\`label[for="\${CSS.escape(el.id)}"]\`);
          if (lab) parts.push(lab.innerText);
        }
        const parent = el.closest("label,.form-group,.row,.field,div");
        if (parent) parts.push(parent.innerText?.slice(0, 160));
        return norm(parts.filter(Boolean).join(" "));
      };
      const setDatePicker = el => {
        const keys = ["jQuery", "$", ...Object.keys(window).filter(k => /^DP_jQuery/i.test(k))];
        for (const key of keys) {
          const jq = window[key];
          if (!jq?.fn?.datepicker) continue;
          try {
            jq(el).datepicker("setDate", dateObj || value);
            jq(el).trigger("input").trigger("change");
            return key;
          } catch {}
        }
        return null;
      };
      const blockedTypes = new Set(["hidden", "submit", "button", "reset", "image", "file"]);
      const els = [...document.querySelectorAll("input")]
        .filter(visible)
        .filter(el => !blockedTypes.has(String(el.type || "").toLowerCase()) && !el.disabled);
      const scored = els.map(el => {
        const hay = labelFor(el);
        const nameId = tight([el.name, el.id].filter(Boolean).join(" "));
        let score = 0;
        if (nameId === "fromdate" || nameId === "meetingdate") score = Math.max(score, 120);
        if (nameId.includes("date")) score = Math.max(score, 90);
        if (norm(el.placeholder) === "dd/mm/yyyy") score = 100;
        if (hay.includes("date") || hay.includes("日期") || hay.includes("meeting")) score = Math.max(score, 80);
        if (/^\\d{1,2}\\/\\d{1,2}\\/\\d{4}$/.test(el.value || "")) score = Math.max(score, 70);
        return { el, score, hay };
      }).filter(x => x.score > 0).sort((a, b) => b.score - a.score);
      const hit = scored[0];
      if (!hit) return { ok: false, reason: "date input not found", value };
      const el = hit.el;
      el.scrollIntoView({ block: "center", inline: "center" });
      el.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      const datepicker = setDatePicker(el);
      el.blur();
      document.querySelector("#ui-datepicker-div")?.style && (document.querySelector("#ui-datepicker-div").style.display = "none");
      return { ok: true, found: hit.hay, value, read_only: Boolean(el.readOnly), datepicker };
    })()`);
  }
  async fillFirstMuiTextInput(value) {
    return await this.eval(`(() => {
      const value = ${JSON.stringify(String(value ?? ""))};
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const els = [...document.querySelectorAll("input[type=text]")]
        .filter(visible)
        .filter(el => !el.disabled && !el.readOnly)
        .filter(el => String(el.id || "").startsWith(":"));
      const el = els[0];
      if (!el) return { ok: false, reason: "mui text input not found" };
      el.scrollIntoView({ block: "center", inline: "center" });
      el.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true, found: el.id || el.name || el.tagName, value };
    })()`);
  }

  async fillFirstTextarea(value) {
    return await this.eval(`(() => {
      const value = ${JSON.stringify(String(value ?? ""))};
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const el = [...document.querySelectorAll("textarea")]
        .filter(visible)
        .find(el => !el.disabled && !el.readOnly);
      if (!el) return { ok: false, reason: "textarea not found" };
      el.scrollIntoView({ block: "center", inline: "center" });
      el.focus();
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")?.set;
      if (setter) setter.call(el, value);
      else el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
      return { ok: true, found: el.id || el.name || el.tagName, value };
    })()`);
  }

  async selectComboboxOption(triggerTexts, candidates) {
    return await this.eval(`(async () => {
      const triggerTexts = ${JSON.stringify(triggerTexts.map(String))};
      const candidates = ${JSON.stringify(candidates.map(String).filter(Boolean))};
      const norm = s => String(s || "").replace(/\\s+/g, " ").trim().toLowerCase();
      const tight = s => norm(s).replace(/\\s+/g, "");
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const triggerLabel = el => norm(el.innerText || el.getAttribute("aria-label") || el.textContent);
      const preferredTriggers = [...document.querySelectorAll("[role=combobox],select,button")].filter(visible);
      const fallbackTriggers = [...document.querySelectorAll("div")].filter(visible);
      const trigger = preferredTriggers.find(el => triggerTexts.some(t => triggerLabel(el).includes(norm(t))))
        || fallbackTriggers.find(el => triggerTexts.some(t => triggerLabel(el) === norm(t)))
        || fallbackTriggers.find(el => triggerTexts.some(t => triggerLabel(el).includes(norm(t))));
      if (!trigger) return { ok: false, reason: "combobox trigger not found", triggerTexts, candidates };
      trigger.scrollIntoView({ block: "center", inline: "center" });
      if (trigger.tagName === "SELECT") {
        const opts = [...trigger.options];
        const opt = opts.find(o => candidates.some(c => tight(o.textContent).includes(tight(c)) || tight(c).includes(tight(o.textContent))));
        if (!opt) return { ok: false, reason: "select option not found", trigger: norm(trigger.innerText), candidates };
        trigger.value = opt.value;
        trigger.dispatchEvent(new Event("input", { bubbles: true }));
        trigger.dispatchEvent(new Event("change", { bubbles: true }));
        return { ok: true, selected: opt.textContent.trim(), mode: "select" };
      }
      trigger.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
      trigger.click();
      await new Promise(r => setTimeout(r, 700));
      const options = [...document.querySelectorAll("[role=option],li,.MuiMenuItem-root")]
        .filter(visible)
        .filter(el => norm(el.innerText || el.textContent));
      const found = options.find(el => {
        const label = el.innerText || el.textContent || "";
        return candidates.some(c => tight(label).includes(tight(c)) || tight(c).includes(tight(label)));
      });
      if (!found) return { ok: false, reason: "option not found", trigger: norm(trigger.innerText), candidates, visible_options: options.slice(0, 50).map(el => norm(el.innerText || el.textContent)) };
      found.scrollIntoView({ block: "center", inline: "center" });
      found.click();
      found.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, view: window }));
      return { ok: true, selected: norm(found.innerText || found.textContent), mode: "combobox" };
    })()`);
  }

  async typeField(labels, value, opts = {}) {
    const focused = await this.eval(`(() => {
      const labels = ${JSON.stringify(labels.map(String))};
      const typeHint = ${JSON.stringify(opts.typeHint || "")};
      const norm = s => String(s || "").replace(/[_-]/g, " ").replace(/\\s+/g, " ").trim().toLowerCase();
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const labelFor = el => {
        const parts = [el.getAttribute("aria-label"), el.name, el.id, el.placeholder, el.title];
        if (el.id) {
          const lab = document.querySelector(\`label[for="\${CSS.escape(el.id)}"]\`);
          if (lab) parts.push(lab.innerText);
        }
        const parentLabel = el.closest("label");
        if (parentLabel) parts.push(parentLabel.innerText);
        const row = el.closest("tr,.form-group,.row,.field,div");
        if (row) parts.push(row.innerText?.slice(0, 200));
        return norm(parts.filter(Boolean).join(" "));
      };
      const scored = [...document.querySelectorAll("input,textarea")]
        .filter(visible)
        .filter(el => el.type !== "hidden" && !el.disabled && !el.readOnly)
        .map(el => {
          const hay = labelFor(el);
          let score = 0;
          for (const raw of labels) {
            const l = norm(raw);
            if (!l) continue;
            if (hay === l) score = Math.max(score, 100);
            else if (hay.includes(l)) score = Math.max(score, 75);
          }
          if (typeHint && norm(el.type || el.tagName).includes(norm(typeHint))) score += 10;
          return { el, score, hay };
        })
        .filter(x => x.score > 0)
        .sort((a, b) => b.score - a.score);
      const hit = scored[0];
      if (!hit) return { ok: false, labels };
      const el = hit.el;
      el.scrollIntoView({ block: "center", inline: "center" });
      el.focus();
      const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
      if (setter) setter.call(el, "");
      else el.value = "";
      el.dispatchEvent(new Event("input", { bubbles: true }));
      return { ok: true, found: hit.hay, activeName: document.activeElement?.name || "", activeType: document.activeElement?.type || "" };
    })()`);
    if (!focused.ok) return focused;
    await this.send("Input.insertText", { text: String(value ?? "") });
    await this.eval(`(() => {
      const el = document.activeElement;
      if (el) {
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return true;
    })()`);
    return { ...focused, value: focused.activeType === "password" ? "<password>" : String(value ?? "") };
  }

  async chooseRadioOrSelect(labels, value) {
    return await this.eval(`(() => {
      const labels = ${JSON.stringify(labels.map(String))};
      const value = ${JSON.stringify(String(value ?? ""))};
      const norm = s => String(s || "").replace(/[_-]/g, " ").replace(/\\s+/g, " ").trim().toLowerCase();
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const desired = norm(value);
      const controls = [...document.querySelectorAll("input[type=radio],input[type=checkbox],select")].filter(visible);
      for (const el of controls) {
        if (el.tagName === "SELECT") {
          const options = [...el.options];
          const opt = options.find(o => norm(o.textContent) === desired || norm(o.value) === desired)
            || options.find(o => norm(o.textContent).includes(desired) || desired.includes(norm(o.textContent)));
          if (opt) {
            el.value = opt.value;
            el.dispatchEvent(new Event("input", { bubbles: true }));
            el.dispatchEvent(new Event("change", { bubbles: true }));
            return { ok: true, chosen: opt.textContent.trim(), via: "select" };
          }
          continue;
        }
        const idLabel = el.id ? document.querySelector(\`label[for="\${CSS.escape(el.id)}"]\`) : null;
        const parent = el.closest("label,tr,.form-group,.row,div");
        const hay = norm([el.value, el.name, idLabel?.innerText, parent?.innerText].filter(Boolean).join(" "));
        const hasField = labels.some(l => hay.includes(norm(l)));
        if ((hasField || labels.length === 0) && hay.includes(desired)) {
          el.scrollIntoView({ block: "center", inline: "center" });
          el.click();
          el.dispatchEvent(new Event("change", { bubbles: true }));
          return { ok: true, chosen: hay, via: "radio" };
        }
      }
      return { ok: false, labels, value };
    })()`);
  }

  async chooseByName(name, value) {
    return await this.eval(`(() => {
      const name = ${JSON.stringify(String(name || ""))};
      const value = ${JSON.stringify(String(value ?? ""))};
      const norm = s => String(s || "").replace(/[_-]/g, " ").replace(/\\s+/g, " ").trim().toLowerCase();
      const visible = el => {
        const r = el.getBoundingClientRect();
        const s = getComputedStyle(el);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none";
      };
      const desired = norm(value);
      const controls = [...document.querySelectorAll("input[type=radio],input[type=checkbox],select")]
        .filter(visible)
        .filter(el => (el.name || "") === name);
      for (const el of controls) {
        if (el.tagName === "SELECT") {
          const options = [...el.options];
          const opt = options.find(o => norm(o.textContent) === desired || norm(o.value) === desired)
            || options.find(o => norm(o.textContent).includes(desired) || norm(o.value).includes(desired));
          if (!opt) continue;
          el.value = opt.value;
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
          return { ok: true, chosen: opt.textContent.trim(), via: "select", name };
        }
        const parent = el.closest("label,tr,.form-group,.row,div");
        const hay = norm([el.value, parent?.innerText].filter(Boolean).join(" "));
        if (hay.includes(desired)) {
          el.scrollIntoView({ block: "center", inline: "center" });
          el.click();
          el.dispatchEvent(new Event("change", { bubbles: true }));
          return { ok: true, chosen: hay, via: "radio", name };
        }
      }
      return { ok: false, name, value };
    })()`);
  }

  close() {
    try { this.ws?.close(); } catch {}
  }
}

class ChromeSession {
  constructor() {
    this.port = REMOTE_PORT;
    this.profileDir = PROFILE_DIR;
  }

  async version() {
    const r = await fetch(`http://127.0.0.1:${this.port}/json/version`).catch(() => null);
    if (!r || !r.ok) return null;
    return await r.json();
  }

  async ensure() {
    let v = await this.version();
    if (v) return v;
    if (!existsSync(CHROME)) throw new UserError(`Google Chrome not found at ${CHROME}`, 1);
    spawnSync("pkill", ["-f", `user-data-dir=${PROFILE_DIR}`], { stdio: "ignore" });
    await new Promise(r => setTimeout(r, 1200));
    const ports = [REMOTE_PORT, REMOTE_PORT + 1000 + (process.pid % 1000)];
    const profiles = [this.profileDir, join("/private/tmp", "openclaw-bni-connect-profiles", String(process.pid))];
    for (const port of ports) {
      this.port = port;
      for (const profileDir of profiles) {
        this.profileDir = profileDir;
        ensureDir(profileDir);
        const child = spawn(CHROME, [
          `--remote-debugging-port=${this.port}`,
          `--user-data-dir=${profileDir}`,
          "--no-first-run",
          "--no-default-browser-check",
          "--new-window",
          LOGIN_URL,
        ], {
          detached: true,
          stdio: "ignore",
        });
        child.unref();
        const start = Date.now();
        while (Date.now() - start < 20000) {
          v = await this.version();
          if (v) return v;
          await new Promise(r => setTimeout(r, 500));
        }
      }
    }
    const dynamicProfile = join("/private/tmp", "openclaw-bni-connect-profiles", `dynamic-${process.pid}`);
    ensureDir(dynamicProfile);
    const child = spawn(CHROME, [
      "--remote-debugging-port=0",
      `--user-data-dir=${dynamicProfile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--new-window",
      LOGIN_URL,
    ], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    const activePortFile = join(dynamicProfile, "DevToolsActivePort");
    const dynamicStart = Date.now();
    while (Date.now() - dynamicStart < 20000) {
      if (existsSync(activePortFile)) {
        const [portLine] = readFileSync(activePortFile, "utf8").split(/\r?\n/);
        const port = Number(portLine);
        if (port) {
          this.port = port;
          v = await this.version();
          if (v) return v;
        }
      }
      await new Promise(r => setTimeout(r, 500));
    }
    throw new UserError("Chrome remote debugging did not become available", 1);
  }

  async listTargets() {
    await this.ensure();
    const r = await fetch(`http://127.0.0.1:${this.port}/json/list`);
    return await r.json();
  }

  async newPage(url = "about:blank") {
    await this.ensure();
    const endpoint = `http://127.0.0.1:${this.port}/json/new?${encodeURIComponent(url)}`;
    let r = await fetch(endpoint, { method: "PUT" }).catch(() => null);
    if (!r || !r.ok) r = await fetch(endpoint).catch(() => null);
    if (!r || !r.ok) throw new UserError(`could not create Chrome tab on port ${this.port}`, 1);
    const target = await r.json();
    return await new CdpPage(target.webSocketDebuggerUrl, target).connect();
  }

  async connectBest(filter = {}) {
    const targets = await this.listTargets();
    let candidates = targets.filter(t => t.type === "page" && t.webSocketDebuggerUrl);
    if (filter.urlIncludes) candidates = candidates.filter(t => String(t.url || "").includes(filter.urlIncludes));
    if (!candidates.length && filter.fallbackUrl) return await this.newPage(filter.fallbackUrl);
    if (!candidates.length) throw new UserError("no Chrome page target available", 1);
    return await new CdpPage(candidates[0].webSocketDebuggerUrl, candidates[0]).connect();
  }

  async connectTarget(targetId, fallback = {}) {
    if (targetId) {
      const targets = await this.listTargets();
      const target = targets.find(t => t.id === targetId && t.type === "page" && t.webSocketDebuggerUrl);
      if (target) return await new CdpPage(target.webSocketDebuggerUrl, target).connect();
    }
    return await this.connectBest(fallback);
  }

  async closeTarget(targetId) {
    if (!targetId) return false;
    const r = await fetch(`http://127.0.0.1:${this.port}/json/close/${encodeURIComponent(targetId)}`).catch(() => null);
    return Boolean(r?.ok);
  }
}

function bodyLooksLoggedIn(snap) {
  const body = String(snap.body || "").toLowerCase();
  const url = String(snap.url || "").toLowerCase();
  if (url.includes("/login")) return false;
  if (snap.inputs?.some(i => i.type === "password")) return false;
  return /logout|sign out|my network|operations|reports|slips|bni connect|我的|登出/i.test(snap.body || "");
}

function bodyLooksSecurityBlocked(snap) {
  return /captcha|verification|verify|mfa|multi-factor|two-factor|security|unusual|驗證|安全|認證/i.test(snap.body || "");
}

function bodyLooksLoginReady(snap) {
  const inputs = snap.inputs || [];
  const hasUser = inputs.some(i => /user|login|email|使用者|會員/i.test([i.name, i.id, i.placeholder, i.aria].filter(Boolean).join(" ")));
  const hasPass = inputs.some(i => i.type === "password" || /password|密碼/i.test([i.name, i.id, i.placeholder, i.aria].filter(Boolean).join(" ")));
  return hasUser && hasPass;
}

function loginErrorSummary(data, status) {
  const errors = Array.isArray(data?.apiErrors) ? data.apiErrors : [];
  const text = errors.map(e => [e.code, e.message].filter(Boolean).join(": ")).filter(Boolean).join("; ");
  if (/lock|blocked|too many|disabled|suspended/i.test(text)) {
    return "BNI Connect login was blocked or the account may be locked. I will stop retrying so the account is not stressed.";
  }
  if (status === 401 || /invalid|incorrect|credential|password|user/i.test(text)) {
    return "BNI Connect rejected the stored username or password. Update the saved secret, then ask me to check login again.";
  }
  if (text) return `BNI Connect login failed: ${text}`;
  return `BNI Connect login failed with HTTP ${status}.`;
}

async function authenticateBniConnect(username, password) {
  let res;
  try {
    res = await fetch(AUTH_API, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "suppress-translations": "y",
        "authorization-version": "V2",
        "Authorization": CONNECT_AUTHORIZATION,
      },
      body: JSON.stringify({
        client_id: CONNECT_CLIENT_ID,
        user_id: username,
        password,
      }),
    });
  } catch (err) {
    return {
      ok: false,
      status: "login_network_error",
      telegram_summary: `BNI Connect automatic login could not reach the identity service: ${err.message}`,
    };
  }

  let data = null;
  try { data = await res.json(); } catch { data = {}; }
  const content = data?.content || {};
  if (!res.ok || !content.access_token || !content.refresh_token) {
    return {
      ok: false,
      status: "login_rejected",
      http_status: res.status,
      telegram_summary: loginErrorSummary(data, res.status),
      api_errors: Array.isArray(data?.apiErrors)
        ? data.apiErrors.map(e => ({ code: e.code, message: e.message }))
        : [],
    };
  }
  return {
    ok: true,
    status: "token_ok",
    tokens: {
      access_token: content.access_token,
      refresh_token: content.refresh_token,
      expires_in: content.expires_in,
    },
  };
}

async function bridgeBniConnectSession(page, username, password, tokens) {
  const bridge = await page.eval(`(async () => {
    const username = ${JSON.stringify(username)};
    const password = ${JSON.stringify(password)};
    const tokens = ${JSON.stringify(tokens)};
    const loginPage = location.href.replace(location.search, "");
    for (const cookie of document.cookie.split(";")) {
      const name = cookie.split("=")[0]?.trim();
      if (!name) continue;
      document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/";
      document.cookie = name + "=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/web";
    }
    document.cookie = "AUTH_INIT=Connect; Max-Age=28800; path=/web; Secure";
    localStorage.setItem("bniconnect:portal:session", JSON.stringify({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_in: tokens.expires_in,
      expiresAt: new Date(Date.now() + Math.max(Number(tokens.expires_in || 0) - 120, 60) * 1000).toISOString(),
    }));
    localStorage.setItem("bniconnect:portal:parameters", JSON.stringify({ mtoken: tokens.access_token }));
    const params = new URLSearchParams({
      j_refresh: tokens.refresh_token,
      j_access: tokens.access_token,
      j_expiry: String(tokens.expires_in || ""),
      j_username: username,
      j_password: password,
      j_login_page: loginPage,
    });
    const res = await fetch("/web/j_spring_security_jwt_check", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded;charset=UTF-8" },
      credentials: "include",
      body: params.toString(),
    });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch {}
    const nextUrl = data?.url ? String(data.url).replace("favicon.ico", "") : (res.redirected ? res.url : null);
    if (nextUrl) location.href = nextUrl;
    return {
      ok: res.ok,
      status: res.status,
      redirected: res.redirected,
      next_url: nextUrl,
      text_hint: data ? Object.keys(data).join(",") : text.slice(0, 80),
    };
  })()`);
  if (bridge?.next_url) {
    await page.wait(2500);
  } else if (bridge?.ok) {
    await page.navigate("https://www.bniconnectglobal.com/web/secure/home");
  }
  await page.waitForReady();
  return bridge;
}

async function waitForLoginHomeOrSecurity(page, timeoutMs = 15000) {
  const start = Date.now();
  let last = await page.snapshot();
  while (Date.now() - start < timeoutMs) {
    if (bodyLooksLoggedIn(last) || bodyLooksLoginReady(last) || bodyLooksSecurityBlocked(last)) return last;
    await page.wait(500);
    last = await page.snapshot();
  }
  return last;
}

async function sessionCheck({ login = true } = {}) {
  const browser = new ChromeSession();
  const page = await browser.newPage(LOGIN_URL);
  await page.waitForReady();
  let snap = await waitForLoginHomeOrSecurity(page);

  if (bodyLooksLoggedIn(snap)) {
    const auditPath = writeAudit("session_check", { status: "session_ok", url: snap.url, title: snap.title });
    page.close();
    return { ok: true, status: "session_ok", url: snap.url, title: snap.title, audit_path: auditPath };
  }

  const username = process.env.BNI_CONNECT_USERNAME;
  const password = process.env.BNI_CONNECT_PASSWORD;
  if (!login) {
    page.close();
    return { ok: false, status: "logged_out", telegram_summary: "BNI Connect is logged out. Run session-check without --no-login to login." };
  }
  if (!username || !password) throw new UserError("BNI_CONNECT_USERNAME or BNI_CONNECT_PASSWORD missing", 2);

  if (bodyLooksSecurityBlocked(snap)) {
    page.close();
    return {
      ok: false,
      status: "browser_needs_security",
      url: snap.url,
      title: snap.title,
      telegram_summary: "BNI Connect is showing a security verification. Complete that one-time check in Chrome, then ask me to check session again.",
    };
  }

  const auth = await authenticateBniConnect(username, password);
  if (!auth.ok) {
    page.close();
    return auth;
  }
  const bridge = await bridgeBniConnectSession(page, username, password, auth.tokens);
  await page.wait(2500);
  await page.waitForReady();
  snap = await waitForLoginHomeOrSecurity(page);
  if (bodyLooksSecurityBlocked(snap)) {
    page.close();
    return {
      ok: false,
      status: "browser_needs_security",
      url: snap.url,
      title: snap.title,
      telegram_summary: "BNI Connect automatic login reached a security verification. Complete that one-time check in Chrome, then ask me to continue.",
      bridge,
    };
  }
  if (!bodyLooksLoggedIn(snap) || snap.inputs?.some(i => i.type === "password")) {
    page.close();
    return {
      ok: false,
      status: "login_bridge_failed",
      url: snap.url,
      title: snap.title,
      telegram_summary: "BNI Connect accepted the credentials but did not establish the browser session. I did not submit anything; please retry once or check whether BNI changed the login flow.",
      bridge,
    };
  }
  const auditPath = writeAudit("session_check", { status: "session_ok", url: snap.url, title: snap.title });
  page.close();
  return { ok: true, status: "session_ok", url: snap.url, title: snap.title, audit_path: auditPath, bridge };
}

async function navigateForAction(page, action, reportType = null) {
  const meta = ACTION_META[action] || ACTION_META.report;
  const navResults = [];
  if (meta.dashboardCard) {
    const cardResult = await page.clickCardAction(meta.dashboardCard.labels, meta.dashboardCard.buttons);
    navResults.push({ candidates: meta.dashboardCard, result: cardResult });
    if (cardResult.ok) {
      await page.wait(1200);
      await page.waitForReady();
      return navResults;
    }
  }
  const steps = [...(meta.nav || [])];
  if (action === "report" && reportType) steps.push(reportTypeCandidates(reportType));
  for (const candidates of steps) {
    const result = await page.clickByText(candidates);
    navResults.push({ candidates, result });
    if (result.ok) {
      await page.wait(1200);
      await page.waitForReady();
    }
  }
  return navResults;
}

function reportTypeCandidates(type) {
  const map = {
    "traffic-lights": ["Chapter Traffic Lights", "Traffic Lights"],
    "traffic_lights": ["Chapter Traffic Lights", "Traffic Lights"],
    "member-details": ["Member Details", "Member Detail"],
    "member_details": ["Member Details", "Member Detail"],
    "visitor-registration": ["Visitor Registration", "Registered Visitors"],
    "visitor_registration": ["Visitor Registration", "Registered Visitors"],
    "visitor-not-attended": ["Visitor Not Attended", "Visitors Not Attended"],
    "visitor_not_attended": ["Visitor Not Attended", "Visitors Not Attended"],
  };
  return map[type] || [type];
}

async function openAndFill(action, payload, opts = {}) {
  const session = await sessionCheck({ login: true });
  if (!session.ok) return { session, browser_filled: false };
  const browser = new ChromeSession();
  let page = await browser.connectBest({ urlIncludes: "bniconnect", fallbackUrl: session.url || LOGIN_URL });
  const nav = await navigateForAction(page, action, payload.report_type);
  const fills = [];

  if (action === "one_to_one") {
    fills.push(["member", await page.selectComboboxOption(
      ["選擇會員人", "Select Member", "member", "met with"],
      [payload.member?.name, ...(payload.member?.aliases || []), payload.member_name, payload.query_member].filter(Boolean),
    )]);
    await page.wait(700);
    fills.push(["date", await page.fillDate(payload.date)]);
    fills.push(["location", await page.fillField(["location", "where", "place"], payload.location)]);
    fills.push(["topic", await page.fillField(["topic", "topics", "discussion", "comments", "notes"], payload.topic || payload.topics)]);
    if (payload.initiated_by && String(payload.initiated_by).toLowerCase() !== "alex") {
      fills.push(["initiated_by", await page.selectComboboxOption(
        ["選擇邀請人", "invited by", "initiated", "who initiated"],
        ["馬 驊 Alex Ma", "Alex Ma", "馬驊", payload.initiated_by].filter(Boolean),
      )]);
    }
  } else if (action === "tyfcb") {
    if (payload.target_type === "member") {
      fills.push(["target", await page.selectComboboxOption(
        ["選擇感謝你至", "thank you to", "thank", "member"],
        [payload.member?.name, ...(payload.member?.aliases || []), payload.target].filter(Boolean),
      )]);
      await page.wait(700);
    } else {
      fills.push(["target", await page.chooseRadioOrSelect(["thank", "to"], payload.target_type)]);
    }
    fills.push(["amount", await page.fillFirstMuiTextInput(payload.amount)]);
    fills.push(["business_kind", await page.chooseRadioOrSelect(["new", "repeat", "business"], payload.business_kind)]);
    fills.push(["referral_type", await page.chooseRadioOrSelect(["referral type", "inside", "outside", "tier"], payload.referral_type)]);
    fills.push(["comments", await page.fillFirstTextarea(payload.comments)]);
  } else if (action === "provided_referral") {
    fills.push(["member", await page.selectComboboxOption(
      ["從你的分會中選擇一位會員", "Select a member from your chapter", "Select a Member"],
      [payload.member?.name, ...(payload.member?.aliases || []), payload.query_member].filter(Boolean),
    )]);
    await page.wait(700);
    fills.push(["referral_name", await page.fillByName(["referralPersonName"], payload.referral_name)]);
    fills.push(["referral_type", await page.chooseByName("referralType", payload.referral_type || "INSIDE")]);
    fills.push(["referral_status", await page.chooseByName("cardGiven", "on")]);
    if (payload.company) fills.push(["company", await page.fillField(["company", "business", "organization", "公司"], payload.company)]);
    if (payload.phone) fills.push(["phone", await page.fillByName(["phoneNumber"], payload.phone)]);
    if (payload.email) fills.push(["email", await page.fillByName(["emailAddress"], payload.email)]);
    if (payload.address) fills.push(["address", await page.fillByName(["address"], payload.address)]);
    fills.push(["comments", await page.fillByName(["comments"], payload.comments)]);
  } else if (action === "ceu") {
    fills.push(["date", await page.fillField(["date"], payload.date)]);
    fills.push(["credits", await page.fillField(["ceu", "credits", "hours", "quantity"], payload.credits)]);
    fills.push(["title", await page.fillField(["activity", "title", "description", "comments", "notes"], payload.title)]);
    if (payload.category) fills.push(["category", await page.chooseRadioOrSelect(["category", "type"], payload.category)]);
  } else if (action === "review_slips") {
    fills.push(["from", await page.fillField(["from", "start date", "begin date"], payload.from)]);
    fills.push(["to", await page.fillField(["to", "end date"], payload.to)]);
    if (payload.type) fills.push(["type", await page.chooseRadioOrSelect(["type", "report"], payload.type)]);
  } else if (action === "referrals") {
    if (payload.from) fills.push(["from", await page.fillField(["from", "start date", "begin date"], payload.from)]);
    if (payload.to) fills.push(["to", await page.fillField(["to", "end date"], payload.to)]);
  } else if (action === "report") {
    if (payload.from) fills.push(["from", await page.fillField(["from", "start date", "begin date"], payload.from)]);
    if (payload.to) fills.push(["to", await page.fillField(["to", "end date"], payload.to)]);
    if (payload.member) fills.push(["member", await page.fillField(["member", "name"], payload.member.name || payload.member)]);
  } else if (action === "visitor_invite") {
    fills.push(["first", await page.fillField(["first name", "first"], payload.first)]);
    fills.push(["last", await page.fillField(["last name", "last"], payload.last)]);
    fills.push(["email", await page.fillField(["email"], payload.email)]);
    if (payload.phone) fills.push(["phone", await page.fillField(["phone", "mobile"], payload.phone)]);
    if (payload.company) fills.push(["company", await page.fillField(["company", "business"], payload.company)]);
    if (payload.date) fills.push(["date", await page.fillField(["date", "meeting"], payload.date)]);
    if (payload.message) fills.push(["message", await page.fillField(["message", "comments", "notes"], payload.message)]);
  } else if (action === "visitor_add") {
    fills.push(["email", await page.fillField(["email"], payload.email)]);
    fills.push(["name", await page.fillField(["name", "visitor"], payload.name)]);
    if (payload.invited_by_member) fills.push(["invited_by", await page.fillField(["invited by", "sponsor", "member"], payload.invited_by_member.name)]);
    if (payload.date) fills.push(["date", await page.fillField(["date", "visit"], payload.date)]);
    if (payload.visitor_type) fills.push(["visitor_type", await page.chooseRadioOrSelect(["visitor type", "type"], payload.visitor_type)]);
    if (payload.phone) fills.push(["phone", await page.fillField(["phone", "mobile"], payload.phone)]);
    if (payload.company) fills.push(["company", await page.fillField(["company", "business"], payload.company)]);
  } else if (action === "visitor_attendance") {
    fills.push(["visitor", await page.fillField(["visitor", "name", "email", "search"], payload.email || payload.name)]);
    if (payload.date) fills.push(["date", await page.fillField(["date", "attended"], payload.date)]);
  }

  let submitOutcome = null;
  if (opts.submitCandidates) {
    const blocking = blockingFillFailures(action, fills);
    if (blocking.length) {
      const beforeSubmit = await page.snapshot();
      submitOutcome = {
        click: { ok: false, reason: "blocking_field_failures", failures: blocking },
        before_url: beforeSubmit.url,
        after_url: beforeSubmit.url,
        after_title: beforeSubmit.title,
        after_body_excerpt: beforeSubmit.body?.slice(0, 1200),
        accepted: false,
        blocking_field_failures: blocking,
      };
      submitOutcome.screenshot_path = await page.screenshot(`${action}_field_validation_blocked`);
    } else {
      const beforeSubmit = await page.snapshot();
      const click = await page.clickFormAction(opts.submitCandidates);
      await page.wait(2500);
      const afterSubmit = await page.snapshot();
      submitOutcome = {
        click,
        before_url: beforeSubmit.url,
        after_url: afterSubmit.url,
        after_title: afterSubmit.title,
        after_body_excerpt: afterSubmit.body?.slice(0, 1200),
        accepted: Boolean(click.ok && !bodyStillShowsSubmitForm(action, afterSubmit.body)),
      };
      if (!submitOutcome.accepted) {
        submitOutcome.screenshot_path = await page.screenshot(`${action}_submit_not_accepted`);
      }
    }
  }
  const snap = submitOutcome ? { url: submitOutcome.after_url, title: submitOutcome.after_title, links: [], inputs: [] } : await page.snapshot();
  if (!opts.keepPage) page.close();
  return {
    session,
    browser_filled: true,
    nav,
    fills,
    submitOutcome,
    page: opts.keepPage ? page : undefined,
    chrome: opts.keepPage ? browser : undefined,
    browser: {
      url: snap.url,
      title: snap.title,
      target_id: page.target?.id,
      submit_candidates: ACTION_META[action]?.submitCandidates || ["Submit", "Save"],
      visible_actions: snap.links?.slice(0, 30),
      inputs: snap.inputs?.slice(0, 30),
    },
  };
}

function browserFillSucceeded(action, browserResult, blocking = blockingFillFailures(action, browserResult?.fills || [])) {
  return Boolean(browserResult?.browser_filled && !blocking.length);
}

function buildBaseDraft(action, payload, browserResult) {
  const id = `${action}_${timestamp()}_${randomUUID().slice(0, 8)}`;
  const meta = ACTION_META[action] || {};
  const blocking = blockingFillFailures(action, browserResult?.fills || []);
  const browserFilled = browserFillSucceeded(action, browserResult, blocking);
  return writeDraft({
    id,
    action,
    action_label: meta.label || action,
    risk: meta.risk || "R3 submit",
    status: "draft_ready",
    payload: omitSecrets(payload),
    browser: browserResult ? omitSecrets(browserResult.browser || {}) : null,
    browser_filled: browserFilled,
    field_results: browserResult?.fills || [],
    blocking_field_failures: blocking,
    nav_results: browserResult?.nav || [],
    submit_candidates: meta.submitCandidates || ["Submit", "Save"],
    created_at: new Date().toISOString(),
    confirmation_required: true,
  });
}

function summaryForDraft(draft) {
  const p = draft.payload || {};
  if (draft.action === "one_to_one") {
    return [
      "BNI Connect draft ready: One-to-One",
      `With: ${p.member?.name || p.query_member}`,
      `Chapter: ${p.member?.chapter || p.chapter || "華AI分會"}`,
      `Date: ${p.date}`,
      `Location: ${p.location}`,
      `Topic: ${p.topic || p.topics}`,
      `Draft id: ${draft.id}`,
      "Reply `confirm` to submit, or send corrections.",
    ].join("\n");
  }
  if (draft.action === "tyfcb") {
    return [
      "BNI Connect draft ready: TYFCB",
      `Target: ${p.member?.name || p.target || p.target_type}`,
      `Amount: ${p.amount}`,
      `Business: ${p.business_kind}`,
      `Referral type: ${p.referral_type}`,
      `Comments: ${p.comments}`,
      `Draft id: ${draft.id}`,
      "Reply `confirm` to submit, or send corrections.",
    ].join("\n");
  }
  if (draft.action === "provided_referral") {
    return [
      "BNI Connect draft ready: Provided Referral",
      `To member: ${p.member?.name || p.query_member}`,
      `Chapter: ${p.member?.chapter || p.chapter || "華AI分會"}`,
      `Referral contact: ${p.referral_name}`,
      p.company ? `Company: ${p.company}` : null,
      p.phone ? `Phone: ${p.phone}` : null,
      p.email ? `Email: ${p.email}` : null,
      `Referral type: ${p.referral_type || "INSIDE"}`,
      `Comments: ${p.comments}`,
      `Draft id: ${draft.id}`,
      "Reply `confirm` to submit, or send corrections.",
    ].filter(Boolean).join("\n");
  }
  if (draft.action === "ceu") {
    return [
      "BNI Connect draft ready: CEU",
      `Activity: ${p.title}`,
      `Date: ${p.date}`,
      `Credits/hours: ${p.credits}`,
      `Draft id: ${draft.id}`,
      "Reply `confirm` to submit, or send corrections.",
    ].join("\n");
  }
  return [
    `BNI Connect draft ready: ${draft.action_label}`,
    `Draft id: ${draft.id}`,
    "Reply `confirm` to submit/save/send, or send corrections.",
  ].join("\n");
}

function validateEmail(email) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(String(email || ""));
}

async function draftOneToOne(flags) {
  const data = flags.json && flags.json !== true ? safeJsonParse(flags.json) : {};
  const memberName = flags.member || data.member || data.met_with || data.name;
  requireFlags({ member: memberName, date: flags.date || data.date, location: flags.location || data.location, topic: flags.topic || data.topic || data.topics }, ["member", "date", "location", "topic"]);
  const resolved = resolveMember(memberName, { chapter: flags.chapter || data.chapter });
  if (resolved.status !== "resolved") return { ok: false, ...resolved };
  const payload = {
    member: resolved.member,
    query_member: memberName,
    date: normalizeDate(flags.date || data.date),
    location: flags.location || data.location,
    topic: flags.topic || data.topic || data.topics,
    initiated_by: flags["initiated-by"] || data.initiated_by || "alex",
    chapter: flags.chapter || data.chapter || resolved.member.chapter,
  };
  const browserResult = flags["no-browser"] ? null : await openAndFill("one_to_one", payload);
  const draft = buildBaseDraft("one_to_one", payload, browserResult);
  return { ok: true, status: "draft_ready", draft_id: draft.id, telegram_summary: summaryForDraft(draft), draft };
}

async function draftTyfcb(flags) {
  const data = flags.json && flags.json !== true ? safeJsonParse(flags.json) : {};
  const target = flags.target || data.target || data.member;
  requireFlags({ target, amount: flags.amount || data.amount, "business-kind": flags["business-kind"] || data.business_kind, "referral-type": flags["referral-type"] || data.referral_type, comments: flags.comments || data.comments }, ["target", "amount", "business-kind", "referral-type", "comments"]);
  const targetType = ["BNI", "VISITORS", "VISITOR"].includes(String(target).toUpperCase()) ? String(target).toUpperCase() : "member";
  let resolved = null;
  if (targetType === "member") {
    resolved = resolveMember(target, { chapter: flags.chapter || data.chapter });
    if (resolved.status !== "resolved") return { ok: false, ...resolved };
  }
  const payload = {
    target,
    target_type: targetType,
    member: resolved?.member || null,
    amount: flags.amount || data.amount,
    business_kind: flags["business-kind"] || data.business_kind,
    referral_type: flags["referral-type"] || data.referral_type,
    comments: flags.comments || data.comments,
    chapter: flags.chapter || data.chapter || resolved?.member?.chapter,
  };
  const browserResult = flags["no-browser"] ? null : await openAndFill("tyfcb", payload);
  const draft = buildBaseDraft("tyfcb", payload, browserResult);
  return { ok: true, status: "draft_ready", draft_id: draft.id, telegram_summary: summaryForDraft(draft), draft };
}

async function draftProvidedReferral(flags) {
  const data = flags.json && flags.json !== true ? safeJsonParse(flags.json) : {};
  const memberName = flags.member || flags.to || data.member || data.to || data.recipient;
  const referralName = flags["referral-name"] || flags.name || data.referral_name || data.name || data.contact_name;
  const phone = flags.phone || data.phone || data.telephone || data.mobile || DEFAULT_REFERRAL_PHONE || null;
  const email = flags.email || data.email || null;
  const comments = flags.comments || flags.details || data.comments || data.details || data.description;
  const referralType = flags["referral-type"] || data.referral_type || data.referralType || "INSIDE";
  requireFlags({ member: memberName, "referral-name": referralName, comments }, ["member", "referral-name", "comments"]);
  if (!phone) throw new UserError("missing --phone for referral contact, and BNI_CONNECT_DEFAULT_REFERRAL_PHONE is not set", 2);
  if (email && !validateEmail(email)) throw new UserError(`invalid referral email: ${email}`, 2);
  const resolved = resolveMember(memberName, { chapter: flags.chapter || data.chapter });
  if (resolved.status !== "resolved") return { ok: false, ...resolved };
  const payload = {
    member: resolved.member,
    query_member: memberName,
    referral_name: referralName,
    company: flags.company || data.company || null,
    phone,
    email,
    address: flags.address || data.address || null,
    comments,
    referral_type: referralType,
    chapter: flags.chapter || data.chapter || resolved.member.chapter,
  };
  const browserResult = flags["no-browser"] ? null : await openAndFill("provided_referral", payload);
  const draft = buildBaseDraft("provided_referral", payload, browserResult);
  return { ok: true, status: "draft_ready", draft_id: draft.id, telegram_summary: summaryForDraft(draft), draft };
}

async function draftCeu(flags) {
  const data = flags.json && flags.json !== true ? safeJsonParse(flags.json) : {};
  requireFlags({ title: flags.title || data.title || data.activity, date: flags.date || data.date, credits: flags.credits || data.credits || data.hours }, ["title", "date", "credits"]);
  const title = flags.title || data.title || data.activity;
  if (!/bni|business builder|podcast|chapter|training|education|workshop|leader|領導|教育|培訓|分會/i.test(title)) {
    return {
      ok: false,
      status: "needs_confirmation",
      telegram_summary: `CEU activity "${title}" does not clearly look BNI-related. Please confirm it is BNI-related before I draft it.`,
    };
  }
  const payload = {
    title,
    date: normalizeDate(flags.date || data.date),
    credits: flags.credits || data.credits || data.hours,
    category: flags.category || data.category || null,
  };
  const browserResult = flags["no-browser"] ? null : await openAndFill("ceu", payload);
  const draft = buildBaseDraft("ceu", payload, browserResult);
  return { ok: true, status: "draft_ready", draft_id: draft.id, telegram_summary: summaryForDraft(draft), draft };
}

async function readWorkflow(action, flags) {
  const payload = {
    type: flags.type || flags.report || "all",
    report_type: flags.type || flags.report || "all",
    from: normalizeDate(flags.from || defaultFromDate()),
    to: normalizeDate(flags.to || "today"),
    export: Boolean(flags.export),
  };
  const browserResult = flags["no-browser"] ? null : (
    action === "review_slips" ? await reviewDashboardSlips(payload) : await openAndFill(action, payload)
  );
  const audit = writeAudit(action, {
    payload,
    browser: browserResult?.browser || null,
    nav: browserResult?.nav || null,
    reports: browserResult?.reports || null,
  });
  const reportSummary = browserResult?.report_summary ? ` ${browserResult.report_summary}` : "";
  return {
    ok: true,
    status: browserResult?.reports?.length ? "report_ready" : "opened",
    audit_path: audit,
    telegram_summary: `${ACTION_META[action]?.label || action} opened in BNI Connect.${reportSummary} ${payload.export ? "Export requested; use the visible Export/Download button if the report is ready." : "Review the visible report/results in Chrome."}`,
    browser: browserResult?.browser || null,
    reports: browserResult?.reports || null,
  };
}

async function reviewDashboardSlips(payload) {
  const session = await sessionCheck({ login: true });
  if (!session.ok) return { session, browser_filled: false, browser: null, reports: [] };
  const browser = new ChromeSession();
  const page = await browser.connectBest({ urlIncludes: "bniconnect", fallbackUrl: "https://www.bniconnectglobal.com/web/dashboard" });
  const initialSnap = await page.snapshot();
  if (!String(initialSnap.url || "").includes("/web/dashboard")) await page.navigate("https://www.bniconnectglobal.com/web/dashboard");
  await page.waitForReady();
  await page.wait(1000);

  const requested = String(payload.type || payload.report_type || "all").toLowerCase();
  const reportDefs = [];
  if (requested === "all" || /one|121|1.?to.?1|一對一/.test(requested)) {
    reportDefs.push({
      key: "one_to_one",
      label: "One-to-One",
      cardLabels: ["一對一會面", "One-to-One", "One to One"],
      resourcePattern: "reportsChapterMemberModuleOneToOne",
    });
  }
  if (requested === "all" || /tyfcb|thank|closed|成交|交易/.test(requested)) {
    reportDefs.push({
      key: "tyfcb",
      label: "TYFCB",
      cardLabels: ["收到的業務交易金額", "Received TYFCB", "Thank You For Closed Business"],
      resourcePattern: "reportsChapterMemberModuleTyfcbGiven",
    });
  }
  if (!reportDefs.length) {
    reportDefs.push({
      key: "one_to_one",
      label: "One-to-One",
      cardLabels: ["一對一會面", "One-to-One", "One to One"],
      resourcePattern: "reportsChapterMemberModuleOneToOne",
    });
  }

  const reports = [];
  for (const def of reportDefs) {
    const click = await page.clickDashboardReviewCard(def.cardLabels);
    await page.wait(1000);
    const run = await page.clickFormAction(["開始", "Start", "Go", "Run"]);
    await page.wait(2500);
    const fetched = await page.fetchLatestReportFrame(def.resourcePattern);
    reports.push({ ...def, click, run, ...summarizeReportText(def.key, fetched) });
    await page.clickFormAction(["關閉", "Close"]).catch(() => null);
    await page.wait(500);
  }

  const snap = await page.snapshot();
  page.close();
  return {
    session,
    browser_filled: false,
    reports,
    report_summary: summarizeReportsForTelegram(reports),
    browser: {
      url: snap.url,
      title: snap.title,
      target_id: page.target?.id,
      visible_actions: snap.links?.slice(0, 30),
      inputs: snap.inputs?.slice(0, 30),
    },
  };
}

function summarizeReportText(key, fetched) {
  const text = String(fetched?.text || "");
  const draftCount = (text.match(/草稿/g) || []).length;
  const completeCount = (text.match(/完成/g) || []).length;
  let matchedBatchCount = 0;
  if (key === "one_to_one") matchedBatchCount = (text.match(/business follow-up/g) || []).length;
  if (key === "tyfcb") matchedBatchCount = (text.match(/內部引薦成交/g) || []).length;
  return {
    fetched,
    status_counts: { draft: draftCount, complete: completeCount },
    matched_batch_count: matchedBatchCount,
    text_excerpt: text.slice(0, 4000),
  };
}

function summarizeReportsForTelegram(reports = []) {
  const parts = reports.map(r => `${r.label}: ${r.matched_batch_count || 0} matching batch records, report draft ${r.status_counts?.draft || 0}, complete ${r.status_counts?.complete || 0}`);
  if (!parts.length) return "";
  return `Parsed report iframe: ${parts.join("; ")}. Dashboard card counters can lag; trust the submitted-slip report/audit first.`;
}

async function reportWorkflow(flags) {
  const memberName = flags.member;
  let member = null;
  if (memberName) {
    const r = resolveMember(memberName, { chapter: flags.chapter });
    if (r.status !== "resolved") return { ok: false, ...r };
    member = r.member;
  }
  const payload = {
    report_type: flags.type || "chapter",
    from: normalizeDate(flags.from || defaultFromDate()),
    to: normalizeDate(flags.to || "today"),
    export: Boolean(flags.export),
    member,
  };
  const browserResult = flags["no-browser"] ? null : await openAndFill("report", payload);
  const audit = writeAudit("report", { payload, browser: browserResult?.browser || null, nav: browserResult?.nav || null });
  return {
    ok: true,
    status: "opened",
    audit_path: audit,
    telegram_summary: `BNI Connect report opened: ${payload.report_type}. ${payload.export ? "Export requested; confirm/download from the visible report page." : "Review the visible report page in Chrome."}`,
    browser: browserResult?.browser || null,
  };
}

async function visitorInvite(flags) {
  const data = flags.json && flags.json !== true ? safeJsonParse(flags.json) : {};
  const first = flags.first || data.first || data.first_name;
  const last = flags.last || data.last || data.last_name;
  const email = flags.email || data.email;
  requireFlags({ first, last, email }, ["first", "last", "email"]);
  if (!validateEmail(email)) throw new UserError(`invalid visitor email: ${email}`, 2);
  const payload = {
    first,
    last,
    email,
    phone: flags.phone || data.phone || null,
    company: flags.company || data.company || null,
    profession: flags.profession || data.profession || null,
    date: normalizeDate(flags.date || data.date || ""),
    message: flags.message || data.message || "",
  };
  const browserResult = flags["no-browser"] ? null : await openAndFill("visitor_invite", payload);
  const draft = buildBaseDraft("visitor_invite", payload, browserResult);
  return { ok: true, status: "draft_ready", draft_id: draft.id, telegram_summary: summaryForDraft(draft), draft };
}

async function visitorAdd(flags) {
  const data = flags.json && flags.json !== true ? safeJsonParse(flags.json) : {};
  const name = flags.name || data.name;
  const email = flags.email || data.email;
  const invitedBy = flags["invited-by"] || data.invited_by;
  requireFlags({ name, email, "invited-by": invitedBy, date: flags.date || data.date }, ["name", "email", "invited-by", "date"]);
  if (!validateEmail(email)) throw new UserError(`invalid visitor email: ${email}`, 2);
  const invitedResolved = resolveMember(invitedBy, { chapter: flags.chapter || data.chapter });
  if (invitedResolved.status !== "resolved") return { ok: false, ...invitedResolved };
  const payload = {
    name,
    email,
    invited_by_query: invitedBy,
    invited_by_member: invitedResolved.member,
    date: normalizeDate(flags.date || data.date),
    visitor_type: flags["visitor-type"] || data.visitor_type || "first-time",
    phone: flags.phone || data.phone || null,
    company: flags.company || data.company || null,
    profession: flags.profession || data.profession || null,
  };
  const browserResult = flags["no-browser"] ? null : await openAndFill("visitor_add", payload);
  const draft = buildBaseDraft("visitor_add", payload, browserResult);
  return { ok: true, status: "draft_ready", draft_id: draft.id, telegram_summary: summaryForDraft(draft), draft };
}

async function visitorAttendance(flags) {
  const data = flags.json && flags.json !== true ? safeJsonParse(flags.json) : {};
  const name = flags.name || data.name;
  const email = flags.email || data.email;
  if (!name && !email) throw new UserError("missing --name or --email", 2);
  if (email && !validateEmail(email)) throw new UserError(`invalid visitor email: ${email}`, 2);
  const payload = {
    name,
    email,
    date: normalizeDate(flags.date || data.date || "today"),
  };
  const browserResult = flags["no-browser"] ? null : await openAndFill("visitor_attendance", payload);
  const draft = buildBaseDraft("visitor_attendance", payload, browserResult);
  return { ok: true, status: "draft_ready", draft_id: draft.id, telegram_summary: summaryForDraft(draft), draft };
}

function defaultFromDate() {
  const d = new Date();
  d.setMonth(d.getMonth() - 6);
  return taipeiDate(d);
}

async function confirmDraft(id, flags = {}) {
  const draft = readDraft(id);
  id = draft.id;
  const existingFailures = draft.blocking_field_failures?.length
    ? draft.blocking_field_failures
    : blockingFillFailures(draft.action, draft.field_results || []);
  if (existingFailures.length) {
    return {
      ok: false,
      status: "field_validation_blocked",
      draft_id: id,
      telegram_summary: `I did not submit ${draft.action_label}. Required fields were not filled: ${formatFillFailures(existingFailures)}. Re-open/fill the draft, then confirm again.`,
      draft: { ...draft, blocking_field_failures: existingFailures },
    };
  }
  if (!draft.browser_filled) {
    const failures = draft.blocking_field_failures?.length
      ? ` Required fields not filled: ${formatFillFailures(draft.blocking_field_failures)}.`
      : "";
    return {
      ok: false,
      status: "browser_not_filled",
      draft_id: id,
      telegram_summary: `Draft ${id} exists, but it was not safely filled in BNI Connect.${failures} Ask me to open/fill it first, or complete it manually in Chrome.`,
      draft,
    };
  }

  async function refillAndSubmit(reason) {
    const refilled = await openAndFill(draft.action, draft.payload, { submitCandidates: draft.submit_candidates || ["Submit", "Save"] });
    const outcome = refilled.submitOutcome || {};
    draft.browser = omitSecrets(refilled.browser || {});
    draft.field_results = refilled.fills || [];
    draft.nav_results = refilled.nav || [];
    draft.blocking_field_failures = blockingFillFailures(draft.action, draft.field_results);
    draft.browser_filled = browserFillSucceeded(draft.action, refilled, draft.blocking_field_failures);
    if (!outcome.accepted) {
      const blockingText = outcome.blocking_field_failures?.length || draft.blocking_field_failures?.length
        ? ` Required fields not filled: ${formatFillFailures(outcome.blocking_field_failures || draft.blocking_field_failures)}.`
        : "";
      return {
        ok: false,
        status: outcome.click?.reason === "blocking_field_failures" ? "field_validation_blocked" : (outcome.click?.ok ? "submit_not_accepted" : "submit_button_not_found"),
        draft_id: id,
        telegram_summary: outcome.click?.ok
          ? `I clicked submit for ${draft.action_label}, but BNI still shows the submit form. Review Chrome for validation errors before retrying.`
          : `I did not submit ${draft.action_label}.${blockingText || ` I could not find the expected submit/save button for draft ${id}. Chrome is still open for manual review.`}`,
        browser_result: { click: outcome.click, after_url: outcome.after_url, after_title: outcome.after_title, still_on_form: !outcome.accepted, after_body_excerpt: outcome.after_body_excerpt, refilled_on_confirm: true, reason },
      };
    }
    draft.status = "submitted";
    const auditPath = moveDraftToAudit(draft, { ...outcome, refilled_on_confirm: true, reason });
    return {
      ok: true,
      status: "submitted",
      draft_id: id,
      audit_path: auditPath,
      telegram_summary: `Submitted ${draft.action_label}. Result page: ${outcome.after_title || outcome.after_url}`,
      browser_result: { click: outcome.click, after_url: outcome.after_url, after_title: outcome.after_title, refilled_on_confirm: true, reason },
    };
  }

  if (draft.action === "one_to_one") {
    try { await new ChromeSession().closeTarget(draft.browser?.target_id); } catch {}
    return await refillAndSubmit("one_to_one_single_session_submit");
  }

  let browser = new ChromeSession();
  let page;
  let before;
  let refilledOnConfirm = false;
  try {
    page = await browser.connectTarget(draft.browser?.target_id, { urlIncludes: "bniconnect", fallbackUrl: draft.browser?.url || LOGIN_URL });
    before = await page.snapshot();
  } catch (err) {
    try { page?.close(); } catch {}
    try { await browser.closeTarget(draft.browser?.target_id); } catch {}
    return await refillAndSubmit(`stale_target_recovered:${err.message || err}`);
  }
  if (before.inputs?.some(i => i.type === "password")) {
    page.close();
    try { await browser.closeTarget(draft.browser?.target_id); } catch {}
    return await refillAndSubmit("login_session_recovered_on_confirm");
  }
  let click;
  let after;
  try {
    click = await page.clickFormAction(draft.submit_candidates || ["Submit", "Save"]);
    await page.wait(2500);
    after = await page.snapshot();
  } catch (err) {
    if (!refilledOnConfirm) {
      try { page?.close(); } catch {}
      try { await browser.closeTarget(draft.browser?.target_id); } catch {}
      return await refillAndSubmit(`submit_recovered:${err.message || err}`);
    } else {
      throw err;
    }
  }
  const stillOnForm = bodyStillShowsSubmitForm(draft.action, after.body);
  if (!click.ok || stillOnForm) {
    const screenshotPath = await page.screenshot(`${draft.action}_${id}_submit_not_accepted`);
    page.close();
    return {
      ok: false,
      status: click.ok ? "submit_not_accepted" : "submit_button_not_found",
      draft_id: id,
      telegram_summary: click.ok
        ? `I clicked submit for ${draft.action_label}, but BNI still shows the submit form. Review Chrome for validation errors before retrying.`
        : `I could not find the expected submit/save button for draft ${id}. Chrome is still open for manual review.`,
      browser_result: { click, after_url: after.url, after_title: after.title, still_on_form: stillOnForm, after_body_excerpt: after.body?.slice(0, 1200), screenshot_path: screenshotPath },
    };
  }
  page.close();
  draft.status = "submitted";
  const auditPath = moveDraftToAudit(draft, { click, before_url: before.url, after_url: after.url, after_title: after.title, after_body_excerpt: after.body?.slice(0, 1200), accepted: true, refilled_on_confirm: refilledOnConfirm });
  await browser.closeTarget(draft.browser?.target_id);
  return {
    ok: true,
    status: "submitted",
    draft_id: id,
    audit_path: auditPath,
    telegram_summary: `Submitted ${draft.action_label}. Result page: ${after.title || after.url}`,
    browser_result: { click, after_url: after.url, after_title: after.title },
  };
}

function cancelDraft(id) {
  const draft = readDraft(id);
  id = draft.id;
  const auditPath = moveDraftToAudit(draft, { cancelled: true });
  return {
    ok: true,
    status: "cancelled",
    draft_id: id,
    audit_path: auditPath,
    telegram_summary: `Cancelled BNI Connect draft ${id}.`,
  };
}

function guide(flags = {}) {
  const topic = String(flags.topic || flags.action || "").toLowerCase();
  const rows = [
    ["檢查登入 / 開BNI / 開Connect", "檢查登入", "自動登入並確認 BNI Connect session；只有 CAPTCHA/MFA 才需要你碰 Chrome"],
    ["一對一 / 121 / 1對1 / 補一對一", "幫我跟 Kevin 補一張昨天 Zoom 一對一，主題是合作討論", "送 One-to-One slip；會先填草稿，送出前等你說確認"],
    ["成交感謝 / 感謝單 / TYFCB / 補成交感謝", "成交感謝給 Kevin 50000，新業務，內部，AI案成交", "送 TYFCB slip；金額、對象、內外部會摘要給你確認"],
    ["提供引薦 / 送引薦 / 介紹客戶 / 推薦客戶", "提供引薦給 Kevin，客戶王先生，電話 0912345678，需求網站改版", "送 Provided Referral slip；電話必填，沒給時用預設電話"],
    ["教育積分 / CEU / 學習積分", "教育積分 1 小時，昨天，BNI podcast", "送 CEU slip；只記 BNI 相關學習"],
    ["查單 / 查草稿 / 查積分 / 看不到紀錄", "查單 --type all --from 2026-05-01 --to today", "查 BNI 報表 iframe，摘要提交紀錄；不需要確認"],
    ["轉介追蹤 / 收到引薦 / 網路追蹤", "轉介追蹤 --from 2026-05-01 --to today", "查看收到/追蹤中的 referrals"],
    ["報表 / 紅綠燈 / traffic lights / 個人參與報告", "報表 --type traffic-lights --export", "開報表或匯出；不需要確認"],
    ["邀請來賓", "邀請來賓 --first <名> --last <姓> --email <email> --date <日期> --message <訊息>", "寄 visitor invite；送出前確認"],
    ["來賓登記 / 新增來賓 / 會後新增來賓 / 訪客登記", "新增來賓 --name <姓名> --email <email> --invited-by <會員> --date <日期>", "建立正式 visitor record；需要有效 email/phone，儲存前確認"],
    ["來賓出席 / 來賓有來 / 訪客到場", "來賓出席 --name <姓名> --date <日期>", "標記 prospective visitor attended；儲存前確認"],
    ["確認 / 送出 / confirm", "確認", "送出最新一筆已填好瀏覽器的草稿"],
    ["取消 / 不要送", "取消", "取消最新 pending draft"],
  ];
  let filtered = topic ? rows.filter(r => r.join(" ").toLowerCase().includes(topic)) : rows;
  return {
    ok: true,
    status: "guide",
    commands: filtered.map(([phrase, command, purpose]) => ({ phrase, command, purpose })),
    telegram_summary: [
      "BNI Connect 我可以這樣幫你：",
      ...filtered.map(([phrase, command, purpose]) => `- ${phrase}: ${purpose}\n  用法: ${command}`),
      "",
      "你可以直接用自然語言講，不用背格式。例如：「幫我查剛剛那些單有沒有送出」、「給 Kevin 一張引薦單，客戶王先生...」。",
      "原則：查詢/匯出/填草稿不多問；只有真的要按 Submit/Save/Send 時才等你說 `確認`。",
    ].join("\n"),
  };
}

function detectDateInText(text) {
  if (/昨天|yesterday/i.test(text)) return "yesterday";
  if (/今天|today/i.test(text)) return "today";
  const m = text.match(/(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2})/);
  return m ? m[1] : null;
}

function cleanTextValue(value) {
  return String(value || "")
    .replace(/[，。,.]$/g, "")
    .replace(/^(是|為|:|：)/, "")
    .trim();
}

function extractAfter(text, patterns) {
  for (const pattern of patterns) {
    const m = text.match(pattern);
    if (m?.[1]) return cleanTextValue(m[1]);
  }
  return null;
}

function parseProvidedReferralText(text) {
  const providedReferralIntent = (
    /提供引薦|送引薦|引薦單|提供轉介|送轉介|轉介紹|介紹客戶|推薦客戶|給.*(?:引薦|轉介)|referral slip|pass (?:a )?referral|give (?:a )?referral|\brefer\b|make (?:a )?referral/i.test(text)
    || (/(?:引薦|轉介|介紹|推薦)/i.test(text) && !/(?:追蹤|收到|報告|查|review|tracking|received)/i.test(text))
  );
  if (!providedReferralIntent) return null;

  const member = extractAfter(text, [
    /(?:提供引薦|送引薦|引薦單|提供轉介|送轉介|轉介紹|介紹客戶|推薦客戶|引薦|轉介|介紹|推薦)\s*(?:給|to|for)?\s*([^，,。]+?)(?:\s*(?:，|,|。|客戶|對象|聯絡人|電話|手機|email|需求|說明|備註|公司)|$)/i,
    /(?:給|to|for)\s*([^，,。]+?)(?:\s*(?:，|,|。|客戶|對象|聯絡人|電話|手機|email|phone|mobile|need|needs|需求|說明|備註|公司)|$)/i,
    /(?:把|將)\s*[^，,。]+?\s*(?:介紹|引薦|轉介|推薦)(?:給|to)\s*([^，,。]+?)(?:\s*(?:，|,|。|電話|手機|email|需求|說明|備註|公司)|$)/i,
    /(?:refer|introduce|recommend)\s+[^，,。]+?\s+(?:to|for)\s+([^，,。]+?)(?:\s*(?:，|,|。|phone|email|need|needs|details|comments)|$)/i,
  ]);

  const referralName = extractAfter(text, [
    /(?:客戶|對象|聯絡人|人|contact|client|customer|referral)\s*(?!(?:給|to|for))(?:是|:|：)?\s*([^，,。]+?)(?:\s*(?:，|,|。|電話|手機|email|需求|說明|備註|公司)|$)/i,
    /(?:把|將)\s*([^，,。]+?)\s*(?:介紹|引薦|轉介|推薦)(?:給|to)\s*[^，,。]+/i,
    /(?:refer|introduce|recommend)\s+([^，,。]+?)\s+(?:to|for)\s+[^，,。]+/i,
  ]);

  const phone = text.match(/(?:電話|手機|tel|phone|mobile)\s*(?:是|:|：)?\s*([+()0-9][0-9+\-()\s]{5,})/i)?.[1]?.trim()
    || text.match(/(?:^|[\s，,。])((?:\+?886[-\s]?)?0?9[0-9\-\s]{8,})(?:[\s，,。]|$)/)?.[1]?.trim()
    || null;
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || null;
  const company = extractAfter(text, [
    /(?:公司|company|business)\s*(?:是|:|：)?\s*([^，,。]+?)(?:\s*(?:，|,|。|電話|手機|email|需求|說明|備註)|$)/i,
  ]);
  const comments = extractAfter(text, [
    /(?:需求|需要|想要|問題|案子|案件|說明|備註|comments?|details?|needs?|need)\s*(?:是|:|：)?\s*([^。]+)$/i,
    /(?:for|about)\s+([^。]+)$/i,
  ]);
  return { member, referralName, phone, email, company, comments };
}

function fieldsNeeded(action, missing, example) {
  return {
    ok: false,
    status: "needs_fields",
    action,
    missing,
    telegram_summary: [
      `我可以處理「${action}」，但還缺：${missing.join("、")}。`,
      `範例：${example}`,
    ].join("\n"),
  };
}

async function fromText(flags, positional = []) {
  const text = String(flags.text || positional.join(" ") || "").trim();
  if (!text) return guide({ topic: flags.topic });

  if (/指南|幫助|教學|用法|怎麼用|可以做什麼|哪些指令|有哪些功能|功能列表|help|guide/i.test(text)) return guide({});
  if (/登入|開\s*(?:BNI|Connect)|BNI\s*Connect|session|login/i.test(text) && /檢查|開|登入|login|session/i.test(text)) {
    return await sessionCheck({ login: !flags["no-login"] });
  }

  if (/一對一|1\s*對\s*1|1-?to-?1|one\s*[- ]?\s*to\s*[- ]?\s*one|121|補121|補一對一|登一對一|送一對一/i.test(text)) {
    const member = extractAfter(text, [
      /(?:跟|和|與|with)\s*([^，,。]+?)(?:\s*(?:補|登|記|做|一對一|1\s*對\s*1|121|昨天|今天|在|於|主題|聊|討論)|[，,。]|$)/i,
      /(?:一對一|121).*?(?:跟|和|與|with)\s*([^，,。]+?)(?:\s|[，,。]|$)/i,
    ]);
    const date = detectDateInText(text);
    const location = extractAfter(text, [
      /(?:在|於|地點(?:是|:|：)?|location\s*(?:was|is|:)?\s*)(Zoom|Google Meet|Meet|Line|LINE|電話|咖啡廳|[^，,。]+?)(?:\s*(?:主題|聊|討論)|[，,。]|$)/i,
    ]) || (/\bzoom\b/i.test(text) ? "Zoom" : (/\bgoogle\s*meet\b|\bmeet\b/i.test(text) ? "Google Meet" : (/LINE|Line/.test(text) ? "LINE" : null)));
    const topic = extractAfter(text, [
      /(?:主題(?:是|:|：)?|topic\s*(?:was|is|:)?|聊(?:了)?|討論(?:了)?)\s*([^，,。]+)$/i,
    ]);
    const missing = [];
    if (!member) missing.push("會員");
    if (!date) missing.push("日期");
    if (!location) missing.push("地點");
    if (!topic) missing.push("主題");
    if (missing.length) return fieldsNeeded("一對一", missing, "一對一 --member Lynn --date yesterday --location Zoom --topic onboarding");
    return await draftOneToOne({ ...flags, member, date, location, topic, "initiated-by": flags["initiated-by"] || "alex" });
  }

  if (/成交感謝|感謝單|成交單|TYFCB|closed business|thank you|感謝.*成交|補成交|登成交|送成交/i.test(text)) {
    const target = extractAfter(text, [
      /(?:給|to)\s*([^，,。0-9\s]+?)(?:\s|[，,。]|$)/i,
      /感謝(?:給)?\s*([^，,。0-9\s]+?)(?:\s|[，,。]|$)/i,
    ]) || (/BNI/i.test(text) ? "BNI" : null);
    const amount = text.match(/(?:NT\$?|台幣|金額)?\s*([0-9][0-9,]*(?:\.\d+)?)/)?.[1]?.replace(/,/g, "");
    const businessKind = /repeat|舊|重複|既有/i.test(text) ? "repeat" : (/new|新/i.test(text) ? "new" : null);
    const referralType = /tier\s*3|三層|3\+/i.test(text) ? "tier3_plus" : (/outside|外部|tier\s*2|二層/i.test(text) ? "outside" : (/inside|內部|tier\s*1|一層/i.test(text) ? "inside" : null));
    const comments = extractAfter(text, [
      /(?:說明|備註|comments?|原因|for)\s*(?:是|:|：)?\s*([^。]+)$/i,
    ]) || text;
    const missing = [];
    if (!target) missing.push("感謝對象");
    if (!amount) missing.push("金額");
    if (!businessKind) missing.push("new/repeat");
    if (!referralType) missing.push("inside/outside/tier3_plus");
    if (missing.length) return fieldsNeeded("成交感謝", missing, "成交感謝 --target Lynn --amount 30000 --business-kind repeat --referral-type outside --comments AI顧問成交");
    return await draftTyfcb({ ...flags, target, amount, "business-kind": businessKind, "referral-type": referralType, comments });
  }

  const providedReferral = parseProvidedReferralText(text);
  if (providedReferral) {
    const { member, referralName, phone, email, company, comments } = providedReferral;
    const referralType = /外部|二級|2級|outside|tier\s*2/i.test(text) ? "OUTSIDE" : "INSIDE";
    const missing = [];
    if (!member) missing.push("提供給哪位會員");
    if (!referralName) missing.push("引薦客戶/聯絡人姓名");
    if (!phone && !DEFAULT_REFERRAL_PHONE) missing.push("電話");
    if (!comments) missing.push("需求/說明");
    if (missing.length) return fieldsNeeded("提供引薦", missing, "提供引薦給 Kevin，客戶是王先生，電話 09xx，需求是網站改版");
    return await draftProvidedReferral({ ...flags, member, "referral-name": referralName, phone, email, company, comments, "referral-type": referralType });
  }

  if (/教育積分|分會教育單位|教育單位|學習積分|CEU|chapter education|business builder|BNI podcast|補教育|登教育/i.test(text)) {
    const credits = text.match(/([0-9]+(?:\.\d+)?)\s*(?:CEU|ceu|教育積分|小時|hours?)/)?.[1] || text.match(/(?:CEU|教育積分)\s*([0-9]+(?:\.\d+)?)/i)?.[1];
    const date = detectDateInText(text);
    const title = extractAfter(text, [
      /(?:for|活動|課程|title|聽|看|上)\s*(?:是|:|：)?\s*([^，,。]+?)(?:\s*(?:昨天|今天|\d{4}-|\d{1,2}[/-]\d{1,2})|[，,。]|$)/i,
    ]) || (text.match(/BNI\s*podcast/i) ? "BNI podcast" : null);
    const missing = [];
    if (!title) missing.push("活動名稱");
    if (!date) missing.push("日期");
    if (!credits) missing.push("時數/積分");
    if (missing.length) return fieldsNeeded("教育積分", missing, "教育積分 --title 'BNI podcast' --date yesterday --credits 1");
    return await draftCeu({ ...flags, title, date, credits });
  }

  if (/查單|查草稿|查積分|查點數|查紀錄|查記錄|看不到|沒看到|沒有紀錄|有沒有送出|slips?|submitted|draft|算點數|點數/i.test(text)) {
    return await readWorkflow("review_slips", { ...flags, type: flags.type || "all", from: flags.from || defaultFromDate(), to: flags.to || "today" });
  }
  if (/收到引薦|轉介追蹤|引薦追蹤|網路追蹤|referral tracking/i.test(text)) {
    return await readWorkflow("referrals", { ...flags, from: flags.from || defaultFromDate(), to: flags.to || "today" });
  }

  if (/邀請來賓|邀來賓|visitor invite|寄.*來賓/i.test(text)) return fieldsNeeded("邀請來賓", ["first", "last", "email"], "邀請來賓 --first Thomas --last Liu --email thomas@example.com --date 2026-05-15");
  if (/新增來賓|會後新增來賓|補來賓|加入來賓|add visitor/i.test(text)) return fieldsNeeded("新增來賓", ["姓名", "email", "邀請人", "日期"], "新增來賓 --name '劉政良 Thomas' --email thomas@example.com --invited-by 馬驊 --date 2026-05-08");
  if (/來賓出席|來賓有來|visitor attendance/i.test(text)) return fieldsNeeded("來賓出席", ["姓名/email", "日期"], "來賓出席 --name '劉政良 Thomas' --date 2026-05-08");
  if (/報表|traffic lights|紅綠燈|個人參與報告|visitor report|副主席月報|VP Report|來賓名單|本週來賓|查來賓|匯出/i.test(text)) return guide({ topic: "報表" });

  return guide({ topic: flags.topic });
}

function usage() {
  return `usage:
  control.mjs session-check [--no-login] [--json]
  control.mjs 指南 [--json]
  control.mjs 自然語言 --text <中文自然語言> [--json]
  control.mjs resolve-member --name <name> [--chapter <chapter>] [--json]
  control.mjs 一對一 --member <name> --date <date> --location <place> --topic <topic> [--initiated-by alex|other_member|unknown] [--no-browser] [--json]
  control.mjs 成交感謝 --target <member|BNI|VISITORS> --amount <n> --business-kind new|repeat --referral-type inside|outside|tier3_plus --comments <text> [--no-browser] [--json]
  control.mjs 提供引薦 --member <name> --referral-name <contact> (--phone <phone>|--email <email>) --comments <text> [--company <company>] [--no-browser] [--json]
  control.mjs 教育積分 --title <activity> --date <date> --credits <n> [--category <type>] [--no-browser] [--json]
  control.mjs review-slips --type all|tyfcb|referrals|one_to_ones|ceu [--from <date>] [--to <date>] [--export] [--json]
  control.mjs referrals [--from <date>] [--to <date>] [--json]
  control.mjs report --type <traffic-lights|member-details|visitor-registration|visitor-not-attended> [--member <name>] [--from <date>] [--to <date>] [--export] [--json]
  control.mjs visitor-invite --first <first> --last <last> --email <email> [--date <date>] [--message <msg>] [--no-browser] [--json]
  control.mjs visitor-add --name <name> --email <email> --invited-by <member> --date <date> [--visitor-type first-time] [--no-browser] [--json]
  control.mjs visitor-attendance (--name <name>|--email <email>) --date <date> [--no-browser] [--json]
  control.mjs confirm <draft_id|latest> [--notify-telegram] [--json]
  control.mjs cancel <draft_id|latest> [--json]`;
}

function printResult(result, json = false) {
  if (json) {
    console.log(JSON.stringify(omitSecrets(result), null, 2));
    return;
  }
  if (result.telegram_summary) console.log(result.telegram_summary);
  else if (result.status) console.log(`${result.ok ? "✓" : "✗"} ${result.status}`);
  if (result.draft_id) console.log(`draft_id=${result.draft_id}`);
  if (result.audit_path) console.log(`audit=${result.audit_path}`);
}

async function main() {
  const parsed = parseArgs(process.argv.slice(2));
  const [rawCmd, rawMaybeId] = parsed._;
  let maybeId = rawMaybeId;
  const cmd = canonicalCommand(rawCmd);
  const flags = parsed.flags;
  if (cmd === "confirm" && /^(submit|提交)$/i.test(String(maybeId || ""))) {
    maybeId = "latest";
  }
  if (cmd === "confirm" && /^(draft|草稿)$/i.test(String(maybeId || ""))) {
    maybeId = "latest";
  }
  if (!cmd || flags.help || flags.h) {
    console.log(usage());
    process.exit(cmd ? 0 : 2);
  }
  let result;
  switch (cmd) {
    case "guide":
      result = guide(flags);
      break;
    case "from-text":
      result = await fromText(flags, parsed._.slice(1));
      break;
    case "session-check":
      result = await sessionCheck({ login: !flags["no-login"] });
      break;
    case "resolve-member": {
      requireFlags(flags, ["name"]);
      const r = resolveMember(flags.name, { chapter: flags.chapter });
      result = { ok: r.status === "resolved", ...r };
      if (r.status === "resolved") result.telegram_summary = `Resolved: ${r.member.name}${r.member.index ? ` #${r.member.index}` : ""} / ${r.member.chapter}`;
      break;
    }
    case "draft-one-to-one":
      result = await draftOneToOne(flags);
      break;
    case "draft-tyfcb":
      result = await draftTyfcb(flags);
      break;
    case "draft-provided-referral":
      result = await draftProvidedReferral(flags);
      break;
    case "draft-ceu":
      result = await draftCeu(flags);
      break;
    case "review-slips":
      result = await readWorkflow("review_slips", flags);
      break;
    case "referrals":
      result = await readWorkflow("referrals", flags);
      break;
    case "report":
      result = await reportWorkflow(flags);
      break;
    case "visitor-invite":
      result = await visitorInvite(flags);
      break;
    case "visitor-add":
      result = await visitorAdd(flags);
      break;
    case "visitor-attendance":
      result = await visitorAttendance(flags);
      break;
    case "confirm":
      result = await confirmDraft(maybeId || "latest", flags);
      break;
    case "cancel":
      result = cancelDraft(maybeId || "latest");
      break;
    default:
      throw new UserError(`unknown command: ${cmd}\n${usage()}`, 2);
  }
  result = await maybeNotifyTelegram(result, flags, cmd);
  printResult(result, Boolean(flags.json));
  process.exit(result.ok ? 0 : 1);
}

main().catch(err => {
  const code = err instanceof UserError ? err.code : 1;
  const result = {
    ok: false,
    status: "error",
    error: err.message,
    ...(err.extra || {}),
  };
  const parsed = parseArgs(process.argv.slice(2));
  if (parsed.flags.json) console.log(JSON.stringify(omitSecrets(result), null, 2));
  else {
    console.error(`✗ ${err.message}`);
    if (code === 2) console.error(usage());
  }
  process.exit(code);
});
