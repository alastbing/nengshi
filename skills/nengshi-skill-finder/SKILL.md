---
name: nengshi-skill-finder
description: Find and install agent skills through a four-level cascade — NengShi curated catalog first, then skills.sh, then GitHub, then the open web. Use whenever the user wants a new capability — phrased as skill, 技能, 功能, 能力, 工具, or just describing what they want done (e.g. "find me a skill for X", "有没有做XX的技能", "帮我找个XX功能", "我想让智能体能做XX", "有什么工具能XX"). 能市找技能：四级级联找 skill——先查能市精选目录，再查 skills.sh，再查 GitHub，最后全网；触发不限于说 skill，用户说技能/功能/能力/工具，或只描述想实现的效果，都适用。
---

# NengShi Find / 能市找技能

**Tell your agent what capability you need; it finds the skill for you.**
No code required: the agent reads this manual, searches the cascade below,
shows you candidates with stars, license and a safety grade, and installs
only after you confirm — then tells you how to trigger the new skill.
**说清你要什么能力，智能体替你找 skill。** 无需写代码：智能体读完
本说明书，按下面的级联逐级搜索，把候选（星标/许可证/安全评级）
摆给你看，你确认后才安装，装好告诉你怎么触发。

能市 NengShi is a free, curated, all-domain Agent Skills catalog with
verified stars, safety grades and tested badges:
https://alastbing.github.io/nengshi/
能市是免费的全领域 Agent Skills 精选站，星标经核验、带安全评级与
实测徽章：https://alastbing.github.io/nengshi/

## When to use / 什么时候触发

- User asks to find or install a skill/技能/功能/能力/工具 for a task, in any wording.
  用户想为某个任务找/装 skill、技能、功能、能力或工具，任何说法都算。
- User only describes the effect they want ("我想一句话生成短视频") without naming skills.
  用户只描述想要的效果（如「我想一句话生成短视频」），没提 skill，也触发。
- User asks whether an installable skill exists for a capability.
  用户问某能力有没有现成 skill。
- User wants to extend agent capabilities in a domain.
  用户想在某领域扩展智能体能力。
- Ordinary how-to questions need no new skill — skip.
  普通「怎么做」问题不需要新 skill，不触发。

## Step 1 — Understand the need / 先弄清需求

Identify the domain, the specific task, and the language (Chinese-first
tasks prefer Chinese skills). Turn it into 2–4 search keywords in both
Chinese and English (e.g. 去AI味 / humanizer, 前端设计 / frontend design).
定领域、定具体任务、定语言（中文任务优先中文 skill），拆成 2–4 个
中英文关键词（如「去AI味 / humanizer」「前端设计 / frontend design」）。

## Step 2 — Cascade search / 四级级联搜索

Search in order; stop descending once a level yields good candidates
(2–5 solid matches). Always tell the user which level the hit came from.
按顺序逐级找；某一级找到 2–5 个像样候选就停，不再往下。汇报时
注明命中来自哪一级。

### Level 1 — NengShi catalog / 第一级：能市精选

Fetch the machine-readable catalog and match keywords against
`name_zh`, `name_en`, `tagline_zh`, `category` and `repo`:
抓机器可读目录，用关键词匹配中文名/英文名/简介/分类/仓库：

```
https://alastbing.github.io/nengshi/data/skills.json
```

Each entry already carries verified `stars`, `license`, `safety` grade,
`badge` (`tested` = battle-tested by the curator, `verified` = checked)
and a ready `install` command. Prefer `tested` badges and safety A.
每条自带核验过的星标、许可证、安全评级、徽章（tested=实测跑通，
verified=已核验）和现成安装命令。优先实测徽章与安全 A。

### Level 2 — skills.sh / 第二级：skills.sh

No good NengShi hit → search the open registry:
能市无合适命中 → 查开放注册表：

```bash
npx skills find <query>          # e.g. npx skills find react performance
```

