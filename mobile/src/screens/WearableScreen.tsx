import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { api } from '../services/api';
import { C, FONT, RADIUS, SHADOW } from '../design/tokens';

// R-006 (withdrawn sync claim): the native HealthKit (iOS) / Google Fit
// (Android) bridge was never implemented — no *HealthKitModule* /
// *GoogleFitModule* exists on either platform — so this screen cannot
// connect or sync. It renders an explicit coming-soon state that names the
// missing bridge (never "not available on this device") and keeps the
// server-side trend-alert view, which works regardless (manual entry /
// future bridge feed the same wearable_readings store + P-008 flagging).

interface TrendAlert {
  id: string;
  reading_type: string;
  alert_level: string;
  message: string;
  triggered_at: string;
}

export default function WearableScreen() {
  const [alerts, setAlerts] = useState<TrendAlert[]>([]);

  useEffect(() => {
    loadAlerts();
  }, []);

  async function loadAlerts() {
    try {
      const { data } = await api.get('/wearable/alerts') as any;
      setAlerts(Array.isArray(data) ? data : []);
    } catch {
      // non-fatal; alerts will reload on next visit
    }
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16 }}>
      <Text style={styles.heading}>Health Devices</Text>

      <View style={styles.card}>
        <Text style={styles.deviceLabel}>Phone health sync — coming soon</Text>
        <Text style={styles.subtext}>
          Automatic sync with Apple Health and Google Fit is not available yet:
          the native phone bridge has not been built into this app. Your care
          team can still record device readings for you, and trend alerts below
          keep working from those readings.
        </Text>
      </View>

      {alerts.length > 0 && (
        <View style={styles.alertBox}>
          <Text style={styles.alertHeading}>Trend Alerts</Text>
          {alerts.map((a) => (
            <View key={a.id} style={styles.alertRow}>
              <Text style={[styles.alertText, a.alert_level === 'critical' && styles.alertCritical]}>
                ⚠ {a.message}
              </Text>
            </View>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container:        { flex: 1, backgroundColor: C.bg },
  heading:          { fontFamily: FONT.uiBd, fontSize: 20, color: C.text, marginBottom: 16 },
  card:             { backgroundColor: C.surface, borderRadius: RADIUS.md, padding: 16, marginBottom: 12, ...SHADOW.sm },
  deviceLabel:      { fontFamily: FONT.uiBd, fontSize: 15, color: C.text },
  subtext:          { fontSize: 13, color: C.textSecondary, marginTop: 6, lineHeight: 18 },
  alertBox:         { backgroundColor: '#FFF8E1', borderRadius: RADIUS.md, padding: 12, marginBottom: 12, borderWidth: 1, borderColor: '#FFD54F' },
  alertHeading:     { fontFamily: FONT.uiBd, color: '#795548', marginBottom: 6, fontSize: 13 },
  alertRow:         { marginBottom: 4 },
  alertText:        { fontSize: 13, color: '#795548' },
  alertCritical:    { color: '#C62828' },
});
