# Runs every test suite 10 times in a row and reports how many runs passed. Usage: .\scripts\repeat-tests.ps1 [-Times 10]
param([int]$Times = 10)
$env:Path = "C:\Program Files\nodejs;" + $env:Path
Set-Location (Split-Path $PSScriptRoot)
foreach ($suite in @(@('logic', 'npx vitest run tests/'), @('database', 'npx vitest run db/'), @('browser', 'npx playwright test --reporter=dot'))) {
  $ok = 0
  for ($i = 1; $i -le $Times; $i++) {
    $out = cmd /c "$($suite[1]) 2>&1"
    if ($LASTEXITCODE -eq 0) { $ok++ } else { "--- $($suite[0]) run $i failed:"; $out | Select-String -Pattern '×|FAIL|Error:|AssertionError|\) \[|^\s+> \d+ \|' | Select-Object -First 12 }
  }
  "$($suite[0]) tests: $ok of $Times runs passed"
}
