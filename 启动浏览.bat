@echo off
chcp 65001 >nul
setlocal EnableExtensions
title 教学成果奖 · 本地预览服务器
cd /d "%~dp0"

rem ============================================================
rem  教学成果奖 · 文档浏览系统 一键本地预览
rem  需要本机已安装 Python 3（https://www.python.org/downloads/）
rem  可选环境变量：JXCGA_PORT=端口号  JXCGA_NOBROWSER=1（不自动打开浏览器）
rem ============================================================

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && set "PY=python"
)
if not defined PY goto :nopython

set "PORT=8080"
if not "%JXCGA_PORT%"=="" set "PORT=%JXCGA_PORT%"
if not "%JXCGA_PORT%"=="" goto :portok

:findport
netstat -ano -p tcp 2>nul | findstr /R /C:":%PORT% .*LISTENING" >nul 2>nul
if errorlevel 1 goto :portok
set /a PORT+=1
if %PORT% LEQ 8099 goto :findport
echo [提示] 8080-8099 端口均被占用，请关闭占用端口的程序后重试。
pause
goto :eof

:portok
echo ====================================================
echo    教学成果奖 · 文档浏览系统（本地预览）
echo ----------------------------------------------------
echo    前台首页：http://localhost:%PORT%/index.html
echo    成果列表：http://localhost:%PORT%/reports.html
echo    后台管理：http://localhost:%PORT%/admin.html
echo    默认密码：admin123  （登录后请及时修改）
echo ----------------------------------------------------
echo    按 Ctrl+C 可停止服务；关闭本窗口也会停止服务。
echo ====================================================
echo.

if /i "%JXCGA_NOBROWSER%"=="1" goto :serve
start "" "http://localhost:%PORT%/index.html"
:serve
%PY% -m http.server %PORT% --bind 127.0.0.1
goto :eof

:nopython
echo ====================================================
echo    未检测到 Python，无法自动启动本地预览服务器
echo ====================================================
echo.
echo  你仍然可以任选以下方式查看本站点：
echo    1. 直接双击本目录的 index.html，用 Chrome / Edge 打开；
echo    2. 安装 Python 后重新双击本文件（安装时勾选 Add python.exe to PATH）：
echo       https://www.python.org/downloads/
echo    3. 用 VS Code 的 Live Server 插件打开本目录；
echo    4. 把整个目录上传到任意静态 Web 服务器（Nginx / IIS / Apache）。
echo.
echo  提示：后台“静态发布”生成的 ZIP 解压后，可离线直接打开 index.html。
echo.
pause
goto :eof