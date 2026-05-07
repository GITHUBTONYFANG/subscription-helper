// 订阅管理系统 - TG推送 + 自定义提醒时间 + 高颜值UI
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const kv = env.SUBSCRIPTION_KV;

    const isLoginPage = url.pathname === "/login" || url.pathname === "/api/login";
    if (!isLoginPage) {
      const isLogin = await checkLogin(request, kv);
      if (!isLogin) {
        return Response.redirect(new URL("/login", request.url), 302);
      }
    }

    if (url.pathname === "/login") {
      return new Response(renderLoginPage(), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/api/login") {
      try {
        const { username, password } = await request.json();
        const config = JSON.parse(await kv.get("system_config") || "{}");
        const sysUser = config.username || "admin";
        const sysPwd = config.password || "123456";

        if (username === sysUser && password === sysPwd) {
          const loginToken = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
          await kv.put(`login_${loginToken}`, "valid", { expirationTtl: 86400 });
          const cookie = `login_token=${loginToken}; max-age=86400; path=/; HttpOnly; Secure`;
          return Response.json({ code: 200, msg: "登录成功" }, {
            headers: { "Set-Cookie": cookie }
          });
        } else {
          return Response.json({ code: 401, msg: "账号或密码错误！" });
        }
      } catch (err) {
        return Response.json({ code: 500, msg: "登录失败：" + err.message });
      }
    }

    if (url.pathname === "/") {
      const subs = await getAllSubscriptions(kv);
      return new Response(renderIndexPage(subs), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/settings") {
      const config = JSON.parse(await kv.get("system_config") || "{}");
      return new Response(renderSettingsPage(config), {
        headers: { "Content-Type": "text/html; charset=utf-8" },
      });
    }

    if (url.pathname === "/api/save-config") {
      try {
        const config = await request.json();
        const oldConfig = JSON.parse(await kv.get("system_config") || "{}");
        if (!config.password) {
          config.password = oldConfig.password;
        }
        await kv.put("system_config", JSON.stringify(config));
        const { keys } = await kv.list({ prefix: "login_" });
        for (const key of keys) {
          await kv.delete(key.name);
        }
        return Response.json({ code: 200, msg: "保存成功！请重新登录" });
      } catch (err) {
        return Response.json({ code: 500, msg: "保存失败：" + err.message });
      }
    }

    if (url.pathname === "/api/save-sub") {
      try {
        const { id, name, type, expireTime, remindDays, remindTime, status = "启用" } = await request.json();
        if (!name || !type || !expireTime || !remindDays) {
          return Response.json({ code: 400, msg: "请填写完整信息！" });
        }
        const subId = id || Date.now().toString();
        const sub = { id: subId, name, type, expireTime, remindDays: Number(remindDays), remindTime, status };
        await kv.put(`sub_${subId}`, JSON.stringify(sub));
        return Response.json({ code: 200, msg: "保存成功！" });
      } catch (err) {
        return Response.json({ code: 500, msg: "保存失败：" + err.message });
      }
    }

    if (url.pathname === "/api/delete-sub") {
      try {
        const { id } = await request.json();
        await kv.delete(`sub_${id}`);
        return Response.json({ code: 200, msg: "删除成功！" });
      } catch (err) {
        return Response.json({ code: 500, msg: "删除失败：" + err.message });
      }
    }

    if (url.pathname === "/api/test-tg") {
      try {
        const { tgToken, tgUserId } = await request.json();
        if (!tgToken || !tgUserId) {
          return Response.json({ code: 400, msg: "TG Token/ID 不能为空！" });
        }
        const response = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            chat_id: tgUserId,
            text: "✅ 测试成功！订阅提醒正常运行",
            parse_mode: "Markdown"
          })
        });
        const result = await response.json();
        if (result.ok) {
          return Response.json({ code: 200, msg: "✅ TG 测试成功！" });
        } else {
          return Response.json({ code: 500, msg: "失败：" + result.description });
        }
      } catch (e) {
        return Response.json({ code: 500, msg: "失败：" + e.message });
      }
    }

    if (url.pathname === "/logout") {
      const cookie = request.headers.get("Cookie") || "";
      const m = cookie.match(/login_token=([^;]+)/);
      if (m) {
        await kv.delete(`login_${m[1]}`);
      }
      return new Response("", {
        status: 302,
        headers: {
          "Set-Cookie": "login_token=; path=/; max-age=0",
          "Location": "/login"
        }
      });
    }

    return new Response("404", { status: 404 });
  },

  async scheduled(event, env, ctx) {
    await checkAllSubscriptions(env.SUBSCRIPTION_KV);
  }
};

