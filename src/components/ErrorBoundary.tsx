import { Component, type ReactNode } from 'react';

interface Props { message: string; action: string; onReset: () => void; children: ReactNode }

/**
 * Si una pantalla falla al dibujarse, enseña el error en vez de dejar toda la app
 * en blanco, con un botón para volver. El error sale también en la consola.
 */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { console.error(error); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="error-screen">
        <p className="error">{this.props.message}</p>
        <p className="muted small">{this.state.error.message}</p>
        <button onClick={() => { this.setState({ error: null }); this.props.onReset(); }}>{this.props.action}</button>
      </div>
    );
  }
}
