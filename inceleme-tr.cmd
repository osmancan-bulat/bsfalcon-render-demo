@echo off
rem Capitel Urbano - Turkce inceleme surumu (yalnizca bu bilgisayarda). Musteri demosunu etkilemez.
cd /d "%~dp0"
start "" "http://127.0.0.1:3280/?idioma=tr"
node scripts\review-tr.mjs %*
