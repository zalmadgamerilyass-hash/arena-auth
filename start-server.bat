@echo off
title EMPIRE X Server
cd /d "%~dp0BlackoutAuth.Server"
echo =========================================================
echo             Starting EMPIRE X Server...
echo =========================================================
dotnet run
pause
