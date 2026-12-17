import React, { useState } from 'react';
import { api } from '../services/api';
import { useConfirmation } from '../hooks/useConfirmation';
import { useNotification } from './GlobalNotification';

interface Props {
  encounterId: string;
  alreadyFinalized: boolean;
}

export function DischargeActions({ encounterId, alreadyFinalized }: Props) {
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(alreadyFinalized);
  const [count, setCount] = useState(0);
  const { confirm, Dialog } = useConfirmation();
  const { showError } = useNotification();

  async function handleFinalise() {
    const proceed = await confirm({
      title: 'Send discharge documents?',
      message: "This will send all discharge documents to the patient's app. Proceed?",
      confirmText: 'Send',
    });
    if (!proceed) return;
    setLoading(true);
    try {
      const { data } = await api.post(`/encounters/${encounterId}/discharge/finalise`);
      setCount(data.documentsCreated);
      setDone(true);
    } catch {
      showError('Send failed', 'Failed to send discharge documents. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  if (done) {
    return (
      <div className="flex items-center gap-2 px-4 py-2 bg-[#D1FAE5] border border-[#A7F3D0] rounded-lg text-sm text-[#065F46]">
        <span>✓</span>
        <span>
          {count > 0
            ? `${count} discharge document(s) sent to patient's app`
            : 'Discharge documents already sent'}
        </span>
      </div>
    );
  }

  return (
    <>
      {Dialog}
      <button
        onClick={handleFinalise}
        disabled={loading}
        className="px-5 py-2.5 bg-[#065F46] hover:bg-[#064E3B] disabled:opacity-50 text-white font-semibold rounded-lg text-sm transition-colors"
      >
        {loading ? 'Sending…' : '✓ Finalise & Send to Patient'}
      </button>
    </>
  );
}
