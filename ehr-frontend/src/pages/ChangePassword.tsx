import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Lock, Eye, EyeOff, Shield, CheckCircle, Sparkles } from 'lucide-react';
import { ehrApi } from '../services/api';
import { useNotification } from '../components/GlobalNotification';

const ChangePassword: React.FC = () => {
  const navigate = useNavigate();
  const { showError, showSuccess, showWarning } = useNotification();
  
  const [formData, setFormData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [showPasswords, setShowPasswords] = useState({
    current: false,
    new: false,
    confirm: false
  });
  const [loading, setLoading] = useState(false);

  const passwordRequirements = [
    { text: 'At least 8 characters', met: formData.newPassword.length >= 8 },
    { text: 'Contains uppercase letter', met: /[A-Z]/.test(formData.newPassword) },
    { text: 'Contains lowercase letter', met: /[a-z]/.test(formData.newPassword) },
    { text: 'Contains number', met: /\d/.test(formData.newPassword) },
    { text: 'Contains special character', met: /[!@#$%^&*(),.?":{}|<>]/.test(formData.newPassword) }
  ];

  const isPasswordValid = passwordRequirements.every(req => req.met);
  const passwordsMatch = formData.newPassword === formData.confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!isPasswordValid) {
      showWarning('Invalid Password', 'Please meet all password requirements');
      return;
    }

    if (!passwordsMatch) {
      showWarning('Password Mismatch', 'New passwords do not match');
      return;
    }

    const token = localStorage.getItem('ehr_temp_token');
    const tenant = localStorage.getItem('ehr_tenant');
    
    if (!token || !tenant) {
      showError('Session Error', 'Please login again');
      navigate('/', { replace: true });
      return;
    }

    setLoading(true);
    try {
      await ehrApi.changePassword(
        formData.currentPassword,
        formData.newPassword,
        token,
        tenant
      );

      localStorage.removeItem('ehr_temp_token');
      showSuccess('Password Updated', 'Please login with your new password');
      navigate(`/ehr/${tenant}`, { replace: true });
    } catch (error: any) {
      showError('Update Failed', error.response?.data?.message || 'Failed to update password');
    } finally {
      setLoading(false);
    }
  };

  const togglePasswordVisibility = (field: 'current' | 'new' | 'confirm') => {
    setShowPasswords(prev => ({ ...prev, [field]: !prev[field] }));
  };

  return (
    <div className="ug-login-page">
      <div className="ug-blob ug-blob-a" aria-hidden="true" />
      <div className="ug-blob ug-blob-b" aria-hidden="true" />

      <div className="w-full" style={{ maxWidth: 480 }}>
        <div className="ug-card ug-login-card">
          <div className="text-center mb-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-white bg-white/70 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-[#3730A3]">
              <Sparkles className="h-4 w-4" />
              Security update
            </div>
            <div className="mt-5 inline-flex h-16 w-16 items-center justify-center rounded-2xl border border-white bg-[#D1FAE5]">
              <Shield className="h-8 w-8 text-[#065F46]" />
            </div>
            <h1 className="ug-login-heading mt-4 text-3xl">
              Update Password
            </h1>
            <p className="mt-2 text-sm text-[#3F3F46]">Set a secure password for your account</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label className="ug-login-label">
                Current Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type={showPasswords.current ? 'text' : 'password'}
                  required
                  value={formData.currentPassword}
                  onChange={(e) => setFormData({ ...formData, currentPassword: e.target.value })}
                  className="ug-login-input pr-12"
                  placeholder="Enter current password"
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('current')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#1E1B4B] transition-colors"
                >
                  {showPasswords.current ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <div>
              <label className="ug-login-label">
                New Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type={showPasswords.new ? 'text' : 'password'}
                  required
                  value={formData.newPassword}
                  onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })}
                  className="ug-login-input pr-12"
                  placeholder="Enter new password"
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('new')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#1E1B4B] transition-colors"
                >
                  {showPasswords.new ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {formData.newPassword && (
              <div className="rounded-2xl border border-white bg-white/60 p-4 space-y-2">
                <h4 className="mb-2 text-sm font-semibold text-[#1E1B4B]">Password Requirements</h4>
                {passwordRequirements.map((req, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <CheckCircle className={`h-4 w-4 ${req.met ? 'text-[#065F46]' : 'text-[#9CA3AF]'}`} />
                    <span className={`text-sm ${req.met ? 'text-[#065F46]' : 'text-[#3F3F46]'}`}>
                      {req.text}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div>
              <label className="ug-login-label">
                Confirm New Password
              </label>
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[#6B7280]" />
                <input
                  type={showPasswords.confirm ? 'text' : 'password'}
                  required
                  value={formData.confirmPassword}
                  onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                  className={`ug-login-input pr-12 ${
                    formData.confirmPassword && !passwordsMatch
                      ? 'border-[#F9A8D4] focus:border-[#9D174D] focus:ring-[#9D174D]/20'
                      : ''
                  }`}
                  placeholder="Confirm new password"
                />
                <button
                  type="button"
                  onClick={() => togglePasswordVisibility('confirm')}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-[#6B7280] hover:text-[#1E1B4B] transition-colors"
                >
                  {showPasswords.confirm ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
              {formData.confirmPassword && !passwordsMatch && (
                <p className="mt-1 text-sm text-[#9D174D]">Passwords do not match</p>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !isPasswordValid || !passwordsMatch}
              className="ug-btn-primary w-full px-4 py-3.5 text-sm font-semibold shadow-[0_14px_30px_rgba(67,56,202,0.35)] transition disabled:cursor-not-allowed disabled:opacity-55"
            >
              {loading ? (
                <div className="flex items-center justify-center gap-2">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                  <span>Updating...</span>
                </div>
              ) : (
                'Update Password'
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default ChangePassword;
