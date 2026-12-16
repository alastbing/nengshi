-- 能市 NengShi 后端 D1 schema（最小版）
-- 部署：wrangler d1 execute nengshi --remote --file schema.sql
-- 隐私：events 只存 IP 的加盐 SHA-256 哈希，不存原始 IP；Cron 每日清空 7 天前哈希。

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  repo TEXT NOT NULL,
  skill TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('install','copy')),
  source TEXT NOT NULL,
  ip_hash TEXT NOT NULL DEFAULT '',
  ts INTEGER NOT NULL,
  flagged INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_events_dedup ON events(ip_hash, repo, skill, kind, ts);
CREATE INDEX IF NOT EXISTS idx_events_repo_day ON events(repo, kind, ts);
CREATE INDEX IF NOT EXISTS idx_events_ip_day ON events(ip_hash, ts);

-- 社区收录（与精选 data/skills.json 完全隔离，精选不进此表）
-- status: pending_verify 待核验 / listed 已展示 / review 人工复核 / rejected 不收（含安全 C）
CREATE TABLE IF NOT EXISTS community (
  repo TEXT NOT NULL,
  skill TEXT NOT NULL,
  name TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending_verify',
  stars INTEGER,
  license TEXT,
  safety_grade TEXT,
  safety_reasons TEXT NOT NULL DEFAULT '[]',
  install_cmd TEXT NOT NULL DEFAULT '',
  url TEXT NOT NULL DEFAULT '',
  skill_path TEXT NOT NULL DEFAULT '',
  first_seen INTEGER NOT NULL,
  updated_at INTEGER NOT NULL DEFAULT 0,
  verified_at INTEGER,
  PRIMARY KEY (repo, skill)
);
CREATE INDEX IF NOT EXISTS idx_community_status ON community(status, stars);

-- 复核队列：突增 / 超日增上限 / 安全 B 边界 / 核验异常都进这里，人工处理
CREATE TABLE IF NOT EXISTS review_queue (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL,
  repo TEXT NOT NULL DEFAULT '',
  skill TEXT NOT NULL DEFAULT '',
  reason TEXT NOT NULL,
  payload TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL,
  resolved_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_review_status ON review_queue(status, created_at);

-- 每日 Cron 刷新的仓库星标（精选仓 + 社区仓），GET /stats 一并返回
CREATE TABLE IF NOT EXISTS repo_stars (
  repo TEXT PRIMARY KEY,
  stars INTEGER NOT NULL DEFAULT 0,
  license TEXT,
  updated_at INTEGER NOT NULL
);
