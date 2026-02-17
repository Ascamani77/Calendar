
import React, { createContext, useContext, useReducer, useEffect } from 'react';
import { IntelligenceState, ASCEvent } from '../types';

interface IntelligenceContextType {
  state: IntelligenceState & {
    watchlist: string[];
    dismissedAlerts: string[];
    lastSync: number | null;
    error: string | null;
  };
  dispatch: React.Dispatch<any>;
}

const IntelligenceContext = createContext<IntelligenceContextType | undefined>(undefined);

const STORAGE_KEY = 'asc_intelligence_prefs';

const initialState = {
  isSafetyGateRaised: false,
  activeSignals: [],
  watchlist: [],
  dismissedAlerts: [],
  lastSync: null,
  error: null,
};

function intelligenceReducer(state: any, action: any) {
  switch (action.type) {
    case 'SET_SYNC':
      return { ...state, lastSync: action.payload, error: null };
    case 'SET_ERROR':
      return { ...state, error: action.payload };
    case 'TOGGLE_WATCHLIST':
      const newWatchlist = state.watchlist.includes(action.payload)
        ? state.watchlist.filter((id: string) => id !== action.payload)
        : [...state.watchlist, action.payload];
      return { ...state, watchlist: newWatchlist };
    case 'DISMISS_ALERT':
      return { ...state, dismissedAlerts: [...state.dismissedAlerts, action.payload] };
    case 'UPDATE_GATE':
      return { ...state, isSafetyGateRaised: action.payload };
    case 'LOAD_PERSISTENCE':
      return { ...state, ...action.payload };
    default:
      return state;
  }
}

export const IntelligenceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, dispatch] = useReducer(intelligenceReducer, initialState);

  useEffect(() => {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      dispatch({ type: 'LOAD_PERSISTENCE', payload: JSON.parse(saved) });
    }
  }, []);

  useEffect(() => {
    const { watchlist, dismissedAlerts } = state;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ watchlist, dismissedAlerts }));
  }, [state.watchlist, state.dismissedAlerts]);

  return (
    <IntelligenceContext.Provider value={{ state, dispatch }}>
      {children}
    </IntelligenceContext.Provider>
  );
};

export const useIntelligence = () => {
  const context = useContext(IntelligenceContext);
  if (!context) throw new Error('useIntelligence must be used within IntelligenceProvider');
  return context;
};
