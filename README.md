# FlowPay

企业跨境收付款 SaaS 演示项目。V1.0 覆盖商户登录、企业权限、模拟银行 USD 收款、Ethereum Sepolia 测试网 USDC 收款及模拟 USD 结算。

## V0.9 银行 USD 演示预发

V0.9 的验收路径是商户创建收款请求、客户打开公开付款页并申报转账、商户确认模拟到账，再查看总览、资金流水并导出 CSV。页面与导出均标识模拟，统计以当前企业已确认的到账记录为准。

预发验收包括完整的创建到到账演示、部分到账、企业隔离、流水筛选与 CSV 导出。自动渠道通知、模拟结算和钱包付款沿用既定路线，分阶段交付。

## M4 Sepolia USDC 回执核验

在仓库根目录的 `.env` 中设置 `SEPOLIA_RPC_URL`，使用 Ethereum Sepolia 的 HTTP RPC。下面是一笔已完成的公开测试网转账。

```bash
pnpm --filter @flowpay/api verify:sepolia-usdc \
  0xde065773372ba36d75759af6e2318a5c7f716593ed7de02ddae9bfe95e4ca9ff \
  0x6588c789c6B6dF8f8b6B92e6433F813cc2D1D4d0 \
  2.98
```

三个参数依次是交易哈希、预期收款地址和预期 USDC 金额。返回 `matched` 表示回执中的成功转账匹配，返回 `no-matching-transfer` 表示未找到匹配的转账。这个命令用于只读核验测试网回执。

在商户端创建收款时选择「测试网 USDC → 模拟 USD」，填入您可控制的测试钱包地址，可用于多张收款单。请从对应的客户付款链接发起转账，钱包会附带公开的收款单编号。Express 核对交易中的编号和链上回执，并在第二个区块到来后记录到账。测试环境默认通过 PublicNode 读取 Sepolia，可用 `SEPOLIA_RPC_URL` 指定节点。

链上到账后，商户详情会展示对应的模拟 USD 结算。演示汇率为 1:1，商户承担 0.5% 手续费。例如 1,000 USDC 对应 1,000.00 USD 结算总额、5.00 USD 手续费和 995.00 USD 净结算。

资金总览分别汇总已确认的模拟银行 USD 与测试网 USDC，USDC 对应的模拟 USD 净结算独立汇总。资金流水按确认到账时间筛选，CSV 保留原始到账币种及金额，并分别列出模拟结算币种和净额。

[V1.0 发布手册](docs/release-v1.md) 记录独立部署演练、演示账号初始化、健康检查和发布验收范围。

## 目录与职责

```text
flowpay/
├── .github/
│   ├── pull_request_template.md # PR 描述模板
│   └── workflows/ci.yml        # GitHub Actions 基础检查
├── apps/
│   ├── web/               # Next.js 前端，使用 src/app 的 App Router
│   └── api/               # Express API，使用 Prisma 与 PostgreSQL
├── AGENTS.md              # Codex 在本项目的工作约定
├── package.json          # 工作区命令、Node.js 版本范围与 pnpm 版本
├── pnpm-workspace.yaml   # 工作区包范围及依赖安装设置
├── pnpm-lock.yaml        # 整个仓库唯一的依赖锁文件
├── .nvmrc                # 本次使用的 Node.js 版本
└── .gitignore            # 忽略依赖、构建产物及本地环境变量等
```

核心业务后端使用独立的 Node.js + Express 和 PostgreSQL。Next.js 承担前端职责。

## 环境与安装

- Node.js：本次使用 `24.18.0`，根目录 `engines` 限定为 `24.x`。
- pnpm：`12.23.0`，由根目录 `packageManager` 固定。
- 前端由官方 `create-next-app@16.4.6` 的 `app-tw` 模板生成。

安装好 Node.js 后，在仓库根目录执行：

```bash
# 使用 nvm 时，先运行 nvm use。
corepack enable pnpm
pnpm install --frozen-lockfile
```

统一使用 pnpm；依赖安装在仓库根目录执行。脚手架使用了 `--skip-install` 和 `--disable-git`，仅保留根目录的 Git 仓库与锁文件。

## 常用命令

以下命令均在仓库根目录执行：

```bash
pnpm dev        # 启动前端开发服务器，默认 http://localhost:3000
pnpm typecheck  # 先生成 Next.js 路由类型，再执行 tsc --noEmit
pnpm lint       # 运行 ESLint
pnpm test       # 运行金额输入与显示的单元测试
pnpm build      # 生产构建
pnpm start      # 启动已构建的生产版本，需先执行 pnpm build
```

`dev` 和 `start` 定位到 `@flowpay/web`。工作区的检查和构建命令执行各包提供的对应脚本。

## API 集成测试

首次运行时，在本地 PostgreSQL 中建立独立测试库。以下命令假设仓库根目录已配置 Docker Compose 所需的 `.env`。

```bash
docker compose up -d --wait postgres
docker compose exec postgres sh -c 'createdb -U "$POSTGRES_USER" flowpay_test'
```

在根目录 `.env` 增加 `FLOWPAY_TEST_DATABASE_URL`，沿用本地 `DATABASE_URL` 的连接信息，将数据库名改成 `flowpay_test`。保留原来的 `DATABASE_URL` 供开发服务使用。