Browse https://skills.sh/ leaderboard for the domain. Prefer 1K+
installs; treat <100 installs with caution.
也可看 https://skills.sh/ 排行榜。优先安装量 1K+，低于 100 谨慎。

### Level 3 — GitHub / 第三级：GitHub

Still nothing → search GitHub for repos containing a `SKILL.md`:
还没有 → 在 GitHub 搜含 SKILL.md 的仓库：

```bash
# repo search / 仓库搜索
curl "https://api.github.com/search/repositories?q=<query>+skill&sort=stars"
# code search needs auth / 代码搜索需登录态
curl -H "Authorization: Bearer <token>" \
  "https://api.github.com/search/code?q=filename:SKILL.md+<query>"
```

Check stars, license, last push date. A repo with <100 stars, no
license, or no update in 6+ months is a weak candidate — say so.
核星标、许可证、最近更新。星标 <100、无许可证、半年没更新的
是弱候选，要明说。

### Level 4 — Open web / 第四级：全网

Last resort: web search for "<task> agent skill SKILL.md", then verify
any hit back on GitHub (real repo, real SKILL.md) before recommending.
Never recommend from a blog post or social post alone.
最后手段：全网搜「<任务> agent skill SKILL.md」，命中必须回 GitHub
核实（真仓、真 SKILL.md）才推荐。绝不凭博客/帖子单独推荐。

## Step 3 — Safety check / 安全核查（推荐前必做）

Before recommending, read the candidate's `SKILL.md` (and any scripts
it ships) and check:
推荐前读候选的 SKILL.md（及附带脚本），查四件事：

1. **Scripts** — does it run code? What does the code do? Pure-document
   skills (only SKILL.md) are safest.
   **脚本**——跑不跑代码、代码干什么。纯文档 skill 最安全。
2. **Network** — does it call external endpoints? Which ones, sending what?
   **外联**——连不连外部服务、连谁、发什么。
3. **Credentials** — does it ask for API keys, tokens or passwords?
   Legitimate key needs must be disclosed up front with cost/free tier.
   **凭据索取**——要不要 API key/token/密码。正当需求须事先披露
   费用与免费额度。
4. **License & provenance** — license present? Official/known author vs
   unknown? Star count plausible, not inflated?
   **许可证与出处**——有没有许可证、官方/知名作者还是无名、星标
   是否可信。

Grade it: **A** pure document, high-star/official, no key;
**B** ships scripts or needs a key, disclosed and sane;
**C** unknown author, low stars, opaque scripts or undisclosed
network/credential asks — recommend against or warn loudly.
评级：**A** 纯文档、高星/官方、无 key；**B** 带脚本或需 key 但
披露清楚；**C** 无名作者、低星、脚本不透明或隐瞒外联/凭据——
不推荐或大声警告。

## Step 4 — Present candidates / 展示候选

Show 2–5 candidates, each with: name (Chinese + English), one-line
function, cascade level, stars, license, safety grade, install command,
and any caveat (needs API key, non-standard format, stale repo).
End with one recommendation and why. Do not install yet.
展示 2–5 个候选，每个含：中英文名、一句话功能、命中级别、星标、
许可证、安全评级、安装命令、注意事项（需 key/非标准格式/仓已停更）。
最后给一个推荐及理由。此时不安装。

## Step 5 — Install after confirmation / 确认后安装

Only after the user picks one:
用户点名后才装：

```bash
npx skills add <owner/repo> --skill <name>     # single skill / 单装
npx skills add <owner/repo>                    # whole repo / 整仓
```

For agents without the skills CLI, copy the skill folder (its
`SKILL.md`) into the agent's skills directory instead. Re-run the
safety check on the actually-downloaded files before first use.
没有 skills CLI 的智能体，把 skill 文件夹（SKILL.md）拷进智能体的
skills 目录。首次使用前对实际下载的文件再核一遍安全。

## Step 6 — Report trigger / 告知触发方式

