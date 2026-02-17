# Calendar API Backend - Setup & Testing Guide

## 📋 Overview
This is a Node.js Express backend API that exposes calendar events for consumption by Android/Kotlin apps or any other client.

## 🚀 Quick Start

### 1. Run the Calendar API Server

**Option A: Using npm script**
```bash
npm run server
```

**Option B: Direct Node command**
```bash
node server.js
```

The server will start on **port 3001** and display:
```
🚀 Calendar API Server Running
📍 Local: http://localhost:3001
🌐 Network: http://<your-pc-ip>:3001
```

## 📡 API Endpoints

### Get All Calendar Events
```
GET http://localhost:3001/api/calendar
```
**Response:**
```json
{
  "success": true,
  "count": 8,
  "data": [
    {
      "id": "evt-001",
      "title": "US Non-Farm Payrolls",
      "date": "2026-02-16T17:30:00.000Z",
      "type": "pre-market",
      "asset": "MACRO",
      "severity": "high",
      "status": "confirmed",
      "assets_affected": ["USD", "SPX", "NDX"],
      "actual": 225000,
      "estimate": 180000,
      "surprise_delta": 0.25
    }
    // ... more events
  ],
  "filter": null,
  "timestamp": "2026-02-16T19:37:49.000Z"
}
```

### Filter Events by Asset
```
GET http://localhost:3001/api/calendar?asset=FOREX
```

**Supported Assets:**
- `FOREX` - Foreign exchange events
- `CRYPTO` - Cryptocurrency events
- `COMMODITIES` - Commodity markets
- `INDEX` - Stock index events
- `STOCK` - Individual stock events
- `MACRO` - Macroeconomic events

### Get Specific Event by ID
```
GET http://localhost:3001/api/calendar/evt-001
```

### Health Check
```
GET http://localhost:3001/api/health
```

## 🔧 For Android/Kotlin Developers

### 1. Get Your PC IP Address
**On Windows PowerShell:**
```powershell
ipconfig
```
Look for the "IPv4 Address" (usually `192.168.x.x` or `10.x.x.x`)

### 2. Update Your Android Code
Replace `localhost` with your PC IP:

```kotlin
// Instead of: http://localhost:3001/api/calendar
// Use: http://192.168.197.1:3001/api/calendar (replace with your PC IP)

val baseUrl = "http://192.168.197.1:3001"  // Replace with your actual PC IP

// Retrofit example
interface CalendarApiService {
    @GET("api/calendar")
    suspend fun getCalendarEvents(): CalendarResponse

    @GET("api/calendar")
    suspend fun getEventsByAsset(@Query("asset") asset: String): CalendarResponse

    @GET("api/calendar/{id}")
    suspend fun getEventById(@Path("id") eventId: String): EventResponse
}
```

### 3. Test from Another Device
From any device on the same network:
```bash
# From another computer or phone
curl http://192.168.197.1:3001/api/calendar

# Filter by asset
curl http://192.168.197.1:3001/api/calendar?asset=FOREX
```

## 📱 Sample Network IP Addresses (from server startup)
```
Local:   http://localhost:3001
Network: http://192.168.197.1:3001
Network: http://192.168.112.1:3001
Network: http://10.142.130.133:3001
Network: http://172.30.80.1:3001
```

Use any of these from your Android device (pick the one that works in your network).

## ✅ Testing the API

### Using Postman or cURL

**Get all events:**
```bash
curl http://localhost:3001/api/calendar
```

**Filter FOREX events:**
```bash
curl "http://localhost:3001/api/calendar?asset=FOREX"
```

**Get specific event:**
```bash
curl http://localhost:3001/api/calendar/evt-001
```

**Health check:**
```bash
curl http://localhost:3001/api/health
```

## 📊 Event Data Structure

Each event contains:
- `id` - Unique event identifier
- `title` - Event name
- `date` - ISO 8601 formatted date/time
- `type` - "pre-market" or "post-market"
- `asset` - Asset class (FOREX, CRYPTO, COMMODITIES, INDEX, STOCK, MACRO)
- `severity` - "normal", "high", or "critical"
- `status` - "pending", "active", "confirmed"
- `assets_affected` - Array of affected assets/instruments
- Optional: `actual`, `estimate`, `previous` - Numerical metrics
- Optional: `narrative` - Event description

## 🔒 CORS Configuration

The API is configured to accept requests from all origins:
```javascript
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
```

This allows your Android app to make requests without CORS restrictions.

## 🛑 Stopping the Server
Press `Ctrl+C` in the terminal running the server.

## 📈 Extending the API

### Add POST endpoint for new events:
```javascript
app.post('/api/calendar', (req, res) => {
  // Add new event logic
});
```

### Add filtering by date range:
```javascript
GET /api/calendar?startDate=2026-02-16&endDate=2026-02-18
```

### Add authentication:
```javascript
app.use(express.json());
app.use(authenticateToken); // Your auth middleware
```

## 🐛 Troubleshooting

**Port 3001 already in use:**
```bash
# Check what's using the port
netstat -ano | findstr :3001

# Kill the process or change the port in server.js
```

**Android app can't connect:**
- Verify firewall allows port 3001
- Check your PC IP with `ipconfig`
- Ensure both devices are on the same network
- Try pinging the PC IP from Android

**CORS errors:**
- The API allows all origins by default
- If needed, restrict to specific domains by changing `origin: '*'` in server.js

---

**Happy API Building! 🎉**
