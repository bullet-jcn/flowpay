# FlowPay 项目约定

## 项目边界

- 这是 pnpm workspace Monorepo，当前应用是 `apps/web`，包名为 `@flowpay/web`。
- Next.js 承担前端职责。核心业务后端使用独立 Node.js + Express，数据库为 PostgreSQL；只在任务要求时开发这些部分，不在 Next.js 中另建核心支付 API。
- 优先沿用官方配置与已有实现。不要为未来需求提前增加框架、通用抽象或不相关改动。
- 修改子目录前读取其中适用的 `AGENTS.md`；`apps/web/AGENTS.md` 包含 Next.js 官方指导。

## 环境与验证

- Node.js 版本读取 `.nvmrc`，pnpm 版本读取根 `package.json` 的 `packageManager`。
- 统一使用 pnpm，在仓库根目录安装依赖，维护根目录唯一的 `pnpm-lock.yaml`。
- 创建 PR 前在根目录运行 `pnpm lint`、`pnpm typecheck`、`pnpm build`，并报告实际结果。
- 有相关自动化测试时运行它们；当前没有测试脚本，不声称测试已通过，也不为简单配置改动引入测试框架。
- UI 或交互改动需手工验证相关流程，并在 PR 中提供必要的截图或录屏。

## Git 与 PR

- 开始工作前检查 Git 状态、所在分支和远端；保护已有未提交改动，不强推或覆盖远端历史。
- 从最新 `main` 创建范围明确的分支，例如 `feat/m1-merchant-layout`、`fix/...` 或 `chore/...`。不直接在 `main` 开发新功能。
- 提交信息采用 Conventional Commits 风格，例如 `feat(web): add merchant layout` 或 `chore: configure CI workflow`。
- 提交前审查暂存区 Diff，确保没有密钥、本地环境变量、依赖目录或构建产物。
- 创建或更新 PR 描述时，读取并填写 `.github/pull_request_template.md`，保留其结构，只勾选实际完成的检查。
- 一个 PR 聚焦一个可审查的任务；必要时将大功能拆成可独立验证的增量。
- 合并前审查 Diff 与 CI 结果；使用 Squash Merge。个人开发不要求另一个人批准，也不把 Codex 辅助审查描述为多人 Peer Review。
- Commit、Push、创建 PR 和合并均遵循当前任务的授权范围；创建 PR 不代表自动合并。

## 审查与交付

- 审查以实际正确性、错误恢复、安全、性能和维护成本为依据，区分已确认问题与待验证项。
- 交付时说明改了什么、为什么、如何验证，以及剩余限制；只完成本轮任务范围。
