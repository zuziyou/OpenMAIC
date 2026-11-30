# 参与芯智觉醒开发

芯智觉醒是面向教学与学习的 AI 伴学项目。本仓库承载学习工作台、课程、账号与权限、模型接入和 Skill 等功能。适合直接修复的缺陷和文档改动可以提交 Pull Request。涉及需求或验收标准的变更，先通过已有项目协作渠道和维护者对齐范围。

## 本地开发

使用 Node.js 22.19.0 或更新版本、pnpm 10.28.0 和 PostgreSQL 16。使用仓库自带的本地数据库时需要 Docker。已有独立的开发数据库时，可直接配置其连接串。

```bash
git clone https://github.com/zuziyou/seai-learning-companion.git
cd seai-learning-companion
pnpm install
cp .env.example .env.local
pnpm db:up
```

按 [`.env.example`](.env.example) 设置 `DATABASE_URL`，然后运行 `pnpm dev`。使用自备数据库时可跳过 `pnpm db:up`。需要模型和账号联调时，使用维护者提供的测试服务和凭据。真实密钥和连接信息保存在本地环境文件或服务端密钥管理中。

## 提交改动

1. 从默认分支 `main` 创建功能分支，可使用 `feat/`、`fix/` 或 `docs/` 前缀。
2. 将改动限制在当前任务。涉及已确认的需求或样稿时，按对应需求与验收标准实现。
3. 向本仓库的 `main` 提交 [Pull Request](https://github.com/zuziyou/seai-learning-companion/pulls)。说明改动原因、影响范围和验证结果。有任务编号时附上对应 FR 或 Issue。
4. 页面改动附截图或录屏。接口、模型和数据改动附脱敏测试证据，记录尚未验证的路径。

反馈普通缺陷时，请注明发现问题的版本、浏览器或运行环境、账号角色、操作步骤、预期与实际结果。发现安全问题请按 [安全报告说明](SECURITY.md) 私下提交。

## 验证

代码改动建议先运行相关测试，再按影响范围运行以下检查。涉及登录、课程入口、资料上传或 Skill 的改动，请验证对应账号和权限下的实际操作。

```bash
pnpm test
pnpm exec tsc --noEmit
pnpm lint
```

需要验证浏览器流程时，可运行 `pnpm test:e2e`。使用隔离开发数据库、测试账号和合成素材。遇到需要真实模型调用或课程原件的验证时，使用项目已授权的环境和素材。

新增或变更配置项时，同步更新 [`.env.example`](.env.example)，说明用途及生效时机，示例使用占位值。涉及模型提供方的改动，请记录实际使用的协议和验证方式。

## Changing a Published Package

如果改动会进入对外发布的工作区包，请在同一 PR 中更新包的 `package.json` 版本。涉及不兼容变更时，说明已有使用方的影响和迁移方式。[版本检查脚本](scripts/check-package-version-bumps.mjs)

## 许可证

本仓库使用 [MIT 许可证](LICENSE)。提交外部素材或依赖时，请保留适用的许可证及署名。
