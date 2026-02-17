Write-Host "Testing Calendar API..." -ForegroundColor Cyan
Write-Host ""

# Test 1: Get all events
Write-Host "Test 1: GET /api/calendar" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/calendar" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Retrieved $($data.count) events" -ForegroundColor Green
    $data.data | ForEach-Object { Write-Host "  - $($_.id): $($_.title)" }
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 2: Filter by FOREX
Write-Host "Test 2: GET /api/calendar?asset=FOREX" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/calendar?asset=FOREX" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Retrieved $($data.count) FOREX events" -ForegroundColor Green
    $data.data | ForEach-Object { Write-Host "  - $($_.title)" }
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 3: Get specific event
Write-Host "Test 3: GET /api/calendar/evt-001" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/calendar/evt-001" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Retrieved event: $($data.data.title)" -ForegroundColor Green
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 4: Health check
Write-Host "Test 4: GET /api/health" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/health" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Server Status: $($data.status)" -ForegroundColor Green
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""
Write-Host "All tests completed!" -ForegroundColor Cyan
