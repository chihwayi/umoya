import React from 'react';
import { AlertTriangle, Info, HelpCircle, X, CheckCircle2 } from 'lucide-react';
import ModalPortal from './ModalPortal';

export type ConfirmationType = 'danger' | 'warning' | 'info' | 'success';

interface ConfirmationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  type?: ConfirmationType;
  confirmText?: string;
  cancelText?: string;
  isLoading?: boolean;
  icon?: React.ReactNode;
}

const ConfirmationDialog: React.FC<ConfirmationDialogProps> = ({
  isOpen,
  onClose,
  onConfirm,
  title,
  message,
  type = 'warning',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  isLoading = false,
  icon,
}) => {
  if (!isOpen) return null;

  const getTypeStyles = () => {
    switch (type) {
      case 'danger':
        return {
          iconBg: 'bg-[#FCE7F3]',
          iconColor: 'text-[#9D174D]',
          button: 'bg-[#9D174D] hover:bg-[#831843] focus:ring-[#9D174D]',
          border: 'border-[#F9A8D4]',
        };
      case 'warning':
        return {
          iconBg: 'bg-[#FEF3C7]',
          iconColor: 'text-[#92400E]',
          button: 'bg-[#92400E] hover:bg-[#78350F] focus:ring-[#92400E]',
          border: 'border-[#FDE68A]',
        };
      case 'info':
        return {
          iconBg: 'bg-[#E0E7FF]',
          iconColor: 'text-[#3730A3]',
          button: 'bg-[#3730A3] hover:bg-[#312E81] focus:ring-[#3730A3]',
          border: 'border-[#C7D2FE]',
        };
      case 'success':
        return {
          iconBg: 'bg-[#D1FAE5]',
          iconColor: 'text-[#065F46]',
          button: 'bg-[#065F46] hover:bg-[#064E3B] focus:ring-[#065F46]',
          border: 'border-[#A7F3D0]',
        };
    }
  };

  const getDefaultIcon = () => {
    switch (type) {
      case 'danger':
        return <AlertTriangle className="w-6 h-6" />;
      case 'warning':
        return <AlertTriangle className="w-6 h-6" />;
      case 'info':
        return <Info className="w-6 h-6" />;
      case 'success':
        return <CheckCircle2 className="w-6 h-6" />;
      default:
        return <HelpCircle className="w-6 h-6" />;
    }
  };

  const styles = getTypeStyles();
  const displayIcon = icon || getDefaultIcon();

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget && !isLoading) {
      onClose();
    }
  };

  return (
    <ModalPortal>
      <div
        className="ug-modal-backdrop fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-[9999] p-4 animate-in fade-in duration-200"
        onClick={handleBackdropClick}
      >
        <div
          className={`ug-modal shadow-2xl border ${styles.border} w-full max-w-md animate-in zoom-in-95 duration-200`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="px-6 py-5 border-b border-white/60">
            <div className="flex items-start gap-4">
              <div className={`flex-shrink-0 p-3 rounded-xl ${styles.iconBg}`}>
                <div className={styles.iconColor}>{displayIcon}</div>
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-xl font-bold text-slate-900">{title}</h3>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed">{message}</p>
              </div>
              {!isLoading && (
                <button
                  onClick={onClose}
                  className="flex-shrink-0 p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              )}
            </div>
          </div>

          {/* Actions */}
          <div className="px-6 py-4 bg-white/40 rounded-b-2xl flex items-center justify-end gap-3">
            <button
              onClick={onClose}
              disabled={isLoading}
              className="px-5 py-2.5 text-slate-700 bg-white border border-slate-300 rounded-xl hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-slate-500 focus:ring-offset-2 transition-all font-medium disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {cancelText}
            </button>
            <button
              onClick={onConfirm}
              disabled={isLoading}
              className={`px-5 py-2.5 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-offset-2 transition-all font-medium disabled:opacity-50 disabled:cursor-not-allowed ${styles.button}`}
            >
              {isLoading ? (
                <span className="flex items-center gap-2">
                  <svg
                    className="animate-spin h-4 w-4 text-white"
                    xmlns="http://www.w3.org/2000/svg"
                    fill="none"
                    viewBox="0 0 24 24"
                  >
                    <circle
                      className="opacity-25"
                      cx="12"
                      cy="12"
                      r="10"
                      stroke="currentColor"
                      strokeWidth="4"
                    />
                    <path
                      className="opacity-75"
                      fill="currentColor"
                      d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
                    />
                  </svg>
                  Processing...
                </span>
              ) : (
                confirmText
              )}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};

export default ConfirmationDialog;

