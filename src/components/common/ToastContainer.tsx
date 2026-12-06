import React from 'react';
import type { ToastMessage } from '../../types/erp';

interface ToastContainerProps {
  toasts: ToastMessage[];
}

export const ToastContainer: React.FC<ToastContainerProps> = ({ toasts }) => {
  const toneClass: Record<ToastMessage['type'], string> = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    info: 'bg-stone-900 text-white',
  };

  return (
    <div
      aria-live="polite"
      className="fixed bottom-20 inset-x-4 sm:inset-x-auto sm:bottom-6 sm:right-6 z-50 flex flex-col gap-2 sm:max-w-xs sm:w-full pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={`pointer-events-auto px-4 py-3 rounded-xl shadow-lg text-xs font-semibold ${toneClass[toast.type]}`}
        >
          {toast.message}
        </div>
      ))}
    </div>
  );
};
