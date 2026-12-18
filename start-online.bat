@echo off
rem 1v1: game server + the game, reachable from other devices on your network
cd /d "%~dp0"
if not exist node_modules call pnpm install
start "duel server" cmd /k pnpm server
pnpm dev --host --open "/menu.html"
