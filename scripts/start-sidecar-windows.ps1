# WebReader Windows Local Sidecar Launcher (Kokoro-FastAPI on http://127.0.0.1:8880/v1)
# Automatically selects NVIDIA CUDA GPU image when `nvidia-smi` is available, otherwise CPU image.
param(
    [ValidateSet("auto", "gpu", "cpu")]
    [string]$Mode = "auto",
    [int]$Port = 8880
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command docker -ErrorAction SilentlyContinue)) {
    Write-Error "Docker Desktop is required to run Kokoro-FastAPI cleanly on Windows. Install Docker Desktop (with WSL2) or point WebReader Sidecar settings to a local Python OpenAI /v1/audio/speech server."
    exit 1
}

$useGpu = $false
if ($Mode -eq "gpu") {
    $useGpu = $true
} elseif ($Mode -eq "auto") {
    if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
        try {
            & nvidia-smi | Out-Null
            if ($LASTEXITCODE -eq 0) { $useGpu = $true }
        } catch {
            $useGpu = $false
        }
    }
}

$image = if ($useGpu) { "ghcr.io/remsky/kokoro-fastapi-gpu:latest" } else { "ghcr.io/remsky/kokoro-fastapi-cpu:latest" }
$dockerArgs = @("run", "--rm", "-it", "-p", "127.0.0.1:${Port}:8880")
if ($useGpu) {
    $dockerArgs += @("--gpus", "all")
}
$dockerArgs += $image

Write-Host "Starting WebReader Windows Sidecar ($image) on http://127.0.0.1:${Port}/v1 ..." -ForegroundColor Cyan
& docker @dockerArgs
