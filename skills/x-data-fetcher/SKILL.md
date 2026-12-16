---
name: x-data-fetcher
description: Fetch X (Twitter) post data without login — single posts via fxtwitter API, full threads/replies/quotes/Articles via X syndication endpoint, browser as fallback. Use whenever the user shares an X link or asks to read/fetch/verify an X post, thread, or article. 获取X数据：免登录抓X帖子——单帖走fxtwitter、长串/回复/引用/Article走syndication端点、浏览器兜底；用户甩X链接或让读/抓/核查X帖长串时触发。
---

# X Data Fetcher / 获取X数据

**Give your agent an X link; it reads the post for you — no login, no API key.**
No code required: the agent reads this manual and runs the cascade below.
**把 X 链接发给智能体，它替你读帖——免登录、免 API key。**
无需写代码：智能体读完本说明书，按下面的级联抓取。

## Cascade / 方法级联

### Level 1 — Single post via fxtwitter / 第一级：fxtwitter 单帖（实战验证）

Fastest for one post's text, author, stats. Extract the numeric id from
the URL (`x.com/<user>/status/<id>`), then:
单帖正文/作者/数据最快。从链接取数字 id 后：

```bash
curl -s 'https://api.fxtwitter.com/status/<id>' | python3 -c "import json,sys; t=json.load(sys.stdin)['tweet']; print(t['author']['name'], t['author']['screen_name']); print(t['text'])"
```

Fields / 字段：`tweet.text` 正文、`tweet.author.name/screen_name` 作者、
`created_at` 时间、`likes/retweets/replies/views/bookmarks` 互动数、
`replying_to_status` 回复的原帖 id、`is_note_tweet` 长文标记、
`community_note` 社区笔记、`card/twitter_card` 卡片。
Limit: single post only — no thread chain, no reply list.
局限：只有单帖，没有长串链和回复列表。

### Level 2 — Threads via syndication / 第二级：syndication 长串

For full author threads, replies, quotes, Note tweets and X Articles,
use the embed syndication endpoint (method credited to
nyanshiba/muse-tan, MIT):
读作者长串、回复、引用、Note、Article 全文，用嵌入 syndication
端点（方法出处 nyanshiba/muse-tan，MIT）：

```bash
curl -s -A 'Mozilla/5.0' 'https://cdn.syndication.twimg.com/tweet-result?id=<id>&lang=en&token=a'
```

Fields / 字段：`text`、`user.name/screen_name`、`created_at`、
`favorite_count`、`parent`（回复链上一条，递归抓取拼长串）、
`quoted_tweet` 引用帖。Walk `parent` upward to rebuild the thread;
fetch each id the same way.
沿 `parent` 逐级向上抓、拼回完整长串。

Risk / 风险：this endpoint is unofficial and undocumented; X may change
or retire it without notice — sudden failure means upstream change, fall
back to Level 1/3. Public posts only. Read individual posts you have a
reason to read; do NOT bulk-crawl, poll, or redistribute fetched content.
该端点非官方未文档化，可能随时变更停用，失效退回第一/三级。
仅公开帖。只读单帖，勿批量抓取/轮询/再分发。

### Level 3 — Browser fallback / 第三级：浏览器兜底

If both APIs fail or content is login-walled (protected/age-gated),
use the browser. Tell the user first when a login wall blocks reading;
ask before using saved logins — never log in silently.
两级都失败或遇登录墙（受保护/年龄限制），走浏览器。卡登录墙先
告知用户；用保存登录前先问，绝不擅自登录。

## Rules / 规则

- Report which level the data came from; never present fetched text as
  verified fact — fetching is step one, verification is separate.
  汇报注明数据来自哪一级；抓到≠证实，核查另走核查流程。
- Quote sparingly; summarize long threads instead of reposting them.
  长串以摘要为主，不整段搬运。
- Respect rate limits: one post at a time, no polling loops.
  一次一帖，不轮询。
