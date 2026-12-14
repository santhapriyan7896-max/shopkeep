// Counts every request sent to the AI provider (shops' assistants, the website demo,
// and the model checks made when the server starts), so admins can see how close the
// free tier is to its daily limit. The app stores them; requests made before the app
// is ready wait in a short buffer.
const listeners = new Set();
let pending = [];

export const aiMeter = {
  // ev: { source: "shops" | "demo", model, ok, status }
  record(ev) {
    if (!listeners.size) {
      if (pending.length < 200) pending.push(ev);
      return;
    }
    for (const fn of listeners) {
      try {
        fn(ev);
      } catch {}
    }
  },
  on(fn) {
    listeners.add(fn);
    const early = pending;
    pending = [];
    early.forEach((ev) => this.record(ev));
    return () => listeners.delete(fn);
  },
};

// For Gemini's fetch helpers: record a generateContent request once it has an answer.
export function meterGemini(source, path, status) {
  const m = String(path).match(/\/models\/([^:]+):generateContent/);
  if (m) aiMeter.record({ source, model: m[1], ok: status >= 200 && status < 300, status });
}
