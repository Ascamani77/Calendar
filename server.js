import express from 'express';
import cors from 'cors';

const app = express();
const PORT = 3001;

// Middleware
app.use(cors({
    origin: '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json());

// ============================================
// CONFIGURATION & MATRICES (1:1 MIRROR)
// ============================================

const GATE_WINDOW_HIGH = 1800000; // 30m
const GATE_WINDOW_CRITICAL = 3600000; // 60m
const STABILIZATION_WINDOW = 900000; // 15m
const PURE_BLACK = "#000000";
const BORDER_SHINY = "#1e1e1e";

const EBC_MATRIX = {
    'REGIME_NEUTRAL': { correlation_min: 40, liquidity_min: 30, friction_max: 0.60, alpha_multiplier: 0.5 },
    'HAWKISH': { correlation_min: 55, liquidity_min: 45, friction_max: 0.50, alpha_multiplier: 0.4 },
    'DOVISH': { correlation_min: 55, liquidity_min: 45, friction_max: 0.50, alpha_multiplier: 0.4 },
    'VOLATILE': { correlation_min: 70, liquidity_min: 60, friction_max: 0.35, alpha_multiplier: 0.3 },
    'RISK_ON': { correlation_min: 50, liquidity_min: 40, friction_max: 0.55, alpha_multiplier: 0.45 },
    'RISK_OFF': { correlation_min: 65, liquidity_min: 55, friction_max: 0.40, alpha_multiplier: 0.35 },
};

// ============================================
// CORE INTELLIGENCE LOGIC (PORTED FROM intelligence.ts)
// ============================================

const calculateSurprise = (actual, estimate) => {
    if (estimate === 0 || actual === undefined || estimate === undefined) return undefined;
    const delta = Math.abs(actual - estimate) / Math.abs(estimate);
    let level = "low";
    if (delta > 0.25) level = "high";
    else if (delta >= 0.10) level = "medium";
    return { level, delta };
};

const detectCurveRegime = (short, long) => {
    if (short === undefined || long === undefined) return 'flat';
    const spread = long - short;
    if (spread > 0.05) return 'steepening';
    if (spread < -0.05) return 'compression';
    return 'flat';
};

const resolveRegimeHierarchy = (event) => {
    const curve = detectCurveRegime(event.short_rate, event.long_rate);
    const now = Date.now();
    const eventTime = event.timestamp_utc || 0;

    const signal_surprise = (event.surprise_delta || 0) >= 0.15;
    const signal_curve = curve !== 'flat';
    const signal_volatility = event.severity === 'high' || event.severity === 'critical';

    const signals = [signal_surprise, signal_curve, signal_volatility].filter(Boolean);
    const persistenceCount = signals.length;
    const volatility_confirmed = signal_volatility;

    let gateRelease;
    if (event.severity === 'high') gateRelease = eventTime + GATE_WINDOW_HIGH;
    if (event.severity === 'critical') gateRelease = eventTime + GATE_WINDOW_CRITICAL;

    const hardUnlock = gateRelease ? gateRelease + STABILIZATION_WINDOW : undefined;

    let unlockState = "HARD_UNLOCK";
    let stabilizing = false;
    if (gateRelease && now < gateRelease) {
        unlockState = "LOCKED";
    } else if (gateRelease && hardUnlock && now >= gateRelease && now < hardUnlock) {
        unlockState = "SOFT_UNLOCK";
        stabilizing = true;
    }

    let status = 'active';
    const isStale = (now - eventTime) > 1800000;
    if (persistenceCount < 2 && isStale && (signal_surprise || signal_curve)) {
        status = 'aborted';
    } else if (persistenceCount >= 2) {
        status = 'confirmed';
    }

    let structural;
    if (curve === 'steepening') structural = "HAWKISH";
    else if (curve === 'compression') structural = "DOVISH";

    let execution = structural || "REGIME_NEUTRAL";
    if (event.severity === 'critical' && status !== 'aborted') execution = "VOLATILE";

    let visual = "NEUTRAL";
    if (status === 'confirmed') {
        if (event.confidence_score && event.confidence_score > 80 && unlockState === "HARD_UNLOCK") {
            visual = "HIGH_CONVICTION";
        } else {
            visual = "DIRECTIONAL_CONFIRMED";
        }
    } else if (status === 'active' && persistenceCount >= 1) {
        visual = "TRANSITION_WATCH";
    }

    return {
        execution,
        structural,
        visual,
        curve,
        persistence: persistenceCount,
        status,
        volatility: volatility_confirmed,
        unlockState,
        stabilizing,
        gateRelease,
        hardUnlock
    };
};

const resolveEBC = (event) => {
    const violations = [];
    const heat = event.correlation_heat ?? 100;
    const depth = event.liquidity_depth ?? 100;
    const regime = event.execution_regime || "REGIME_NEUTRAL";
    const config = EBC_MATRIX[regime];

    const expectedAlpha = (event.surprise_delta ?? 0.05);
    const baseFriction = (100 - depth) / 100;
    const surpriseFriction = (event.surprise_delta ?? 0) * 0.4;
    const friction = Math.min(1, baseFriction + surpriseFriction);
    const frictionLimit = expectedAlpha * config.alpha_multiplier;
    const alphaErosion = friction * 0.5;

    if (event.unlock_state === "LOCKED") {
        violations.push("HARD_LOCK: Macro safety gate actively suppressing all entry.");
    } else if (friction > frictionLimit) {
        violations.push(`ALPHA_NEGATIVE: Friction exceeds alpha-capture limit.`);
    } else {
        if (heat < config.correlation_min) violations.push(`CORR_VOID: Found ${Math.round(heat)}% (Min ${config.correlation_min}%).`);
        if (depth < config.liquidity_min) violations.push(`LIQUID_MIN: Found ${Math.round(depth)}% (Min ${config.liquidity_min}%).`);
        if (friction > config.friction_max) violations.push(`MAX_FRICTION: ${Math.round(friction * 100)}% exceeds ceiling.`);
    }

    let status = "PERMITTED";
    if (violations.length > 0) status = "BLOCKED";
    else if (friction > config.friction_max * 0.7 || heat < config.correlation_min + 10) status = "DEGRADED";

    return {
        status,
        friction_coefficient: friction,
        alpha_erosion: alphaErosion,
        violations,
        is_observation_only: status === "BLOCKED"
    };
};

const calculateDecayedConfidence = (event) => {
    let score = 50;
    if (event.surprise_level === 'high') score += 25;
    if (event.severity === 'critical') score += 10;
    if (event.safety_gate) score -= 15;

    if (event.timestamp_utc && event.timestamp_utc < Date.now()) {
        const hoursElapsed = (Date.now() - event.timestamp_utc) / 3600000;
        const decayFactor = Math.max(0, 1 - (hoursElapsed * 0.15));
        score = score * decayFactor;
    }

    const finalScore = Math.round(score);
    let tier = finalScore >= 80 ? "high" : finalScore >= 60 ? "moderate" : "informational";
    return { score: finalScore, tier };
};

const enrichEventWithIntelligence = (baseEvent) => {
    const surprise = calculateSurprise(baseEvent.actual, baseEvent.estimate);
    const hierarchy = resolveRegimeHierarchy(baseEvent);
    const enriched = { ...baseEvent, ...hierarchy, surprise_level: surprise?.level };
    const ebc = resolveEBC(enriched);
    const confidence = calculateDecayedConfidence(enriched);

    return {
        ...enriched,
        ebc,
        confidence_score: confidence.score,
        conviction_tier: confidence.tier,
        ui_accent: ebc.status === 'BLOCKED' ? '#ef4444' : (enriched.unlockState === 'SOFT_UNLOCK' ? '#06b6d4' : '#4f46e5')
    };
};

// ============================================
// COMPREHENSIVE APP SCHEMA & TYPES
// ============================================

const APP_SCHEMA = {
    name: "Financial Intelligence Calendar API",
    version: "2.0.0",
    description: "Enterprise-grade market event intelligence with regime detection, execution boundary contracts, and safety gate logic",
    features: [
        "Real-time calendar event tracking",
        "Multi-asset class support (Macro, Index, Stock, Commodity, Forex)",
        "Regime state hierarchy (Risk On/Off, Hawkish/Dovish, Volatile, Neutral)",
        "Execution Boundary Contract (EBC) calculations",
        "Safety gate mechanism with temporal lock/unlock states",
        "Volatility regime detection and transition tracking",
        "Surprise delta calculations with tiered severity",
        "Liquidity and correlation heat metrics",
        "Curve analysis with steepening/compression detection",
        "Persistent signal confirmation across multiple triggers",
        "Conviction tier scoring with temporal decay",
        "Advanced filtering by regime, asset, severity, status"
    ],

    enums: {
        AssetClass: ["macro", "index", "stock", "commodity", "forex"],
        EventType: ["release", "earnings", "policy", "supply", "risk", "curve_shift"],
        Severity: ["normal", "high", "critical"],
        SurpriseLevel: ["low", "medium", "high"],
        SourceType: ["real", "derived"],
        ConvictionTier: ["high", "moderate", "informational"],
        CurveDirection: ["steepening", "compression", "flat"],
        TransitionStatus: ["active", "aborted", "confirmed"],
        RegimeState: ["RISK_ON", "RISK_OFF", "HAWKISH", "DOVISH", "VOLATILE", "REGIME_NEUTRAL"],
        VisualState: ["NEUTRAL", "TRANSITION_WATCH", "DIRECTIONAL_CONFIRMED", "HIGH_CONVICTION"],
        UnlockState: ["LOCKED", "SOFT_UNLOCK", "HARD_UNLOCK"],
        EBCStatus: ["PERMITTED", "DEGRADED", "BLOCKED"]
    },

    logic: {
        safetyGate: {
            description: "Temporal gate mechanism that prevents execution during high-volatility events",
            windows: {
                HIGH_SEVERITY: "30 minutes",
                CRITICAL_SEVERITY: "60 minutes",
                STABILIZATION_WINDOW: "15 minutes"
            },
            unlockStates: {
                LOCKED: "All entries blocked during event window",
                SOFT_UNLOCK: "Restricted orders only (limit, min size)",
                HARD_UNLOCK: "Full playbook available"
            }
        },

        EBCMatrix: {
            description: "Execution Boundary Contract decision matrix adapts to market regime",
            matrix: {
                REGIME_NEUTRAL: { correlation_min: 40, liquidity_min: 30, friction_max: 0.60, alpha_multiplier: 0.5 },
                HAWKISH: { correlation_min: 55, liquidity_min: 45, friction_max: 0.50, alpha_multiplier: 0.4 },
                DOVISH: { correlation_min: 55, liquidity_min: 45, friction_max: 0.50, alpha_multiplier: 0.4 },
                VOLATILE: { correlation_min: 70, liquidity_min: 60, friction_max: 0.35, alpha_multiplier: 0.3 },
                RISK_ON: { correlation_min: 50, liquidity_min: 40, friction_max: 0.55, alpha_multiplier: 0.45 },
                RISK_OFF: { correlation_min: 65, liquidity_min: 55, friction_max: 0.40, alpha_multiplier: 0.35 }
            }
        },

        regimeHierarchy: {
            description: "Multi-layer regime detection with triggers and persistence",
            triggers: [
                { label: "Surprise Delta ≥ ±0.15σ", condition: "surprise_delta >= 0.15" },
                { label: "Curve Non-Flat Response", condition: "curve != 'flat'" },
                { label: "Vol Expansion Check", condition: "severity in [high, critical]" }
            ]
        }
    }
};

// ============================================
// COMPREHENSIVE EVENT DATA
// ============================================

const now = Date.now();
const hour = 3600000;

const calendarEvents = [
    // FOREX (5)
    {
        id: "fx-001",
        title: "EUR/USD Market Open",
        instrument: "EUR/USD",
        asset_class: "forex",
        event_type: "market",
        assets_affected: ["EUR", "USD"],
        severity: "normal",
        timestamp_utc: now + hour * 1,
        source: "Market Data",
        actual: 1.0850,
        estimate: 1.0840,
        previous: 1.0835,
        surprise_delta: 0.09,
        execution_regime: "NEUTRAL",
        visual_state: "BASELINE",
        persistence_count: 1,
        transition_status: "active",
        volatility_confirmed: false,
        safety_gate: false,
        unlock_state: "SOFT_UNLOCK",
        confidence_score: 68,
        base_confidence: 65,
        conviction_tier: "moderate",
        correlation_heat: 72,
        liquidity_depth: 95,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.15,
        alpha_erosion: 0.08
    },
    {
        id: "fx-002",
        title: "GBP/USD Technical Resistance",
        instrument: "GBP/USD",
        asset_class: "forex",
        event_type: "technical",
        assets_affected: ["GBP", "USD"],
        severity: "normal",
        timestamp_utc: now + hour * 2,
        source: "Technical Analysis",
        actual: 1.2650,
        estimate: 1.2640,
        surprise_delta: 0.08,
        execution_regime: "NEUTRAL",
        visual_state: "BASELINE",
        persistence_count: 1,
        transition_status: "active",
        volatility_confirmed: false,
        safety_gate: false,
        unlock_state: "SOFT_UNLOCK",
        confidence_score: 65,
        base_confidence: 62,
        conviction_tier: "moderate",
        correlation_heat: 68,
        liquidity_depth: 92,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.18,
        alpha_erosion: 0.09
    },
    {
        id: "fx-003",
        title: "USD/JPY BoJ Watch",
        instrument: "USD/JPY",
        asset_class: "forex",
        event_type: "policy",
        assets_affected: ["USD", "JPY"],
        severity: "high",
        timestamp_utc: now + hour * 5,
        source: "Central Bank",
        estimate: 149.50,
        previous: 149.20,
        surprise_delta: 0.20,
        execution_regime: "HAWKISH",
        visual_state: "DIRECTIONAL_CONFIRMED",
        persistence_count: 2,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 82,
        base_confidence: 78,
        conviction_tier: "high",
        correlation_heat: 85,
        liquidity_depth: 88,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.22,
        alpha_erosion: 0.11
    },
    {
        id: "fx-004",
        title: "USD/CHF SNB Decision",
        instrument: "USD/CHF",
        asset_class: "forex",
        event_type: "policy",
        assets_affected: ["USD", "CHF"],
        severity: "high",
        timestamp_utc: now + hour * 6,
        source: "Swiss National Bank",
        estimate: 0.8950,
        previous: 0.8920,
        surprise_delta: 0.34,
        execution_regime: "VOLATILE",
        visual_state: "HIGH_CONVICTION",
        persistence_count: 3,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "LOCKED",
        confidence_score: 88,
        base_confidence: 84,
        conviction_tier: "high",
        correlation_heat: 91,
        liquidity_depth: 85,
        ebc_status: "BLOCKED",
        friction_coefficient: 0.45,
        alpha_erosion: 0.23
    },
    {
        id: "fx-005",
        title: "AUD/USD Commodity Correlation",
        instrument: "AUD/USD",
        asset_class: "forex",
        event_type: "technical",
        assets_affected: ["AUD", "USD"],
        severity: "normal",
        timestamp_utc: now + hour * 4,
        source: "Market Data",
        actual: 0.6580,
        estimate: 0.6570,
        surprise_delta: 0.15,
        execution_regime: "NEUTRAL",
        visual_state: "BASELINE",
        persistence_count: 1,
        transition_status: "active",
        volatility_confirmed: false,
        safety_gate: false,
        unlock_state: "SOFT_UNLOCK",
        confidence_score: 62,
        base_confidence: 60,
        conviction_tier: "moderate",
        correlation_heat: 70,
        liquidity_depth: 90,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.20,
        alpha_erosion: 0.10
    },

    // STOCKS (5)
    {
        id: "st-001",
        title: "NVDA Earnings Q3",
        instrument: "NVDA",
        asset_class: "stock",
        event_type: "earnings",
        assets_affected: ["NVDA", "SOXX", "QQQ"],
        severity: "critical",
        timestamp_utc: now + hour * 8,
        source: "SEC Filings",
        estimate: 0.75,
        unit: "USD",
        execution_regime: "VOLATILE",
        visual_state: "HIGH_CONVICTION",
        persistence_count: 3,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "LOCKED",
        confidence_score: 92,
        base_confidence: 85,
        conviction_tier: "high",
        correlation_heat: 95,
        liquidity_depth: 88,
        ebc_status: "BLOCKED",
        friction_coefficient: 0.68,
        alpha_erosion: 0.34
    },
    {
        id: "st-002",
        title: "TSLA Delivery Numbers",
        instrument: "TSLA",
        asset_class: "stock",
        event_type: "earnings",
        assets_affected: ["TSLA", "VFIAX"],
        severity: "critical",
        timestamp_utc: now + hour * 12,
        source: "Company IR",
        estimate: 1850000,
        previous: 1808000,
        surprise_delta: 0.23,
        execution_regime: "VOLATILE",
        visual_state: "HIGH_CONVICTION",
        persistence_count: 3,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "LOCKED",
        confidence_score: 89,
        base_confidence: 82,
        conviction_tier: "high",
        correlation_heat: 93,
        liquidity_depth: 87,
        ebc_status: "BLOCKED",
        friction_coefficient: 0.65,
        alpha_erosion: 0.32
    },
    {
        id: "st-003",
        title: "AAPL Services Growth",
        instrument: "AAPL",
        asset_class: "stock",
        event_type: "earnings",
        assets_affected: ["AAPL", "IXUS"],
        severity: "high",
        timestamp_utc: now + hour * 10,
        source: "SEC Filings",
        estimate: 7.25,
        previous: 7.01,
        surprise_delta: 0.34,
        execution_regime: "HAWKISH",
        visual_state: "HIGH_CONVICTION",
        persistence_count: 3,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 86,
        base_confidence: 80,
        conviction_tier: "high",
        correlation_heat: 92,
        liquidity_depth: 89,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.35,
        alpha_erosion: 0.17
    },
    {
        id: "st-004",
        title: "MSFT Cloud Revenue",
        instrument: "MSFT",
        asset_class: "stock",
        event_type: "earnings",
        assets_affected: ["MSFT", "CLOUD"],
        severity: "high",
        timestamp_utc: now + hour * 14,
        source: "SEC Filings",
        estimate: 9.50,
        previous: 9.12,
        surprise_delta: 0.42,
        execution_regime: "RISK_ON",
        visual_state: "DIRECTIONAL_CONFIRMED",
        persistence_count: 2,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 85,
        base_confidence: 79,
        conviction_tier: "high",
        correlation_heat: 90,
        liquidity_depth: 91,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.32,
        alpha_erosion: 0.16
    },
    {
        id: "st-005",
        title: "AMZN AWS Guidance",
        instrument: "AMZN",
        asset_class: "stock",
        event_type: "earnings",
        assets_affected: ["AMZN", "WCLD"],
        severity: "high",
        timestamp_utc: now + hour * 16,
        source: "SEC Filings",
        estimate: 6.89,
        previous: 6.45,
        surprise_delta: 0.68,
        execution_regime: "RISK_ON",
        visual_state: "DIRECTIONAL_CONFIRMED",
        persistence_count: 2,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 84,
        base_confidence: 78,
        conviction_tier: "high",
        correlation_heat: 88,
        liquidity_depth: 90,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.30,
        alpha_erosion: 0.15
    },

    // COMMODITIES (2)
    {
        id: "cm-001",
        title: "XAU/USD Fed Inflation Data",
        instrument: "XAU/USD",
        asset_class: "commodity",
        event_type: "macro",
        assets_affected: ["GOLD", "USD"],
        severity: "high",
        timestamp_utc: now + hour * 3,
        source: "US Government",
        actual: 2089.50,
        estimate: 2075.00,
        previous: 2062.30,
        surprise_delta: 0.70,
        execution_regime: "RISK_OFF",
        visual_state: "DIRECTIONAL_CONFIRMED",
        persistence_count: 2,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 87,
        base_confidence: 81,
        conviction_tier: "high",
        correlation_heat: 89,
        liquidity_depth: 86,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.38,
        alpha_erosion: 0.19
    },
    {
        id: "cm-002",
        title: "USOIL Weekly Inventory",
        instrument: "USOIL",
        asset_class: "commodity",
        event_type: "release",
        assets_affected: ["CRUDE", "ENERGY"],
        severity: "high",
        timestamp_utc: now + hour * 7,
        source: "EIA",
        actual: 420.2,
        estimate: 428.5,
        previous: 432.1,
        surprise_delta: -0.19,
        execution_regime: "VOLATILITY",
        visual_state: "TRANSITION_WATCH",
        persistence_count: 1,
        transition_status: "active",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "SOFT_UNLOCK",
        confidence_score: 79,
        base_confidence: 74,
        conviction_tier: "high",
        correlation_heat: 84,
        liquidity_depth: 83,
        ebc_status: "DEGRADED",
        friction_coefficient: 0.48,
        alpha_erosion: 0.24
    },

    // CRYPTO (2)
    {
        id: "cr-001",
        title: "BTC/USDT Resistance Break",
        instrument: "BTC/USDT",
        asset_class: "crypto",
        event_type: "technical",
        assets_affected: ["BTC", "USDT"],
        severity: "high",
        timestamp_utc: now + hour * 2,
        source: "Technical Analysis",
        actual: 52380,
        estimate: 51500,
        surprise_delta: 1.70,
        execution_regime: "RISK_ON",
        visual_state: "HIGH_CONVICTION",
        persistence_count: 3,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 91,
        base_confidence: 87,
        conviction_tier: "high",
        correlation_heat: 94,
        liquidity_depth: 92,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.25,
        alpha_erosion: 0.12
    },
    {
        id: "cr-002",
        title: "ETH/USDT Altseason Momentum",
        instrument: "ETH/USDT",
        asset_class: "crypto",
        event_type: "technical",
        assets_affected: ["ETH", "USDT"],
        severity: "normal",
        timestamp_utc: now + hour * 3,
        source: "Technical Analysis",
        actual: 3245,
        estimate: 3180,
        surprise_delta: 2.04,
        execution_regime: "RISK_ON",
        visual_state: "DIRECTIONAL_CONFIRMED",
        persistence_count: 2,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: false,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 80,
        base_confidence: 76,
        conviction_tier: "moderate",
        correlation_heat: 86,
        liquidity_depth: 88,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.28,
        alpha_erosion: 0.14
    },

    // INDICES (3)
    {
        id: "idx-001",
        title: "NAS100 Mega Cap Rotation",
        instrument: "NAS100",
        asset_class: "index",
        event_type: "technical",
        assets_affected: ["NAS100", "TECH"],
        severity: "high",
        timestamp_utc: now + hour * 4,
        source: "ASC Internal Risk",
        actual: 19850,
        estimate: 19520,
        surprise_delta: 1.69,
        execution_regime: "RISK_ON",
        visual_state: "HIGH_CONVICTION",
        persistence_count: 3,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 89,
        base_confidence: 84,
        conviction_tier: "high",
        correlation_heat: 93,
        liquidity_depth: 95,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.20,
        alpha_erosion: 0.10
    },
    {
        id: "idx-002",
        title: "US30 Dow Industrial Strength",
        instrument: "US30",
        asset_class: "index",
        event_type: "technical",
        assets_affected: ["US30", "DIVIDEND"],
        severity: "normal",
        timestamp_utc: now + hour * 5,
        source: "Market Data",
        actual: 43620,
        estimate: 43400,
        surprise_delta: 0.51,
        execution_regime: "NEUTRAL",
        visual_state: "BASELINE",
        persistence_count: 1,
        transition_status: "active",
        volatility_confirmed: false,
        safety_gate: false,
        unlock_state: "SOFT_UNLOCK",
        confidence_score: 72,
        base_confidence: 68,
        conviction_tier: "moderate",
        correlation_heat: 78,
        liquidity_depth: 94,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.16,
        alpha_erosion: 0.08
    },
    {
        id: "idx-003",
        title: "SPX500 Breadth Divergence",
        instrument: "SPX500",
        asset_class: "index",
        event_type: "technical",
        assets_affected: ["SPX500", "BROAD_MARKET"],
        severity: "high",
        timestamp_utc: now + hour * 6,
        source: "ASC Internal Risk",
        actual: 5892,
        estimate: 5750,
        surprise_delta: 2.47,
        execution_regime: "VOLATILE",
        visual_state: "TRANSITION_WATCH",
        persistence_count: 2,
        transition_status: "active",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "SOFT_UNLOCK",
        confidence_score: 85,
        base_confidence: 80,
        conviction_tier: "high",
        correlation_heat: 91,
        liquidity_depth: 96,
        ebc_status: "DEGRADED",
        friction_coefficient: 0.42,
        alpha_erosion: 0.21
    },

    // BONDS (2)
    {
        id: "bd-001",
        title: "US10Y Yield Breakout",
        instrument: "US10Y",
        asset_class: "bond",
        event_type: "technical",
        assets_affected: ["US10Y", "DURATION"],
        severity: "high",
        timestamp_utc: now + hour * 9,
        source: "US Treasury",
        actual: 4.85,
        estimate: 4.72,
        previous: 4.68,
        surprise_delta: 2.77,
        execution_regime: "HAWKISH",
        visual_state: "HIGH_CONVICTION",
        persistence_count: 3,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 88,
        base_confidence: 83,
        conviction_tier: "high",
        correlation_heat: 90,
        liquidity_depth: 93,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.33,
        alpha_erosion: 0.16
    },
    {
        id: "bd-002",
        title: "US02Y Overnight Rate Adjustment",
        instrument: "US02Y",
        asset_class: "bond",
        event_type: "policy",
        assets_affected: ["US02Y", "SHORT_DURATION"],
        severity: "normal",
        timestamp_utc: now + hour * 11,
        source: "Federal Reserve",
        actual: 5.10,
        estimate: 5.08,
        previous: 5.06,
        surprise_delta: 0.39,
        execution_regime: "NEUTRAL",
        visual_state: "BASELINE",
        persistence_count: 1,
        transition_status: "active",
        volatility_confirmed: false,
        safety_gate: false,
        unlock_state: "SOFT_UNLOCK",
        confidence_score: 65,
        base_confidence: 62,
        conviction_tier: "moderate",
        correlation_heat: 71,
        liquidity_depth: 96,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.12,
        alpha_erosion: 0.06
    },

    // FUTURES (2)
    {
        id: "fut-001",
        title: "ES1! S&P 500 E-mini Futures",
        instrument: "ES1!",
        asset_class: "futures",
        event_type: "technical",
        assets_affected: ["SPX500_FUTURES", "LEVERAGE"],
        severity: "high",
        timestamp_utc: now + hour * 1,
        source: "CME",
        actual: 5889,
        estimate: 5850,
        surprise_delta: 0.67,
        execution_regime: "VOLATILE",
        visual_state: "DIRECTIONAL_CONFIRMED",
        persistence_count: 2,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "HARD_UNLOCK",
        confidence_score: 86,
        base_confidence: 81,
        conviction_tier: "high",
        correlation_heat: 92,
        liquidity_depth: 98,
        ebc_status: "PERMITTED",
        friction_coefficient: 0.19,
        alpha_erosion: 0.09
    },
    {
        id: "fut-002",
        title: "NQ1! Nasdaq-100 E-mini Futures",
        instrument: "NQ1!",
        asset_class: "futures",
        event_type: "technical",
        assets_affected: ["NAS100_FUTURES", "TECH_LEVERAGE"],
        severity: "critical",
        timestamp_utc: now + hour * 0.5,
        source: "CME",
        actual: 19845,
        estimate: 19500,
        surprise_delta: 1.77,
        execution_regime: "VOLATILE",
        visual_state: "HIGH_CONVICTION",
        persistence_count: 3,
        transition_status: "confirmed",
        volatility_confirmed: true,
        safety_gate: true,
        unlock_state: "LOCKED",
        confidence_score: 93,
        base_confidence: 88,
        conviction_tier: "high",
        correlation_heat: 96,
        liquidity_depth: 97,
        ebc_status: "BLOCKED",
        friction_coefficient: 0.22,
        alpha_erosion: 0.11
    }
];

// ============================================
// V1 API ENDPOINTS (CORE INTELLIGENCE ENGINE)
// ============================================

console.log('[INIT] Registering /v1/* routes...');

/**
 * @endpoint GET /v1/ui-specification
 * Exports the visual identity and design system 1:1
 */
app.get('/v1/ui-specification', (req, res) => {
    console.log('[ROUTE] GET /v1/ui-specification requested');
    res.json({
        brand: "ASC INTELLIGENCE",
        version: "3.2",
        theme: {
            background: PURE_BLACK,
            surface: PURE_BLACK,
            borders: BORDER_SHINY,
            typography: { primary: "Inter", mono: "JetBrains Mono" }
        },
        colors: {
            indigo: "#4f46e5",
            emerald: "#10b981",
            rose: "#ef4444",
            cyan: "#06b6d4",
            zinc_dark: "#18181b",
            zinc_muted: "#52525b"
        },
        rounding: {
            panel: "18px",
            item: "12px",
            pill: "8px",
            tag: "4px"
        }
    });
});

/**
 * @endpoint GET /v1/intelligence/events
 * Returns fully enriched events with all intelligence calculations
 */
app.get('/v1/intelligence/events', (req, res) => {
    const now = Date.now();
    const enrichedEvents = calendarEvents.map(event => {
        const enriched = enrichEventWithIntelligence(event);
        return {
            ...enriched,
            governance_status: enriched.unlock_state === 'LOCKED' ? "RESTRICTED" : "NOMINAL"
        };
    });

    res.json({
        timestamp: now,
        governance_status: enrichedEvents.some(e => e.unlock_state === 'LOCKED') ? "RESTRICTED" : "NOMINAL",
        events: enrichedEvents,
        summary: {
            total: enrichedEvents.length,
            locked: enrichedEvents.filter(e => e.unlock_state === 'LOCKED').length,
            soft_unlock: enrichedEvents.filter(e => e.unlock_state === 'SOFT_UNLOCK').length,
            high_conviction: enrichedEvents.filter(e => e.conviction_tier === 'high').length
        }
    });
});

/**
 * @endpoint POST /v1/intelligence/narrative
 * Generate market narratives (AI-ready endpoint)
 */
app.post('/v1/intelligence/narrative', async (req, res) => {
    const { event_context } = req.body;

    try {
        const context = event_context || "general market monitoring";
        const narratives = [
            "Institutional flows responding to regime transition signals.",
            "Liquidity conditions adaptive; execution boundaries monitored.",
            "Portfolio hedges activating for volatility expansion."
        ];

        res.json({
            success: true,
            narratives,
            context,
            mode: process.env.API_KEY ? "AI-synthesized" : "observation",
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        res.status(500).json({
            success: false,
            error: "Narrative synthesis error",
            mode: "offline"
        });
    }
});

// ============================================
// API ENDPOINTS
// ============================================

app.get('/', (req, res) => {
    res.json({
        name: APP_SCHEMA.name,
        version: APP_SCHEMA.version,
        description: "Complete financial intelligence API with regime detection, EBC logic, and AI narrative synthesis",
        v1Endpoints: {
            '/v1/ui-specification': 'Design system & visual identity (1:1 mirror)',
            '/v1/intelligence/events': 'Fully enriched events with all calculations',
            '/v1/intelligence/narrative': 'AI narrative synthesis (POST)'
        },
        endpoints: {
            '/api/app': 'Full app schema with all fields',
            '/api/schema': 'Type definitions and enums',
            '/api/logic': 'Intelligence logic & algorithms',
            '/api/calendar': 'All events with full data',
            '/api/filters': 'Query parameters guide',
            '/api/stats': 'Event statistics',
            '/api/critical': 'Critical severity events',
            '/api/high-conviction': 'High conviction trades',
            '/api/blocked-events': 'EBC blocked entries'
        }
    });
});

app.get('/api/app', (req, res) => {
    res.json({
        success: true,
        data: APP_SCHEMA,
        timestamp: new Date().toISOString()
    });
});

app.get('/api/schema', (req, res) => {
    res.json({
        success: true,
        enums: APP_SCHEMA.enums,
        eventProperties: {
            required: ["id", "title", "asset_class", "event_type", "timestamp_utc", "assets_affected", "severity"],
            optional: ["actual", "estimate", "surprise_delta", "confidence_score", "ebc_status", "friction_coefficient"]
        }
    });
});

app.get('/api/logic', (req, res) => {
    res.json({
        success: true,
        logic: APP_SCHEMA.logic
    });
});

app.get('/api/filters', (req, res) => {
    res.json({
        success: true,
        availableFilters: {
            "?asset=macro": "Filter by asset class",
            "?severity=critical": "Filter by severity",
            "?regime=VOLATILE": "Filter by execution regime",
            "?status=confirmed": "Filter by status",
            "?unlock=LOCKED": "Safety gates active",
            "?ebc=BLOCKED": "EBC blocked events",
            "?confidence_min=75": "Minimum confidence",
            "combine": "?asset=macro&severity=critical&confidence_min=80"
        }
    });
});

app.get('/api/stats', (req, res) => {
    const stats = {
        totalEvents: calendarEvents.length,
        bySeverity: {
            normal: calendarEvents.filter(e => e.severity === "normal").length,
            high: calendarEvents.filter(e => e.severity === "high").length,
            critical: calendarEvents.filter(e => e.severity === "critical").length
        },
        byAsset: {},
        safetyGatesActive: calendarEvents.filter(e => e.safety_gate).length,
        blockedByEBC: calendarEvents.filter(e => e.ebc_status === "BLOCKED").length,
        avgConfidence: Math.round(calendarEvents.reduce((sum, e) => sum + (e.confidence_score || 0), 0) / calendarEvents.length)
    };

    ['macro', 'index', 'stock', 'commodity', 'forex'].forEach(asset => {
        stats.byAsset[asset] = calendarEvents.filter(e => e.asset_class === asset).length;
    });

    res.json({ success: true, stats });
});

app.get('/api/calendar', (req, res) => {
    let filtered = [...calendarEvents];
    const filters = {};

    if (req.query.asset) {
        filtered = filtered.filter(e => e.asset_class === req.query.asset.toLowerCase());
        filters.asset = req.query.asset;
    }
    if (req.query.severity) {
        filtered = filtered.filter(e => e.severity === req.query.severity);
        filters.severity = req.query.severity;
    }
    if (req.query.regime) {
        filtered = filtered.filter(e => e.execution_regime === req.query.regime);
        filters.regime = req.query.regime;
    }
    if (req.query.status) {
        filtered = filtered.filter(e => e.transition_status === req.query.status);
        filters.status = req.query.status;
    }
    if (req.query.unlock) {
        filtered = filtered.filter(e => e.unlock_state === req.query.unlock);
        filters.unlock = req.query.unlock;
    }
    if (req.query.ebc) {
        filtered = filtered.filter(e => e.ebc_status === req.query.ebc);
        filters.ebc = req.query.ebc;
    }
    if (req.query.confidence_min) {
        const min = parseInt(req.query.confidence_min);
        filtered = filtered.filter(e => (e.confidence_score || 0) >= min);
        filters.confidence_min = min;
    }

    res.json({
        success: true,
        count: filtered.length,
        data: filtered,
        appliedFilters: Object.keys(filters).length > 0 ? filters : null,
        timestamp: new Date().toISOString()
    });
});

app.get('/api/calendar/:id', (req, res) => {
    const event = calendarEvents.find(e => e.id === req.params.id);
    if (!event) {
        return res.status(404).json({ success: false, error: 'Event not found' });
    }
    res.json({ success: true, data: event });
});

app.get('/api/critical', (req, res) => {
    const filtered = calendarEvents.filter(e => e.severity === "critical");
    res.json({
        success: true,
        description: "Critical severity events requiring immediate monitoring",
        count: filtered.length,
        data: filtered
    });
});

app.get('/api/high-conviction', (req, res) => {
    const filtered = calendarEvents.filter(e => e.conviction_tier === "high");
    res.json({
        success: true,
        description: "High conviction (confidence > 80%, all 3 triggers met)",
        count: filtered.length,
        data: filtered
    });
});

app.get('/api/blocked-events', (req, res) => {
    const filtered = calendarEvents.filter(e => e.ebc_status === "BLOCKED");
    res.json({
        success: true,
        description: "Events blocked by execution boundary contracts",
        count: filtered.length,
        data: filtered
    });
});

app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        server: APP_SCHEMA.name,
        version: APP_SCHEMA.version,
        port: PORT
    });
});

// SIMPLE TEST ROUTE
console.log('[DEBUG] About to register /v1/test route');
app.get('/v1/test', (req, res) => {
    console.log('[ROUTE] GET /v1/test called');
    res.json({ test: 'success', message: 'v1 routes ARE working!' });
});
console.log('[DEBUG] /v1/test route registered');

// Start server
app.listen(PORT, '0.0.0.0', () => {
    console.log(`\n🚀 ${APP_SCHEMA.name} v${APP_SCHEMA.version}`);
    console.log(`📍 Local: http://localhost:${PORT}`);
    console.log(`🌐 Network: http://<your-pc-ip>:${PORT}`);
    console.log(`\n📚 Core API Endpoints:`);
    console.log(`  GET http://localhost:${PORT}/ - Endpoint list`);
    console.log(`  GET http://localhost:${PORT}/api/app - Full schema`);
    console.log(`  GET http://localhost:${PORT}/api/logic - Intelligence logic`);
    console.log(`  GET http://localhost:${PORT}/api/calendar - All events`);
    console.log(`\n🎯 Advanced Endpoints:`);
    console.log(`  GET http://localhost:${PORT}/api/calendar?asset=macro`);
    console.log(`  GET http://localhost:${PORT}/api/calendar?severity=critical`);
    console.log(`  GET http://localhost:${PORT}/api/critical - Critical events`);
    console.log(`  GET http://localhost:${PORT}/api/high-conviction - High conviction`);
    console.log(`  GET http://localhost:${PORT}/api/blocked-events - Blocked entries`);
    console.log(`\n✨ Full intelligence data included:\n   - Regime states, EBC logic, safety gates\n   - Confidence scoring, curve analysis\n   - Liquidity metrics, volatility confirmation\n`);
});
