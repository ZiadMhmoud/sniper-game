@echo off
cd /d "%~dp0"
if not exist node_modules call pnpm install
pnpm dev --open /menu.html
