
import { ASCEvent, SurpriseLevel, Severity, ConvictionTier, RegimeState, TransitionTrigger, VisualState, CurveDirection, TransitionStatus, UnlockState, EBCStatus, ExecutionBoundaryContract } from './types';

export const GATE_WINDOW_HIGH = 1800000; // 30m
export const GATE_WINDOW_CRITICAL = 3600000; // 60m
export const STABILIZATION_WINDOW = 900000; // 15m (Soft to Hard transition)

/**
 * EBC DECISION MATRIX CONFIGURATION
 * Adaptive thresholds based on Market Regime
 */
const EBC_MATRIX = {
  [RegimeState.REGIME_NEUTRAL]: { correlation_min: 40, liquidity_min: 30, friction_max: 0.60, alpha_multiplier: 0.5 },
  [RegimeState.HAWKISH]:        { correlation_min: 55, liquidity_min: 45, friction_max: 0.50, alpha_multiplier: 0.4 },
  [RegimeState.DOVISH]:         { correlation_min: 55, liquidity_min: 45, friction_max: 0.50, alpha_multiplier: 0.4 },
  [RegimeState.VOLATILE]:       { correlation_min: 70, liquidity_min: 60, friction_max: 0.35, alpha_multiplier: 0.3 },
  [RegimeState.RISK_ON]:        { correlation_min: 50, liquidity_min: 40, friction_max: 0.55, alpha_multiplier: 0.45 },
  [RegimeState.RISK_OFF]:       { correlation_min: 65, liquidity_min: 55, friction_max: 0.40, alpha_multiplier: 0.35 },
};

export const detectCurveRegime = (short?: number, long?: number): CurveDirection => {
  if (short === undefined || long === undefined) return 'flat';
  const spread = long - short;
  if (spread > 0.05) return 'steepening';
  if (spread < -0.05) return 'compression';
  return 'flat';
};

export const getCurveSymbol = (direction: CurveDirection): string => {
  switch (direction) {
    case 'steepening': return '↗';
    case 'compression': return '↘';
    default: return '→';
  }
};

export const calculateSurprise = (actual: number, estimate: number): { level: SurpriseLevel; delta: number } | undefined => {
  if (estimate === 0 || actual === undefined || estimate === undefined) return undefined;
  const delta = Math.abs(actual - estimate) / Math.abs(estimate);
  let level: SurpriseLevel = "low";
  if (delta > 0.25) level = "high";
  else if (delta >= 0.10) level = "medium";
  return { level, delta };
};

export const resolveEBC = (event: Partial<ASCEvent>): ExecutionBoundaryContract => {
  const violations: string[] = [];
  const heat = event.correlation_heat ?? 100;
  const depth = event.liquidity_depth ?? 100;
  const regime = event.execution_regime || RegimeState.REGIME_NEUTRAL;
  const config = EBC_MATRIX[regime];
  
  // Calculate expected alpha based on surprise magnitude (Proxy for expected move)
  const expectedAlpha = (event.surprise_delta ?? 0.05) * 1.0; 
  
  // Friction logic: (1 - depth/100) + (volatility factor)
  const baseFriction = (100 - depth) / 100;
  const surpriseFriction = (event.surprise_delta ?? 0) * 0.4;
  const friction = Math.min(1, baseFriction + surpriseFriction);
  
  // ALPHA-TO-FRICTION RULE: Hard constraint
  // If friction consumes more than X% of the alpha, block.
  const frictionLimit = expectedAlpha * config.alpha_multiplier;
  const alphaErosion = friction * 0.5; // Estimated direct slippage %

  // Deterministic Invalidation Logic
  if (event.unlock_state === UnlockState.LOCKED) {
    violations.push("HARD_LOCK: Macro safety gate actively suppressing all entry.");
  } else if (friction > frictionLimit) {
    violations.push(`ALPHA_NEGATIVE: Friction (${Math.round(friction * 100)}%) exceeds alpha-capture limit (${Math.round(frictionLimit * 100)}%).`);
  } else {
    if (heat < config.correlation_min) violations.push(`CORR_VOID: Regime requires ${config.correlation_min}% correlation. Found ${heat}%.`);
    if (depth < config.liquidity_min) violations.push(`LIQUID_MIN: Depth at ${depth}% fails ${regime} minimum of ${config.liquidity_min}%.`);
    if (friction > config.friction_max) violations.push(`MAX_FRICTION: Current friction ${Math.round(friction * 100)}% exceeds ceiling for ${regime}.`);
  }

  let status = EBCStatus.PERMITTED;
  if (violations.length > 0) status = EBCStatus.BLOCKED;
  else if (friction > config.friction_max * 0.7 || heat < config.correlation_min + 10) status = EBCStatus.DEGRADED;

  return {
    status,
    friction_coefficient: friction,
    alpha_erosion: alphaErosion,
    violations,
    is_observation_only: status === EBCStatus.BLOCKED
  };
};

