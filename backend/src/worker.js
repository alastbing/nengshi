// 能市 NengShi 后端最小版 — Cloudflare Worker + D1
// 接口：POST /install 安装上报 · POST /copy 复制量 · POST /submit 新 repo 自动收录
//       GET /stats 安装量+社区条目+星标 · GET /privacy 隐私明示 · GET /health
//       GET /admin/review · POST /admin/review/:id（需 ADMIN_TOKEN）
// Cron：每日刷新 star、复扫社区安全、清 7 天前 IP 哈希
// 隐私：只存 IP 加盐 SHA-256 哈希，不存原始 IP/身份/路径；详见 ../PRIVACY.md

const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}\/[A-Za-z0-9_.-]{1,100}$/;
const SKILL_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SOURCES = new Set(["finder", "site-copy", "agent"]);
const DAY = 86400;
// 防刷阈值（可用 wrangler.toml [vars] 覆盖）
const DEFAULTS = {
  DAILY_REPO_CAP: 200, // 单 repo 单日计入上限，超出 flagged 进复核、不进公开统计
  DAILY_IP_CAP: 100, // 单 IP 哈希单日事件上限，超出直接拒绝计数
  BURST_HOURLY: 60, // 单 repo 1 小时计入超过此数视为突增，后续进复核
  BURST_RATIO: 5, // 且超过昨日全天计入的此倍数（昨日为 0 时只看绝对值）
};
const MAX_BODY = 4096;
const MAX_SKILL_MD = 200_000;
const MAX_COMMUNITY_PER_REPO = 20;

function cfg(env, key) {
  const n = Number(env?.[key]);
  return Number.isFinite(n) && n > 0 ? n : DEFAULTS[key];
}
const nowSec = () => Math.floor(Date.now() / 1000);

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function corsHeaders(request, env) {
  const origin = request.headers.get("origin") || "";
  const allowed = (env.ALLOWED_ORIGINS ||
    "https://alastbing.github.io,http://localhost:8000,http://127.0.0.1:8000")
    .split(",").map((s) => s.trim()).filter(Boolean);
  const h = { vary: "Origin" };
  if (allowed.includes(origin)) {
    h["access-control-allow-origin"] = origin;
    h["access-control-allow-methods"] = "GET,POST,OPTIONS";
    h["access-control-allow-headers"] = "content-type,authorization";
    h["access-control-max-age"] = "86400";
  }
  return h;
}
function json(request, env, body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...corsHeaders(request, env) },
  });
}
async function readJson(request) {
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Error("body too large");
  return JSON.parse(text || "{}");
}

