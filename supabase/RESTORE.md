# 后端恢复手册

前端是纯静态的，所有动态能力（AI 孪生、社区、反馈、访问统计）都挂在一个 Supabase 项目上。
项目一旦没了，页面还打得开、内容还看得到，但 AI 和社区会一起哑掉。

2026-12 就发生过一次：`qnctdjwoylhfbqigqkje.supabase.co` 变成 NXDOMAIN，
AI 和社区同时报「连不上云端」。所以这份手册的目标是 —— **15 分钟内把后端重建起来**。

---

## 0. 先确认老项目还能不能救

打开 <https://supabase.com/dashboard>（首屏很重，慢是正常的）：

- 项目还在、显示 **Paused** → 点 **Restore**，等几分钟。域名回来就什么都不用做。
- 项目列表里没有 / 打开 404 → 它被删了，往下走「新建」。

判断依据（比看控制台更快）：

```bash
nslookup <项目ref>.supabase.co 8.8.8.8      # NXDOMAIN 就是没了
curl "https://doh.pub/dns-query?name=<项目ref>.supabase.co&type=A" \
     -H "accept: application/dns-json"      # Status:3 同上
```

---

## 1. 新建项目

- 地区选 **Singapore** 或 **Tokyo**（离国内最近，延迟最低）
- 免费额度：500MB 数据库 + 1GB 存储，这个站远远用不完
- 建完记下两个值：**Project URL** 和 **anon public key**（Settings → API）

> anon key 是公开密钥，放前端是设计如此。**绝不要**换成 service_role key。

---

## 2. 建表与权限（SQL Editor 里按顺序粘贴执行）

| 顺序 | 文件 | 作用 |
| --- | --- | --- |
| 1 | `supabase/v4-security.sql` | 社区两张表 + 访问统计 + 存储桶 + 全部 RLS（幂等，可重复跑） |
| 2 | `supabase/v4-visits.sql` | 单独补访问统计（上面已含，重复跑无害） |
| 3 | `supabase/v6-qa.sql` | 孪生问答闭环：`qa_gaps` + `owner_secret` + 4 个函数 |

然后设一次口令（**只在这里设，不进仓库、不进前端**）：

```sql
-- 换成你自己的口令，至少 8 位
insert into public.owner_secret (key, value)
values ('answer_pass', '换成你的长口令')
on conflict (key) do update set value = excluded.value;
```

> 口令就是明文存在 `owner_secret` 里（表开了 RLS 且没有任何策略，
> anon/authenticated 被 `revoke`，只有 `security definer` 函数读得到）。
> 想换口令就再执行一次，`on conflict` 会覆盖。

**两个必须避开的坑**：

1. 别把 `begin` / `rollback` 写进多语句脚本 —— 整批是隐式事务，末尾的 `rollback`
   会把前面建的表一起撤掉，而且**不报错**。
2. `revoke all on function ... from anon` 收不掉权限，EXECUTE 默认授给 `PUBLIC`，
   必须写 `from public, anon, authenticated`。

---

## 3. 部署 AI 代理

函数的完整源码在 `supabase/functions/llm-proxy/index.ts`（2026-12 之后才进仓库）。

```bash
supabase login
supabase link --project-ref <新项目ref>
supabase functions deploy llm-proxy
supabase secrets set LLM_API_KEY=<模型服务的key> LLM_MODEL=<模型名>
# 可选：supabase secrets set LLM_BASE_URL=https://api.openai.com/v1
```

`LLM_BASE_URL` 只要兼容 OpenAI 的 `/chat/completions` 且支持 `stream: true` 即可
（DeepSeek、通义、Kimi、OpenRouter 都行）。

---

## 4. 改前端三处配置

| 文件 | 要改的 |
| --- | --- |
| `assets/js/supabase-config.js` | `url` + `anonKey` |
| `assets/js/ai.js` | `AI_CONFIG.endpoint` 里的项目 ref |
| `index.html`（可选） | 预连接 `<link rel="preconnect">` 里的域名 |

改完重新打包并推送：

```bash
python3 tools/build-standalone.py && cp dist/personal-page.html share.html
git add -A && git commit -m "换到新的 Supabase 项目" && git push
```

---

## 5. 验收清单

| 检查 | 期望 |
| --- | --- |
| 线上 `assets/js/supabase-config.js` | 新 ref |
| AI 问一句「这个人的专业是什么」 | 真模型回答，开头**没有**「云端服务暂时连不上」 |
| 社区打开 | 不出现「云端暂时连不上」提示条；发言能发出去 |
| 公告 → 篮球比赛 → 报名 | 提示「报名成功」，社区里出现带竖线的报名卡 |
| `qa-check.html` 第 ② 步 | 不报 `PGRST202 / Could not find the function report_gap` |
| `admin.html` | 口令能进，孪生没答上来的问题列得出来 |

> 断网/云端不可用时的正确表现：AI 用本地资料回答、社区显示上次内容并给「重试」。
> 这两条有专门的 harness（`__offline_harness.html`，13 项）守着。
