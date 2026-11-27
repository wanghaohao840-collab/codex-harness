# Codex Harness (`Codex Monitor`)

面向 **Google Antigravity** 与 **OpenAI Codex** 的双平台显式 Harness 与对话式单向实时监控插件。

它将多 Agent 协作中的隐式提示词约定收敛为**可执行、可监控、可审计**的工程框架：

- **Antigravity 右侧边栏 MCP App（Codex Monitor）**：原生注册 `aux_pane` 右侧辅栏与 `global` 左侧插件入口，以 **Antigravity（右侧派单气泡）↔ Codex（左侧执行进度卡 + 对话答复气泡）** 形式单向实时监控本机 `~/.codex/sessions/` 全部会话与显式派单任务。
- **Codex Marketplace 原生插件**：本仓库即标准 Codex Marketplace，可直接通过 `codex plugin marketplace add` + `codex plugin add` 一键安装到 Codex CLI / Codex Desktop，共享同一份路由、任务包与范围门禁台账。

---

## 核心特性

1. **双边对话式单向实时监控（Antigravity ↔ Codex）**
   - 左侧按工作区自动分组折叠的项目会话树，支持搜索、运行状态灯与父子代理跳转；
   - 右侧呈现清晰的「第 N 轮派单」暖色气泡（自动折叠超长派单并附 `STRICT SCOPE` 白名单标签）与 Codex 响应列（精简可折叠执行进度卡 + `$ cmd` 退出码/耗时 + Unified Diff 查看 + 安全 Markdown 对话答复）；
   - 自动过滤 `/root` 心跳噪音与原始星号，历史轮次自动收起、超长步骤首尾精简预览，支持「实时同步」与「自动跟随」。
2. **显式模型与风险路由引擎（映射 `AGENTS.md`）**
   - `implement_transaction` → `gpt-6.2-sol (high)`；
   - `implement_general` → `gpt-6.2-sol (medium)`，涉及归属校验 / 并发竞争 / 跨存储 / 高复杂度自动升级 `high`；
   - `review_concurrency`（租约过期、旧 Worker 拒写、跨存储一致性、回退安全）→ 强制 `gpt-6.2-astra (high)` 且锁定 `read-only` 沙箱；
   - `chore` → 优先 `luna (high)`，环境不可用时显式回退 `gpt-6.2-sol (medium)` 并记录原因。
3. **任务包门禁与改动范围白名单审计**
   - 自动扫描目标仓库 `docs/agent-workflow/task-packets/`，解析 `REVIEW.md`、`FINAL_INTEGRATION_REVIEW.md` 与 `depends-on` 依赖就绪状态；
   - 派单前强制校验路径不穿越工作区且不含 `.env` / `auth.json` 等敏感文件；派单后对比 Git 变更与 `FileChange` 事件，越界修改即时告警 `scope_violation`。

---

## 快速安装

### 环境要求

- Python ≥ 3.10（依赖 `pydantic>=2.0`）
- 本机已安装并登录 OpenAI Codex CLI（`codex login`）
- （可选）Node.js ≥ 20，仅在需要自行修改并重新编译前端 UI 时使用（仓库已附带预编译的单文件 `codex_harness/ui/dist/index.html`）

### 方式一：在 Codex（CLI / Desktop）通过 Marketplace 一键安装

```powershell
# 1. 添加本仓库为 Codex Marketplace 源
codex plugin marketplace add wanghaohao840-collab/codex-harness

# 2. 安装并启用 codex-harness 插件
codex plugin add codex-harness@codex-harness-marketplace
```

安装后新开 Codex 会话即可调用 `codex_route_policy`、`codex_list_task_packets`、`codex_dispatch`、`codex_dispatch_status`、`codex_verify_scope`、`codex_cancel_dispatch` 及 `$codex-harness` 技能。

### 方式二：在 Antigravity 中安装右侧边栏监控插件（Codex Monitor）

```powershell
git clone https://github.com/wanghaohao840-collab/codex-harness.git
cd codex-harness
pip install -e .

# 一键部署到 ~/.gemini/config/plugins/codex-harness/
# 通过 --workspace 指定你要监控和派单的目标仓库路径
python -m codex_harness.install_plugin --workspace /path/to/your/project
```

部署完成后无需重启 Antigravity：
- 在右侧辅栏点击 **`+`** → 选择 **`Codex Monitor`**；
- 或在左侧「扩展插件」栏点击 **`Codex Monitor`**。

---

## 仓库结构

```text
codex-harness/
├── .agents/plugins/marketplace.json   # Codex Marketplace 源清单
├── docs/codex-delegation.md           # 显式派单与门禁契约文档
├── codex_harness/
│   ├── .codex-plugin/plugin.json      # Codex 原生插件元数据
│   ├── .mcp.json                      # Codex 插件 MCP 配置
│   ├── api/mcp_server.py              # 标准 stdio JSON-RPC 2.0 MCP 服务 + ui:// 资源
│   ├── model/entities.py              # 领域角色、任务类别、沙箱与门禁枚举
│   ├── schema/contracts.py            # Pydantic v2 数据契约
│   ├── repository/                    # Codex JSONL 会话缓存、任务包与派单原子仓储
│   ├── service/                       # 路由、范围审计、codex exec 异步派单与监控聚合
│   ├── scripts/launch_codex_mcp.py    # 跨目录可移植 Codex MCP 启动器
│   ├── plugin_assets/                 # Antigravity plugin.json、规则、技能与图标
│   ├── skills/codex-harness/SKILL.md  # 协同工作流技能
│   ├── ui/                            # React + TypeScript + @modelcontextprotocol/ext-apps 单文件前端
│   └── install_plugin.py              # Antigravity 本地插件一键同步/安装脚本
├── tests/test_codex_harness.py        # 全链路单元测试
├── pyproject.toml
└── LICENSE
```

---

## 本地开发与验证

```powershell
# 1. 运行后端与 MCP 协议测试
pytest -q tests/test_codex_harness.py

# 2. 修改前端 UI 后重新编译单文件 MCP App
cd codex_harness/ui
npm install
npm run build
cd ../..

# 3. 同步最新构建产物到本机 Antigravity 插件目录
python -m codex_harness.install_plugin --workspace /path/to/your/project
```

## License

[MIT](./LICENSE)
