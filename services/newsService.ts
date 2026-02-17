
import { ASCEvent, AssetClass, EventType, Severity, SourceType, RegimeState, VisualState, UnlockState, StrategyEligibility, EBCStatus } from '../types';
import { calculateSurprise, evaluateSafetyGate, calculateDecayedConfidence, resolveRegimeHierarchy, resolveEBC } from '../intelligence';
import { mockEvents } from './mockData';

const INSTITUTIONAL_REGISTRY: Record<string, { source: string; base_ccy: string }> = {
  'ECB': { source: 'European Central Bank', base_ccy: 'EUR' },
  'BOE': { source: 'Bank of England', base_ccy: 'GBP' },
  'FOMC': { source: 'Federal Reserve Board', base_ccy: 'USD' },
  'CPI': { source: 'FRED / BLS', base_ccy: 'USD' },
  'NVDA': { source: 'SEC / Investor Relations', base_ccy: 'USD' },
  'EIA': { source: 'Dept of Energy', base_ccy: 'USD' }
};

function resolveStrategyEligibility(event: any, regime: RegimeState, unlock: UnlockState, ebcStatus: EBCStatus): StrategyEligibility | undefined {
  if (ebcStatus === EBCStatus.BLOCKED || unlock === UnlockState.LOCKED) {
    return { 
      bias: 'neutral', 
      class: 'None', 
      risk_posture: 'halted', 
      rationale: 'Execution Boundary Contract violation. Strategic eligibility revoked.' 
    };
  }

  const isHawkish = regime === RegimeState.HAWKISH || (event.surprise_delta > 0 && event.title.includes('CPI'));
  const isDovish = regime === RegimeState.DOVISH || (event.surprise_delta < 0 && event.title.includes('CPI'));

  const risk_posture = ebcStatus === EBCStatus.DEGRADED || unlock === UnlockState.SOFT_UNLOCK ? 'defensive' : 'aggressive';

  if (isHawkish) {
    return {
      bias: 'short',
      class: 'Momentum Expansion (Rates High)',
      risk_posture,
      rationale: 'Positive data surprise confirms hawkish regime. Look for exhaustion at prior day highs.'
    };
  }
  if (isDovish) {
    return {
      bias: 'long',
      class: 'Mean Reversion (Dovish Shift)',
      risk_posture,
      rationale: 'Downside surprise suggests positioning squeeze. Eligible for reversal playbooks.'
    };
  }

  return { bias: 'neutral', class: 'Range Compression', risk_posture: 'defensive', rationale: 'Low delta surprise. Fading volatility expected.' };
}

function normalizeRealEvent(item: any, id: string): ASCEvent {
  const title = item.event || item.title || "Unknown Event";
  let sourceInfo = { source: 'ASC_DATA_PROXY', base_ccy: 'USD' };
  for (const [key, info] of Object.entries(INSTITUTIONAL_REGISTRY)) {
    if (title.toUpperCase().includes(key)) { sourceInfo = info; break; }
  }

  const baseEvent: any = {
    id,
    asset_class: item.asset_class || 'macro',
    source: sourceInfo.source,
    source_type: 'real',
    event_type: item.type || 'release',
    timestamp_utc: new Date(item.time || item.date || Date.now()).getTime(),
    assets_affected: [sourceInfo.base_ccy, ...(item.extra_assets || [])],
    title,
    actual: item.actual,
    estimate: item.estimate,
    short_rate: item.short_rate,
    long_rate: item.long_rate,
    unit: item.unit || '%',
    severity: item.impact === 'high' || item.impact === 'critical' ? item.impact : 'normal',
    surprise_level: calculateSurprise(item.actual, item.estimate)?.level,
    surprise_delta: calculateSurprise(item.actual, item.estimate)?.delta,
  };

  const { execution, drivers, triggers, tactics, visual, curve, persistence, status, volatility, gateRelease, hardUnlock, unlockState, stabilizing } = resolveRegimeHierarchy(baseEvent);
  const { score, tier } = calculateDecayedConfidence(baseEvent, visual);
  
  const now = Date.now();
  const timeSince = now - baseEvent.timestamp_utc;
  const isPast = timeSince > 0;

  const initialEvent: Partial<ASCEvent> = {
    ...baseEvent,
    execution_regime: execution,
    unlock_state: unlockState,
    correlation_heat: isPast ? Math.floor(Math.random() * 60) + 40 : undefined,
    liquidity_depth: isPast ? Math.min(100, 30 + (timeSince / 60000) * 4) : 95,
  };

  const ebc = resolveEBC(initialEvent);

  const event: ASCEvent = {
    ...initialEvent as ASCEvent,
    ebc,
    visual_state: visual,
    curve_direction: curve,
    persistence_count: persistence,
    transition_status: status,
    volatility_confirmed: volatility,
    neutral_drivers: drivers,
    transition_triggers: triggers,
    allowed_tactics: tactics,
    confidence_score: score,
    conviction_tier: tier,
    gate_release_time: gateRelease,
    hard_unlock_time: hardUnlock,
    is_stabilizing: stabilizing,
    safety_gate: false,
    sentiment_divergence: isPast && Math.random() > 0.85, 
    strategy_context: isPast ? resolveStrategyEligibility(baseEvent, execution, unlockState, ebc.status) : undefined,
    narrative_summary: item.narrative || (status === 'aborted'
      ? "Signals failed to sustain persistence. Neutral bias."
      : visual === VisualState.HIGH_CONVICTION
      ? "High conviction directional regime confirmed."
      : "Standard market operation within planned volatility parameters."),
  };

  event.safety_gate = evaluateSafetyGate(event);
  return event;
}

