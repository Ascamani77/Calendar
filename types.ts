
export type AssetClass = "macro" | "index" | "stock" | "commodity" | "forex" | "crypto" | "bond" | "futures";
export type EventType = "release" | "earnings" | "policy" | "supply" | "risk" | "curve_shift";
export type Severity = "normal" | "high" | "critical";
export type SurpriseLevel = "low" | "medium" | "high";
export type SourceType = "real" | "derived";
export type ConvictionTier = "high" | "moderate" | "informational";
export type CurveDirection = "steepening" | "compression" | "flat";
export type TransitionStatus = "active" | "aborted" | "confirmed";

export enum RegimeState {
  RISK_ON = "RISK_ON",
  RISK_OFF = "RISK_OFF",
  HAWKISH = "HAWKISH",
  DOVISH = "DOVISH",
  VOLATILE = "VOLATILE",
  REGIME_NEUTRAL = "REGIME_NEUTRAL"
}

export enum VisualState {
  NEUTRAL = "NEUTRAL",
  TRANSITION_WATCH = "TRANSITION_WATCH",
  DIRECTIONAL_CONFIRMED = "DIRECTIONAL_CONFIRMED",
  HIGH_CONVICTION = "HIGH_CONVICTION"
}

export enum UnlockState {
  LOCKED = "LOCKED",
  SOFT_UNLOCK = "SOFT_UNLOCK",
  HARD_UNLOCK = "HARD_UNLOCK"
}

export enum EBCStatus {
  PERMITTED = "PERMITTED",
  DEGRADED = "DEGRADED",
  BLOCKED = "BLOCKED"
}

export interface TransitionTrigger {
  label: string;
  status: 'met' | 'pending';
}

export interface StrategyEligibility {
  bias: 'long' | 'short' | 'neutral' | 'bi-directional';
  class: string;
  risk_posture: 'aggressive' | 'defensive' | 'halted';
  rationale: string;
}

export interface ExecutionBoundaryContract {
  status: EBCStatus;
  friction_coefficient: number; // 0-1 (1 = max friction/untradeable)
  alpha_erosion: number; // Estimated % of move lost to spread
  violations: string[];
  is_observation_only: boolean;
}

export interface ASCEvent {
  id: string;
  instrument?: string;
  asset_class: AssetClass;
  source: string;
  source_type: SourceType;
  event_type: EventType;
  timestamp_utc: number;
  assets_affected: string[];
  title: string;

  // Numerical Metrics
  actual?: number;
  estimate?: number;
  previous?: number;
  unit?: string;
  surprise_delta?: number;
  surprise_level?: SurpriseLevel;

  // Market Reaction Intelligence
  sentiment_divergence?: boolean;
  correlation_heat?: number;
  liquidity_depth?: number;

  // Strategy & Execution Layer
  strategy_context?: StrategyEligibility;
  ebc?: ExecutionBoundaryContract;

  // Explicit Curve Metrics
  short_rate?: number;
  long_rate?: number;
  curve_direction?: CurveDirection;

  // Regime Hierarchy
  execution_regime: RegimeState;
  structural_regime?: RegimeState;
  visual_state: VisualState;

  // Persistence & Governance
  persistence_count: number;
  transition_status: TransitionStatus;
  volatility_confirmed: boolean;

  // Safety Gate & Stabilization
  severity: Severity;
  safety_gate: boolean;
  unlock_state: UnlockState;
  gate_release_time?: number;
  hard_unlock_time?: number;
  is_stabilizing?: boolean;

  // Governance Console Data
  neutral_drivers?: string[];
  transition_triggers?: TransitionTrigger[];
  allowed_tactics?: string[];

  // Confidence & Decay
  confidence_score?: number;
  base_confidence?: number;
  conviction_tier?: ConvictionTier;

  terminal_rate_repriced?: boolean;
  narrative_summary: string;
  model_id?: string;
  parent_event_id?: string;
}

export interface IntelligenceState {
  isSafetyGateRaised: boolean;
  activeSignals: string[];
}
