import './src/i18n';
import { registerGlobals } from '@livekit/react-native';
registerGlobals();
import React, { useEffect } from 'react';
import { View, StyleSheet, StatusBar, Text, LogBox, Linking } from 'react-native';
LogBox.ignoreAllLogs(true);
import { NavigationContainer } from '@react-navigation/native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { DefaultTheme } from '@react-navigation/native';
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_700Bold,
} from '@expo-google-fonts/jetbrains-mono';

import { RootNavigator } from './src/navigation/RootNavigator';
import { useAuthStore } from './src/stores/useAuthStore';
import { useDeepLinkStore, parseDeepLinkUrl } from './src/stores/useDeepLinkStore';
import { buildApiClient } from './src/services/api';
import { C, FONT } from './src/design/tokens';
import { useAppPrivacyState, audit, suspectCompromisedEnvironment } from './src/utils/security';
import { useSessionLock } from './src/hooks/useSessionLock';
import { ActivityTracker } from './src/components/shared/ActivityTracker';
import { useOfflineSync } from './src/hooks/useOfflineSync';
import { OfflineBanner } from './src/components/shared/OfflineBanner';
import { DialogProvider } from './src/components/UmoyaDialog';

// Keep splash visible until fonts + auth are ready
SplashScreen.preventAutoHideAsync();

const NAVIGATION_THEME = {
  ...DefaultTheme,
  dark: false,
  colors: {
    ...DefaultTheme.colors,
    primary:      C.teal,
    background:   C.bg,
    card:         C.surface,
    text:         C.textPrimary,
    border:       C.border,
    notification: C.red,
  },
};

export default function App() {
  const { hydrate, tenant, isLoading } = useAuthStore();
  const { isPrivate } = useAppPrivacyState();
  const { resetInactivityTimer } = useSessionLock();
  useOfflineSync();

  const [fontsLoaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    JetBrainsMono_400Regular,
    JetBrainsMono_700Bold,
  });

  // Note: Sprint 166 handles inactivity/background auto-lock via `useSessionLock`

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(C.bg);
  }, []);

  useEffect(() => {
    hydrate();
  }, []);

  useEffect(() => {
    const setPending = useDeepLinkStore.getState().setPending;
    const handleUrl = (url: string | null) => {
      if (!url) return;
      const parsed = parseDeepLinkUrl(url);
      if (parsed) setPending(parsed);
    };
    Linking.getInitialURL().then(handleUrl);
    const sub = Linking.addEventListener('url', ({ url }) => handleUrl(url));
    return () => sub.remove();
  }, []);

  useEffect(() => {
    if (suspectCompromisedEnvironment()) {
      audit('SESSION_LOCK', { detail: 'compromised_environment_detected' });
      // In a production build, show a blocking modal here.
    }
  }, []);

  useEffect(() => {
    if (fontsLoaded && !isLoading) {
      if (tenant?.baseUrl) {
        buildApiClient(tenant.baseUrl);
      }
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, isLoading, tenant]);

  if (!fontsLoaded || isLoading) {
    return <View style={styles.splash} />;
  }

  return (
    <GestureHandlerRootView style={styles.flex}>
      <SafeAreaProvider>
        <DialogProvider>
        <StatusBar barStyle="dark-content" backgroundColor={C.bg} />
        <ActivityTracker onActivity={resetInactivityTimer}>
          <NavigationContainer theme={NAVIGATION_THEME}>
            <RootNavigator />
          </NavigationContainer>
        </ActivityTracker>
        <OfflineBanner />
        </DialogProvider>

        {/* HIPAA screen privacy overlay — covers app-switcher snapshot & screen record */}
        {isPrivate && (
          <View style={styles.privacyOverlay} accessibilityElementsHidden>
            <View style={styles.privacyContent}>
              <View style={styles.privacyLock}>
                <Text style={styles.privacyLockIcon}>🔒</Text>
              </View>
              <Text style={styles.privacyTitle}>Umoya Clinical</Text>
              <Text style={styles.privacySubtitle}>Screen hidden for patient privacy</Text>
            </View>
          </View>
        )}
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  flex:   { flex: 1, backgroundColor: C.bg },
  splash: { flex: 1, backgroundColor: C.bg },

  // Privacy overlay — full-screen opaque cover shown in app switcher
  privacyOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#030B18',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9999,
  },
  privacyContent: {
    alignItems: 'center',
    gap: 12,
  },
  privacyLock: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: C.teal + '22',
    borderWidth: 1.5,
    borderColor: C.teal + '44',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  privacyLockIcon:   { fontSize: 30 },
  privacyTitle:      { fontFamily: FONT.uiBk, fontSize: 20, color: C.text, letterSpacing: -0.3 },
  privacySubtitle:   { fontFamily: FONT.ui,   fontSize: 13, color: C.textMuted },
});
