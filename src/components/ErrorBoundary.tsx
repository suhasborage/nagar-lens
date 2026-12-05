import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  displayMessage: string;
}

function parseErrorMessage(error: Error): string {
  try {
    const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
    if (parsed && typeof parsed.error === 'string') {
      return `Cloud storage ${parsed.operationType ?? 'operation'} was denied or interrupted. Your guest analysis workspace remains available.`;
    }
  } catch {
    // Non-JSON error message
  }
  return error.message || 'An unexpected interface error occurred.';
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, displayMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      displayMessage: parseErrorMessage(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[NagarLens ErrorBoundary]', error.message, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-red-700 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1.5">
                <h1 className="font-display text-lg font-semibold text-slate-900">
                  Something interrupted NagarLens
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {this.state.displayMessage}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, displayMessage: '' });
                window.location.reload();
              }}
              className="min-h-[44px] px-4 py-2 bg-blue-800 hover:bg-blue-900 text-white text-sm font-semibold rounded-xl inline-flex items-center gap-2 transition-colors"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Reload NagarLens</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
