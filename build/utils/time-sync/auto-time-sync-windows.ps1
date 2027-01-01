#Requires -RunAsAdministrator
$ErrorActionPreference = 'Stop'

# Set Windows Time service to start automatically and start it
sc.exe config w32time start= auto | Out-Null
if ((Get-Service w32time).Status -ne 'Running') { Start-Service w32time }
# Configure reliable NTP peers (Cloudflare + Windows)
w32tm /config /syncfromflags:manual /manualpeerlist:"time.cloudflare.com,0x9 time.windows.com,0x9" /reliable:NO /update
# Change sync interval from 7 days to 30 minutes (1800 seconds)
reg add "HKLM\SYSTEM\CurrentControlSet\Services\W32Time\TimeProviders\NtpClient" /v SpecialPollInterval /t REG_DWORD /d 1800 /f
# Restart service and force immediate sync
Restart-Service w32time
w32tm /resync /force
w32tm /query /status