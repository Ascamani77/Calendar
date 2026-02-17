
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { fetchNormalizedEvents } from './services/newsService';
import { EventCard } from './components/EventCard';
import { ASCEvent } from './types';
import { formatTimeRemaining } from './intelligence';
import { IntelligenceProvider, useIntelligence } from './context/IntelligenceContext';

const AppContent: React.FC = () => {
  const { state, dispatch } = useIntelligence();
  const [filter, setFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [events, setEvents] = useState<ASCEvent[]>([]);
  const [loading, setLoading] = useState(true);

  const categories = ["all", "macro", "forex", "stock", "commodity", "index", "crypto", "bond", "futures"];

  const isStale = state.lastSync && (Date.now() - state.lastSync > 120000);

  const loadData = useCallback(async () => {
    try {
      const data = await fetchNormalizedEvents();
      if (!data || data.length === 0) throw new Error("No data received");

      setEvents(data);
      dispatch({ type: 'SET_SYNC', payload: Date.now() });

      const activeGate = data.some(e => e.safety_gate);
      dispatch({ type: 'UPDATE_GATE', payload: activeGate });
    } catch (err) {
      console.error("Failed to load intelligence data:", err);
      dispatch({ type: 'SET_ERROR', payload: 'Data Feed Interrupted' });
    } finally {
      setLoading(false);
    }
  }, [dispatch]);

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 60000);

    return () => {
      clearInterval(interval);
    };
  }, [loadData]);

  const categorized = useMemo(() => {
    const todayStart = new Date().setHours(0, 0, 0, 0);
    const tomorrowStart = todayStart + 86400000;

    let filtered = events;
    if (filter !== "all") filtered = filtered.filter(e => e.asset_class === filter);
    if (search) {
      const s = search.toLowerCase();
      filtered = filtered.filter(e =>
        e.title.toLowerCase().includes(s) ||
        (e.instrument && e.instrument.toLowerCase().includes(s)) ||
        e.assets_affected.some(a => a.toLowerCase().includes(s))
      );
    }

    const sorted = [...filtered].sort((a, b) => a.timestamp_utc - b.timestamp_utc);

    return {
      today: sorted.filter(e => e.timestamp_utc >= todayStart && e.timestamp_utc < tomorrowStart),
      upcoming: sorted.filter(e => e.timestamp_utc >= tomorrowStart),
    };
  }, [events, filter, search]);

  const activeGateEvent = events.find(e => e.safety_gate);

  if (state.error && events.length === 0) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center p-6 text-center">
        <div className="max-w-md space-y-4">
          <div className="text-red-500 text-4xl mb-4 font-black">!</div>
          <h1 className="text-xl font-black uppercase tracking-tighter text-white">System Fault</h1>
          <p className="text-zinc-500 text-xs font-bold leading-relaxed">{state.error}. Re-establishing connection to multi-source feeds...</p>
          <button onClick={() => window.location.reload()} className="px-6 py-2 bg-black border border-[#1e1e1e] rounded-md text-[10px] font-black uppercase tracking-widest text-zinc-400 hover:text-white transition-colors">Force Refresh</button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-black text-[#e4e4e7] selection:bg-indigo-500/30 font-sans">
      <div className="bg-black border-b border-[#1e1e1e] h-10 flex items-center px-6 overflow-hidden sticky top-0 z-50">
        <div className="flex items-center gap-4 w-full">
          <span className="text-[9px] font-black text-indigo-400 uppercase tracking-[0.2em] whitespace-nowrap bg-black px-2 py-0.5 rounded-tag border border-[#1e1e1e]">Intelligence Feed</span>
          {isStale && (
            <span className="text-[8px] font-black text-red-500 animate-pulse bg-red-950/40 px-2 py-0.5 rounded-tag border border-red-900 uppercase">Stale Data Feed</span>
          )}
        </div>
      </div>

      <div className="w-full py-10">
        <section className="sticky top-16 z-30 mb-16 flex flex-wrap lg:flex-nowrap items-center justify-between gap-6 p-3 bg-black/95 backdrop-blur-xl border border-[#1e1e1e] rounded-panel">
          <div className="flex bg-black p-1.5 rounded-pill border border-[#1e1e1e] overflow-x-auto no-scrollbar max-w-full">
            {categories.map(cat => (
              <button
                key={cat}
                onClick={() => setFilter(cat)}
                className={`px-4 sm:px-6 py-2.5 rounded-tag text-[11px] font-black uppercase tracking-widest transition-all whitespace-nowrap ${filter === cat ? 'bg-[#1e1e1e] text-white shadow-lg' : 'text-zinc-600 hover:text-zinc-400'}`}
              >
                {cat}
              </button>
            ))}
          </div>
          <div className="flex-1 relative">
            <input
              type="text"
              placeholder="SEARCH ASSETS OR INSTRUMENTS..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-black border border-[#1e1e1e] rounded-pill px-5 py-3 text-[12px] font-bold text-zinc-200 placeholder:text-zinc-900 focus:outline-none focus:border-indigo-600 transition-all uppercase tracking-widest"
            />
            <div className="absolute right-4 top-1/2 -translate-y-1/2 opacity-20 text-zinc-500">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>
            </div>
          </div>
        </section>

        <main className="space-y-24">
          {loading ? (
            <div className="py-40 flex flex-col items-center gap-6">
              <div className="w-10 h-10 border-2 border-indigo-900/30 border-t-indigo-500 rounded-full animate-spin" />
              <div className="text-[11px] font-black text-zinc-800 uppercase tracking-[0.6em] animate-pulse">Syncing Multi-Source Market Feeds</div>
            </div>
          ) : (
            <>
              {events.length === 0 ? (
                <div className="py-20 text-center">
                  <div className="text-zinc-900 text-6xl font-black mb-4">Ø</div>
                  <div className="text-zinc-700 uppercase text-[12px] font-black tracking-[0.4em]">No actionable intelligence matched.</div>
                </div>
              ) : (
                <>
                  <section>
                    <div className="flex items-center gap-8 mb-12 px-6">
                      <div className="flex items-center gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 animate-pulse" />
                        <h2 className="text-[11px] font-black text-white uppercase tracking-[0.6em]">Live Session</h2>
                      </div>
                      <div className="h-px flex-1 bg-gradient-to-r from-[#1e1e1e] to-transparent" />
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                      {categorized.today.map(e => (
                        <EventCard key={e.id} event={e} onAssetClick={(asset) => setSearch(asset)} />
                      ))}
                    </div>
                  </section>

                  <section>
                    <div className="flex items-center gap-8 mb-12 px-6">
                      <div className="flex items-center gap-3">
                        <div className="w-1.5 h-1.5 rounded-full bg-zinc-800" />
                        <h2 className="text-[11px] font-black text-zinc-600 uppercase tracking-[0.6em]">Horizon Analysis</h2>
                      </div>
                      <div className="h-px flex-1 bg-gradient-to-r from-[#1e1e1e] to-transparent" />
                    </div>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                      {categorized.upcoming.map(e => (
                        <EventCard key={e.id} event={e} onAssetClick={(asset) => setSearch(asset)} />
                      ))}
                    </div>
                  </section>
                </>
              )}
            </>
          )}
        </main>

        <footer className="mt-40 border-t border-[#1e1e1e] pt-12 pb-20 px-6 flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="text-[9px] font-black text-zinc-800 uppercase tracking-[0.2em]">© 2025 ASC Governance Console</div>
          <div className="flex gap-8">
            <span className="text-[9px] font-black text-zinc-800 uppercase tracking-[0.2em] hover:text-indigo-400 cursor-pointer transition-colors">Terminal Protocol</span>
            <span className="text-[9px] font-black text-zinc-800 uppercase tracking-[0.2em] hover:text-indigo-400 cursor-pointer transition-colors">Risk Documentation</span>
            <span className="text-[9px] font-black text-zinc-800 uppercase tracking-[0.2em] hover:text-indigo-400 cursor-pointer transition-colors">API Connectivity</span>
          </div>
        </footer>
      </div>
    </div>
  );
};

const App: React.FC = () => (
  <IntelligenceProvider>
    <AppContent />
  </IntelligenceProvider>
);

export default App;
