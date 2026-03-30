# 缺陷管理系统 — 部署说明

## 环境要求
- Node.js 18+ （https://nodejs.org 下载安装）

## 启动步骤

### Windows
1. 安装 Node.js（安装时勾选 "Add to PATH"）
2. 双击 `start.bat` 启动服务
3. 浏览器打开 http://localhost:3000

### Mac / Linux
1. 安装 Node.js
2. 终端进入项目目录，运行：
   ```
   chmod +x start.sh
   ./start.sh
   ```

## 默认账户
- 用户名：`admin`
- 密码：`admin123`
- **首次登录后请立即修改密码**

## 局域网访问
启动后终端会显示局域网 IP，例如：
```
局域网访问: http://192.168.1.100:3000
```
同一 WiFi / 局域网内的同事用这个地址访问即可。

## 成员管理
管理员登录后点击顶部「成员管理」，可以添加 / 编辑 / 删除成员。
- 角色「管理员」：可删除缺陷、管理成员
- 角色「技术支持」：可新建、编辑缺陷，导出 CSV

## 数据文件
所有数据存储在 `data.db`（SQLite 文件），备份时复制这个文件即可。

## 修改端口
默认端口 3000，如需修改：
```
PORT=8080 node server.js       # Mac/Linux
set PORT=8080 && node server.js  # Windows
```
