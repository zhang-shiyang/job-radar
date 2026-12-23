param(
    [string]$Time = "09:30",
    [switch]$Remove
)

$TaskName = "JobRadar-DailySync"
$ProjectDir = Split-Path -Parent $PSScriptRoot

if ($Remove) {
    Unregister-ScheduledTask -TaskName $TaskName -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "已移除 Windows 计划任务: $TaskName" -ForegroundColor Yellow
    exit 0
}

$NpmPath = (Get-Command npm.cmd).Source
$Action = New-ScheduledTaskAction `
    -Execute $NpmPath `
    -Argument "run sync" `
    -WorkingDirectory $ProjectDir

$Trigger = New-ScheduledTaskTrigger -Daily -At $Time
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask `
    -TaskName $TaskName `
    -Action $Action `
    -Trigger $Trigger `
    -Settings $Settings `
    -Description "JobRadar 国内全网求职雷达每日自动增量同步" `
    -Force | Out-Null

Write-Host "已注册 Windows 每日计划任务: $TaskName (每天 $Time 静默同步)" -ForegroundColor Green
Write-Host "如需取消，请运行: .\scripts\setup-daily-task.ps1 -Remove"