```bash
pnpm test:integration
```

测试会应用仓库迁移，启动临时 Express 服务，验证真实登录、收款请求持久化、幂等、分页和企业隔离，结束时清理本轮测试记录。

## 前端关键配置

- `apps/web/package.json`：前端依赖及运行脚本。
- `apps/web/tsconfig.json`：开启严格类型检查，并将 `@/*` 映射到 `src/*`。
- `apps/web/eslint.config.mjs`：官方 Next.js Core Web Vitals 与 TypeScript 规则。Lint 单独运行。
- `apps/web/next.config.ts`：保留脚手架默认的 Turbopack 配置，包括 Tailwind CSS 加载规则。
- `apps/web/src/app/globals.css`：Tailwind CSS 入口和模板默认样式。
- `pnpm-workspace.yaml`：注册 `apps/*`，并保留脚手架生成的 `allowBuilds` 设置，禁用 `sharp` 和 `unrs-resolver` 的安装构建脚本。

模板使用 `next/font/google` 加载 Geist 字体，开发时首次编译及生产构建需要能访问字体服务。未加入状态管理、组件库、ORM 或额外构建编排工具。

M0 基线已提交到 `main`，后续通过独立分支和 PR 迭代。

## 开发协作流程

每轮按「明确任务 → 技术设计 → 功能分支 → 编码与验证 → PR → 审查与 CI → Squash Merge」推进。简单任务可直接在 PR 中说明设计，无需另建文档。

```bash
git switch main
git pull --ff-only
git switch -c feat/m1-merchant-layout
# 完成改动并运行 pnpm lint、pnpm typecheck、pnpm build。
# 审查 Diff 后提交、推送，再创建面向 main 的 PR。
```

- 一个 PR 聚焦一个可审查的任务，提交信息使用 `feat`、`fix`、`refactor`、`test`、`chore`、`docs` 等前缀。
- PR 描述写清目的、改动、设计取舍、验证结果和风险。相关测试尚未配置或手工验证不适用时如实注明。
- 自己审查 Diff，使用 Codex 辅助审查，并检查 GitHub CI 结果后再合并。优先使用 Squash Merge。
- `AGENTS.md` 给 Codex 提供项目约定；PR 模板用于创建 PR 时预填正文，不影响 `git commit`。模板合入默认分支后，后续 PR 才会自动使用；首次添加模板的 PR 手动按模板填写。

### CI 如何运行

`.github/workflows/ci.yml` 在面向 `main` 的 PR 创建或更新时，以及推送到 `main` 后运行，也支持手动触发。

单个 `Quality checks` job 在 Ubuntu 上读取 `.nvmrc` 安装 Node.js，从根 `package.json` 的 `packageManager` 安装 pnpm，然后依次执行：

```bash
pnpm install --frozen-lockfile
pnpm lint
pnpm typecheck
pnpm test
pnpm test:integration
pnpm build
```

Action 使用完整提交号固定。pnpm 缓存按锁文件复用，同一 PR 的新提交会取消旧检查。集成测试使用 GitHub Actions 为该任务启动的临时 PostgreSQL 17 容器。

### main 分支保护

仓库所有者可在 GitHub Settings → Branches（或 Rules → Rulesets）要求通过 PR 合并，并将 `Quality checks` 设为必需检查。个人开发将必需批准人数设为 `0`，保留禁止强推和删除主分支的限制。

这些保护属于 GitHub 仓库设置，提交 YAML 本身不会启用保护。功能可用性取决于仓库可见性、GitHub 方案和管理权限；实际是否启用应以 GitHub 设置为准。

## 第一阶段验证（2026-11-30）

- 开发服务器能够启动，默认首页与编译后的 Tailwind CSS 均返回 HTTP 200。
- `pnpm typecheck`、`pnpm lint` 和 `pnpm build` 通过。
- `pnpm install --frozen-lockfile --offline` 在可访问已安装依赖缓存的环境中通过。
- 只有根目录一个 Git 仓库、一个 workspace 配置和一个锁文件；M0 验收时尚未创建首次提交。

安装时 pnpm 提示官方模板使用的 ESLint `9.39.5` 已弃用。本次保留脚手架的 `^9` 依赖范围；后续应结合 Next.js 官方模板更新评估主版本升级。

## 项目技术方案

[前端技术设计方案 V0.1](docs/frontend-technical-design-v0.1.md) 记录总体架构、路由、数据与状态管理、API 契约及测试计划，具体技术细节仍需联合评审；[第 10 节开发路线](docs/frontend-technical-design-v0.1.md#10-开发路线冻结版) 的 M0～M4 编号与目标已冻结。M1-A～M1-D 为 M1 内部任务，不单独升级为新里程碑，一个任务可对应一个或多个 PR。

M1-B 包含前端登录与企业上下文、Express、PostgreSQL、Session、公司及成员关系、RBAC 和相关权限验证，是前后端与数据库共同参与的任务。当前完成情况见 [M1-A 交付与验收记录](docs/m1-layout.md)。[Figma 设计参考](docs/figma-design-reference.md) 保存设计文件、画板链接及待确认事项；后续按明确任务逐步实施。