// ========== 工具函数 ==========
async function checkLogin(request, kv) {
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(/login_token=([^;]+)/);
  if (!m) return false;
  return await kv.get(`login_${m[1]}`) === "valid";
}

async function getAllSubscriptions(kv) {
  const list = [];
  const { keys } = await kv.list({ prefix: "sub_" });
  for (const k of keys) {
    const s = JSON.parse(await kv.get(k.name));
    const now = new Date();
    const exp = new Date(s.expireTime);
    s.isExpired = exp < now;
    s.remainingDays = s.isExpired ? -1 : Math.ceil((exp - now) / 86400000);
    list.push(s);
  }
  return list;
}

async function sendTG(botToken, userId, title, text) {
  try {
    await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: userId, text: `${title}\n\n${text}`, parse_mode: "Markdown" })
    });
  } catch (e) {}
}

async function checkAllSubscriptions(kv) {
  const cfg = JSON.parse(await kv.get("system_config") || "{}");
  const tgToken = cfg.tgToken;
  const tgUserId = cfg.tgUserId;
  if (!tgToken || !tgUserId) return;

  const subs = await getAllSubscriptions(kv);
  for (const s of subs) {
    if (s.status !== "启用") continue;

    const exp = new Date(s.expireTime);
    const remindDate = new Date(exp);
    remindDate.setDate(remindDate.getDate() - s.remindDays);
    const today = new Date();

    const isMatch = today.getFullYear() === remindDate.getFullYear() &&
                    today.getMonth() === remindDate.getMonth() &&
                    today.getDate() === remindDate.getDate();

    if (isMatch && !s.isExpired) {
      const time = s.remindTime || "09:00";
      const [h, m] = time.split(":");
      const now = new Date();
      if (now.getHours() != h || now.getMinutes() != m) continue;

      const text = `🔔 订阅提醒\n名称：${s.name}\n类型：${s.type}\n到期：${s.expireTime}\n剩余：${s.remainingDays}天`;
      await sendTG(tgToken, tgUserId, "到期提醒", text);
    }
  }
}

// ========== 美化后页面 ==========
function renderLoginPage() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>订阅管理系统 - 登录</title>
<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
  font-family: 'Microsoft YaHei', Arial, sans-serif;
}
body {
  background: #f5f7fa;
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  padding: 20px;
}
.login-container {
  background: white;
  padding: 40px;
  border-radius: 12px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.08);
  width: 100%;
  max-width: 400px;
}
.login-title {
  text-align: center;
  font-size: 24px;
  color: #333;
  margin-bottom: 30px;
  font-weight: 600;
}
.form-group {
  margin-bottom: 20px;
}
.form-input {
  width: 100%;
  padding: 14px 16px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  font-size: 16px;
  transition: border-color 0.3s;
}
.form-input:focus {
  outline: none;
  border-color: #1677ff;
  box-shadow: 0 0 0 2px rgba(22, 119, 255, 0.1);
}
.login-btn {
  width: 100%;
  padding: 14px;
  background: #1677ff;
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 500;
  cursor: pointer;
  transition: background 0.3s;
}
.login-btn:hover {
  background: #0958d9;
}
.error-msg {
  color: #ff4d4f;
  text-align: center;
  margin-top: 10px;
  font-size: 14px;
}
</style>
</head>
<body>
<div class="login-container">
  <h2 class="login-title">订阅管理系统</h2>
  <div class="form-group">
    <input type="text" id="user" class="form-input" placeholder="请输入账号（默认admin）" autocomplete="off">
  </div>
  <div class="form-group">
    <input type="password" id="pwd" class="form-input" placeholder="请输入密码（默认123456）" autocomplete="off">
  </div>
  <button class="login-btn" onclick="go()">登录</button>
  <div class="error-msg" id="error"></div>
