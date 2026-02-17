
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

const rootElement = document.getElementById('root');

if (!rootElement) {
  console.error("Critical Error: Root element not found.");
} else {
  try {
    const root = ReactDOM.createRoot(rootElement);
    root.render(
      <React.StrictMode>
        <App />
      </React.StrictMode>
    );
  } catch (err) {
    console.error("Mounting Failure:", err);
    rootElement.innerHTML = `
      <div style="background: #0a0a0b; color: #ef4444; height: 100vh; display: flex; align-items: center; justify-content: center; font-family: sans-serif; text-align: center; padding: 20px;">
        <div>
          <h1 style="font-size: 24px; margin-bottom: 10px;">Intelligence System Offline</h1>
          <p style="color: #71717a; font-size: 14px;">A module resolution error occurred. Please refresh or check your connection.</p>
        </div>
      </div>
    `;
  }
}

window.addEventListener('unhandledrejection', (event) => {
  console.warn('Unhandled promise rejection:', event.reason);
});