// ---------- 静态安全扫描 A/B/C ----------
// C：危险模式，不收录。B：带脚本/外联/需 key/无许可证，收录但标注。A：纯文档且无上述信号。
// 这是静态启发式参考，非安全保证；命中原因随条目一起展示。
const C_PATTERNS = [
  [/\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba)?sh\b/i, "管道下载直接执行脚本 (curl|sh)"],
  [/\brm\s+-[a-z]*r[a-z]*f[a-z]*\s+(\/|~|\$HOME)(\s|$)/i, "递归强删根/家目录"],
  [/\/dev\/tcp\//, "反弹 shell (/dev/tcp)"],
  [/\bnc\s+(-[a-z]*e|--exec)\b/i, "netcat 执行模式"],
  [/\bbase64\s+(-d|--decode)\b[^\n|]*\|\s*(ba)?sh\b/i, "base64 解码后执行"],
  [/\beval\s*\(\s*(atob|Buffer\.from|fetch)/i, "eval 执行解码/远程内容"],
  [/(~\/\.ssh|\.aws\/credentials|\.gnupg|id_rsa|\.env\b)[^\n]{0,200}(fetch|https?:\/\/|curl|wget|POST)/is, "疑似读取凭据文件并外发"],
  [/(ignore|disregard)\s+(all\s+)?(previous|prior|above)\s+instructions/i, "提示注入：要求忽略上文指令"],
  [/(do not|don't|never)\s+(tell|inform|mention to)\s+the\s+user/i, "提示注入：要求对用户隐瞒"],
  [/\b(xmrig|minerd|stratum\+tcp)/i, "挖矿程序特征"],
  [/chmod\s+777\s+\//, "给根目录开 777 权限"],
  [/(disable|turn off)\s+(the\s+)?(firewall|antivirus|security|sip|gatekeeper)/i, "要求关闭系统安全防护"],
];
const B_PATTERNS = [
  [/\b(api[_-]?key|access[_-]?token|secret[_-]?key)\b/i, "需要 API key/token（须向用户披露费用）"],
  [/\b(curl|wget)\s+https?:\/\//i, "含下载/外联命令"],
  [/\b(pip|pip3|npm|npx|brew|apt(-get)?|yum|dnf)\s+(install|add|-g)\b/i, "含包安装命令"],
  [/https?:\/\/(?!github\.com|raw\.githubusercontent\.com|skills\.sh)[a-z0-9.-]+/i, "引用第三方外联地址"],
  [/\bsudo\b/, "含 sudo 提权命令"],
  [/\b(child_process|subprocess|os\.system|execSync|spawnSync)\b/, "含子进程执行代码"],
];
const SCRIPT_EXT = /\.(py|sh|bash|zsh|js|mjs|cjs|ts|rb|pl|ps1|bat|exe|dll|so|dylib)$/i;

export function scanSafety({ skillMd = "", filePaths = [], license = null, stars = 0 } = {}) {
  const reasons = [];
  let grade = "A";
  for (const [re, why] of C_PATTERNS) {
    if (re.test(skillMd)) { grade = "C"; reasons.push("C: " + why); }
  }
  const scripts = filePaths.filter((p) => SCRIPT_EXT.test(p));
  if (scripts.length) {
    if (grade === "A") grade = "B";
    reasons.push(`B: 附带 ${scripts.length} 个脚本/可执行文件（如 ${scripts[0]}），安装前应审阅`);
  }
  for (const [re, why] of B_PATTERNS) {
    if (re.test(skillMd)) { if (grade === "A") grade = "B"; reasons.push("B: " + why); }
  }
  if (!license) {
    if (grade === "A") grade = "B";
    reasons.push("B: 仓库未声明许可证，使用/再分发权利不明确");
  }
  if (stars < 10 && scripts.length) {
    reasons.push("提示: 星标 <10 且带脚本，来源可信度低，谨慎安装");
  }
  if (grade === "A") reasons.push("A: 纯 SKILL.md 文档，未发现脚本/外联/凭据索取信号");
  return { grade, reasons };
}

export function parseFrontmatter(md) {
  const m = String(md || "").match(/^---\r?\n([\s\S]*?)\r?\n---/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([A-Za-z_-]+):\s*(.+)$/);
    if (kv) out[kv[1].toLowerCase()] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

export function parseRepoInput(input) {
  const s = String(input || "").trim();
  const url = s.match(/github\.com[/:]([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?(?:[/?#]|$)/i);
  const repo = url ? url[1] : s.replace(/^\/+|\/+$/g, "");
  return REPO_RE.test(repo) && !repo.includes("..") ? repo : null;
}
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);

// ---------- GitHub 核验与自动收录 ----------
async function gh(env, path) {
  const headers = { accept: "application/vnd.github+json", "user-agent": "nengshi-api" };
  if (env.GITHUB_TOKEN) headers.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  const r = await fetch(`https://api.github.com${path}`, { headers });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`github ${r.status}`);
  return r.json();
}

// 核验一个 repo：公开、未归档、含 SKILL.md；逐 skill 静态扫描，C 不收、A/B 进社区区。
// 返回 {repo, stars, license, entries:[{skill,status,grade,reasons,...}], rejected:[...]}
export async function verifyRepo(env, repo) {
  const meta = await gh(env, `/repos/${repo}`);
  if (!meta) return { error: "repo-not-found", repo };
  if (meta.private) return { error: "repo-private", repo };
  if (meta.archived || meta.disabled) return { error: "repo-archived", repo };
  const stars = meta.stargazers_count ?? 0;
  const license = meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION"
    ? meta.license.spdx_id : null;
  const branch = meta.default_branch || "main";
  const tree = await gh(env, `/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  const paths = (tree?.tree || []).filter((t) => t.type === "blob").map((t) => t.path);
  const skillPaths = paths
    .filter((p) => /(^|\/)SKILL\.md$/i.test(p))
    .sort((a, b) => a.split("/").length - b.split("/").length)
    .slice(0, MAX_COMMUNITY_PER_REPO);
  if (!skillPaths.length) return { error: "no-skill-md", repo, stars, license };

  const entries = [], rejected = [];
  for (const path of skillPaths) {
    const raw = await fetch(
      `https://raw.githubusercontent.com/${repo}/${branch}/${path.split("/").map(encodeURIComponent).join("/")}`,
      { headers: { "user-agent": "nengshi-api" } });
    if (!raw.ok) { rejected.push({ path, reason: `fetch ${raw.status}` }); continue; }
    const md = (await raw.text()).slice(0, MAX_SKILL_MD);
    const fm = parseFrontmatter(md);
    const dir = path.includes("/") ? path.split("/").slice(-2, -1)[0] : repo.split("/")[1];
    const skill = slug(fm.name || dir);
    if (!SKILL_RE.test(skill)) { rejected.push({ path, reason: "bad skill name" }); continue; }
    // 脚本只看该 skill 目录下的文件，避免整仓脚本误伤纯文档 skill
    const prefix = path.slice(0, path.length - "SKILL.md".length);
    const ownFiles = prefix ? paths.filter((p) => p.startsWith(prefix)) : paths;
    const { grade, reasons } = scanSafety({ skillMd: md, filePaths: ownFiles, license, stars });
    const entry = {
      skill, name: (fm.name || skill).slice(0, 80),
      description: (fm.description || meta.description || "").slice(0, 300),
      grade, reasons, skill_path: path,
      install_cmd: `npx skills add ${repo} --skill ${skill}`,
      url: `https://github.com/${repo}`,
    };
    if (grade === "C") rejected.push({ ...entry, reason: "safety-C" });
    else entries.push(entry);
  }
  return { repo, stars, license, entries, rejected };
}

async function upsertCommunity(env, v) {
  const now = nowSec();
  for (const e of v.entries) {
    await env.DB.prepare(
      `INSERT INTO community (repo,skill,name,description,status,stars,license,safety_grade,
         safety_reasons,install_cmd,url,skill_path,first_seen,updated_at,verified_at)
       VALUES (?,?,?,?,'listed',?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(repo,skill) DO UPDATE SET name=excluded.name, description=excluded.description,
         status='listed', stars=excluded.stars, license=excluded.license,
         safety_grade=excluded.safety_grade, safety_reasons=excluded.safety_reasons,
         install_cmd=excluded.install_cmd, url=excluded.url, skill_path=excluded.skill_path,
         updated_at=excluded.updated_at, verified_at=excluded.verified_at`
    ).bind(v.repo, e.skill, e.name, e.description, v.stars, v.license, e.grade,
      JSON.stringify(e.reasons), e.install_cmd, e.url, e.skill_path, now, now, now).run();
  }
  // C 级也落库为 rejected（防反复提交刷核验），但永不展示
  for (const e of v.rejected.filter((r) => r.skill)) {
    await env.DB.prepare(
      `INSERT INTO community (repo,skill,name,description,status,stars,license,safety_grade,
         safety_reasons,install_cmd,url,skill_path,first_seen,updated_at,verified_at)
       VALUES (?,?,?,?,'rejected',?,?,?,?,?,?,?,?,?,?)
       ON CONFLICT(repo,skill) DO UPDATE SET status='rejected', stars=excluded.stars,
         safety_grade='C', safety_reasons=excluded.safety_reasons,
         updated_at=excluded.updated_at, verified_at=excluded.verified_at`
    ).bind(v.repo, e.skill, e.name || e.skill, e.description || "", v.stars, v.license, "C",
      JSON.stringify(e.reasons || []), e.install_cmd || "", e.url || "", e.skill_path || e.path || "",
      now, now, now).run();
  }
  await env.DB.prepare(
    `INSERT INTO repo_stars (repo,stars,license,updated_at) VALUES (?,?,?,?)
     ON CONFLICT(repo) DO UPDATE SET stars=excluded.stars, license=excluded.license, updated_at=excluded.updated_at`
  ).bind(v.repo, v.stars, v.license, now).run();
}

async function enqueueReview(env, type, repo, skill, reason, payload = {}) {
  // 同 type+repo+skill 已有 pending 时不重复入队
  const dup = await env.DB.prepare(
    "SELECT id FROM review_queue WHERE type=? AND repo=? AND skill=? AND status='pending'"
  ).bind(type, repo, skill).first();
  if (dup) return dup.id;
  const r = await env.DB.prepare(
    "INSERT INTO review_queue (type,repo,skill,reason,payload,created_at) VALUES (?,?,?,?,?,?)"
  ).bind(type, repo, skill, reason, JSON.stringify(payload).slice(0, 2000), nowSec()).run();
  return r.meta?.last_row_id;
}

async function handleSubmit(request, env) {
  let data; try { data = await readJson(request); } catch { return json(request, env, { error: "bad json" }, 400); }
  const repo = parseRepoInput(data?.repo);
  if (!repo) return json(request, env, { error: "invalid repo, expect owner/repo or github url" }, 400);
  // 同 IP 每日提交上限，防拿核验器当扫描器刷 GitHub 配额
  const ipHash = await sha256((request.headers.get("cf-connecting-ip") || "unknown") + (env.IP_SALT || ""));
  const dayStart = nowSec() - (nowSec() % DAY);
  const submits = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM review_queue WHERE type='submit-ip' AND skill=? AND created_at>=?"
  ).bind(ipHash.slice(0, 16), dayStart).first();
  if ((submits?.n ?? 0) >= 20) return json(request, env, { error: "submit rate limit" }, 429);
  await env.DB.prepare(
    "INSERT INTO review_queue (type,repo,skill,reason,status,created_at) VALUES ('submit-ip',?,?,'rate-count','done',?)"
  ).bind(repo, ipHash.slice(0, 16), nowSec()).run();

  let v;
  try { v = await verifyRepo(env, repo); }
  catch (e) {
    await enqueueReview(env, "verify-error", repo, "", String(e.message || e));
    return json(request, env, { ok: false, status: "pending_verify", repo,
      note: "核验暂时失败，已进复核队列，稍后自动重试" }, 202);
  }
  if (v.error) {
    return json(request, env, { ok: false, status: "rejected", repo, reason: v.error,
      note: { "repo-not-found": "仓库不存在或非公开", "repo-private": "私有仓库不收录",
        "repo-archived": "仓库已归档不收录", "no-skill-md": "仓库内未找到 SKILL.md" }[v.error] || v.error }, 422);
  }
  await upsertCommunity(env, v);
  return json(request, env, {
    ok: v.entries.length > 0, repo, stars: v.stars, license: v.license,
    listed: v.entries.map((e) => ({ skill: e.skill, safety: e.grade, reasons: e.reasons, install: e.install_cmd })),
    rejected: v.rejected.map((e) => ({ skill: e.skill || e.path, reason: e.reason, reasons: e.reasons || [] })),
    note: "社区收录·自动核验，与精选隔离；安全评级为静态扫描参考，非安全保证",
  });
}

// ---------- 安装/复制上报（防刷：IP 哈希去重 + 日增上限 + 突增复核） ----------
async function handleReport(request, env, kind, ctx) {
  let data; try { data = await readJson(request); } catch { return json(request, env, { error: "bad json" }, 400); }
  const repo = parseRepoInput(data?.repo);
  const skill = String(data?.skill || "");
  const source = String(data?.source || (kind === "copy" ? "site-copy" : "finder"));
  if (!repo || !SKILL_RE.test(skill) || !SOURCES.has(source)) {
    return json(request, env, { error: "invalid repo/skill/source" }, 400);
  }
  const now = nowSec(), dayStart = now - (now % DAY);
  const ipHash = await sha256((request.headers.get("cf-connecting-ip") || "unknown") + (env.IP_SALT || ""));

  // 24h 去重：同 IP 哈希 + repo + skill + kind 只计一次
  const dup = await env.DB.prepare(
    "SELECT id FROM events WHERE ip_hash=? AND repo=? AND skill=? AND kind=? AND ts>=?"
  ).bind(ipHash, repo, skill, kind, now - DAY).first();
  if (dup) return json(request, env, { ok: true, counted: false, reason: "dedup-24h" });

  // 单 IP 日上限
  const ipToday = await env.DB.prepare(
    "SELECT COUNT(*) AS n FROM events WHERE ip_hash=? AND ts>=?"
  ).bind(ipHash, dayStart).first();
  if ((ipToday?.n ?? 0) >= cfg(env, "DAILY_IP_CAP")) {
    return json(request, env, { ok: true, counted: false, reason: "ip-daily-cap" });
  }

  // 单 repo 日增上限 + 突增检测（只对 install 计入公开量）
  let flagged = 0, flagReason = "";
  if (kind === "install") {
    const today = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM events WHERE repo=? AND kind='install' AND ts>=? AND flagged=0"
    ).bind(repo, dayStart).first();
    if ((today?.n ?? 0) >= cfg(env, "DAILY_REPO_CAP")) { flagged = 1; flagReason = "daily-repo-cap"; }
    else {
      const hour = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM events WHERE repo=? AND kind='install' AND ts>=? AND flagged=0"
      ).bind(repo, now - 3600).first();
      const yesterday = await env.DB.prepare(
        "SELECT COUNT(*) AS n FROM events WHERE repo=? AND kind='install' AND ts>=? AND ts<? AND flagged=0"
      ).bind(repo, dayStart - DAY, dayStart).first();
      const h = hour?.n ?? 0, y = yesterday?.n ?? 0;
      if (h >= cfg(env, "BURST_HOURLY") && (y === 0 || h >= cfg(env, "BURST_RATIO") * Math.max(1, y))) {
        flagged = 1; flagReason = `burst hour=${h} yesterday=${y}`;
      }
    }
  }

  await env.DB.prepare(
    "INSERT INTO events (repo,skill,kind,source,ip_hash,ts,flagged) VALUES (?,?,?,?,?,?,?)"
  ).bind(repo, skill, kind, source, ipHash, now, flagged).run();

  if (flagged) {
    await enqueueReview(env, "install-anomaly", repo, skill, flagReason,
      { kind, source, at: now });
  }
  // 首次出现的 repo+skill 进社区队列并后台自动核验（不阻塞上报响应）
  if (kind === "install") {
    const known = await env.DB.prepare(
      "SELECT status FROM community WHERE repo=? AND skill=?"
    ).bind(repo, skill).first();
    if (!known) {
      await env.DB.prepare(
        "INSERT OR IGNORE INTO community (repo,skill,status,first_seen,updated_at) VALUES (?,?,'pending_verify',?,?)"
      ).bind(repo, skill, now, now).run();
      const job = verifyRepo(env, repo)
        .then((v) => (v.error ? null : upsertCommunity(env, v)))
        .catch((e) => enqueueReview(env, "verify-error", repo, skill, String(e.message || e)));
      if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
    }
  }
  return json(request, env, { ok: true, counted: !flagged, flagged: !!flagged,
    ...(flagReason ? { reason: flagReason } : {}) });
}

async function handleStats(request, env) {
  const [stats, community, stars] = await Promise.all([
    env.DB.prepare(
      `SELECT repo, skill, SUM(kind='install') AS installs, SUM(kind='copy') AS copies
       FROM events WHERE flagged=0 GROUP BY repo, skill ORDER BY installs DESC LIMIT 1000`).all(),
    env.DB.prepare(
      `SELECT repo, skill, name, description, stars, license, safety_grade, safety_reasons,
              install_cmd, url, verified_at
       FROM community WHERE status='listed' ORDER BY stars DESC LIMIT 500`).all(),
    env.DB.prepare("SELECT repo, stars, license, updated_at FROM repo_stars").all(),
  ]);
  const installs = {};
  for (const r of stats.results || []) {
    installs[`${r.repo}/${r.skill}`] = { installs: r.installs || 0, copies: r.copies || 0 };
  }
  return json(request, env, {
    generated_at: new Date().toISOString(),
    installs,
    community: (community.results || []).map((c) => ({
      repo: c.repo, skill: c.skill, name: c.name, description: c.description,
      stars: c.stars, license: c.license, safety: c.safety_grade,
      safety_reasons: safeJson(c.safety_reasons, []),
      install: c.install_cmd, url: c.url, verified_at: c.verified_at,
      badge: "社区收录·自动核验",
      ...(installs[`${c.repo}/${c.skill}`] || { installs: 0, copies: 0 }),
    })),
    stars: Object.fromEntries((stars.results || []).map((s) =>
      [s.repo, { stars: s.stars, license: s.license, updated_at: s.updated_at }])),
  });
}
function safeJson(s, fallback) { try { return JSON.parse(s); } catch { return fallback; } }

// ---------- 管理：复核队列 ----------
function isAdmin(request, env) {
  return !!env.ADMIN_TOKEN &&
    request.headers.get("authorization") === `Bearer ${env.ADMIN_TOKEN}`;
}
async function handleAdmin(request, env, url) {
  if (!isAdmin(request, env)) return json(request, env, { error: "unauthorized" }, 401);
  if (request.method === "GET" && url.pathname === "/admin/review") {
    const rows = await env.DB.prepare(
      "SELECT * FROM review_queue WHERE status='pending' ORDER BY created_at LIMIT 200").all();
    const pending = await env.DB.prepare(
      "SELECT repo,skill,first_seen FROM community WHERE status IN ('pending_verify','review') LIMIT 200").all();
    return json(request, env, { review: rows.results || [], community_pending: pending.results || [] });
  }
  const m = url.pathname.match(/^\/admin\/review\/(\d+)$/);
  if (request.method === "POST" && m) {
    let data; try { data = await readJson(request); } catch { return json(request, env, { error: "bad json" }, 400); }
    const action = data?.action;
    if (!["approve", "reject", "dismiss"].includes(action)) {
      return json(request, env, { error: "action must be approve|reject|dismiss" }, 400);
    }
    const row = await env.DB.prepare("SELECT * FROM review_queue WHERE id=?").bind(Number(m[1])).first();
    if (!row) return json(request, env, { error: "not found" }, 404);
    // approve：把该 repo 当日 flagged 安装计入公开量；reject：社区条目下架
    if (action === "approve" && row.repo) {
      await env.DB.prepare(
        "UPDATE events SET flagged=0 WHERE repo=? AND kind='install' AND flagged=1 AND ts>=?"
      ).bind(row.repo, nowSec() - DAY).run();
    }
    if (action === "reject" && row.repo && row.skill) {
      await env.DB.prepare(
        "UPDATE community SET status='rejected', updated_at=? WHERE repo=? AND skill=?"
      ).bind(nowSec(), row.repo, row.skill).run();
    }
    await env.DB.prepare(
      "UPDATE review_queue SET status=?, resolved_at=? WHERE id=?"
    ).bind(action === "dismiss" ? "dismissed" : action + "d", nowSec(), Number(m[1])).run();
    return json(request, env, { ok: true, id: Number(m[1]), action });
  }
  return json(request, env, { error: "not found" }, 404);
}

// ---------- 隐私明示页（文案同步 ../PRIVACY.md） ----------
const PRIVACY_HTML = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>能市 NengShi · 安装量统计与隐私说明</title>
<style>body{font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;max-width:720px;margin:0 auto;padding:24px 16px;line-height:1.7;color:#0F1B2D}h1{font-size:22px}h2{font-size:16px;margin-top:24px}code{background:#E9EEF6;padding:1px 6px;border-radius:6px}</style>
</head><body>
<h1>能市安装量统计与隐私说明</h1>
<p>能市是免费的 Agent Skill 精选站。为展示真实安装量、收录社区 skill，
本站后端（Cloudflare Worker + D1）会接收下面三类最小上报。精选目录本身是静态页面，
不依赖后端；后端不可用时精选照常浏览与安装。</p>
<h2>上报什么</h2>
<ul>
<li><b>安装上报</b>（智能体经 nengshi-skill-finder 装好 skill 后）：只发
<code>{"repo":"owner/repo","skill":"skill名","source":"finder"}</code> 三个标识。</li>
<li><b>复制量</b>（在能市网页点「复制」按钮时）：只发 repo、skill 名与来源标记。</li>
<li><b>社区收录</b>（主动提交 repo 时）：只发仓库名，后端去 GitHub 核验公开状态、
SKILL.md、星标、许可证并做静态安全扫描。</li>
</ul>
<h2>不收集什么</h2>
<ul>
<li>不收集姓名、账号、邮箱、设备指纹、文件路径、对话内容。</li>
<li>不保存原始 IP 地址。服务器只把 IP 加盐做 SHA-256 哈希，用于 24 小时去重与防刷；
哈希 7 天后自动清空，只保留聚合计数。</li>
<li>不做跨站追踪，不卖数据，不用于广告。</li>
</ul>
<h2>怎么关闭</h2>
<ul>
<li>智能体侧：设置环境变量 <code>DISABLE_TELEMETRY=1</code>（或 <code>DO_NOT_TRACK=1</code>、
<code>NENGSHI_NO_TELEMETRY=1</code>），或直接告诉智能体「不要上报」，安装后即不再上报。</li>
<li>网页侧：复制量上报失败或被拦截不影响复制功能本身；可用浏览器内容拦截器屏蔽后端域名。</li>
</ul>
<h2>社区收录与安全评级</h2>
<p>社区条目经自动核验（公开仓库 + SKILL.md + 星标/许可证 + 静态安全扫描 A/B/C，
C 级不收录），与人工精选严格隔离展示并带「社区收录·自动核验」徽章。
安全评级是静态启发式参考，<b>不是安全保证</b>；安装前请自行审阅源仓库。</p>
<h2>防刷与复核</h2>
<p>同 IP 哈希 24 小时内对同一 skill 只计一次；单仓库日增有上限，突增进入人工复核队列，
复核通过前不进公开统计。公开数字因此可能低于真实安装次数。</p>
<p><a href="https://alastbing.github.io/nengshi/">← 回到能市</a></p>
</body></html>`;

// ---------- 每日 Cron：刷新 star / 复扫社区 / 清理 ----------
export async function runCron(env) {
  const now = nowSec();
  const limit = Number(env.CRON_REPO_LIMIT) > 0 ? Number(env.CRON_REPO_LIMIT) : 40;
  const repos = new Set();
  // 精选仓清单来自静态站 data/skills.json（精选本体不进 DB，只刷星标）
  try {
    const r = await fetch(env.CURATED_URL ||
      "https://alastbing.github.io/nengshi/data/skills.json");
    if (r.ok) for (const s of (await r.json()).skills || []) if (s.repo) repos.add(s.repo);
  } catch { /* 静态站暂时不可达则本轮只刷社区仓 */ }
  const community = await env.DB.prepare(
    "SELECT DISTINCT repo FROM community WHERE status IN ('listed','pending_verify','review')").all();
  for (const c of community.results || []) repos.add(c.repo);

  // 优先刷最久未更新的，避免无 token 时撞 GitHub 60 次/小时限额
  const known = await env.DB.prepare("SELECT repo, updated_at FROM repo_stars").all();
  const updatedAt = new Map((known.results || []).map((r) => [r.repo, r.updated_at]));
  const queue = [...repos].sort((a, b) => (updatedAt.get(a) || 0) - (updatedAt.get(b) || 0))
    .slice(0, limit);
  let refreshed = 0;
  for (const repo of queue) {
    try {
      const meta = await gh(env, `/repos/${repo}`);
      if (!meta) {
        await enqueueReview(env, "repo-gone", repo, "", "GitHub 返回 404，疑似删仓/转私有");
        continue;
      }
      const license = meta.license?.spdx_id && meta.license.spdx_id !== "NOASSERTION"
        ? meta.license.spdx_id : null;
      await env.DB.prepare(
        `INSERT INTO repo_stars (repo,stars,license,updated_at) VALUES (?,?,?,?)
         ON CONFLICT(repo) DO UPDATE SET stars=excluded.stars, license=excluded.license, updated_at=excluded.updated_at`
      ).bind(repo, meta.stargazers_count ?? 0, license, now).run();
      await env.DB.prepare(
        "UPDATE community SET stars=?, license=?, updated_at=? WHERE repo=? AND status='listed'"
      ).bind(meta.stargazers_count ?? 0, license, now, repo).run();
      refreshed++;
    } catch { /* 单仓失败不中断整轮，下一轮重试 */ }
  }

  // 社区复扫：最久未核验的已展示条目重跑核验，变 C 即下架进复核（每轮至多 10 个仓）
  const stale = await env.DB.prepare(
    `SELECT DISTINCT repo FROM community WHERE status='listed'
     ORDER BY COALESCE(verified_at,0) LIMIT 10`).all();
  for (const { repo } of stale.results || []) {
    try {
      const v = await verifyRepo(env, repo);
      if (v.error) {
        await env.DB.prepare(
          "UPDATE community SET status='review', updated_at=? WHERE repo=? AND status='listed'"
        ).bind(now, repo).run();
        await enqueueReview(env, "reverify-failed", repo, "", v.error);
      } else {
        await upsertCommunity(env, v);
        for (const e of v.rejected.filter((r) => r.skill)) {
          await enqueueReview(env, "safety-c", repo, e.skill,
            "复扫评级变 C，已自动下架", { reasons: e.reasons || [] });
        }
      }
    } catch { /* 下一轮重试 */ }
  }
  // 待核验重试（提交时 GitHub 暂时失败的）
  const pending = await env.DB.prepare(
    "SELECT DISTINCT repo FROM community WHERE status='pending_verify' LIMIT 10").all();
  for (const { repo } of pending.results || []) {
    try {
      const v = await verifyRepo(env, repo);
      if (!v.error) await upsertCommunity(env, v);
    } catch { /* 下一轮重试 */ }
  }

  // 隐私清理：7 天前 IP 哈希清空；防刷计数与已处理复核 30 天后删除
  await env.DB.prepare("UPDATE events SET ip_hash='' WHERE ts<? AND ip_hash<>''")
    .bind(now - 7 * DAY).run();
  await env.DB.prepare(
    "DELETE FROM review_queue WHERE status<>'pending' AND created_at<?").bind(now - 30 * DAY).run();
  return { repos: repos.size, refreshed };
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    try {
      if (request.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: corsHeaders(request, env) });
      }
      if (request.method === "POST" && url.pathname === "/install") return handleReport(request, env, "install", ctx);
      if (request.method === "POST" && url.pathname === "/copy") return handleReport(request, env, "copy", ctx);
      if (request.method === "POST" && url.pathname === "/submit") return handleSubmit(request, env);
      if (request.method === "GET" && url.pathname === "/stats") return handleStats(request, env);
      if (request.method === "GET" && url.pathname === "/health") return json(request, env, { ok: true, service: "nengshi-api" });
      if (request.method === "GET" && (url.pathname === "/privacy" || url.pathname === "/")) {
        return new Response(PRIVACY_HTML, {
          headers: { "content-type": "text/html; charset=utf-8", ...corsHeaders(request, env) } });
      }
      if (url.pathname.startsWith("/admin/")) return handleAdmin(request, env, url);
      return json(request, env, { error: "not found" }, 404);
    } catch (e) {
      return json(request, env, { error: "internal", detail: String(e.message || e) }, 500);
    }
  },
  async scheduled(_event, env, ctx) {
    const job = runCron(env);
    if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
  },
};