</div>
<script>
async function go(){
  const u = document.getElementById('user').value.trim();
  const p = document.getElementById('pwd').value.trim();
  const error = document.getElementById('error');
  
  if (!u || !p) {
    error.textContent = "账号和密码不能为空！";
    return;
  }
  
  try {
    const r = await fetch('/api/login', {
      method: 'POST',
      body: JSON.stringify({username: u, password: p}),
      headers: {'Content-Type': 'application/json'}
    });
    const d = await r.json();
    if (d.code === 200) {
      location.href = '/';
    } else {
      error.textContent = d.msg;
    }
  } catch (err) {
    error.textContent = "登录失败：" + err.message;
  }
}
</script>
</body>
</html>`;
}

function renderIndexPage(subs) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>订阅管理系统</title>
<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
  font-family: 'Microsoft YaHei', Arial, sans-serif;
}
body {
  background: #f5f7fa;
  color: #333;
}
/* 顶部导航 */
.header {
  background: white;
  padding: 16px 24px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.06);
  display: flex;
  justify-content: space-between;
  align-items: center;
  position: sticky;
  top: 0;
  z-index: 100;
}
.header-title {
  font-size: 20px;
  font-weight: 600;
  color: #1677ff;
}
.header-nav a {
  color: #666;
  text-decoration: none;
  margin-left: 24px;
  font-size: 14px;
  transition: color 0.3s;
}
.header-nav a:hover {
  color: #1677ff;
}
/* 主容器 */
.container {
  max-width: 1200px;
  margin: 24px auto;
  padding: 0 24px;
}
/* 按钮样式 */
.btn {
  padding: 8px 16px;
  border-radius: 8px;
  border: none;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s;
}
.btn-primary {
  background: #1677ff;
  color: white;
}
.btn-primary:hover {
  background: #0958d9;
}
.btn-danger {
  background: #ff4d4f;
  color: white;
  padding: 6px 12px;
  font-size: 13px;
}
.btn-danger:hover {
  background: #ff1f1f;
}
.btn-edit {
  background: #52c41a;
  color: white;
  padding: 6px 12px;
  font-size: 13px;
  margin-right: 8px;
}
.btn-edit:hover {
  background: #389e0d;
}
/* 表格样式 */
.sub-table {
  width: 100%;
  border-collapse: collapse;
  background: white;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 2px 12px rgba(0,0,0,0.04);
  margin-top: 16px;
}
.sub-table th {
  background: #f8f9fa;
  padding: 16px;
  text-align: left;
  font-size: 14px;
  color: #666;
  font-weight: 500;
}
.sub-table td {
  padding: 16px;
  border-top: 1px solid #f0f0f0;
  font-size: 14px;
}
.sub-table tr:hover {
  background: #fafafa;
}
.expired {
  color: #ff4d4f;
  font-weight: 500;
}
.normal {
  color: #52c41a;
}
/* 弹窗样式 */
.modal {
  display: none;
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(0,0,0,0.5);
  z-index: 1000;
  justify-content: center;
  align-items: center;
}
.modal-box {
  background: white;
  padding: 24px;
  border-radius: 12px;
  width: 100%;
  max-width: 500px;
  box-shadow: 0 4px 20px rgba(0,0,0,0.15);
}
.modal-title {
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 20px;
  color: #333;
}
.modal-form-group {
  margin-bottom: 16px;
}
.modal-input {
  width: 100%;
  padding: 12px 16px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  font-size: 14px;
  transition: border-color 0.3s;
}
.modal-input:focus {
  outline: none;
  border-color: #1677ff;
  box-shadow: 0 0 0 2px rgba(22, 119, 255, 0.1);
}
.modal-btn-group {
  display: flex;
  justify-content: flex-end;
  margin-top: 24px;
  gap: 12px;
}
.btn-cancel {
  background: #f0f0f0;
  color: #666;
}
.btn-cancel:hover {
  background: #e0e0e0;
}
/* 空数据样式 */
.empty-data {
  text-align: center;
  padding: 60px 20px;
  color: #999;
  font-size: 16px;
}
</style>
</head>
<body>
<!-- 顶部导航 -->
<div class="header">
  <div class="header-title">订阅管理系统</div>
  <div class="header-nav">
    <a href="/">首页</a>
    <a href="/settings">系统设置</a>
    <a href="/logout" onclick="return confirm('确定退出登录吗？')">退出登录</a>
  </div>
</div>

<!-- 主内容 -->
<div class="container">
  <button class="btn btn-primary" onclick="modal()">+ 添加订阅</button>
  
  <!-- 订阅表格 -->
  <table class="sub-table">
    <thead>
      <tr>
        <th>订阅名称</th>
        <th>订阅类型</th>
        <th>到期时间</th>
        <th>提前提醒</th>
        <th>提醒时间</th>
        <th>剩余天数</th>
        <th>操作</th>
      </tr>
    </thead>
    <tbody>
      ${subs.length > 0 ? subs.map(s => `
        <tr>
          <td>${s.name}</td>
          <td>${s.type}</td>
          <td>${s.expireTime}</td>
          <td>${s.remindDays}天</td>
          <td>${s.remindTime || '09:00'}</td>
          <td class="${s.isExpired ? 'expired' : 'normal'}">
            ${s.isExpired ? '已过期' : `${s.remainingDays}天`}
          </td>
          <td>
            <button class="btn btn-edit" onclick="edit('${s.id}')">编辑</button>
            <button class="btn btn-danger" onclick="del('${s.id}')">删除</button>
          </td>
        </tr>
      `).join('') : `
        <tr>
          <td colspan="7" class="empty-data">暂无订阅数据，点击"添加订阅"创建第一条订阅吧～</td>
        </tr>
      `}
    </tbody>
  </table>
</div>

<!-- 弹窗 -->
<div class="modal" id="m">
  <div class="modal-box">
    <h3 class="modal-title" id="tt">添加订阅</h3>
    <input type="hidden" id="id">
    
    <div class="modal-form-group">
      <input type="text" id="name" class="modal-input" placeholder="请输入订阅名称（必填）">
    </div>
    
    <div class="modal-form-group">
      <input type="text" id="type" class="modal-input" placeholder="请输入订阅类型（必填）">
    </div>
    
    <div class="modal-form-group">
      <input type="date" id="exp" class="modal-input" placeholder="请选择到期时间（必填）">
    </div>
    
    <div class="modal-form-group">
      <input type="number" id="days" class="modal-input" placeholder="提前提醒天数（必填，例：3）" min="0">
    </div>
    
    <div class="modal-form-group">
      <input type="time" id="remindTime" class="modal-input" placeholder="提醒具体时间（默认09:00）">
    </div>
    
    <div class="modal-btn-group">
      <button class="btn btn-cancel" onclick="cmod()">取消</button>
      <button class="btn btn-primary" onclick="save()">保存</button>
    </div>
  </div>
</div>

<script>
const subs = ${JSON.stringify(subs)};

// 打开弹窗
function modal() {
  document.getElementById('m').style.display = 'flex';
  document.getElementById('tt').innerText = '添加订阅';
  document.getElementById('id').value = '';
  document.getElementById('name').value = '';
  document.getElementById('type').value = '';
  document.getElementById('exp').value = '';
  document.getElementById('days').value = '';
  document.getElementById('remindTime').value = '';
}

// 关闭弹窗
function cmod() {
  document.getElementById('m').style.display = 'none';
}

// 保存订阅
async function save() {
  const d = {
    id: document.getElementById('id').value,
    name: document.getElementById('name').value.trim(),
    type: document.getElementById('type').value.trim(),
    expireTime: document.getElementById('exp').value,
    remindDays: document.getElementById('days').value,
    remindTime: document.getElementById('remindTime').value
  };
  
  // 校验必填项
  if (!d.name || !d.type || !d.expireTime || !d.remindDays) {
    alert('请填写所有必填项！');
    return;
  }
  
  try {
    const r = await fetch('/api/save-sub', {
      method: 'POST',
      body: JSON.stringify(d),
      headers: {'Content-Type': 'application/json'}
    });
    const j = await r.json();
    alert(j.msg);
    if (j.code === 200) {
      location.reload();
      cmod();
    }
  } catch (err) {
    alert('保存失败：' + err.message);
  }
}

// 删除订阅
async function del(id) {
  if (!confirm('确定删除该订阅吗？删除后无法恢复！')) return;
  try {
    const r = await fetch('/api/delete-sub', {
      method: 'POST',
      body: JSON.stringify({id}),
      headers: {'Content-Type': 'application/json'}
    });
    const j = await r.json();
    alert(j.msg);
    if (j.code === 200) location.reload();
  } catch (err) {
    alert('删除失败：' + err.message);
  }
}

// 编辑订阅
function edit(id) {
  const s = subs.find(x => x.id === id);
  if (!s) return;
  
  document.getElementById('m').style.display = 'flex';
  document.getElementById('tt').innerText = '编辑订阅';
  document.getElementById('id').value = s.id;
  document.getElementById('name').value = s.name;
  document.getElementById('type').value = s.type;
  document.getElementById('exp').value = s.expireTime;
  document.getElementById('days').value = s.remindDays;
  document.getElementById('remindTime').value = s.remindTime || '';
}
</script>
</body>
</html>`;
}

