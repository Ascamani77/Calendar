
import React, { useState, useEffect } from 'react';
import { ASCEvent, RegimeState, VisualState, UnlockState, EBCStatus } from '../types';
import { formatTimeRemaining } from '../intelligence';
import { useIntelligence } from '../context/IntelligenceContext';

interface EventCardProps {
  event: ASCEvent;
  onAssetClick?: (asset: string) => void;
}

export const EventCard: React.FC<EventCardProps> = ({ event, onAssetClick }) => {
  const { state, dispatch } = useIntelligence();
  const [expanded, setExpanded] = useState(false);
  const [timer, setTimer] = useState("");
  const [progress, setProgress] = useState(100);
  
  const isWatched = state.watchlist.includes(event.id);
  const now = Date.now();
  const isPast = event.timestamp_utc < now;
  const isLocked = event.unlock_state === UnlockState.LOCKED;
  const isSoft = event.unlock_state === UnlockState.SOFT_UNLOCK;
  const isHard = event.unlock_state === UnlockState.HARD_UNLOCK;
  
  useEffect(() => {
    const target = isLocked ? event.gate_release_time : (isSoft ? event.hard_unlock_time : null);
    const start = isLocked ? event.timestamp_utc : (isSoft ? event.gate_release_time : null);

    if (!target || !start) {
      setTimer("");
      setProgress(100);
      return;
    }

    const interval = setInterval(() => {
      const currentTime = Date.now();
      setTimer(formatTimeRemaining(target));
      
      const total = target - start;
      const elapsed = currentTime - start;
      const pct = Math.max(0, Math.min(100, 100 - (elapsed / total) * 100));
      setProgress(pct);
    }, 1000);

    return () => clearInterval(interval);
  }, [isLocked, isSoft, event.timestamp_utc, event.gate_release_time, event.hard_unlock_time]);

  const dateStr = new Date(event.timestamp_utc).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
  
  const getVisualStyles = () => {
    if (event.ebc?.status === EBCStatus.BLOCKED) {
       return { card: "border-red-900/50 bg-red-950/10", badge: "bg-red-600 text-white border-red-500", header: "text-zinc-100" };
    }
    if (event.transition_status === 'aborted') {
      return { card: "border-[#1e1e1e] bg-black grayscale opacity-40", badge: "bg-black text-zinc-600 border-[#1e1e1e]", header: "text-zinc-600" };
    }
    if (isSoft) {
      return { card: "border-cyan-500/30 bg-black shadow-[0_0_15px_rgba(6,182,212,0.05)]", badge: "bg-cyan-600 text-white border-cyan-500", header: "text-zinc-100" };
    }
    if (isHard && isPast && event.persistence_count >= 2) {
      return { card: "border-indigo-500/30 bg-black", badge: "bg-indigo-600 text-white border-indigo-400", header: "text-white" };
    }
    return { card: "border-[#1e1e1e] bg-black hover:bg-black", badge: "bg-[#1e1e1e] text-zinc-500 border-zinc-900", header: "text-zinc-400" };
  };

  const styles = getVisualStyles();
  const showConfirmedBadge = isHard && isPast && event.persistence_count >= 2;
  const biasColor = event.strategy_context?.bias === 'long' ? 'text-emerald-500' : event.strategy_context?.bias === 'short' ? 'text-rose-500' : 'text-zinc-600';

  const getStabilizationColor = (val: number) => {
    if (val < 40) return 'bg-rose-600';
    if (val <= 70) return 'bg-amber-600';
    return 'bg-emerald-600';
  };

  const liq = event.liquidity_depth || 0;
  const corr = (event.correlation_heat !== undefined) ? event.correlation_heat : 50;
  const isStabilizingLabel = (liq > 70 && corr > 70) ? "Structure stabilizing" : (liq < 40 || corr < 40) ? "Fragmented market" : "Normalizing";

  return (
    <div className={`relative p-5 rounded-item border transition-all duration-300 group ${styles.card} ${isWatched ? 'ring-1 ring-indigo-500/40' : ''}`}>
      <button 
        onClick={() => dispatch({ type: 'TOGGLE_WATCHLIST', payload: event.id })}
        className={`absolute -top-2 -left-2 w-7 h-7 rounded-full border border-[#1e1e1e] bg-black flex items-center justify-center transition-all z-20 ${isWatched ? 'text-indigo-500 border-indigo-500 shadow-[0_0_10px_rgba(99,102,241,0.2)]' : 'text-zinc-800 hover:text-zinc-500'}`}
      >
        <svg className="w-3 h-3" fill={isWatched ? "currentColor" : "none"} viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 5a2 2 0 012-2h10a2 2 0 012 2v16l-7-3.5L5 21V5z" />
        </svg>
      </button>

      <div className="flex flex-col gap-4">
        <div className="flex justify-between items-start gap-4">
          <div className="flex flex-col gap-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[9px] font-black uppercase tracking-[0.2em] text-zinc-700">{event.asset_class}</span>
              <div className="flex items-center gap-1.5">
                <span className={`text-[8px] px-1.5 py-0.5 rounded-tag font-bold uppercase border whitespace-nowrap transition-all duration-500 ${styles.badge}`}>
                  {timer ? `${isLocked ? 'LOCKED' : 'SOFT'} [${timer}]` : (isSoft ? "SOFT UNLOCK" : showConfirmedBadge ? "REGIME CONFIRMED" : "PLANNED")}
                </span>
                {timer && (
                  <div className="w-10 h-1 bg-black rounded-full overflow-hidden border border-[#1e1e1e]">
                    <div className={`h-full transition-all duration-1000 ${isLocked ? 'bg-rose-600' : 'bg-cyan-500'}`} style={{ width: `${progress}%` }} />
                  </div>
                )}
              </div>
            </div>
            <h3 className={`text-base font-extrabold uppercase tracking-tight transition-colors truncate ${styles.header}`}>
              {event.title}
            </h3>
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <div className={`text-[8px] font-black px-2 py-1 rounded-tag border tracking-[0.15em] uppercase flex items-center gap-1.5 whitespace-nowrap transition-all duration-300 ${
              event.ebc?.status === EBCStatus.BLOCKED ? 'bg-red-600 border-red-400 text-white shadow-[0_0_10px_rgba(239,68,68,0.2)]' :
              'bg-black border-[#1e1e1e] text-emerald-500'
            }`}>
              <span className={`w-1 h-1 rounded-full ${event.ebc?.status === EBCStatus.PERMITTED ? 'bg-emerald-500 animate-pulse' : 'bg-current'}`} />
              EBC: {event.ebc?.status}
            </div>
            <div className="text-[11px] font-bold text-zinc-400 mono bg-black px-2 py-0.5 rounded-tag border border-[#1e1e1e]">
              {dateStr}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 py-3 px-3 bg-black rounded-pill border border-[#1e1e1e]">
           <div className="flex items-center gap-5">
              {event.strategy_context && (
                <div className="flex items-center gap-4 pr-5 border-r border-[#1e1e1e]">
                  <div className="flex flex-col">
                    <span className="text-[7px] text-zinc-700 font-black uppercase tracking-[0.3em] mb-0.5">Strategy Bias</span>
                    <span className={`text-[10px] font-bold uppercase tracking-tight flex items-center gap-1 ${biasColor}`}>
                      <span className="w-1 h-1 rounded-full bg-current opacity-30" />
                      {event.strategy_context.bias}
                    </span>
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[7px] text-zinc-700 font-black uppercase tracking-[0.3em] mb-0.5">Posture</span>
                    <span className={`text-[10px] font-bold uppercase tracking-tight ${
                      event.strategy_context.risk_posture === 'aggressive' ? 'text-emerald-500' : 
                      event.strategy_context.risk_posture === 'halted' ? 'text-rose-500' : 'text-zinc-600'
                    }`}>
                      {event.strategy_context.risk_posture}
                    </span>
                  </div>
                </div>
              )}
              
              <div className="flex flex-col gap-1 cursor-help" title="Vitals reflect liquidity depth and cross-asset correlation stability.">
                <span className="text-[7px] text-zinc-700 font-black uppercase tracking-[0.3em]">Market Vitals</span>
                <div className="flex gap-0.5">
                  {[...Array(6)].map((_, i) => {
                    const heat = (corr) / 100 * 6;
                    const depth = (liq) / 100 * 6;
                    return (
                      <div key={i} className="flex flex-col gap-0.5">
                         <div className={`w-1.5 h-1.5 rounded-[1px] transition-colors duration-500 ${i < heat ? 'bg-indigo-500' : 'bg-black border border-[#1e1e1e]'}`} />
                         <div className={`w-1.5 h-1.5 rounded-[1px] transition-colors duration-500 ${i < depth ? 'bg-emerald-600' : 'bg-black border border-[#1e1e1e]'}`} />
                      </div>
                    )
                  })}
                </div>
              </div>
           </div>

           <div className="flex flex-wrap gap-1 justify-end max-w-[30%]">
             {event.assets_affected.map(asset => (
               <span key={asset} className="text-[8px] font-bold px-1.5 py-0.5 bg-black border border-[#1e1e1e] rounded-tag text-zinc-700 uppercase mono">
                 {asset}
               </span>
             ))}
           </div>
        </div>

        <p className={`text-[11px] leading-relaxed font-medium px-1 transition-opacity duration-500 ${
          event.strategy_context?.risk_posture === 'defensive' || event.strategy_context?.risk_posture === 'halted' 
          ? 'text-zinc-600 opacity-60 italic' 
          : 'text-zinc-500'
        }`}>
          {event.ebc?.status === EBCStatus.BLOCKED ? "Boundary contract breach: Observation-Only mode mandated." : event.narrative_summary}
        </p>
      </div>

      <div className="mt-4 border-t border-[#1e1e1e] pt-3 flex flex-col gap-3">
        <div className="flex justify-between items-center opacity-30 px-1">
          <div className="text-[8px] text-zinc-800 font-black uppercase tracking-widest classified-text">{event.source}</div>
          <div className="flex gap-0.5">
            {[1, 2, 3].map(i => (
              <div key={i} className={`w-3 h-1 rounded-full ${i <= event.persistence_count ? 'bg-emerald-600' : 'bg-black border border-[#1e1e1e]'}`} />
            ))}
          </div>
        </div>

        <button 
          onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center justify-between group/btn text-[8px] font-black uppercase tracking-[0.3em] text-zinc-800 hover:text-indigo-500 transition-colors py-1"
        >
          <span>Intelligence Monitor <span className="opacity-30 ml-1">[{expanded ? 'CLOSE' : 'OPEN'}]</span></span>
          <svg className={`w-2 h-2 transition-transform duration-300 ${expanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={4} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {expanded && (
          <div className="space-y-4 animate-in fade-in slide-in-from-top-2 duration-300">
            <div className="p-3 bg-black border border-[#1e1e1e] rounded-pill">
               <div className="flex justify-between items-center mb-3">
                 <h4 className="text-[8px] text-zinc-700 font-black uppercase tracking-[0.25em]">Market Stabilization</h4>
                 <span className={`text-[8px] font-black uppercase tracking-widest mono ${isStabilizingLabel === 'Fragmented market' ? 'text-rose-500' : isStabilizingLabel === 'Structure stabilizing' ? 'text-emerald-500' : 'text-amber-500'}`}>
                   {isStabilizingLabel}
                 </span>
               </div>
               <div className="space-y-3">
                 <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[8px] text-zinc-800 font-bold uppercase tracking-wider">Liquidity Recovery</span>
                      <span className="text-[10px] font-bold mono text-zinc-500">{liq}%</span>
                    </div>
                    <div className="h-1 bg-black border border-[#1e1e1e] rounded-full overflow-hidden">
                       <div className={`h-full transition-all duration-700 ${getStabilizationColor(liq)}`} style={{ width: `${liq}%` }} />
                    </div>
                 </div>
                 <div>
                    <div className="flex justify-between items-center mb-1">
                      <span className="text-[8px] text-zinc-800 font-bold uppercase tracking-wider">Correlation Alignment</span>
                      <span className="text-[10px] font-bold mono text-zinc-500">{corr}%</span>
                    </div>
                    <div className="h-1 bg-black border border-[#1e1e1e] rounded-full overflow-hidden">
                       <div className={`h-full transition-all duration-700 ${getStabilizationColor(corr)}`} style={{ width: `${corr}%` }} />
                    </div>
                 </div>
               </div>
            </div>

            {event.strategy_context && (
              <div className="bg-black border border-indigo-950 rounded-pill p-3">
                <div className="text-[8px] text-indigo-500 font-black uppercase mb-1.5 tracking-[0.2em]">Tactical Rationale</div>
                <div className="text-[10px] text-zinc-400 font-medium leading-relaxed">
                  {event.strategy_context.rationale}
                </div>
              </div>
            )}
            
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <h4 className="text-[8px] text-zinc-800 font-black uppercase tracking-[0.2em]">Protocol Triggers</h4>
                {event.transition_triggers?.map((t, i) => (
                  <div key={i} className={`flex items-center gap-2 text-[9px] font-bold ${t.status === 'met' ? 'text-emerald-500' : 'text-zinc-800'}`}>
                    <div className={`w-1 h-1 rounded-full ${t.status === 'met' ? 'bg-emerald-500 shadow-[0_0_5px_#10b981]' : 'bg-black border border-zinc-900'}`} />
                    {t.label}
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <h4 className="text-[8px] text-zinc-800 font-black uppercase tracking-[0.2em]">Boundary Faults</h4>
                <div className="flex flex-wrap gap-1.5">
                  {event.ebc?.violations.length ? (
                    event.ebc.violations.map((v, i) => (
                      <span key={i} className="text-[7px] leading-tight px-1.5 py-1 bg-red-950/40 text-red-500 border border-red-900/40 rounded-tag font-bold uppercase mono">
                        {v.split(':')[0]}
                      </span>
                    ))
                  ) : (
                    <span className="text-[7px] px-1.5 py-1 bg-emerald-950/20 text-emerald-600 border border-emerald-900/20 rounded-tag font-bold uppercase mono">Nominal Status</span>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};