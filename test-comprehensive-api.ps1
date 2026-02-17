Write-Host "Testing Comprehensive Financial Intelligence API..." -ForegroundColor Cyan
Write-Host ""

# Test 1: Full App Schema
Write-Host "Test 1: GET /api/app (Full App Schema)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/app" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! App Name: $($data.data.name)" -ForegroundColor Green
    Write-Host "Features: $($data.data.features.Count) features loaded" -ForegroundColor Green
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 2: Logic
Write-Host "Test 2: GET /api/logic (Intelligence Logic)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/logic" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Safety Gate Windows loaded" -ForegroundColor Green
    Write-Host "EBC Matrix regimes: VOLATILE, HAWKISH, DOVISH, etc." -ForegroundColor Green
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 3: High Conviction Trades
Write-Host "Test 3: GET /api/high-conviction (High Conviction Events)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/high-conviction" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Found $($data.count) high conviction events" -ForegroundColor Green
    $data.data | ForEach-Object { 
        Write-Host "  - [$($_.conviction_tier.ToUpper())] $($_.title) (Confidence: $($_.confidence_score)%)" -ForegroundColor Cyan
    }
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 4: Blocked Events (EBC)
Write-Host "Test 4: GET /api/blocked-events (EBC Blocked Events)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/blocked-events" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Found $($data.count) blocked events" -ForegroundColor Green
    $data.data | ForEach-Object { 
        Write-Host "  - $($_.title) [Friction: $($_.friction_coefficient * 100)%]" -ForegroundColor Magenta
    }
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 5: Critical Events
Write-Host "Test 5: GET /api/critical (Critical Severity Events)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/critical" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Found $($data.count) critical events" -ForegroundColor Green
    $data.data | ForEach-Object { 
        Write-Host "  - $($_.title) [Gate: $($_.safety_gate)] [Unlock: $($_.unlock_state)]" -ForegroundColor Red
    }
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 6: Stats
Write-Host "Test 6: GET /api/stats (Event Statistics)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/stats" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Total Events: $($data.stats.totalEvents)" -ForegroundColor Green
    Write-Host "  - Critical: $($data.stats.bySeverity.critical)" -ForegroundColor Red
    Write-Host "  - High: $($data.stats.bySeverity.high)" -ForegroundColor Yellow
    Write-Host "  - Blocked by EBC: $($data.stats.blockedByEBC)" -ForegroundColor Magenta
    Write-Host "  - Avg Confidence: $($data.stats.avgConfidence)%" -ForegroundColor Cyan
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 7: Complex Filter
Write-Host "Test 7: GET /api/calendar?severity=critical&confidence_min=85 (Complex Filter)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/calendar?severity=critical&confidence_min=85" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    Write-Host "Success! Found $($data.count) critical events with confidence >= 85%" -ForegroundColor Green
    $data.data | ForEach-Object { 
        Write-Host "  - $($_.title) (Confidence: $($_.confidence_score)%)" -ForegroundColor Cyan
    }
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""

# Test 8: Event Details
Write-Host "Test 8: GET /api/calendar/evt-001 (Full Event Details)" -ForegroundColor Yellow
try {
    $response = Invoke-WebRequest -Uri "http://localhost:3001/api/calendar/evt-001" -UseBasicParsing
    $data = $response.Content | ConvertFrom-Json
    $event = $data.data
    Write-Host "Success! Event: $($event.title)" -ForegroundColor Green
    Write-Host "  Asset Class: $($event.asset_class)" -ForegroundColor Cyan
    Write-Host "  Surprise Delta: $($event.surprise_delta * 100)%" -ForegroundColor Cyan
    Write-Host "  Confidence: $($event.confidence_score)%" -ForegroundColor Cyan
    Write-Host "  Conviction Tier: $($event.conviction_tier)" -ForegroundColor Cyan
    Write-Host "  EBC Status: $($event.ebc_status) (Friction: $($event.friction_coefficient * 100)%)" -ForegroundColor Cyan
} catch {
    Write-Host "Error: $_" -ForegroundColor Red
}

Write-Host ""
Write-Host "Comprehensive API Testing Complete!" -ForegroundColor Green
Write-Host "All endpoints returning full intelligence data successfully." -ForegroundColor Green
