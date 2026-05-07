1️⃣ 【最终版】超漂亮 README.md（直接复制）
markdown
# 🔔 订阅管理系统
### 高颜值 | 安全登录 | Telegram 自定义时间推送
基于 Cloudflare Workers 搭建，无需服务器、0 成本运行，到期自动 TG 提醒。

---

## ✨ 功能特性
- 🔐 **密码登录保护**，私密安全
- 📅 **订阅到期自动提醒**
- ⏰ **每条订阅可设置不同提醒时间**
- 📩 **Telegram 机器人推送**
- 🎨 **现代化美化 UI**，电脑/手机自适应
- ⚡ **一键部署，无需服务器**
- 📝 支持新增 / 编辑 / 删除 订阅

---

## 🚀 一键部署（10 秒上线）
点击下方按钮，直接部署到你的 Cloudflare：

[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/GITHUBTONYFANG/subscription-helper)

---

## 📦 部署后必须配置
### 1. 绑定 KV 存储空间
- 新建 KV 命名空间：`SUBSCRIPTION_KV`
- 绑定到 Workers 变量名：`SUBSCRIPTION_KV`

### 2. 添加定时触发器（每分钟检查）
Cron 表达式：
plaintext

### 3. 默认登录账号
- 账号：`admin`
- 密码：`123456`

---

## 📌 Telegram 配置说明
1. **TG Bot Token**：@BotFather 创建机器人获取
2. **TG User ID**：@userinfobot 获取自己的 ID
3. 填入系统设置页 → 测试推送成功即可

---

## 🎯 技术栈
- Cloudflare Workers
- JavaScript / HTML / CSS
- Telegram Bot API
- Cloudflare KV 存储

---

## 📄 许可证
MIT License — 自由使用、修改、分享

---

## 💬 作者
**GitHub: [GITHUBTONYFANG](https://github.com/GITHUBTONYFANG)**
如果对你有帮助，欢迎 Star ⭐ 支持！
2️⃣ 你的专属 真正可点击 一键部署按钮
markdown
[![Deploy to Cloudflare Workers](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare
