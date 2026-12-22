# English version deployment script - avoid character encoding issues
# For Windows PowerShell

# Set environment variables
$env:DEBUG="true"
$env:MULTI="true" 
$env:DEPLOY="true"

Write-Host "======== Contract Deployment Debug Tool ========" -ForegroundColor Cyan
Write-Host "Setting environment variables: DEBUG=true, MULTI=true, DEPLOY=true" -ForegroundColor Yellow

# Create a temporary file for checking network status
$tempFile = New-TemporaryFile
Set-Content -Path $tempFile.FullName -Value @"
try {
  const [signer] = await ethers.getSigners();
  console.log('SIGNER=' + await signer.getAddress());
  
  const blockNumber = await ethers.provider.getBlockNumber();
  console.log('BLOCK=' + blockNumber);
  
  // Check factory contract
  const factoryAddress = '0xe7f1725e7734ce288f8367e1bb143e90bb3f0512';
  const factory = await ethers.getContractAt('SyncNodeFactory', factoryAddress);
  const upgraderRole = await factory.UPGRADER_ROLE();
  const hasRole = await factory.hasRole(upgraderRole, await signer.getAddress());
  console.log('HAS_UPGRADER_ROLE=' + hasRole);
  
  process.exit(0);
} catch(e) {
  console.error('ERROR=' + e.message);
  process.exit(1);
}
"@

# Check network connection and role permissions
Write-Host "`nStep 1: Checking network connection and permissions..." -ForegroundColor Green
try {
    $result = npx hardhat --network localhost console --script $tempFile.FullName

    # Extract information
    $signerInfo = $result | Where-Object { $_ -match "SIGNER=0x" }
    $blockInfo = $result | Where-Object { $_ -match "BLOCK=" }
    $roleInfo = $result | Where-Object { $_ -match "HAS_UPGRADER_ROLE=" }
    $errorInfo = $result | Where-Object { $_ -match "ERROR=" }
    
    if ($signerInfo) {
        $signerAddress = ($signerInfo -split "=")[1]
        Write-Host "Current signer: $signerAddress" -ForegroundColor Yellow
    }
    
    if ($blockInfo) {
        $blockNumber = ($blockInfo -split "=")[1]
        Write-Host "Connected to local network, current block: $blockNumber" -ForegroundColor Green
    }
    
    if ($roleInfo) {
        $hasRole = ($roleInfo -split "=")[1]
        if ($hasRole -eq "true") {
            Write-Host "Signer has UPGRADER_ROLE: YES" -ForegroundColor Green
        } else {
            Write-Host "Signer has UPGRADER_ROLE: NO - this will cause deployment failure!" -ForegroundColor Red
            Write-Host "You must use the account that deployed the factory contract." -ForegroundColor Red
        }
    }
    
    if ($errorInfo) {
        $errorMessage = ($errorInfo -split "=", 2)[1]
        Write-Host "Error connecting to network: $errorMessage" -ForegroundColor Red
        Write-Host "Make sure a local Hardhat node is running with: npx hardhat node" -ForegroundColor Red
        exit 1
    }
} catch {
    Write-Host "Error checking network: $_" -ForegroundColor Red
    exit 1
}

# Clean up temporary file
Remove-Item $tempFile.FullName -Force

# Create dedicated file for deploying and tracking errors
$logFile = Join-Path (Get-Location) "logs\deploy-log-$(Get-Date -Format 'yyyy-MM-dd-HH-mm-ss').txt"
Write-Host "`nStep 2: Deploying new implementation contract..." -ForegroundColor Green
Write-Host "Detailed logs will be written to: $logFile" -ForegroundColor Yellow

# Run deployment with output redirected to file 
Start-Process -FilePath "npx.cmd" -ArgumentList "hardhat run scripts/upgrade.ts --network localhost" -NoNewWindow -Wait -RedirectStandardOutput $logFile -RedirectStandardError $logFile

# Display results and check for errors
if (Test-Path $logFile) {
    $logContent = Get-Content $logFile -Raw
    
    # Check for error patterns
    if ($logContent -match "Error: cannot estimate gas") {
        Write-Host "`nDeployment Error: Cannot estimate gas" -ForegroundColor Red
        Write-Host "This usually means the local Hardhat node is not running or is on a different port." -ForegroundColor Yellow
        Write-Host "Please run 'npx hardhat node' in a separate terminal and try again." -ForegroundColor Yellow
    }
    elseif ($logContent -match "provider.sendTransaction") {
        Write-Host "`nDeployment Error: Transaction failed" -ForegroundColor Red
        Write-Host "Check if you have enough ETH in your account and if you're using the correct signer." -ForegroundColor Yellow
    }
    elseif ($logContent -match "error|exception|failed" -and $logContent -notmatch "successful") {
        Write-Host "`nDeployment Error: An error occurred during deployment" -ForegroundColor Red
        $errorLines = $logContent -split "`n" | Where-Object { $_ -match "error|exception|failed" }
        foreach ($line in $errorLines) {
            Write-Host "  $line" -ForegroundColor Red
        }
    }
    else {
        Write-Host "`nDeployment appears to have completed. Check the log file for details:" -ForegroundColor Green
        Write-Host $logFile
    }
}

Write-Host "`nTo view the complete log file, run:" -ForegroundColor Yellow
Write-Host "notepad $logFile" -ForegroundColor Yellow