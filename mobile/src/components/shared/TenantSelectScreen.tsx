import React, { useState, useRef, useEffect } from 'react';
import {View, Text, TextInput, TouchableOpacity, Pressable, StyleSheet,
  FlatList, ActivityIndicator, KeyboardAvoidingView, Platform, Image, Keyboard} from 'react-native';
import { dialogAlert } from '../UmoyaDialog';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CameraView, Camera } from 'expo-camera';
import axios from 'axios';
import { C, FONT, RADIUS } from '../../design/tokens';
import { Icon, Card, AiPulse } from '../ui';
import { useAuthStore, Tenant } from '../../stores/useAuthStore';
import { buildApiClient } from '../../services/api';
import { TENANT_DISCOVERY_URL, ensurePublicApiBaseUrl } from '../../config/env';


interface TenantSelectScreenProps {
  onSelected: () => void;
}

const TenantLogo: React.FC<{ item: Tenant }> = ({ item }) => {
  const [errored, setErrored] = useState(false);
  const logoUri = item.id
    ? `${TENANT_DISCOVERY_URL}/${item.id}/logo`
    : item.logoUrl;
  return (
    <View style={styles.clinicIcon}>
      {logoUri && !errored ? (
        <Image
          source={{ uri: logoUri }}
          style={styles.tenantLogoImg}
          resizeMode="cover"
          onError={() => setErrored(true)}
        />
      ) : (
        <Icon name="stethoscope" size={20} color={C.teal} />
      )}
    </View>
  );
};

