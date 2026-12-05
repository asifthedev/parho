@echo off
cd /d "%~dp0"
set tries=0
:install
if exist node_modules\next\package.json goto run
set /a tries+=1
if %tries% gtr 3 goto failed
echo Parho: installing packages, try %tries% of 3...
call npm install --fetch-retries=5 --fetch-retry-mintimeout=20000 --fetch-retry-maxtimeout=120000
goto install
:run
echo Parho: starting dev server on http://localhost:3000
call npm run dev
pause
exit /b
:failed
echo Parho: npm install failed 3 times. Check your internet and run start.bat again.
pause
