@echo off
title Busy Recorder - keep this window open
chcp 65001 >nul
cd /d "%~dp0"
node --max-old-space-size=6000 --expose-gc busy-recorder-access.js
pause
