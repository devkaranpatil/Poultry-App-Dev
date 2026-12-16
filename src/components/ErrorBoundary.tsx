import { Component, type ErrorInfo, type ReactNode } from 'react';
import { reportError } from '@/lib/monitoring';
import { isReloadingForStaleChunk } from '@/lib/staleChunks';

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Rendered instead of the children after an error; `reset` retries rendering them. */
  fallback: (reset: () => void) => ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

/**
 * Contains render-time failures (a 3D model that fails to load, a lost WebGL
 * context, a lazy chunk that cannot be fetched) so they don't blank the app.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Render error caught by ErrorBoundary:', error, info.componentStack);
    reportError(error, { componentStack: info.componentStack });
  }

  private reset = () => {
    this.setState({ hasError: false });
  };

  render() {
    if (this.state.hasError) {
      // The page is about to reload onto a new deploy: no error screen for that instant.
      if (isReloadingForStaleChunk()) return null;
      return this.props.fallback(this.reset);
    }
    return this.props.children;
  }
}
