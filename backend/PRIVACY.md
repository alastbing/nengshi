# 能市安装量统计与隐私说明 / NengShi Install Stats & Privacy

> 本页文案与后端 `GET /privacy` 一致；站内页脚链接到此页，后端部署后可改链 Worker 的 `/privacy`。
> This page mirrors the backend `GET /privacy` page.

能市是免费的 Agent Skill 精选站。为展示真实安装量、收录社区 skill，本站后端
（Cloudflare Worker + D1）会接收下面三类最小上报。精选目录本身是静态页面，
不依赖后端；后端不可用时精选照常浏览与安装。

NengShi is a free Agent Skills catalog. To show real install counts and list
community skills, its backend (Cloudflare Worker + D1) receives three kinds of
minimal reports below. The curated catalog is a static page and does not depend
on the backend; if the backend is down, the catalog still works.

## 上报什么 / What is reported

- **安装上报**（智能体经 nengshi-skill-finder 装好 skill 后）：只发
  `{"repo":"owner/repo","skill":"skill名","source":"finder"}` 三个标识。
  Install report (after an agent installs via nengshi-skill-finder): only
  `repo`, `skill`, and `source` identifiers.
- **复制量**（在能市网页点「复制」按钮时）：只发 repo、skill 名与来源标记。
  Copy count (clicking a copy button on the site): only repo, skill, source.
- **社区收录**（主动提交 repo 时）：只发仓库名，后端去 GitHub 核验公开状态、
  SKILL.md、星标、许可证并做静态安全扫描。
  Community submission: only the repo name; the backend verifies it on GitHub
  (public, SKILL.md, stars, license) and runs a static safety scan.

## 不收集什么 / What is never collected

- 不收集姓名、账号、邮箱、设备指纹、文件路径、对话内容。
  No names, accounts, emails, device fingerprints, file paths, or chat content.
- 不保存原始 IP 地址。服务器只把 IP 加盐做 SHA-256 哈希，用于 24 小时去重与防刷；
  哈希 7 天后自动清空，只保留聚合计数。
  No raw IP addresses are stored. IPs are salted SHA-256 hashed for 24h dedup
  and abuse control; hashes are wiped after 7 days, leaving only aggregates.
- 不做跨站追踪，不卖数据，不用于广告。
  No cross-site tracking, no data sales, no ads.

## 怎么关闭 / How to opt out

- 智能体侧：设置环境变量 `DISABLE_TELEMETRY=1`（或 `DO_NOT_TRACK=1`、
  `NENGSHI_NO_TELEMETRY=1`），或直接告诉智能体「不要上报」，安装后即不再上报。
  Agent side: set `DISABLE_TELEMETRY=1` (or `DO_NOT_TRACK=1` /
  `NENGSHI_NO_TELEMETRY=1`), or tell your agent not to report.
- 网页侧：复制量上报失败或被拦截不影响复制功能本身；可用浏览器内容拦截器屏蔽后端域名。
  Web side: blocking the report never breaks copying; block the backend domain
  with a content blocker if you prefer.

## 社区收录与安全评级 / Community listing & safety grades

社区条目经自动核验（公开仓库 + SKILL.md + 星标/许可证 + 静态安全扫描 A/B/C，
C 级不收录），与人工精选严格隔离展示并带「社区收录·自动核验」徽章。
安全评级是静态启发式参考，**不是安全保证**；安装前请自行审阅源仓库。

Community entries are auto-verified (public repo + SKILL.md + stars/license +
static A/B/C safety scan; grade C is rejected), shown separately from the
curated catalog with a "社区收录·自动核验" badge. Grades are a static
heuristic reference, **not a safety guarantee**; review the source repo before
installing.

## 防刷与复核 / Abuse control & review

同 IP 哈希 24 小时内对同一 skill 只计一次；单仓库日增有上限，突增进入人工复核队列，
复核通过前不进公开统计。公开数字因此可能低于真实安装次数。

The same IP hash counts once per skill per 24h; per-repo daily caps apply and
bursts go to a manual review queue before entering public stats, so public
numbers may undercount real installs.
