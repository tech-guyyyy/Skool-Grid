import React, { useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { WorkspaceActionConfirmation } from '../types/skoolgrid';

interface WorkspaceConfirmModalProps {
  confirmation: WorkspaceActionConfirmation | null;
  onCancel: () => void;
}

export const WorkspaceConfirmModal: React.FC<WorkspaceConfirmModalProps> = ({
  confirmation,
  onCancel,
}) => {
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!confirmation) return null;

  const handleConfirm = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await confirmation.onConfirm();
      onCancel();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-emerald-700 shrink-0" />
            <h3 className="text-base font-semibold text-slate-900">{confirmation.title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-md"
            aria-label="Close confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-sm text-slate-600 leading-relaxed mb-4">{confirmation.description}</p>

        {confirmation.details.length > 0 && (
          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 mb-5 space-y-1.5">
            {confirmation.details.map((line, i) => (
              <p key={i} className="text-xs text-slate-700 break-words">
                {line}
              </p>
            ))}
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={submitting}
            className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            {submitting ? 'Executing...' : confirmation.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
