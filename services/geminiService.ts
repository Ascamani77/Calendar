
import { ASCEvent } from "../types";

export async function synthesizeMarketNarrative(events: ASCEvent[]): Promise<string[]> {
  const offlineNarratives = [
    "Offline: Monitoring liquidity recovery post-BoE volatility spike.",
    "Offline: Delta surprise in US CPI suggests potential regime shift.",
    "Offline: Safety gate active for upcoming FOMC policy decision."
  ];

  const apiKey = typeof process !== 'undefined' && process.env ? process.env.API_KEY : null;

  if (!apiKey) return offlineNarratives;

  try {
    // Dynamic import to prevent top-level resolution failure
    const { GoogleGenAI } = await import("@google/genai");
    const ai = new GoogleGenAI({ apiKey });
    
    const recentEvents = events.filter(e => e.timestamp_utc < Date.now()).slice(-3);
    const upcomingEvents = events.filter(e => e.timestamp_utc > Date.now()).slice(0, 2);

    if (recentEvents.length === 0 && upcomingEvents.length === 0) {
      return ["Monitoring market regime for potential shifts."];
    }

    const prompt = `Analyze these financial events and provide 3 ultra-concise, institutional-grade market intelligence snippets (max 15 words each). 
    Focus on regime shifts, liquidity, and volatility. 
    Format: Return only the 3 lines, one per line.
    Past: ${recentEvents.map(e => `${e.title} (Surprise: ${e.surprise_delta})`).join(', ')}
    Upcoming: ${upcomingEvents.map(e => e.title).join(', ')}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: prompt,
      config: {
        temperature: 0.2,
        maxOutputTokens: 200
      }
    });

    const text = response.text || "";
    const lines = text.split('\n')
      .map(line => line.replace(/^\d+\.\s*/, '').trim())
      .filter(line => line.length > 5);

    return lines.length > 0 ? lines.slice(0, 3) : ["Market regime stable. Monitoring volatility clusters."];
  } catch (error) {
    console.warn("Gemini Service Error (Falling back to offline mode):", error);
    return offlineNarratives;
  }
}
