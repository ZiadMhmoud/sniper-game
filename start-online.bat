@echo off
rem 1v1: accounts server (Node), match server (Rust) + the game, reachable from other devices on your network
cd /d "%~dp0"
if not exist node_modules call pnpm install
start "accounts" cmd /k pnpm server
start "match server" cmd /k pnpm match
pnpm dev --host --open "/menu.html"