export const TenantSelectScreen: React.FC<TenantSelectScreenProps> = ({ onSelected }) => {
  const insets = useSafeAreaInsets();
  const { setTenant } = useAuthStore();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Tenant[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showQr, setShowQr] = useState(false);
  const [qrPermission, setQrPermission] = useState<boolean | null>(null);
  const [scanned, setScanned] = useState(false);
  const [defaultTenants, setDefaultTenants] = useState<Tenant[]>([]);
  const [loadingDefaults, setLoadingDefaults] = useState(true);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelled = false;
    axios
      .get<Tenant[]>(`${TENANT_DISCOVERY_URL}/search`, { timeout: 8000 })
      .then((res) => {
        if (!cancelled && Array.isArray(res.data)) setDefaultTenants(res.data);
      })
      .catch(() => { /* silently fall back to search-only UX */ })
      .finally(() => { if (!cancelled) setLoadingDefaults(false); });
    return () => { cancelled = true; };
  }, []);

  const showingDefaults = query.trim().length < 2;
  const listData = showingDefaults ? defaultTenants : results;

  const search = (q: string) => {
    setQuery(q);
    setSearchError(null);
    if (debounce.current) clearTimeout(debounce.current);
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    debounce.current = setTimeout(async () => {
      setSearching(true);
      try {
        // Discovery endpoint on the main Umoya platform
        const url = `${TENANT_DISCOVERY_URL}/search?q=${encodeURIComponent(q)}`;
        console.log('[TenantSearch] GET', url);
        const res = await axios.get<Tenant[]>(url, { timeout: 8000 });
        const nextResults = Array.isArray(res.data) ? res.data : [];
        console.log('[TenantSearch] Results', nextResults.length);
        setResults(nextResults);
        if (!Array.isArray(res.data)) {
          setSearchError('Tenant discovery returned an unexpected response.');
        }
      } catch (error) {
        console.error('[TenantSearch] Failed', {
          query: q,
          url: `${TENANT_DISCOVERY_URL}/search?q=${encodeURIComponent(q)}`,
          error,
        });
        // Allow manual subdomain entry if search fails
        if (q.includes('.')) {
          setResults([{
            slug: q.split('.')[0],
            name: q,
            baseUrl: ensurePublicApiBaseUrl(q.startsWith('http') ? q : `https://${q}`),
          }]);
          setSearchError('Clinic search failed, but manual clinic URL entry is available.');
        } else {
          setResults([]);
          setSearchError('Clinic search failed. Check the mobile API connection.');
        }
      } finally {
        setSearching(false);
      }
    }, 400);
  };

  const select = async (tenant: Tenant) => {
    Keyboard.dismiss();
    console.log('[TenantSelect] Selecting clinic:', tenant.slug);
    try {
      await setTenant(tenant);
      buildApiClient(tenant.baseUrl);
      console.log('[TenantSelect] Clinic selected OK:', tenant.slug);
      onSelected();
    } catch (error) {
      console.error('[TenantSelect] Failed to select clinic:', error);
      void dialogAlert(
        'Failed to select clinic',
        error instanceof Error && error.message.includes('timed out')
          ? 'Your device took too long to save this — please try again.'
          : 'Please check your connection and try again.',
      );
    }
  };

  const openQr = async () => {
    const { status } = await Camera.requestCameraPermissionsAsync();
    setQrPermission(status === 'granted');
    setShowQr(true);
  };

  const handleQrScan = async ({ data }: { data: string }) => {
    if (scanned) return;
    setScanned(true);
    try {
      const parsed: Tenant = JSON.parse(data);
      if (parsed.slug && parsed.baseUrl) {
        await select(parsed);
      } else {
        void dialogAlert('Invalid QR', 'This QR code is not a valid Umoya clinic QR.');
        setScanned(false);
      }
    } catch {
      void dialogAlert('Invalid QR', 'Could not read this QR code.');
      setScanned(false);
    }
  };

  if (showQr) {
    return (
      <View style={styles.qrContainer}>
        {qrPermission ? (
          <CameraView
            style={StyleSheet.absoluteFill}
            barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
            onBarcodeScanned={handleQrScan}
          />
        ) : (
          <Text style={styles.permText}>Camera permission required</Text>
        )}
        {/* Viewfinder overlay */}
        <View style={styles.qrOverlay}>
          <View style={styles.qrFrame}>
            {['tl','tr','bl','br'].map(corner => (
              <View key={corner} style={[styles.qrCorner, styles[corner as keyof typeof styles] as object]} />
            ))}
          </View>
          <Text style={styles.qrHint}>Point at the clinic's QR code</Text>
        </View>
        <TouchableOpacity
          style={[styles.qrClose, { top: insets.top + 16 }]}
          onPress={() => { setShowQr(false); setScanned(false); }}
        >
          <Icon name="close" size={18} color={C.textPrimary} />
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.flex}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <LinearGradient
        colors={['#DDD8FF', C.bg, '#ECE9FF']}
        style={[styles.flex, { paddingTop: insets.top + 20 }]}
      >
        {/* Hero */}
        <View style={styles.hero}>
          <AiPulse size={72} active />
          <Text style={styles.headline}>Select Your Clinic</Text>
          <Text style={styles.sub}>
            Your clinic stays saved — you'll only see this screen once.
          </Text>
        </View>

        {/* Search */}
        <View style={styles.searchRow}>
          <View style={styles.searchBox}>
            <Icon name="search" size={16} color={C.textMuted} />
            <TextInput
              testID="tenant-search-input"
              style={styles.searchInput}
              placeholder="Search clinic name or subdomain…"
              placeholderTextColor={C.textMuted}
              value={query}
              onChangeText={search}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="search"
            />
            {searching && <ActivityIndicator size="small" color={C.teal} />}
          </View>
          <TouchableOpacity style={styles.qrBtn} onPress={openQr} activeOpacity={0.8}>
            <Icon name="qr" size={18} color={C.teal} />
          </TouchableOpacity>
        </View>

        {/* Results / default clinic list */}
        {showingDefaults && listData.length > 0 && (
          <Text style={styles.listHeading}>Suggested clinics</Text>
        )}
        {listData.length > 0 && (
          <FlatList
            data={listData}
            keyExtractor={item => item.slug}
            contentContainerStyle={styles.list}
            style={styles.listContainer}
            keyboardShouldPersistTaps="handled"
            renderItem={({ item }) => (
              <Pressable
                testID={`tenant-result-${item.slug}`}
                onPress={() => select(item)}
                hitSlop={8}
                style={({ pressed }) => pressed ? { opacity: 0.75 } : undefined}
              >
                <Card style={styles.resultCard}>
                  <View style={styles.resultRow}>
                    <TenantLogo item={item} />
                    <View style={styles.clinicInfo}>
                      <Text style={styles.clinicName}>{item.name}</Text>
                      <Text style={styles.clinicSlug}>{item.slug}</Text>
                    </View>
                    <Icon name="arrow" size={16} color={C.textMuted} />
                  </View>
                </Card>
              </Pressable>
            )}
          />
        )}

        {searchError && (
          <View style={styles.errorState}>
            <Text style={styles.errorText}>{searchError}</Text>
          </View>
        )}

        {!searching && query.trim().length >= 2 && results.length === 0 && !searchError && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>No clinics found</Text>
            <Text style={styles.emptyBody}>
              Try the clinic name or the exact tenant slug.
            </Text>
          </View>
        )}

        {/* Empty state — only when there's truly nothing to show */}
        {showingDefaults && !loadingDefaults && listData.length === 0 && (
          <View style={styles.emptyState}>
            <Text style={styles.emptyTitle}>Can't find your clinic?</Text>
            <Text style={styles.emptyBody}>
              Ask your clinic for a QR code, or type the full subdomain (e.g. city-hospital.umoya.app)
            </Text>
          </View>
        )}

        <View style={{ height: insets.bottom + 20 }} />
      </LinearGradient>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hero: {
    alignItems: 'center',
    paddingHorizontal: 24,
    marginBottom: 28,
  },
  headline: {
    fontFamily: FONT.uiBk,
    fontSize: 28,
    color: C.textPrimary,
    marginBottom: 8,
    letterSpacing: -0.5,
    textAlign: 'center',
  },
  sub: {
    fontFamily: FONT.ui,
    fontSize: 13,
    color: C.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  searchRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 12,
  },
  searchBox: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: C.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: C.border,
    paddingHorizontal: 12,
    gap: 8,
    height: 48,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONT.ui,
    fontSize: 14,
    color: C.textPrimary,
    height: 48,
  },
  qrBtn: {
    width: 48,
    height: 48,
    backgroundColor: C.card,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: C.teal + '44',
    alignItems: 'center',
    justifyContent: 'center',
  },
  listContainer: { flex: 1 },
  list: { paddingHorizontal: 16, gap: 8 },
  listHeading: {
    fontFamily: FONT.uiBd,
    fontSize: 12,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    color: C.textMuted,
    paddingHorizontal: 16,
    marginTop: 8,
    marginBottom: 4,
  },
  resultCard: { padding: 12 },
  resultRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clinicIcon: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
    backgroundColor: C.teal + '18',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  tenantLogoImg: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.md,
  },
  clinicInfo: { flex: 1 },
  clinicName: { fontFamily: FONT.uiBd, fontSize: 14, color: C.textPrimary },
  clinicSlug: { fontFamily: FONT.mono, fontSize: 11, color: C.textMuted, marginTop: 2 },
  emptyState: {
    paddingHorizontal: 32,
    alignItems: 'center',
    marginTop: 20,
  },
  emptyTitle: {
    fontFamily: FONT.uiSb,
    fontSize: 14,
    color: C.textSecondary,
    marginBottom: 6,
  },
  emptyBody: {
    fontFamily: FONT.ui,
    fontSize: 12,
    color: C.textMuted,
    textAlign: 'center',
    lineHeight: 19,
  },
  errorState: {
    paddingHorizontal: 24,
    marginTop: 8,
  },
  errorText: {
    fontFamily: FONT.ui,
    fontSize: 12,
    color: '#F7A6A6',
    textAlign: 'center',
    lineHeight: 18,
  },
  // QR overlay
  qrContainer: { flex: 1, backgroundColor: '#000' },
  qrOverlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  qrFrame: {
    width: 220,
    height: 220,
    position: 'relative',
  },
  qrCorner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderColor: C.teal,
    borderWidth: 3,
  },
  tl: { top: 0, left: 0, borderRightWidth: 0, borderBottomWidth: 0, borderTopLeftRadius: 6 },
  tr: { top: 0, right: 0, borderLeftWidth: 0, borderBottomWidth: 0, borderTopRightRadius: 6 },
  bl: { bottom: 0, left: 0, borderRightWidth: 0, borderTopWidth: 0, borderBottomLeftRadius: 6 },
  br: { bottom: 0, right: 0, borderLeftWidth: 0, borderTopWidth: 0, borderBottomRightRadius: 6 },
  qrHint: {
    fontFamily: FONT.uiSb,
    fontSize: 14,
    color: '#fff',
    marginTop: 24,
    backgroundColor: 'rgba(0,0,0,0.6)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: RADIUS.pill,
    overflow: 'hidden',
  },
  qrClose: {
    position: 'absolute',
    right: 20,
    width: 40,
    height: 40,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permText: { color: C.textPrimary, fontFamily: FONT.ui, textAlign: 'center', marginTop: 200 },
});
