@echo off
title Esfera Arquitetura - Compilar Interface
cd /d "%~dp0\client"
echo Compilando interface...
call npm run build
if %errorlevel% neq 0 (
    echo ERRO ao compilar.
    pause
    exit /b 1
)
echo.
echo Interface compilada! Reinicie o iniciar.bat.
pause
