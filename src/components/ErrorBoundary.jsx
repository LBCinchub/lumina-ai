import React from 'react';
export default class ErrorBoundary extends React.Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error('Page failed to load', error); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="fixed inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-lg font-semibold">This page didn’t load</p>
        <p className="text-sm text-muted-foreground">A new version may have been published. Reload to get it.</p>
        <div className="flex gap-3">
          <button className="px-4 py-2 rounded-full bg-foreground text-background" onClick={() => window.location.reload()}>Reload</button>
          <button className="px-4 py-2 rounded-full border border-border" onClick={() => window.location.assign('/')}>Go to chat</button>
        </div>
      </div>
    );
  }
}
