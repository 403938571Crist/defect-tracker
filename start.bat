@echo off
echo 正在安装依赖...
call npm install
echo.
echo 启动缺陷管理系统...
node server.js
pause
