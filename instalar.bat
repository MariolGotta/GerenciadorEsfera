@echo off
title Esfera Arquitetura - Instalacao
cd /d "%~dp0"
echo.
echo  =========================================
echo   Esfera Arquitetura - Instalacao
echo  =========================================
echo.

echo [0/4] Limpando instalacao anterior...
if exist node_modules (
    echo  Removendo node_modules do servidor...
    rmdir /s /q node_modules
)
if exist package-lock.json (
    del /q package-lock.json
)
if exist client\node_modules (
    echo  Removendo node_modules do cliente...
    rmdir /s /q client\node_modules
)
if exist client\package-lock.json (
    del /q client\package-lock.json
)

echo.
echo [1/4] Instalando dependencias do servidor...
call npm install
if %errorlevel% neq 0 (
    echo.
    echo ERRO: Falha ao instalar dependencias do servidor.
    echo Verifique sua conexao com a internet e tente novamente.
    pause
    exit /b 1
)

echo.
echo [2/4] Instalando dependencias do cliente...
cd client
call npm install
if %errorlevel% neq 0 (
    echo.
    echo ERRO: Falha ao instalar dependencias do cliente.
    pause
    exit /b 1
)

echo.
echo [3/4] Compilando interface...
call npm run build
if %errorlevel% neq 0 (
    echo.
    echo ERRO: Falha ao compilar a interface.
    pause
    exit /b 1
)

cd ..
echo.
echo  =========================================
echo   Instalacao concluida com sucesso!
echo   Execute "iniciar.bat" para iniciar.
echo  =========================================
echo.
pause