function propagateForexRegime(macroEvent: ASCEvent): ASCEvent[] {
  if (macroEvent.asset_class !== 'macro') return [];
  
  const baseCcy = macroEvent.assets_affected[0];
  const pairs = baseCcy === 'USD' 
    ? ['EURUSD', 'GBPUSD', 'USDJPY'] 
    : baseCcy === 'EUR' ? ['EURUSD', 'EURGBP', 'EURJPY'] : [`${baseCcy}USD`];
  
  return pairs.map(pair => {
    const id = `fx-${macroEvent.id}-${pair}`;
    const derivedScore = Math.max(0, (macroEvent.confidence_score || 50) - 10);
    
    return {
      ...macroEvent,
      id,
      title: `${pair} Transmission Signal`,
      asset_class: 'forex',
      source: 'ASC Transmission Model',
      source_type: 'derived',
      assets_affected: [pair],
      confidence_score: derivedScore,
      correlation_heat: macroEvent.correlation_heat ? macroEvent.correlation_heat - 5 : undefined,
      narrative_summary: `Derived from ${macroEvent.title}. Transmission lag accounted for in safety window.`
    };
  });
}

export async function fetchNormalizedEvents(): Promise<ASCEvent[]> {
  try {
    const now = Date.now();
    
    const primarySeeds = [
      { 
        event: "BoE Policy Shift", 
        time: new Date(now - 7200000).toISOString(), 
        actual: 5.5, estimate: 5.0, impact: "critical",
        narrative: "Major hawkish surprise. Confirmation badge active as volatility stabilized."
      },
      { 
        event: "US Core CPI", 
        time: new Date(now - 3600000).toISOString(), 
        actual: 0.4, estimate: 0.2, impact: "high",
        narrative: "Upside inflation surprise. Soft Unlock phase active - Limit orders recommended."
      },
      { 
        event: "ECB Rate Announcement", 
        time: new Date(now - 1800000).toISOString(), 
        actual: 4.5, estimate: 4.5, impact: "high",
        narrative: "Hold confirmed. Safety Gate active due to liquidity gap during press conference."
      },
      { 
        event: "NVDA Earnings Q3", 
        time: new Date(now + 3600000).toISOString(), 
        impact: "critical", 
        asset_class: "stock",
        narrative: "Tier-1 Tech earnings. Anticipate significant index-wide volatility contagion."
      }
    ].map((s, i) => normalizeRealEvent(s, `real-${i}`));

    const allEvents: ASCEvent[] = [...primarySeeds];
    
    primarySeeds.forEach(s => {
      if (s.asset_class === 'macro') {
        allEvents.push(...propagateForexRegime(s));
      }
    });

    return allEvents.length > 0 ? allEvents.sort((a, b) => a.timestamp_utc - b.timestamp_utc) : mockEvents;
  } catch (err) {
    console.warn("Normalization engine fault. Defaulting to mock dataset.", err);
    return mockEvents;
  }
}
