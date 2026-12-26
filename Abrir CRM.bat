@echo off
cd /d "%~dp0"
title Klab CRM
if not exist node_modules call npm install --omit=dev
node server.js
pause