export const resolveRegimeHierarchy = (event: Partial<ASCEvent>): { 
  execution: RegimeState, 
  structural?: RegimeState,
  drivers?: string[],
  triggers?: TransitionTrigger[],
  tactics?: string[],
  visual: VisualState,
  curve: CurveDirection,
  persistence: number,
  status: TransitionStatus,
  volatility: boolean,
  gateRelease?: number,
  hardUnlock?: number,
  unlockState: UnlockState,
  stabilizing?: boolean
} => {
  const curve = detectCurveRegime(event.short_rate, event.long_rate);
  const now = Date.now();
  const eventTime = event.timestamp_utc || 0;
  
  const signal_surprise = (event.surprise_delta || 0) >= 0.15;
  const signal_curve = curve !== 'flat';
  const signal_volatility = event.severity === 'high' || event.severity === 'critical';
  
  const signals = [signal_surprise, signal_curve, signal_volatility].filter(Boolean);
  const persistenceCount = signals.length;
  const volatility_confirmed = signal_volatility;

  let gateRelease: number | undefined;
  if (event.severity === 'high') gateRelease = eventTime + GATE_WINDOW_HIGH;
  if (event.severity === 'critical') gateRelease = eventTime + GATE_WINDOW_CRITICAL;
  
  const hardUnlock = gateRelease ? gateRelease + STABILIZATION_WINDOW : undefined;

  let unlockState = UnlockState.HARD_UNLOCK;
  let stabilizing = false;
  if (gateRelease && now < gateRelease) {
    unlockState = UnlockState.LOCKED;
  } else if (gateRelease && hardUnlock && now >= gateRelease && now < hardUnlock) {
    unlockState = UnlockState.SOFT_UNLOCK;
    stabilizing = true;
  }

  let status: TransitionStatus = 'active';
  const isStale = (now - eventTime) > 1800000;
  if (persistenceCount < 2 && isStale && (signal_surprise || signal_curve)) {
    status = 'aborted';
  } else if (persistenceCount >= 2) {
    status = 'confirmed';
  }

  let structural: RegimeState | undefined;
  if (curve === 'steepening') structural = RegimeState.HAWKISH;
  else if (curve === 'compression') structural = RegimeState.DOVISH;

  let execution: RegimeState = structural || RegimeState.REGIME_NEUTRAL;
  if (event.severity === 'critical' && status !== 'aborted') execution = RegimeState.VOLATILE;

  let visual = VisualState.NEUTRAL;
  if (status === 'confirmed') {
    if (event.confidence_score && event.confidence_score > 80 && unlockState === UnlockState.HARD_UNLOCK) {
      visual = VisualState.HIGH_CONVICTION;
    } else {
      visual = VisualState.DIRECTIONAL_CONFIRMED;
    }
  } else if (status === 'active' && persistenceCount >= 1) {
    visual = VisualState.TRANSITION_WATCH;
  }

  const drivers: string[] = [
    `Liquidity: ${unlockState.replace('_', ' ')}`,
    volatility_confirmed ? "Vol Expansion Verified" : "Vol Within Norms",
    `Persistence: ${persistenceCount}/3`
  ];

  const triggers: TransitionTrigger[] = [
    { label: "Surprise Delta ≥ ±0.15σ", status: signal_surprise ? 'met' : 'pending' },
    { label: "Curve Non-Flat Response", status: signal_curve ? 'met' : 'pending' },
    { label: "Vol Expansion Check", status: signal_volatility ? 'met' : 'pending' }
  ];

  const tactics = unlockState === UnlockState.LOCKED 
    ? ["Block All Entries"] 
    : (unlockState === UnlockState.SOFT_UNLOCK ? ["Limit Orders", "Min Order Size"] : ["Full Playbook Available"]);

  return { execution, structural, drivers, triggers, tactics, visual, curve, persistence: persistenceCount, status, volatility: volatility_confirmed, gateRelease, hardUnlock, unlockState, stabilizing };
};

export const calculateDecayedConfidence = (event: Partial<ASCEvent>, visualState: VisualState): { score: number; tier: ConvictionTier } => {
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
  let tier: ConvictionTier = finalScore >= 80 ? "high" : finalScore >= 60 ? "moderate" : "informational";
  return { score: finalScore, tier };
};

export const evaluateSafetyGate = (event: ASCEvent): boolean => {
  const now = Date.now();
  if (!event.gate_release_time) return false;
  return now >= event.timestamp_utc - 300000 && now < event.gate_release_time;
};

export const formatTimeRemaining = (target?: number): string => {
  if (!target) return "";
  const diff = target - Date.now();
  if (diff <= 0) return "00:00";
  const mins = Math.floor(diff / 60000);
  const secs = Math.floor((diff % 60000) / 1000);
  return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
};
