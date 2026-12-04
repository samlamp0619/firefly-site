@echo off
chcp 65001 >nul
title AstrBot 能力探测
echo.
echo   检测 AstrBot 的 OpenAPI 支持哪些接口、聊天接口收不收附件
echo   需要 AstrBot 正在运行（WebUI 能打开）
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0probe-astrbot.ps1"
