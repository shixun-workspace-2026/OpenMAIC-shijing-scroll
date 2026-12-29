@echo off
chcp 65001 >nul
setlocal
title Shijing Local Launcher
set "NODE_EXE="
for /f "delims=" %%I in ('where node 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%I"
if not defined NODE_EXE if exist "C:\Program Files\nodejs\node.exe" set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not defined NODE_EXE (echo [ERROR] Node.js was not found. Please install Node.js 22+ and try again. & pause & exit /b 1)
"%NODE_EXE%" "%~dp0scripts\launch-shijing.mjs"
if errorlevel 1 pause
