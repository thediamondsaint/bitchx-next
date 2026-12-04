@echo off
setlocal
pushd "%~dp0"
set "TERM=xterm"
set "SSL_CERT_FILE=./ca-bundle.crt"
set "TERMINFO=./share/terminfo"
set "IRCLIB=./lib/bx"
set "IRCPATH=./lib/bx/script"
if "%~1"=="" (
  bin\BitchX.exe -N
) else (
  bin\BitchX.exe %*
)
set "code=%errorlevel%"
popd
exit /b %code%
