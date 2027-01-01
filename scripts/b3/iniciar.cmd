@echo off
rem Abre o Beebots B3: motor, leitor do MetaTrader 5, operador simulado e tela. Pode ser aberto de novo a qualquer momento:
rem o que ja estiver ligado continua como esta, e o que tiver parado volta.
setlocal
chcp 65001 >nul
cd /d "%~dp0..\.."
if "%B3_PORT%"=="" set B3_PORT=8095
set SAUDE=http://127.0.0.1:%B3_PORT%/b3/health

curl -s -f -o nul %SAUDE%
if not errorlevel 1 goto leitor
start "Beebots B3 - motor" /min cmd /c "pnpm b3 || pause"

rem Espera ate 30 segundos pelo motor.
set /a VEZES=0
:espera
curl -s -f -o nul %SAUDE%
if not errorlevel 1 goto leitor
set /a VEZES+=1
if %VEZES% geq 30 goto falhou
timeout /t 1 /nobreak >nul
goto espera

:leitor
rem Com a ProfitDLL a janela fica aberta, porque pede a senha da Nelogica.
set JANELA=/min
if /i "%B3_FONTE%"=="profit" set JANELA=
rem Se o leitor ja estiver aberto, a segunda copia percebe e fecha sozinha.
start "Beebots B3 - leitor" %JANELA% /d "%CD%\collector\b3-mt5" cmd /c ".venv\Scripts\python.exe -m b3_reader || pause"
rem O operador simulado: sem conta e sem dinheiro. A segunda copia tambem fecha sozinha.
set PASTA=%CD%\data\b3
if not "%B3_DIR%"=="" for %%D in ("%B3_DIR%") do set PASTA=%%~fD
start "Beebots B3 - operador simulado" /min /d "%CD%\collector\b3-operador" cmd /c "..\b3-mt5\.venv\Scripts\python.exe -m b3_operador ensaiar --pasta "%PASTA%\operador-ensaio" || pause"
start "" "http://127.0.0.1:%B3_PORT%/#/b3"
exit /b 0

:falhou
echo O Beebots B3 nao abriu. Veja o erro na janela "Beebots B3 - motor".
pause
exit /b 1
