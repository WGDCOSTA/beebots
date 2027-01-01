# Instala o Beebots B3 neste computador. Pode ser executado de novo: mantém a senha, o token e os dados.
# Uso: powershell -ExecutionPolicy Bypass -File scripts\b3\instalar.ps1
$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$raiz = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $raiz

function Parar([string]$texto) {
    Write-Host ""
    Write-Host $texto -ForegroundColor Red
    exit 1
}

function Passo([string]$texto, [scriptblock]$acao) {
    Write-Host ""
    Write-Host "== $texto" -ForegroundColor Cyan
    & $acao
    if ($LASTEXITCODE -ne 0) { Parar "Falhou: $texto. Corrija o erro mostrado acima e execute de novo." }
}

# --- O que precisa existir antes ---
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Parar "Falta o Node.js. Baixe a versão LTS em https://nodejs.org, instale, abra uma nova janela e execute de novo."
}
$node = [version]((node --version).TrimStart("v"))
if ($node -lt [version]"22.13.0") { Parar "O Node.js instalado é o $node. É preciso 22.13 ou mais novo: https://nodejs.org" }

if (-not (Get-Command pnpm -ErrorAction SilentlyContinue)) {
    Parar "Falta o pnpm. Execute: npm install -g pnpm@10.34.5  Depois abra uma nova janela e execute este instalador de novo."
}

$temPython = $false
if (Get-Command py -ErrorAction SilentlyContinue) {
    # Um erro do "py" (versão ausente) não pode interromper o instalador antes da explicação.
    $ErrorActionPreference = "Continue"
    & py -3.12 -c "import struct, sys; sys.exit(0 if struct.calcsize('P') == 8 else 1)" 2>$null
    $temPython = $LASTEXITCODE -eq 0
    $ErrorActionPreference = "Stop"
}
if (-not $temPython) {
    Parar "Falta o Python 3.12 de 64 bits. Baixe em https://www.python.org/downloads/windows/, instale com a opção 'py launcher' marcada e execute de novo."
}

# --- Instalação ---
Passo "Instalando o motor" { pnpm install --frozen-lockfile }
Passo "Instalando a tela" { pnpm --dir dashboard install --frozen-lockfile }
Passo "Montando a tela" { pnpm --dir dashboard build }

$venv = Join-Path $raiz "collector\b3-mt5\.venv"
$python = Join-Path $venv "Scripts\python.exe"
if (-not (Test-Path $python)) { Passo "Criando o ambiente do leitor" { py -3.12 -m venv $venv } }
Passo "Instalando o leitor do MetaTrader 5" { & $python -m pip install --disable-pip-version-check -r (Join-Path $raiz "collector\b3-mt5\requirements.txt") }

$pastaDados = if ($env:B3_DIR) { $env:B3_DIR } else { Join-Path $raiz "data\b3" }
if (-not (Test-Path (Join-Path $pastaDados "auth.json"))) { Passo "Criando a senha da tela" { pnpm b3:cli senha } }

# --- Atalho ---
$atalho = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path ([Environment]::GetFolderPath("Desktop")) "Beebots B3.lnk"))
$atalho.TargetPath = Join-Path $raiz "scripts\b3\iniciar.cmd"
$atalho.WorkingDirectory = $raiz
$atalho.WindowStyle = 7
$atalho.Save()

Write-Host ""
Write-Host "Pronto. Abra o MetaTrader 5, entre na sua conta da Clear e use o atalho 'Beebots B3' na área de trabalho." -ForegroundColor Green
