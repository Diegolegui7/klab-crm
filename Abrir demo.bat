@echo off
cd /d "%~dp0"
title Klab CRM - Demo
start "" http://localhost:4181
node server.js --demo
pause
