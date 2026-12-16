# 能市周更机制 / Weekly Update

每周一次（建议周一上午），目标：条目不过期、链接不失效、新条目有候选。

## 流程
1. 跑 `python3 scripts/weekly_check.py`：逐条核源仓库存在、star、pushed_at，输出 `data/weekly-report.json`（失效/归档/90天未更新清单）。
2. 人工（Lotus）处理报告：失效条目下架或替换；star 与 updated_at 回写 `data/skills.json`，`stars_verified_at` 更新为当周日期。
3. 新候选：扫 skills.sh 热门、GitHub 新仓、中文 skill 社区，每周新增 3–5 条，口径同种子（API 核验、中文一句话、安全评级、实测徽章只给真装过）。
4. 推送：本地提交后经 GitHub API 或 token 推送 master，Pages 自动部署；实测首页 200 与条数。
5. 同步维护日志（GitHub 项目维护空间）与工具看板副业条目状态。

## 定时任务建议（未擅自建，等站长拍板）
- cron 每周一 09:39（北京时间）：跑 weekly_check.py 生成报告，有失效/新候选才报告，无异常静默；新增条目经核验后直接上架（数据同步无需审核规则）。
- 90 天止损指标同查：月访问、作者认领、导流线索。

## 脚本说明
`scripts/weekly_check.py` 只读 GitHub 公开 API（可选 GITHUB_TOKEN 环境变量提额），不写仓库、不改数据，报告落 `data/weekly-report.json`。
