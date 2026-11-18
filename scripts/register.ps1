#Requires -RunAsAdministrator

param(
    [string]$PrinterName = "IPP POC Printer",
    [int]$Port = 8631
)

$IppUrl = "http://localhost:$Port/ipp/print"

# Ensure the Print Spooler is running
if ((Get-Service -Name Spooler).Status -ne 'Running') {
    Start-Service -Name Spooler
}

# Confirm the server is actually listening before we touch the spooler
$tcp = Test-NetConnection -ComputerName localhost -Port $Port -WarningAction SilentlyContinue
if (-not $tcp.TcpTestSucceeded) {
    Write-Error "Nothing is listening on localhost:$Port. Start the Node server first, then rerun this script."
    exit 1
}

# Remove any stale printer queue with this name
if (Get-Printer -Name $PrinterName -ErrorAction SilentlyContinue) {
    Write-Host "Removing existing printer '$PrinterName'..."
    Remove-Printer -Name $PrinterName -ErrorAction SilentlyContinue
}

# Orphaned SWD\IPP device nodes survive queue removal and also trigger 'already exists'
$staleDevices = Get-PnpDevice -Class SoftwareDevice -ErrorAction SilentlyContinue |
    Where-Object { $_.InstanceId -like 'SWD\IPP\*' -and $_.FriendlyName -eq $PrinterName }
foreach ($dev in $staleDevices) {
    Write-Host "  Removing IPP device: $($dev.InstanceId)"
    pnputil /remove-device "$($dev.InstanceId)" | Out-Null
}

# Remove any leftover WSD/IPP ports from previous attempts
# (these cause the 'already exists' error on Add-Printer -IppURL)
$stalePorts = Get-PrinterPort | Where-Object { $_.Description -eq 'IPP Port' }
if ($stalePorts) {
    Write-Host "Removing $($stalePorts.Count) stale IPP port(s)..."
    $stalePorts | ForEach-Object {
        Write-Host "  Removing port: $($_.Name)"
        Remove-PrinterPort -Name $_.Name -ErrorAction SilentlyContinue
    }
}

# Flush spooler state after cleanup
Restart-Service Spooler -Force

# Register using -IppURL which creates a proper WSD/IPP HTTP port
# (Standard TCP/IP ports send raw bytes and bypass the IPP protocol entirely)
Write-Host "Registering '$PrinterName' via -IppURL $IppUrl ..."
Add-Printer -Name $PrinterName -IppURL $IppUrl
Write-Host "Done. Printer '$PrinterName' registered successfully."
