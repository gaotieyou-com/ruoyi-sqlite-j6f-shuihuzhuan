@echo off
chcp 65001 >nul
cd /d "%~dp0\.."
python "tools\sync_heroes_excel.py"
if errorlevel 1 (
    echo.
    echo [失败] Excel 数据未通过校验，heroes.js 未更新。请查看上方错误信息。
    pause
    exit /b 1
)
echo.
echo [成功] 已将 data\heroes.xlsx 同步到小程序运行数据 data\heroes.js。
pause
