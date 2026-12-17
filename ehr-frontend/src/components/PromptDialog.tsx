import React from 'react';
import { AlertTriangle, MessageSquareText, X } from 'lucide-react';
import ModalPortal from './ModalPortal';

interface PromptDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  value: string;
  onChange: (value: string) => void;
  onCancel: () => void;
  onConfirm: () => void;
  confirmText?: string;
  cancelText?: string;
  placeholder?: string;
  type?: 'danger' | 'warning' | 'info';
  multiline?: boolean;
  isLoading?: boolean;
}

const PromptDialog: React.FC<PromptDialogProps> = ({
  isOpen,
  title,
  message,
  value,
  onChange,
  onCancel,
  onConfirm,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  placeholder,
  type = 'warning',
  multiline = false,
  isLoading = false,
}) => {
  if (!isOpen) return null;

  const styles =
    type === 'danger'
      ? {
          iconBg: 'bg-[#FCE7F3]',
          iconColor: 'text-[#9D174D]',
          button: 'bg-[#9D174D] hover:bg-[#831843] focus:ring-[#9D174D]',
          border: 'border-[#F9A8D4]',
        }
      : type === 'info'
        ? {
            iconBg: 'bg-[#E0E7FF]',
            iconColor: 'text-[#3730A3]',
            button: 'bg-[#3730A3] hover:bg-[#312E81] focus:ring-[#3730A3]',
            border: 'border-[#C7D2FE]',
          }
        : {
            iconBg: 'bg-[#FEF3C7]',
            iconColor: 'text-[#92400E]',
            button: 'bg-[#92400E] hover:bg-[#78350F] focus:ring-[#92400E]',
            border: 'border-[#FDE68A]',
          };

  return (
    <ModalPortal>
      <div className="ug-modal-backdrop fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
        <div className={`ug-modal w-full max-w-lg border shadow-2xl ${styles.border}`}>
          <div className="flex items-start gap-4 border-b border-slate-200 px-6 py-5">
            <div className={`rounded-xl p-3 ${styles.iconBg}`}>
              <div className={styles.iconColor}>
                {type === 'info' ? <MessageSquareText className="h-6 w-6" /> : <AlertTriangle className="h-6 w-6" />}
              </div>
            </div>
            <div className="flex-1">
              <h3 className="text-xl font-bold text-slate-900">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">{message}</p>
            </div>
            {!isLoading && (
              <button
                type="button"
                onClick={onCancel}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>

          <div className="space-y-4 px-6 py-5">
            {multiline ? (
              <textarea
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                rows={4}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            ) : (
              <input
                value={value}
                onChange={(event) => onChange(event.target.value)}
                placeholder={placeholder}
                className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none transition-colors focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            )}
          </div>

          <div className="flex items-center justify-end gap-3 rounded-b-2xl bg-white/40 px-6 py-4">
            <button
              type="button"
              onClick={onCancel}
              disabled={isLoading}
              className="rounded-xl border border-slate-300 bg-white px-5 py-2.5 font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
            >
              {cancelText}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isLoading}
              className={`rounded-xl px-5 py-2.5 font-medium text-white transition-colors focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 ${styles.button}`}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};

export default PromptDialog;
