# 面向校园社团的活动场地预约与冲突管理系统

> 班级：大数据 2 班 | 小组：伍贰伍（樊军政 `202481313733`、赖志鹏 `202481313734`、江南 `202481313609`、张林杰 `202481313641`）  
> 公网在线演示：https://campus-venue-booking.onrender.com  
> 技术栈：Node.js 22 (零第三方运行时依赖) + SQLite 3 (WAL + 数据库防重叠触发器) + React 18 + Vite 6

## 快速启动（3 步运行）

```bash
# 1. 安装前端依赖并构建静态资源（首次运行）
npm --prefix client install
npm run build

# 2. 初始化演示数据库（7个角色账号 + 8个校园场地 + 覆盖8种状态的示例预约）
npm run seed

# 3. 启动服务
npm run start         # HTTP 模式 -> http://127.0.0.1:3001
# 或 HTTPS 模式：
npm run gen-cert && npm run start:https   # -> https://127.0.0.1:3443
```

## 公网 HTTPS 发布（让所有人都能访问）

本项目已内置 `Dockerfile`、`render.yaml` 及空库自动初始化演示数据（`AUTO_SEED=1`）：
1. 将代码推送到你的 GitHub 仓库；
2. 在 **Render**（或 Railway / Zeabur）选择 **New Blueprint / Web Service** 导入该仓库；
3. 等待构建完成即可获得 `https://<你的应用名>.onrender.com` 公网链接，所有人直接打开即可演示。详细步骤见 [05-部署与运维说明.md](file:///Users/zhanglinjie/.gemini/antigravity/scratch/campus-venue-booking/docs/05-部署与运维说明.md)。

## 常用验收与运维命令

| 命令 | 说明 |
| :--- | :--- |
| `npm test` | 运行 `TC01–TC12` 及扩展边界测试（13 项自动化验收） |
| `npm run drill` | 执行 NFR05 / TC11 备份 -> 删库 -> 恢复演练并生成日志 |
| `npm run load-test` | 执行 NFR01 50 并发会话压测（50场地/500账号/10,000预约，30s快速验证） |
| `npm run load-test:full` | 执行完整 10 分钟（600s）NFR01 正式压测 |
| `npm run backup` | 执行单次 SQLite 在线热备份并生成 `.sha256` 校验 |
| `npm run pack` | 生成课程提交电子版压缩包至 `backups/` |

## 演示账号（默认密码均为 `Demo@123456`）

- `student1` / `student2` / `student3`：社团申请人
- `admin_a` / `admin_b`：场地管理员（分管不同场地）
- `dual_admin`：双角色账号（申请人 + V101/V102 场地管理员，可演示禁止自批）
- `sysadmin`：系统管理员（账号/角色/参数/不可篡改审计日志，无审批权）

## 文档索引

- [软件工程大作业说明书（总稿）](file:///Users/zhanglinjie/.gemini/antigravity/scratch/campus-venue-booking/docs/软件工程大作业说明书（总稿）.md)
- [01-系统设计说明](file:///Users/zhanglinjie/.gemini/antigravity/scratch/campus-venue-booking/docs/01-系统设计说明.md)
- [02-数据库设计说明](file:///Users/zhanglinjie/.gemini/antigravity/scratch/campus-venue-booking/docs/02-数据库设计说明.md)
- [03-接口设计文档](file:///Users/zhanglinjie/.gemini/antigravity/scratch/campus-venue-booking/docs/03-接口设计文档.md)
- [04-验收测试与实测记录](file:///Users/zhanglinjie/.gemini/antigravity/scratch/campus-venue-booking/docs/04-验收测试与实测记录.md)
- [05-部署与运维说明](file:///Users/zhanglinjie/.gemini/antigravity/scratch/campus-venue-booking/docs/05-部署与运维说明.md)
- [06-答辩PPT大纲与演示脚本](file:///Users/zhanglinjie/.gemini/antigravity/scratch/campus-venue-booking/docs/06-答辩PPT大纲与演示脚本.md)
