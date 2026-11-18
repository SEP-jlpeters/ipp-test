#Requires -RunAsAdministrator

param(
    [string]$PrinterName = "IPP POC Printer"
)

if (Get-Printer -Name $PrinterName -ErrorAction SilentlyContinue) {
    Remove-Printer -Name $PrinterName
    Write-Host "Removed printer '$PrinterName'"
} else {
    Write-Host "Printer '$PrinterName' not found — nothing to remove."
}

$ippDevices = Get-PnpDevice -Class SoftwareDevice -ErrorAction SilentlyContinue |
    Where-Object { $_.InstanceId -like 'SWD\IPP\*' -and $_.FriendlyName -eq $PrinterName }
foreach ($dev in $ippDevices) {
    pnputil /remove-device "$($dev.InstanceId)" | Out-Null
    Write-Host "Removed IPP device: $($dev.InstanceId)"
}

# Restart spooler before removing ports so they are no longer held open
Restart-Service Spooler -Force

# Remove any WSD/IPP ports that were auto-created by Add-Printer -IppURL
$ippPorts = Get-PrinterPort | Where-Object { $_.Description -eq 'IPP Port' }
if ($ippPorts) {
    $ippPorts | ForEach-Object {
        $portName = $_.Name
        try {
            Remove-PrinterPort -Name $portName -ErrorAction Stop
            Write-Host "Removed IPP port: $portName"
        } catch {
            Write-Warning "Remove-PrinterPort failed for '$portName' — falling back to registry deletion."
        }
    }

    # Verify nothing is left; if ports remain, nuke them from the registry directly
    $remaining = Get-PrinterPort | Where-Object { $_.Description -eq 'IPP Port' }
    if ($remaining) {
        Write-Host "Stopping spooler to forcibly remove $($remaining.Count) stuck port(s)..."
        Stop-Service Spooler -Force

        $printerReg = 'HKLM:\SYSTEM\CurrentControlSet\Control\Print\Printers'
        $wsdPortReg  = 'HKLM:\SYSTEM\CurrentControlSet\Control\Print\Monitors\WSD Port\Ports'

        foreach ($port in $remaining) {
            $portName = $port.Name

            # Remove any hidden printer objects referencing this port
            Get-ChildItem $printerReg -ErrorAction SilentlyContinue | ForEach-Object {
                $portVal = (Get-ItemProperty $_.PSPath -Name 'Port' -ErrorAction SilentlyContinue).Port
                if ($portVal -eq $portName) {
                    Write-Host "  Removing ghost printer registry key: $($_.PSChildName)"
                    Remove-Item $_.PSPath -Recurse -Force
                }
            }

            # Remove the WSD port registry key
            $portKey = Join-Path $wsdPortReg $portName
            if (Test-Path $portKey) {
                Remove-Item $portKey -Recurse -Force
                Write-Host "  Removed WSD port registry key: $portName"
            }
        }

        Start-Service Spooler

        # Final verification
        $stillRemaining = Get-PrinterPort | Where-Object { $_.Description -eq 'IPP Port' }
        if ($stillRemaining) {
            Write-Error "Still could not remove: $($stillRemaining.Name -join ', ')"
        } else {
            Write-Host "All IPP ports removed successfully."
        }
    }
}
