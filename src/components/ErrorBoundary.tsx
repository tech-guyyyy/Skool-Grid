import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isPermissionError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
      isPermissionError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error.message || 'An unexpected application error occurred.';
    let parsedMessage = raw;
    let isQuotaError = raw.includes('Quota exceeded');
    let isPermissionError =
      raw.includes('Missing or insufficient permissions') || raw.includes('PERMISSION_DENIED');

    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.error === 'string') {
        parsedMessage = `${parsed.error} (Operation: ${parsed.operationType}, Path: ${parsed.path || 'unknown'})`;
        isQuotaError = parsed.error.includes('Quota exceeded');
        isPermissionError =
          parsed.error.includes('Missing or insufficient permissions') ||
          parsed.error.includes('PERMISSION_DENIED');
      }
    } catch {
      // Plain error message
    }

    return {
      hasError: true,
      message: parsedMessage,
      isQuotaError,
      isPermissionError,
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const upgradeUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId || '(default)'}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center gap-3 text-rose-700 mb-4">
            <AlertTriangle className="w-6 h-6 shrink-0" />
            <h1 className="text-xl font-semibold text-slate-900">
              {this.state.isQuotaError
                ? 'Firestore Daily Quota Reached'
                : this.state.isPermissionError
                ? 'Access Restricted by Security Rules'
                : 'Application Error'}
            </h1>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">{this.state.message}</p>
          {this.state.isQuotaError && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-6 text-xs text-amber-900 space-y-2">
              <p>
                Free-tier daily Firestore quota resets tomorrow. You can review quota details or
                upgrade your plan in Firebase Console.
              </p>
              <a
                href={upgradeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-block font-semibold text-emerald-800 underline"
              >
                Open Firebase Firestore Quota Console
              </a>
            </div>
          )}
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Reload SKOOL GRID
          </button>
        </div>
      </div>
    );
  }
}
