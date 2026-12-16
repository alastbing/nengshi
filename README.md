# 能市 NengShi

中文精选 · 实测上架 · 安全评级 — 全领域 AI Agent Skill 精选商店（静态站，免费）。

Chinese-curated AI Agent Skill store: hand-picked across all domains, tested before listing, safety-rated, one-command install.

## 是什么 / What

- 每条 skill 经源仓库与星标核验；真装过的打「实测」徽章，其余标「已核验」
- 安全评级 A/B 为静态审查参考，非安全保证
- 不托管文件本体，安装命令直达源仓库：`npx skills add owner/repo`
- Every entry is verified against its source repo; "tested" badge means we actually installed it
- Safety grades are static-review references, not guarantees
- No file hosting — install commands point straight to source repos

## 结构 / Structure

```
nengshi/
├── index.html        # 静态单页商店 / static single-page store
├── data/skills.json  # 精选条目数据 / curated entries
├── skills/           # 能市找技能 finder / nengshi-skill-finder skill
├── backend/          # 后端最小版（未部署）：安装量/社区收录 Worker+D1 / backend (not deployed)
└── assets/           # 小熊 logo 与图标 / bear logo & icons
```

## 在线预览 / Live preview

**[https://alastbing.github.io/nengshi/](https://alastbing.github.io/nengshi/)** · [图文指南 / Guide](https://alastbing.github.io/nengshi/guide.html)

## 本地预览 / Local preview

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

## 收录标准 / Listing criteria

真实仓库、中文说明自写、不编造安装量；常驻精选有上限，只换不增。社区收录经自动核验与精选隔离展示，安装量为上报口径（见 backend/PRIVACY.md）。
Real repos only, original Chinese descriptions, no fabricated install counts; capped catalog, swap-not-grow. Community listings are auto-verified and shown separately; install counts are reported counts (see backend/PRIVACY.md).
