import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

type ModalPortalProps = {
  children: React.ReactNode;
};

const ModalPortal: React.FC<ModalPortalProps> = ({ children }) => {
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, []);

  // Render directly to body so no parent stacking context can interfere.
  // The host class lets the shared glass system tint scrims consistently
  // without touching any modal's own markup or behavior.
  return createPortal(<div className="ug-modal-host">{children}</div>, document.body);
};

export default ModalPortal;

