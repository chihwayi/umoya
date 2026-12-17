import React, { useState, useRef, useEffect } from 'react';
import {View, Text, TextInput, TouchableOpacity, StyleSheet,
  ScrollView, ActivityIndicator, KeyboardAvoidingView,
  Platform, Animated, Image} from 'react-native';
import { dialogAlert } from '../UmoyaDialog';

import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { C, FONT, RADIUS } from '../../design/tokens';
import { TENANT_DISCOVERY_URL } from '../../config/env';
import { Icon, Badge } from '../ui';
import { useAuthStore, UserRole } from '../../stores/useAuthStore';
import { api } from '../../services/api';

type LoginMode = 'staff' | 'patient_password';

const ClinicLogo: React.FC<{ tenant: any; accent: string }> = ({ tenant, accent }) => {
  const [errored, setErrored] = useState(false);
  const logoUri = tenant?.id
    ? `${TENANT_DISCOVERY_URL}/${tenant.id}/logo`
    : tenant?.logoUrl;
  return (
    <View style={[styles.clinicLogo, { borderColor: accent + '44' }]}>
      {logoUri && !errored ? (
        <Image
          source={{ uri: logoUri }}
          style={styles.clinicLogoImg}
          resizeMode="cover"
          onError={() => setErrored(true)}
        />
      ) : (
        <Icon name="stethoscope" size={30} color={accent} />
      )}
    </View>
  );
};

