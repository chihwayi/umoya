import React, { useEffect, useState, useCallback } from 'react';
import { AlertTriangle, Wrench, CheckCircle, Plus, X } from 'lucide-react';
import { api } from '../services/api';

interface Equipment {
  id: string;
  equipment_type: string;
  name: string;
  manufacturer: string | null;
  model: string | null;
  location: string | null;
  status: string;
  next_calibration_due_date: string | null;
}

interface Dashboard {
  byType: { equipmentType: string; count: number }[];
  byStatus: { status: string; count: number }[];
  overdueCalibration: Equipment[];
  dueWithin30Days: Equipment[];
}

const STATUS_COLORS: Record<string, string> = {
  in_service: '#0AA98A',
  out_of_service: '#E8614D',
  decommissioned: '#7A9CBC',
};

function RegisterEquipmentModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    equipmentType: '', name: '', manufacturer: '', model: '', serialNumber: '',
    location: '', lastCalibrationDate: '', calibrationIntervalDays: 365,
  });
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await api.post('/biomedical-equipment', form);
      onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="ug-card rounded-[14px] border border-white p-5 w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-semibold text-[#1E1B4B]">Register Equipment</h2>
          <button onClick={onClose} className="text-[#3F3F46] hover:text-[#1E1B4B]"><X size={18} /></button>
        </div>
        <div className="space-y-3">
          <input className="w-full ug-card border border-white rounded-[8px] px-3 py-2 text-sm text-[#1E1B4B]"
            placeholder="Equipment type (e.g. ventilator, infusion_pump, defibrillator)"
            value={form.equipmentType} onChange={e => setForm({ ...form, equipmentType: e.target.value })} />
          <input className="w-full ug-card border border-white rounded-[8px] px-3 py-2 text-sm text-[#1E1B4B]"
            placeholder="Name" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
          <div className="grid grid-cols-2 gap-3">
            <input className="ug-card border border-white rounded-[8px] px-3 py-2 text-sm text-[#1E1B4B]"
              placeholder="Manufacturer" value={form.manufacturer} onChange={e => setForm({ ...form, manufacturer: e.target.value })} />
            <input className="ug-card border border-white rounded-[8px] px-3 py-2 text-sm text-[#1E1B4B]"
              placeholder="Model" value={form.model} onChange={e => setForm({ ...form, model: e.target.value })} />
          </div>
          <input className="w-full ug-card border border-white rounded-[8px] px-3 py-2 text-sm text-[#1E1B4B]"
            placeholder="Serial number" value={form.serialNumber} onChange={e => setForm({ ...form, serialNumber: e.target.value })} />
          <input className="w-full ug-card border border-white rounded-[8px] px-3 py-2 text-sm text-[#1E1B4B]"
            placeholder="Location / ward" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} />
          <div>
            <label className="text-xs text-[#3F3F46]">Last calibration date (optional)</label>
            <input type="date" className="w-full ug-card border border-white rounded-[8px] px-3 py-2 text-sm text-[#1E1B4B] mt-1"
              value={form.lastCalibrationDate} onChange={e => setForm({ ...form, lastCalibrationDate: e.target.value })} />
          </div>
          <div>
            <label className="text-xs text-[#3F3F46]">Calibration interval (days)</label>
            <input type="number" className="w-full ug-card border border-white rounded-[8px] px-3 py-2 text-sm text-[#1E1B4B] mt-1"
              value={form.calibrationIntervalDays} onChange={e => setForm({ ...form, calibrationIntervalDays: Number(e.target.value) })} />
          </div>
        </div>
        <button
          disabled={saving || !form.equipmentType || !form.name}
          onClick={submit}
          className="mt-4 w-full py-2 rounded-[8px] text-sm font-semibold bg-[#3B9EFF] text-[#1E1B4B] disabled:opacity-50"
        >
          {saving ? 'Registering…' : 'Register Equipment'}
        </button>
      </div>
    </div>
  );
}

