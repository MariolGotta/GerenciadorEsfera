@echo off
title Esfera Arquitetura - Sistema de Gestao
cd /d "%~dp0"

echo.
echo  =========================================
echo   Esfera Arquitetura - Sistema de Gestao
echo  =========================================
echo.

:: Libera porta 3000 se estiver ocupada
echo  Verificando porta 3000...
for /f "tokens=5" %%a in ('netstat -ano ^| find ":3000" ^| find "LISTENING"') do (
    echo  Encerrando processo anterior PID %%a...
    taskkill /PID %%a /F >nul 2>&1
)

echo  Iniciando servidor em http://localhost:3000
echo  Acesso na rede: http://%COMPUTERNAME%:3000
echo  Pressione Ctrl+C para encerrar.
echo.

node server/index.js

echo.
echo  Servidor encerrado.
pause