function renderSettingsPage(cfg) {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>系统设置 - 订阅管理系统</title>
<style>
* {
  margin: 0;
  padding: 0;
  box-sizing: border-box;
  font-family: 'Microsoft YaHei', Arial, sans-serif;
}
body {
  background: #f5f7fa;
  color: #333;
}
.header {
  background: white;
  padding: 16px 24px;
  box-shadow: 0 2px 8px rgba(0,0,0,0.06);
  display: flex;
  justify-content: space-between;
  align-items: center;
  position: sticky;
  top: 0;
  z-index: 100;
}
.header-title {
  font-size: 20px;
  font-weight: 600;
  color: #1677ff;
}
.header-nav a {
  color: #666;
  text-decoration: none;
  margin-left: 24px;
  font-size: 14px;
  transition: color 0.3s;
}
.header-nav a:hover {
  color: #1677ff;
}
.container {
  max-width: 800px;
  margin: 24px auto;
  padding: 0 24px;
}
.setting-card {
  background: white;
  border-radius: 12px;
  padding: 24px;
  box-shadow: 0 2px 12px rgba(0,0,0,0.04);
  margin-bottom: 20px;
}
.card-title {
  font-size: 18px;
  font-weight: 600;
  margin-bottom: 20px;
  padding-bottom: 12px;
  border-bottom: 1px solid #f0f0f0;
}
.form-group {
  margin-bottom: 20px;
}
.form-label {
  display: block;
  margin-bottom: 8px;
  font-size: 14px;
  color: #666;
  font-weight: 500;
}
.form-input {
  width: 100%;
  padding: 12px 16px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  font-size: 14px;
  transition: border-color 0.3s;
}
.form-input:focus {
  outline: none;
  border-color: #1677ff;
  box-shadow: 0 0 0 2px rgba(22, 119, 255, 0.1);
}
.form-tip {
  font-size: 12px;
  color: #999;
  margin-top: 4px;
}
.btn {
  padding: 10px 20px;
  border-radius: 8px;
  border: none;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition: all 0.3s;
  margin-right: 12px;
}
.btn-primary {
  background: #1677ff;
  color: white;
}
.btn-primary:hover {
  background: #0958d9;
}
.btn-success {
  background: #52c41a;
  color: white;
}
.btn-success:hover {
  background: #389e0d;
}
.msg {
  margin-top: 16px;
  padding: 12px 16px;
  border-radius: 8px;
  font-size: 14px;
  display: none;
}
.msg-success {
  background: #f6ffed;
  color: #52c41a;
  display: block;
}
.msg-error {
  background: #fff2f0;
  color: #ff4d4f;
  display: block;
}
</style>
</head>
<body>
<div class="header">
  <div class="header-title">订阅管理系统</div>
  <div class="header-nav">
    <a href="/">首页</a>
    <a href="/settings" style="color: #1677ff;">系统设置</a>
    <a href="/logout" onclick="return confirm('确定退出登录吗？')">退出登录</a>
  </div>
</div>

<div class="container">
  <!-- 账号密码设置 -->
  <div class="setting-card">
    <h3 class="card-title">账号密码设置</h3>
    <div class="form-group">
      <label class="form-label">管理员账号</label>
      <input type="text" id="user" class="form-input" value="${cfg.username||'admin'}" placeholder="请设置管理员账号">
    </div>
    <div class="form-group">
      <label class="form-label">管理员密码</label>
      <input type="password" id="pwd" class="form-input" placeholder="留空则不修改当前密码">
      <div class="form-tip">提示：修改密码后需要重新登录</div>
    </div>
  </div>

  <!-- TG推送设置 -->
  <div class="setting-card">
    <h3 class="card-title">Telegram 推送设置</h3>
    <div class="form-group">
      <label class="form-label">TG Bot Token</label>
      <input type="text" id="tgToken" class="form-input" value="${cfg.tgToken||''}" placeholder="例：123456789:ABCdefGhIJKlmNoPQRstUvWxYz">
      <div class="form-tip">获取方式：给@BotFather发/newbot创建机器人，复制Token</div>
    </div>
    <div class="form-group">
      <label class="form-label">TG User ID</label>
      <input type="text" id="tgUserId" class="form-input" value="${cfg.tgUserId||''}" placeholder="例：987654321">
      <div class="form-tip">获取方式：给@userinfobot发/start，复制你的ID</div>
    </div>
  </div>

  <!-- 操作按钮 -->
  <button class="btn btn-primary" onclick="save()">保存所有设置</button>
  <button class="btn btn-success" onclick="test()">测试TG推送</button>
  <div class="msg" id="msg"></div>
</div>

<script>
// 显示提示消息
function showMsg(text, isSuccess) {
  const msg = document.getElementById('msg');
  msg.textContent = text;
  msg.className = isSuccess ? 'msg msg-success' : 'msg msg-error';
  setTimeout(() => {
    msg.className = 'msg';
  }, 3000);
}

// 保存设置
async function save() {
  const username = document.getElementById('user').value.trim();
  if (!username) {
    showMsg('管理员账号不能为空！', false);
    return;
  }
  
  const d = {
    username: username,
    password: document.getElementById('pwd').value.trim(),
    tgToken: document.getElementById('tgToken').value.trim(),
    tgUserId: document.getElementById('tgUserId').value.trim()
  };
  
  try {
    const r = await fetch('/api/save-config', {
      method: 'POST',
      body: JSON.stringify(d),
      headers: {'Content-Type': 'application/json'}
    });
    const j = await r.json();
    showMsg(j.msg, j.code === 200);
    
    // 密码修改成功后自动退出
    if (d.password && j.code === 200) {
      setTimeout(() => {
        location.href = '/logout';
      }, 2000);
    }
  } catch (err) {
    showMsg('保存失败：' + err.message, false);
  }
}

// 测试TG推送
async function test() {
  const tgToken = document.getElementById('tgToken').value.trim();
  const tgUserId = document.getElementById('tgUserId').value.trim();
  
  if (!tgToken || !tgUserId) {
    showMsg('请先填写TG Token和User ID！', false);
    return;
  }
  
  try {
    const r = await fetch('/api/test-tg', {
      method: 'POST',
      body: JSON.stringify({tgToken, tgUserId}),
      headers: {'Content-Type': 'application/json'}
    });
    const j = await r.json();
    showMsg(j.msg, j.code === 200);
  } catch (err) {
    showMsg('测试失败：' + err.message, false);
  }
}
</script>
</body>
</html>`;
}
