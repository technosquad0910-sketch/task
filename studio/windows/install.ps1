# Установка «Моей студии» на Windows. Запускается из INSTALL.bat
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root
$env:HF_HUB_DISABLE_SYMLINKS_WARNING = "1"
$env:PYTHONUTF8 = "1"

function Step($n, $t) { Write-Host ""; Write-Host "[$n/6] $t" -ForegroundColor Yellow }
function Fail($t) { Write-Host ""; Write-Host "ОШИБКА: $t" -ForegroundColor Red; Read-Host "Нажмите Enter, чтобы закрыть"; exit 1 }

Write-Host "=== Установка «Моей студии» ===" -ForegroundColor Red
Write-Host "Понадобится ~10 ГБ места и интернет (только на время установки). Это займёт 15–40 минут."

# 1. Python 3.12
Step 1 "Python 3.12"
function Find-Py {
    $c = @("$env:LOCALAPPDATA\Programs\Python\Python312\python.exe", "C:\Program Files\Python312\python.exe")
    foreach ($p in $c) { if (Test-Path $p) { return $p } }
    try { $p = (& py -3.12 -c "import sys;print(sys.executable)" 2>$null); if ($LASTEXITCODE -eq 0 -and $p) { return $p.Trim() } } catch {}
    return $null
}
$Py = Find-Py
if (-not $Py) {
    Write-Host "Python не найден — скачиваю и ставлю (только для вашего пользователя)..."
    $inst = Join-Path $env:TEMP "python-3.12.10-amd64.exe"
    Invoke-WebRequest "https://www.python.org/ftp/python/3.12.10/python-3.12.10-amd64.exe" -OutFile $inst
    Start-Process $inst -ArgumentList "/quiet InstallAllUsers=0 PrependPath=0 Include_launcher=1 Include_test=0" -Wait
    $Py = Find-Py
    if (-not $Py) { Fail "Не удалось установить Python. Установите Python 3.12 с python.org и запустите установку снова." }
}
Write-Host "Python: $Py"

# 2. Окружение
Step 2 "Отдельное окружение студии (.venv)"
if (-not (Test-Path ".venv\Scripts\python.exe")) { & $Py -m venv .venv; if ($LASTEXITCODE) { Fail "не создалось окружение" } }
$V = Join-Path $Root ".venv\Scripts\python.exe"
& $V -m pip install --upgrade pip -q

# 3. Библиотеки
Step 3 "Библиотеки (нейро-голос, распознавание речи, видео) — самый долгий шаг"
& $V -m pip install -r requirements.txt
if ($LASTEXITCODE) { Fail "pip не смог установить библиотеки. Проверьте интернет и запустите установку снова." }

# 4. Браузерный движок для отрисовки кадров
Step 4 "Движок отрисовки (Chromium)"
& $V -m playwright install chromium
if ($LASTEXITCODE) { Fail "не скачался Chromium" }

# 5. Голоса и модели
Step 5 "Модели: нейро-голос Qwen3-TTS (~4 ГБ), Whisper, запасной голос Piper"
New-Item -ItemType Directory -Force "assets\voices" | Out-Null
$pv = "ru_RU-dmitri-medium"
$base = "https://huggingface.co/rhasspy/piper-voices/resolve/main/ru/ru_RU/dmitri/medium"
if (-not (Test-Path "assets\voices\$pv.onnx")) {
    Invoke-WebRequest "$base/$pv.onnx" -OutFile "assets\voices\$pv.onnx"
    Invoke-WebRequest "$base/$pv.onnx.json" -OutFile "assets\voices\$pv.onnx.json"
}
& $V -c "from huggingface_hub import snapshot_download as d; d('Qwen/Qwen3-TTS-12Hz-1.7B-Base'); print('Qwen OK')"
if ($LASTEXITCODE) { Fail "не скачалась модель голоса (Qwen). Запустите установку снова — докачается." }
& $V -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8'); print('Whisper OK')"
if ($LASTEXITCODE) { Fail "не скачалась модель Whisper" }

# 6. Ярлык на рабочем столе
Step 6 "Ярлык «Моя студия» на рабочем столе"
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Моя студия.lnk"))
$lnk.TargetPath = "$env:SystemRoot\System32\wscript.exe"
$lnk.Arguments = '"' + (Join-Path $Root "Studio.vbs") + '"'
$lnk.WorkingDirectory = $Root
$lnk.IconLocation = (Join-Path $Root "assets\icon.ico")
$lnk.Save()
# то же в меню «Пуск»
$sm = Join-Path ([Environment]::GetFolderPath("Programs")) "Моя студия.lnk"
$l2 = $ws.CreateShortcut($sm); $l2.TargetPath = $lnk.TargetPath; $l2.Arguments = $lnk.Arguments
$l2.WorkingDirectory = $Root; $l2.IconLocation = $lnk.IconLocation; $l2.Save()

Write-Host ""
Write-Host "Готово! Запускайте «Моя студия» с рабочего стола (или «Пуск» → Моя студия)." -ForegroundColor Green
Read-Host "Нажмите Enter, чтобы закрыть"
