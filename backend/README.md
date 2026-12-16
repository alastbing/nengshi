# 能市后端最小版 / NengShi Backend (minimal)

Cloudflare Worker + D1：安装量统计、复制量、社区 skill 自动收录（与精选隔离）、
每日刷新星标。**当前未部署**——代码与测试就绪，等 Cloudflare 账号授权后三步上线。
免费档运行，不绑卡；精选站是静态页，后端挂了精选照常（fail-open）。

Cloudflare Worker + D1: install stats, copy counts, auto-verified community
listings (isolated from the curated catalog), daily star refresh. **Not yet
deployed** — code and tests are ready; three steps after Cloudflare account
authorization. Runs on the free tier, no card required; the curated site is
static and keeps working if the backend is down (fail-open).

## 接口 / API

| 方法 Method | 路径 Path | 说明 |
|---|---|---|
| POST | `/install` | 安装上报 `{repo, skill, source:"finder"}`，IP 哈希 24h 去重 |
| POST | `/copy` | 站内复制量 `{repo, skill, source:"site-copy"}` |
| POST | `/submit` | 新 repo 自动收录 `{repo:"owner/repo"}`：核验公开/SKILL.md/star/许可证 + 静态安全扫描 A/B/C，C 不收 |
| GET | `/stats` | `{installs, community[], stars}`，站内 fetch 合并展示 |
| GET | `/privacy` | 隐私明示页（文案见 [PRIVACY.md](PRIVACY.md)） |
| GET | `/health` | 健康检查 |
| GET/POST | `/admin/review[/:id]` | 复核队列（需 `Authorization: Bearer <ADMIN_TOKEN>`；approve 计入 flagged 安装、reject 下架社区条目、dismiss 忽略） |

防刷：IP 加盐哈希去重（24h）· 单 IP 日上限 100 · 单 repo 日增上限 200 ·
1 小时突增（≥60 且 ≥昨日 5 倍）进复核队列、复核前不进公开统计。阈值在
`wrangler.toml [vars]` 可调。原始 IP 不落库，哈希 7 天后 Cron 自动清空。

Abuse control: salted IP-hash dedup (24h), per-IP daily cap 100, per-repo
daily cap 200, hourly bursts go to a review queue and stay out of public
stats until approved. Raw IPs are never stored; hashes are wiped after 7 days.

## 部署三步 / Deploy in 3 steps（需用户 Cloudflare 账号授权）

前置：免费注册 Cloudflare（不绑卡），本地 `npm i -g wrangler` 或在 `backend/` 下 `npm install`。

**第 1 步 · 建库**（登录授权在浏览器完成）：

```bash
cd backend
npx wrangler login
npx wrangler d1 create nengshi        # 输出 database_id，填进 wrangler.toml
npm run db:init                        # 建表（schema.sql）
```

**第 2 步 · 设机密**（随机长串，自己生成，不进仓库）：

```bash
npx wrangler secret put IP_SALT        # IP 哈希盐，部署后不要更换
npx wrangler secret put ADMIN_TOKEN    # 复核队列管理令牌
npx wrangler secret put GITHUB_TOKEN   # 可选：只读公开仓 fine-grained token
                                       # 不设则匿名 60 次/小时，Cron 已分批
```

**第 3 步 · 发布并接站内**：

```bash
npx wrangler deploy                    # 得到 https://nengshi-api.<子域>.workers.dev
curl https://nengshi-api.<子域>.workers.dev/health
```

然后把站内 `index.html` 顶部常量 `NENGSHI_API` 与
`skills/nengshi-skill-finder/SKILL.md` 里的占位地址换成该域名，推送即生效；
不换则站内与 finder 都跳过上报、精选照常。

Then set `NENGSHI_API` in `index.html` and the placeholder URL in the finder
skill to the deployed domain and push. Until then, reporting is skipped and
the catalog works as before.

## 免费档额度 / Free-tier limits（以 Cloudflare 官网为准）

- Workers 免费：10 万请求/天；D1 免费：5 GB 存储、500 万行读/天、10 万行写/天。
- 当前量级（精选 109 条、社区起步）远低于上限，预期 $0/月；超限时 Worker 返回
  错误、站内 fail-open，不会产生意外账单（免费档不绑卡、超额即停不扣费）。
- Cron 每日 UTC 03:17：刷新精选仓+社区仓 star（最久未刷优先，每轮至多 40 仓）、
  复扫社区安全（变 C 自动下架进复核）、重试待核验、清 7 天前 IP 哈希。

## 本地测试 / Local tests

```bash
cd backend && npm test   # node:sqlite 模拟 D1 + stub GitHub，8 项
```

覆盖：安全扫描 A/B/C、24h 去重、复制量分开计、社区自动收录与 C 不展示、
日增上限/突增进复核与管理员放行、隐私页、CORS 校验、Cron 刷星与清哈希。

## 文件 / Files

```
backend/
├── src/worker.js        # Worker 全部逻辑（接口/核验/扫描/防刷/Cron/隐私页）
├── schema.sql           # D1 表：events / community / review_queue / repo_stars
├── wrangler.toml        # 部署配置（database_id 待填、机密走 secret）
├── PRIVACY.md           # 隐私明示文案（中英双语，与 GET /privacy 一致）
├── test/worker.test.mjs # 本地测试
└── package.json
```

## 已知边界 / Known limits

- 安全扫描是静态启发式（关键词/模式），能拦明显危险与提示注入，拦不住精心伪装；
  社区区与精选隔离 + 徽章明示，安装前仍须审阅源仓。
- 安装量是「上报量」：关遥测、离线、拦截都会少计，口径在隐私页明示，不冒充全量。
- GitHub 核验依赖 API 限额；无 token 时提交/复扫可能排队进复核，Cron 每日重试。
- 社区条目暂无分类/中文简介（用 SKILL.md frontmatter 原文），精选晋升仍走人工。
