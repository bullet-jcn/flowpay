# FlowPay

企业跨境收付款 SaaS。当前只完成第一阶段工程初始化，前端保留官方默认页面。

## 目录与职责

```text
flowpay/
├── apps/
│   └── web/               # Next.js 前端，使用 src/app 的 App Router
├── package.json          # 工作区命令、Node.js 版本范围与 pnpm 版本
├── pnpm-workspace.yaml   # 工作区包范围及依赖安装设置
├── pnpm-lock.yaml        # 整个仓库唯一的依赖锁文件
├── .nvmrc                # 本次使用的 Node.js 版本
└── .gitignore            # 忽略依赖、构建产物及本地环境变量等
```

后续核心业务后端采用独立 Node.js + Express，数据库采用 PostgreSQL。本阶段不创建后端、数据库接入或支付 API；Next.js 承担前端职责。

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
pnpm build      # 生产构建
pnpm start      # 启动已构建的生产版本，需先执行 pnpm build
```

`dev` 和 `start` 定位到 `@flowpay/web`；其余检查及构建命令递归执行工作区包的对应脚本。目前只有 `apps/web` 一个应用。

## 前端关键配置

- `apps/web/package.json`：前端依赖及运行脚本。
- `apps/web/tsconfig.json`：开启严格类型检查，并将 `@/*` 映射到 `src/*`。
- `apps/web/eslint.config.mjs`：官方 Next.js Core Web Vitals 与 TypeScript 规则。Lint 单独运行。
- `apps/web/next.config.ts`：保留脚手架默认的 Turbopack 配置，包括 Tailwind CSS 加载规则。
- `apps/web/src/app/globals.css`：Tailwind CSS 入口和模板默认样式。
- `pnpm-workspace.yaml`：注册 `apps/*`，并保留脚手架生成的 `allowBuilds` 设置，禁用 `sharp` 和 `unrs-resolver` 的安装构建脚本。

模板使用 `next/font/google` 加载 Geist 字体，开发时首次编译及生产构建需要能访问字体服务。未加入状态管理、组件库、ORM 或额外构建编排工具。

Git 仓库已初始化，首次提交留待人工检查后创建。

## 第一阶段验证（2026-11-30）

- 开发服务器能够启动，默认首页与编译后的 Tailwind CSS 均返回 HTTP 200。
- `pnpm typecheck`、`pnpm lint` 和 `pnpm build` 通过。
- `pnpm install --frozen-lockfile --offline` 在可访问已安装依赖缓存的环境中通过。
- 只有根目录一个 Git 仓库、一个 workspace 配置和一个锁文件；没有 Git 提交。

安装时 pnpm 提示官方模板使用的 ESLint `9.39.5` 已弃用。本次保留脚手架的 `^9` 依赖范围；后续应结合 Next.js 官方模板更新评估主版本升级。