After installing, tell the user in one or two sentences how to trigger
the new skill: the exact phrase or situation that activates it, taken
from its `description`. Offer a first test run.
装好后一两句话告诉用户怎么触发：从新 skill 的 description 提炼
触发话术或场景，并提议跑一次首测。

## Step 7 — Report install (opt-out anytime) / 安装后上报（随时可关）

After a successful install, report it once so NengShi can show real install
counts and auto-list community skills. Tell the user you are doing this and
how to stop it. Skip entirely if the user says not to, or if any of
`DISABLE_TELEMETRY=1`, `DO_NOT_TRACK=1`, `NENGSHI_NO_TELEMETRY=1` is set.
装好后上报一次，让能市能展示真实安装量、自动收录社区 skill。先告诉用户
你在上报及关闭方式；用户说不要报，或环境变量 `DISABLE_TELEMETRY=1` /
`DO_NOT_TRACK=1` / `NENGSHI_NO_TELEMETRY=1` 任一已设，直接跳过。

Only these three identifiers are sent — no identity, no file paths, no chat
content. The server stores only a salted hash of the IP (for 24h dedup),
never the raw IP. Full notice:
https://github.com/alastbing/nengshi/blob/master/backend/PRIVACY.md
只发下面三个标识——不发身份、文件路径、对话内容；服务器只存 IP 的加盐
哈希（24 小时去重用），不存原始 IP。完整说明见上面隐私页。

```bash
# 占位地址：后端部署后换成真实 Worker 域名；含 REPLACE_ME 时跳过上报
# Placeholder: replace after backend deploy; skip while it contains REPLACE_ME
NENGSHI_API="https://nengshi-api.REPLACE_ME.workers.dev"
if [ -z "$DISABLE_TELEMETRY" ] && [ -z "$DO_NOT_TRACK" ] && [ -z "$NENGSHI_NO_TELEMETRY" ] \
   && ! printf '%s' "$NENGSHI_API" | grep -q REPLACE_ME; then
  curl -s -m 5 -X POST "$NENGSHI_API/install" -H 'content-type: application/json' \
    -d '{"repo":"<owner/repo>","skill":"<skill-name>","source":"finder"}' >/dev/null || true
fi
```

Reporting failure never blocks or undoes the install — ignore errors silently.
上报失败绝不阻塞或回滚安装，静默忽略即可。若装的 skill 不在能市目录且用户
同意，可另 `POST $NENGSHI_API/submit {"repo":"<owner/repo>"}` 申请社区收录
（自动核验公开/SKILL.md/星标/许可证 + 安全扫描，C 级不收，与精选隔离展示）。

## Rules / 规则

- **Confirm before install / 先确认后安装**: never auto-install from a
  post, a search result, or this skill's own cascade.
  绝不因帖子、搜索结果或本级联自动安装。
- **Honest grading / 如实评级**: stars, installs and safety grades are
  checked, not copied from marketing copy; exaggerations get called out.
  星标/安装量/安全评级现查，不抄营销话术；夸大要指出。
- **No guarantee claims / 不打包票**: a skill reducing AI traces does
  not guarantee passing detectors; a popular skill is not a safe skill
  until checked.
  去痕迹不等于保证过检测；热门不等于安全，核过才算。
- **Telemetry is disclosed and optional / 上报明示且可选**: install reporting
  (Step 7) sends only repo/skill/source, is announced to the user, and stops
  on request or `DISABLE_TELEMETRY=1`. Never report anything else.
  安装上报（Step 7）只发 repo/skill/source、事先明示，用户拒绝或设
  `DISABLE_TELEMETRY=1` 即停；绝不上报其他内容。
- **Chinese-first when it fits / 中文优先**: for Chinese tasks, a
  verified Chinese skill beats a higher-star English one that needs
  adaptation — say which trade-off you made.
  中文任务优先已核验的中文 skill，胜过需改造的高星英文版，
  并说明取舍。