interface LoginScreenProps {
  onLoggedIn: () => void;
  onChangeTenant: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoggedIn,
  onChangeTenant,
}) => {
  const insets = useSafeAreaInsets();
  const { tenant, login } = useAuthStore();

  const [role, setRole] = useState<UserRole>('doctor');
  const [mode, setMode] = useState<LoginMode>('staff');

  // Restore last-used role so returning patients don't have to switch tabs
  useEffect(() => {
    SecureStore.getItemAsync('umoya_role').then(saved => {
      if (saved === 'patient' || saved === 'doctor' || saved === 'nurse') {
        setRole(saved as UserRole);
        setMode(saved === 'patient' ? 'patient_password' : 'staff');
      }
    }).catch(() => {});
  }, []);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricType, setBiometricType] = useState<'face' | 'fingerprint' | 'none'>('none');
  const shakeAnim = useRef(new Animated.Value(0)).current;
  const scrollRef = useRef<ScrollView>(null);

  // Android's automatic keyboard-avoidance (adjustResize + KeyboardAvoidingView)
  // is unreliable on some real devices — the form stays put behind the keyboard
  // instead of resizing, leaving Password/Sign In unreachable without a manual
  // swipe. Force it: whenever a field in this form gets focus, scroll straight
  // to the bottom (past the button) once the keyboard has finished animating in.
  const scrollToFormEnd = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250);
  };

  // Detect what biometric hardware is available
  useEffect(() => {
    (async () => {
      const compatible = await LocalAuthentication.hasHardwareAsync();
      const enrolled   = await LocalAuthentication.isEnrolledAsync();
      if (!compatible || !enrolled) return;
      setBiometricAvailable(true);
      const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
      if (types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)) {
        setBiometricType('face');
      } else if (types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)) {
        setBiometricType('fingerprint');
      }
    })();
  }, []);

  const shake = () => {
    Animated.sequence([
      Animated.timing(shakeAnim, { toValue: 8,  duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -8, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 6,  duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: -6, duration: 60, useNativeDriver: true }),
      Animated.timing(shakeAnim, { toValue: 0,  duration: 60, useNativeDriver: true }),
    ]).start();
  };

  const handleRoleChange = (r: UserRole) => {
    setRole(r);
    setMode(r === 'patient' ? 'patient_password' : 'staff');
    setEmail('');
    setPassword('');
    SecureStore.setItemAsync('umoya_role', r).catch(() => {});
  };

  // ── Staff login (Doctor / Nurse) ──────────────────────────────────────────
  const loginStaff = async () => {
    if (!email.trim() || !password.trim()) { shake(); return; }
    setLoading(true);
    try {
      const res = await api.post<{ token: string; user: any }>('/auth/login', {
        email: email.trim().toLowerCase(),
        password,
      });
      await login(res.data.token, role, { ...res.data.user, role });
      onLoggedIn();
    } catch (err: any) {
      shake();
      void dialogAlert('Login failed', err?.response?.data?.message ?? 'Invalid credentials');
    } finally {
      setLoading(false);
    }
  };

  // ── Patient portal login ──────────────────────────────────────────────────
  const loginPatient = async () => {
    if (!email.trim() || !password.trim()) { shake(); return; }
    setLoading(true);
    try {
      const res = await api.post<{
        success: boolean;
        requiresVerification?: boolean;
        message?: string;
        token?: string;
        patient?: {
          id: string;
          patientNumber?: string;
          firstName?: string;
          lastName?: string;
          email?: string;
          phone?: string;
          dateOfBirth?: string;
          isLinked?: boolean;
        };
      }>('/patient-portal/login', {
        email: email.trim().toLowerCase(),
        password,
      });
      if (!res.data.success || !res.data.token || !res.data.patient) {
        shake();
        void dialogAlert(
          res.data.requiresVerification ? 'Verify Email' : 'Login failed',
          res.data.message ?? 'Unable to sign in to the patient portal',
        );
        return;
      }
      const patient = res.data.patient;
      const firstName = patient.firstName?.trim() ?? '';
      const lastName = patient.lastName?.trim() ?? '';
      const name = [firstName, lastName].filter(Boolean).join(' ') || patient.email || 'Patient';
      await login(res.data.token, 'patient', {
        id: patient.id,
        name,
        firstName,
        lastName,
        email: patient.email,
        phone: patient.phone,
        role: 'patient',
        tenantSlug: tenant?.slug ?? '',
        patientMrn: patient.patientNumber,
        patientNumber: patient.patientNumber,
        dateOfBirth: patient.dateOfBirth,
        isLinked: patient.isLinked,
      });
      onLoggedIn();
    } catch (err: any) {
      shake();
      void dialogAlert('Login failed', err?.response?.data?.message ?? 'Invalid patient portal credentials');
    } finally {
      setLoading(false);
    }
  };

  // ── Biometric unlock (all roles — requires a stored JWT from prior login) ──
  const biometricLogin = async () => {
    const { jwt } = useAuthStore.getState();
    if (!jwt) {
      void dialogAlert(
        'Sign in first',
        'Use your credentials once to enable biometric unlock.',
      );
      return;
    }
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: `Unlock ${tenant?.name ?? 'Umoya'}`,
      fallbackLabel: 'Use password',
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
    });
    if (result.success) {
      onLoggedIn();
    } else if (result.error !== 'user_cancel' && result.error !== 'system_cancel') {
      void dialogAlert('Authentication failed', 'Please sign in with your password.');
    }
  };

  const biometricLabel = biometricType === 'face'
    ? 'Face ID'
    : biometricType === 'fingerprint'
    ? 'Fingerprint'
    : 'Biometric';

  const ROLES: { key: UserRole; label: string; emoji: string }[] = [
    { key: 'doctor', label: 'Doctor', emoji: '👨‍⚕️' },
    { key: 'nurse',  label: 'Nurse',  emoji: '👩‍⚕️' },
    { key: 'patient',label: 'Patient',emoji: '🧑'   },
  ];

  const accentByRole: Record<UserRole, string> = {
    doctor: C.teal, nurse: C.purple, patient: C.blue,
  };
  const accent = accentByRole[role];

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <LinearGradient
        colors={['#DDD8FF', C.bg]}
        style={[styles.flex, { paddingTop: insets.top }]}
      >
        <ScrollView
          ref={scrollRef}
          testID="login-scroll-view"
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* Clinic branding — centred hero */}
          <View style={styles.heroSection}>
            <ClinicLogo tenant={tenant} accent={accent} />
            <Text style={styles.clinicName}>{tenant?.name ?? 'Umoya'}</Text>
            {tenant?.slug ? <Text style={styles.clinicSlug}>{tenant.slug}</Text> : null}
            <Text style={styles.headline}>Welcome back</Text>
            <Text style={styles.sub}>Sign in to continue</Text>
          </View>

          {/* Role picker */}
          <View style={styles.rolePicker}>
            {ROLES.map(r => (
              <TouchableOpacity
                key={r.key}
                testID={`login-role-${r.key}`}
                onPress={() => handleRoleChange(r.key)}
                activeOpacity={0.75}
                style={[
                  styles.roleTab,
                  role === r.key && { backgroundColor: accent, borderColor: accent },
                ]}
              >
                <Text style={styles.roleEmoji}>{r.emoji}</Text>
                <Text style={[styles.roleLabel, role === r.key && { color: '#000' }]}>
                  {r.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {/* Form */}
          <Animated.View style={{ transform: [{ translateX: shakeAnim }] }}>
            {(role === 'doctor' || role === 'nurse') && (
              <View style={styles.form}>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Email</Text>
                  <View style={[styles.inputBox, { borderColor: email ? accent + '60' : C.border }]}>
                    <Icon name="inbox" size={16} color={C.textMuted} />
                    <TextInput
                      testID="login-email-input"
                      style={styles.input}
                      placeholder="your@email.com"
                      placeholderTextColor={C.textMuted}
                      value={email}
                      onChangeText={setEmail}
                      onFocus={scrollToFormEnd}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                </View>

                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Password</Text>
                  <View style={[styles.inputBox, { borderColor: password ? accent + '60' : C.border }]}>
                    <Icon name="shield" size={16} color={C.textMuted} />
                    <TextInput
                      testID="login-password-input"
                      style={styles.input}
                      placeholder="••••••••"
                      placeholderTextColor={C.textMuted}
                      value={password}
                      onChangeText={setPassword}
                      onFocus={scrollToFormEnd}
                      secureTextEntry={!showPw}
                      // iOS's "Save Password?" Keychain sheet is a real system
                      // UI (not part of the app's own view tree) that Detox's
                      // accessibility-tree matchers cannot reliably find or
                      // dismiss regardless of synchronization state, which
                      // hangs e2e login flows. textContentType="password"
                      // is what triggers that prompt; "oneTimeCode" opts out
                      // of it. Scoped to __DEV__ (debug/Detox builds only,
                      // always false in production/EAS release builds) so
                      // real users keep the normal iOS password-save offer.
                      textContentType={__DEV__ ? 'oneTimeCode' : 'password'}
                    />
                    <TouchableOpacity onPress={() => setShowPw(p => !p)}>
                      <Icon name={showPw ? 'eyeOff' : 'eye'} size={16} color={C.textMuted} />
                    </TouchableOpacity>
                  </View>
                </View>

                <TouchableOpacity
                  testID="login-submit-staff"
                  style={[styles.primaryBtn, loading && styles.btnDisabled]}
                  onPress={loginStaff}
                  activeOpacity={0.85}
                  disabled={loading}
                >
                  <LinearGradient
                    colors={[accent, C.blue]}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                    style={styles.btnGradient}
                  >
                    {loading
                      ? <ActivityIndicator color="#000" />
                      : <Text style={styles.btnText}>Sign In</Text>
                    }
                  </LinearGradient>
                </TouchableOpacity>

                {biometricAvailable && (
                  <TouchableOpacity
                    style={styles.bioBtn}
                    onPress={biometricLogin}
                    activeOpacity={0.8}
                  >
                    <Icon name="shield" size={18} color={accent} />
                    <Text style={[styles.bioBtnText, { color: accent }]}>
                      Unlock with {biometricLabel}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}

            {role === 'patient' && (
              <View style={styles.form}>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Email</Text>
                  <View style={[styles.inputBox, { borderColor: email ? C.blue + '60' : C.border }]}>
                    <Icon name="inbox" size={16} color={C.textMuted} />
                    <TextInput
                      testID="login-patient-email-input"
                      style={styles.input}
                      placeholder="you@example.com"
                      placeholderTextColor={C.textMuted}
                      value={email}
                      onChangeText={setEmail}
                      onFocus={scrollToFormEnd}
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                    />
                  </View>
                </View>
                <View style={styles.field}>
                  <Text style={styles.fieldLabel}>Password</Text>
                  <View style={[styles.inputBox, { borderColor: password ? C.blue + '60' : C.border }]}>
                    <Icon name="shield" size={16} color={C.textMuted} />
                    <TextInput
                      testID="login-patient-password-input"
                      style={styles.input}
                      placeholder="••••••••"
                      placeholderTextColor={C.textMuted}
                      value={password}
                      onChangeText={setPassword}
                      onFocus={scrollToFormEnd}
                      secureTextEntry={!showPw}
                      // iOS's "Save Password?" Keychain sheet is a real system
                      // UI (not part of the app's own view tree) that Detox's
                      // accessibility-tree matchers cannot reliably find or
                      // dismiss regardless of synchronization state, which
                      // hangs e2e login flows. textContentType="password"
                      // is what triggers that prompt; "oneTimeCode" opts out
                      // of it. Scoped to __DEV__ (debug/Detox builds only,
                      // always false in production/EAS release builds) so
                      // real users keep the normal iOS password-save offer.
                      textContentType={__DEV__ ? 'oneTimeCode' : 'password'}
                    />
                    <TouchableOpacity onPress={() => setShowPw(p => !p)}>
                      <Icon name={showPw ? 'eyeOff' : 'eye'} size={16} color={C.textMuted} />
                    </TouchableOpacity>
                  </View>
                </View>
                <Text style={styles.patientHelperText}>
                  Sign in with the same patient portal email and password used on the web portal.
                </Text>
                <TouchableOpacity
                  testID="login-submit-patient"
                  style={[styles.primaryBtn, loading && styles.btnDisabled]}
                  onPress={loginPatient}
                  activeOpacity={0.85}
                  disabled={loading}
                >
                  <LinearGradient
                    colors={[C.blue, C.teal]}
                    start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }}
                    style={styles.btnGradient}
                  >
                    {loading
                      ? <ActivityIndicator color="#000" />
                      : <Text style={styles.btnText}>Sign In to Portal</Text>
                    }
                  </LinearGradient>
                </TouchableOpacity>

                {biometricAvailable && (
                  <TouchableOpacity
                    style={styles.bioBtn}
                    onPress={biometricLogin}
                    activeOpacity={0.8}
                  >
                    <Icon name="shield" size={18} color={C.blue} />
                    <Text style={[styles.bioBtnText, { color: C.blue }]}>
                      Unlock with {biometricLabel}
                    </Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
          </Animated.View>

          {/* Change clinic */}
          <TouchableOpacity onPress={onChangeTenant} style={styles.changeClinic}>
            <Text style={styles.changeClinicText}>Not your clinic? Change →</Text>
          </TouchableOpacity>
        </ScrollView>
      </LinearGradient>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { paddingHorizontal: 24, paddingTop: 16 },
  heroSection: {
    alignItems: 'center',
    paddingVertical: 32,
    gap: 6,
  },
  clinicLogo: {
    width: 80,
    height: 80,
    borderRadius: 24,
    backgroundColor: C.surface,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    overflow: 'hidden',
  },
  clinicLogoImg: { width: 80, height: 80 },
  clinicName: {
    fontFamily: FONT.uiBd,
    fontSize: 20,
    color: C.textPrimary,
    textAlign: 'center',
  },
  clinicSlug: {
    fontFamily: FONT.mono,
    fontSize: 11,
    color: C.textMuted,
    textAlign: 'center',
  },
  headline: {
    fontFamily: FONT.uiBk,
    fontSize: 28,
    color: C.textPrimary,
    letterSpacing: -0.5,
    textAlign: 'center',
    marginTop: 12,
  },
  sub: {
    fontFamily: FONT.ui,
    fontSize: 14,
    color: C.textSecondary,
    textAlign: 'center',
    marginBottom: 8,
  },
  rolePicker: {
    flexDirection: 'row',
    backgroundColor: C.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: C.border,
    padding: 4,
    gap: 4,
    marginBottom: 24,
  },
  roleTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  roleEmoji: { fontSize: 14 },
  roleLabel: { fontFamily: FONT.uiBd, fontSize: 11, color: C.textMuted },
  form: { gap: 16 },
  field: { gap: 6 },
  fieldLabel: { fontFamily: FONT.uiSb, fontSize: 11, color: C.textMuted, letterSpacing: 0.5, textTransform: 'uppercase' },
  patientHelperText: { fontFamily: FONT.ui, fontSize: 12, color: C.textMuted, lineHeight: 18 },
  inputBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    paddingHorizontal: 14,
    gap: 10,
    height: 52,
  },
  input: { flex: 1, fontFamily: FONT.ui, fontSize: 15, color: C.textPrimary, height: 52 },
  monoInput: { fontFamily: FONT.monoBd, letterSpacing: 4, fontSize: 18 },
  primaryBtn: { marginTop: 4 },
  btnDisabled: { opacity: 0.6 },
  btnGradient: {
    height: 52,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontFamily: FONT.uiBk, fontSize: 15, color: '#000', letterSpacing: 0.2 },
  otpInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.teal + '12',
    borderRadius: RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: C.teal + '30',
  },
  otpInfoText: { fontFamily: FONT.uiSb, fontSize: 12, color: C.textSecondary, flex: 1 },
  changeLink: { fontFamily: FONT.uiBd, fontSize: 12, color: C.teal },
  bioBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: C.teal + '40',
    backgroundColor: C.teal + '0A',
    marginTop: 4,
  },
  bioBtnText: { fontFamily: FONT.uiSb, fontSize: 13, color: C.teal },
  changeClinic: { alignItems: 'center', marginTop: 32 },
  changeClinicText: { fontFamily: FONT.uiSb, fontSize: 12, color: C.textMuted },
});