export default function BiomedicalEquipmentDashboard() {
  const [equipment, setEquipment] = useState<Equipment[]>([]);
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    Promise.all([
      api.get('/biomedical-equipment', { params: statusFilter ? { status: statusFilter } : {} }),
      api.get('/biomedical-equipment/dashboard'),
    ]).then(([eq, dash]) => {
      setEquipment(eq.data ?? eq);
      setDashboard(dash.data ?? dash);
    }).finally(() => setLoading(false));
  }, [statusFilter]);

  useEffect(() => { load(); }, [load]);

  if (loading && equipment.length === 0) {
    return <div className="flex items-center justify-center h-64 text-[#3F3F46]">Loading…</div>;
  }

  return (
    <div className="min-h-screen p-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold" style={{ fontFamily: 'Plus Jakarta Sans', letterSpacing: '-0.02em' }}>
            Biomedical Equipment Register
          </h1>
          <p className="text-[#3F3F46] text-sm mt-1">Inventory, calibration due-dates & maintenance history</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-2 px-4 py-2 rounded-[8px] text-sm font-semibold bg-[#3B9EFF] text-[#1E1B4B]"
        >
          <Plus size={16} /> Register Equipment
        </button>
      </div>

      {dashboard && (
        <div className="grid grid-cols-3 gap-4 mb-6">
          <div className="ug-card rounded-[14px] border border-white p-4">
            <div className="text-[#3F3F46] text-xs uppercase tracking-widest mb-1">Total Registered</div>
            <div className="text-2xl font-bold">{dashboard.byStatus.reduce((sum, s) => sum + s.count, 0)}</div>
          </div>
          <div className="ug-card rounded-[14px] border border-[#F9A8D4]] p-4">
            <div className="text-[#3F3F46] text-xs uppercase tracking-widest mb-1">Overdue Calibration</div>
            <div className="text-2xl font-bold text-[#9D174D]">{dashboard.overdueCalibration.length}</div>
          </div>
          <div className="ug-card rounded-[14px] border border-white p-4">
            <div className="text-[#3F3F46] text-xs uppercase tracking-widest mb-1">Due Within 30 Days</div>
            <div className="text-2xl font-bold text-[#92400E]">{dashboard.dueWithin30Days.length}</div>
          </div>
        </div>
      )}

      {dashboard && dashboard.overdueCalibration.length > 0 && (
        <div className="ug-card rounded-[14px] border border-[#F9A8D4]] p-5 mb-6">
          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle size={18} className="text-[#9D174D]" />
            <h2 className="text-base font-semibold">Overdue Calibration</h2>
          </div>
          <ul className="space-y-2">
            {dashboard.overdueCalibration.map(e => (
              <li key={e.id} className="text-sm flex justify-between border-b border-white pb-2">
                <span>{e.name} <span className="text-[#3F3F46]">({e.location || 'unlocated'})</span></span>
                <span className="text-[#9D174D] text-xs">Due {e.next_calibration_due_date}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="ug-card rounded-[14px] border border-white p-5">
        <div className="flex items-center gap-2 mb-4">
          <Wrench size={18} className="text-[#1E40AF]" />
          <h2 className="text-base font-semibold">Equipment Inventory</h2>
          <select
            className="ml-auto ug-card border border-white rounded-[8px] px-2 py-1 text-xs text-[#1E1B4B]"
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
          >
            <option value="">All statuses</option>
            <option value="in_service">In service</option>
            <option value="out_of_service">Out of service</option>
            <option value="decommissioned">Decommissioned</option>
          </select>
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-[#3F3F46] text-xs border-b border-white">
              <th className="text-left py-2">Name</th>
              <th className="text-left py-2">Type</th>
              <th className="text-left py-2">Location</th>
              <th className="text-left py-2">Calibration Due</th>
              <th className="text-left py-2">Status</th>
            </tr>
          </thead>
          <tbody>
            {equipment.map(e => (
              <tr key={e.id} className="border-b border-white hover:ug-card">
                <td className="py-3 font-medium">{e.name}</td>
                <td className="py-3 text-[#3F3F46] capitalize">{e.equipment_type.replace(/_/g, ' ')}</td>
                <td className="py-3 text-[#3F3F46]">{e.location || '—'}</td>
                <td className="py-3 text-[#3F3F46]">{e.next_calibration_due_date || '—'}</td>
                <td className="py-3">
                  <span className="px-2 py-0.5 rounded-full text-xs font-semibold"
                    style={{ background: `${STATUS_COLORS[e.status]}22`, color: STATUS_COLORS[e.status] }}>
                    {e.status.replace(/_/g, ' ')}
                  </span>
                </td>
              </tr>
            ))}
            {equipment.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-[#3F3F46]">
                  <CheckCircle size={20} className="inline mr-2 text-[#065F46]" />
                  No equipment registered yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {showModal && <RegisterEquipmentModal onClose={() => setShowModal(false)} onSaved={load} />}
    </div>
  );
}
