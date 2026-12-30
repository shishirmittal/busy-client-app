@echo off
title Busy Recorder (JCM UAT) - keep this window open
chcp 65001 >nul
cd /d "%~dp0"
node --max-old-space-size=4000 busy-recorder-sql.js
pause
