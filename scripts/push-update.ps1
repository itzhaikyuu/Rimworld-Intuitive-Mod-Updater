param(
  [string]$Message = ""
)

if ([string]::IsNullOrWhiteSpace($Message)) {
  $inputMsg = Read-Host "Commit message (press Enter for 'Update RIMU')"
  if ([string]::IsNullOrWhiteSpace($inputMsg)) {
    $Message = "Update RIMU"
  } else {
    $Message = $inputMsg
  }
}

git add -A
git commit -m $Message
git push origin main
