import React, { useState, useRef, useEffect, useCallback } from 'react';
import {View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Animated,
  Modal,
  Pressable,
  FlatList,
  ActivityIndicator,
  Share} from 'react-native';
import { dialogAlert, dialogConfirm } from '../UmoyaDialog';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { C, FONT, RADIUS, SHADOW } from '../../design/tokens';
import { Icon, Badge, Card, ScreenHeader, SectionHeader, AiBadge, AiPulse, Dot } from '../ui';
import { NurseWorklistService } from '../../services/nurseWorklist';
import { CdssService, SbarResult, FallRiskResult } from '../../services/cdss';
import { MessagesService } from '../../services/messages';
import { riskApi } from '../../services/api';
import { useOfflineSync } from '../../hooks/useOfflineSync';

// ─── Types ────────────────────────────────────────────────────────────────────

interface HighRiskPatient {
  patientId: string;
  patientName: string;
  mrn: string;
  ward: string;
  bed: string;
  score: number;
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  scoredAt: string;
}

type TaskPriority  = 'URGENT' | 'HIGH' | 'MED' | 'LOW';
type ESILevel      = 1 | 2 | 3 | 4 | 5;
type EscalateSeverity = 'CRITICAL' | 'HIGH' | 'MED';

interface ShiftTask {
  id: string;
  patientName: string;
  bed: string;
  ward: string;
  priority: TaskPriority;
  task: string;
  dueTime: string;
  done: boolean;
  escalated: boolean;
  escalatable: boolean;
}

interface TriagePatient {
  id: string;
  name: string;
  age: number;
  complaint: string;
  esi: ESILevel;
  waitMins: number;
  arrived: string;
}

interface Doctor {
  id: string;
  name: string;
  role: string;
  available: boolean;
}

// ─── API mappers ──────────────────────────────────────────────────────────────

function mapApiTask(t: any): ShiftTask {
  const priMap: Record<string, TaskPriority> = { URGENT: 'URGENT', HIGH: 'HIGH', MED: 'MED', LOW: 'LOW' };
  return {
    id:           t.id,
    patientName:  t.patientName ?? 'Patient',
    bed:          t.bed ?? '—',
    ward:         t.ward ?? '—',
    priority:     priMap[t.priority] ?? 'MED',
    task:         t.taskDescription ?? t.task ?? 'Task',
    dueTime:      t.dueTime ?? '—',
    done:         t.completed ?? false,
    escalated:    t.escalated ?? false,
    escalatable:  t.taskType !== 'routine',
  };
}

function mapApiTriage(t: any): TriagePatient {
  return {
    id:         t.id,
    name:       t.patientName ?? 'Unknown',
    age:        t.age ?? 0,
    complaint:  t.chiefComplaint ?? '—',
    esi:        (t.esiLevel ?? 3) as ESILevel,
    waitMins:   t.waitMinutes ?? 0,
    arrived:    t.arrivedAt
      ? new Date(t.arrivedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
      : '—',
  };
}

const AI_HANDOFF_DEFAULT = `End-of-shift AI summary will be generated from live patient data when you complete handover.`;

// ─── Priority helpers ─────────────────────────────────────────────────────────

const PRIORITY_COLOR: Record<TaskPriority, string> = {
  URGENT: C.red,
  HIGH:   C.amber,
  MED:    C.blue,
  LOW:    C.textMuted,
};

function isOverdue(dueTime: string): boolean {
  if (!dueTime || dueTime === '—') return false;
  // dueTime may be HH:mm or ISO string
  const now = new Date();
  const ref = dueTime.includes('T') ? new Date(dueTime) : (() => {
    const [h, m] = dueTime.split(':').map(Number);
    const d = new Date();
    d.setHours(h, m, 0, 0);
    return d;
  })();
  return ref < now;
}

const ESI_COLOR: Record<ESILevel, string> = {
  1: C.red,
  2: C.red,
  3: C.amber,
  4: C.green,
  5: C.textMuted,
};

const ESI_LABEL: Record<ESILevel, string> = {
  1: 'Resuscitation',
  2: 'Emergent',
  3: 'Urgent',
  4: 'Less Urgent',
  5: 'Non-Urgent',
};

// ─── Escalate Modal ───────────────────────────────────────────────────────────

interface EscalateModalProps {
  visible: boolean;
  patientName: string;
  doctors: Doctor[];
  onClose: () => void;
  onSend: (severity: EscalateSeverity, doctorId: string, finding: string) => void;
}

export const EscalateModal: React.FC<EscalateModalProps> = ({
  visible,
  patientName,
  doctors,
  onClose,
  onSend,
}) => {
  const insets     = useSafeAreaInsets();
  const slideAnim  = useRef(new Animated.Value(500)).current;
  const [severity, setSeverity] = useState<EscalateSeverity>('HIGH');
  const [doctor, setDoctor]     = useState<Doctor | null>(doctors[0] ?? null);
  const [finding, setFinding]   = useState('');
  const [sending, setSending]   = useState(false);
  const [sent, setSent]         = useState(false);

  useEffect(() => {
    if (visible) {
      setSent(false);
      setFinding('');
      setDoctor(doctors[0] ?? null);
      Animated.spring(slideAnim, { toValue: 0, tension: 60, friction: 12, useNativeDriver: true }).start();
    } else {
      slideAnim.setValue(500);
    }
  }, [visible, doctors]);

  const handleClose = () => {
    Animated.timing(slideAnim, { toValue: 500, duration: 220, useNativeDriver: true }).start(onClose);
  };

  const handleSend = async () => {
    if (!finding.trim()) {
      void dialogAlert('Required', 'Enter the clinical finding before escalating.');
      return;
    }
    if (!doctor) {
      void dialogAlert('No Doctor', 'No available doctors to escalate to.');
      return;
    }
    setSending(true);
    try {
      await MessagesService.send({
        recipient_id: doctor.id,
        subject:      `ESCALATION [${severity}]: ${patientName}`,
        body:         finding,
        priority:     severity === 'CRITICAL' ? 'urgent' : 'normal',
      });
      setSending(false);
      setSent(true);
      setTimeout(() => {
        onSend(severity, doctor.id, finding);
        handleClose();
      }, 1600);
    } catch {
      setSending(false);
      void dialogAlert('Escalation failed', 'Unable to send escalation. Please try again.');
    }
  };

  const SEV_OPTIONS: { key: EscalateSeverity; color: string }[] = [
    { key: 'CRITICAL', color: C.red   },
    { key: 'HIGH',     color: C.amber },
    { key: 'MED',      color: C.blue  },
  ];

  if (!visible) return null;

  return (
    <Modal transparent visible animationType="none" onRequestClose={handleClose}>
      <Pressable style={escStyles.overlay} onPress={handleClose} />
      <Animated.View
        style={[escStyles.sheet, { paddingBottom: insets.bottom + 16, transform: [{ translateY: slideAnim }] }]}
      >
        <View style={escStyles.handle} />

        {sent ? (
          <View style={escStyles.sentState}>
            <View style={escStyles.sentIcon}>
              <Icon name="check" size={28} color={C.teal} />
            </View>
            <Text style={escStyles.sentTitle}>Escalation Sent</Text>
            <Text style={escStyles.sentSub}>
              {doctor?.name ?? 'Doctor'} has been notified. SLA timer started.
            </Text>
          </View>
        ) : (
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={escStyles.content}>
            <View style={escStyles.header}>
              <Icon name="escalate" size={18} color={C.red} />
              <Text style={escStyles.title}>Escalate Patient</Text>
            </View>
            <Text style={escStyles.patientName}>{patientName}</Text>

            {/* Severity */}
            <SectionHeader>Severity</SectionHeader>
            <View style={escStyles.sevRow}>
              {SEV_OPTIONS.map((s) => (
                <TouchableOpacity
                  key={s.key}
                  testID={`escalate-severity-${s.key}`}
                  style={[
                    escStyles.sevChip,
                    severity === s.key && { backgroundColor: s.color + '22', borderColor: s.color },
                  ]}
                  onPress={() => setSeverity(s.key)}
                  activeOpacity={0.8}
                >
                  {severity === s.key && <Dot color={s.color} size={7} />}
                  <Text style={[escStyles.sevLabel, severity === s.key && { color: s.color }]}>
                    {s.key}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Doctor */}
            <SectionHeader>Notify Doctor</SectionHeader>
            <View style={escStyles.doctorList}>
              {doctors.length === 0 ? (
                <Text style={escStyles.noDoctors}>No doctors available at this time.</Text>
              ) : doctors.map((d) => (
                <TouchableOpacity
                  key={d.id}
                  testID={`escalate-doctor-${d.id}`}
                  style={[
                    escStyles.doctorRow,
                    doctor?.id === d.id && { borderColor: C.teal + '60', backgroundColor: C.teal + '10' },
                    !d.available && { opacity: 0.5 },
                  ]}
                  onPress={() => d.available && setDoctor(d)}
                  activeOpacity={0.75}
                >
                  <View style={escStyles.doctorAvatar}>
                    <Text style={escStyles.doctorInitials}>
                      {d.name.split(' ').map((n) => n[0]).join('').slice(0, 2)}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={escStyles.doctorName}>{d.name}</Text>
                    <Text style={escStyles.doctorRole}>{d.role}</Text>
                  </View>
                  <Dot color={d.available ? C.green : C.textMuted} size={8} />
                  {doctor?.id === d.id && <Icon name="check" size={14} color={C.teal} />}
                </TouchableOpacity>
              ))}
            </View>

            {/* Finding */}
            <SectionHeader>Clinical Finding</SectionHeader>
            <Card style={escStyles.findingCard}>
              <TextInput
                testID="escalate-finding-input"
                value={finding}
                onChangeText={setFinding}
                placeholder="Describe the clinical finding requiring escalation..."
                placeholderTextColor={C.textMuted}
                style={escStyles.findingInput}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
              />
              <TouchableOpacity style={escStyles.micBtn} activeOpacity={0.8}>
                <Icon name="mic" size={16} color={C.purple} />
                <Text style={escStyles.micLabel}>Dictate</Text>
              </TouchableOpacity>
            </Card>

            {/* Send */}
            <TouchableOpacity
              testID="escalate-send"
              style={[
                escStyles.sendBtn,
                { backgroundColor: severity === 'CRITICAL' ? C.red : severity === 'HIGH' ? C.amber : C.blue },
              ]}
              onPress={handleSend}
              activeOpacity={0.85}
              disabled={sending}
            >
              {sending
                ? <ActivityIndicator color="#fff" />
                : <>
                    <Icon name="escalate" size={18} color="#fff" />
                    <Text style={escStyles.sendBtnText}>Send Escalation</Text>
                  </>
              }
            </TouchableOpacity>
          </ScrollView>
        )}
      </Animated.View>
    </Modal>
  );
};

const escStyles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.65)' },
  sheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: C.surface,
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderTopWidth: 1, borderColor: C.border,
    maxHeight: '90%',
  },
  handle: { width: 36, height: 4, backgroundColor: C.border, borderRadius: 2, alignSelf: 'center', marginTop: 10, marginBottom: 14 },
  content: { padding: 20, gap: 12, paddingBottom: 4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: FONT.uiBk, fontSize: 18, color: C.textPrimary },
  patientName: { fontFamily: FONT.uiBd, fontSize: 14, color: C.textSecondary, marginTop: -4 },
  sevRow: { flexDirection: 'row', gap: 8 },
  sevChip: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 10, borderRadius: RADIUS.md,
    backgroundColor: C.card, borderWidth: 1, borderColor: C.border,
  },
  sevLabel: { fontFamily: FONT.uiBd, fontSize: 12, color: C.textSecondary },
  doctorList: { gap: 6 },
  doctorRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: C.card, borderRadius: RADIUS.md,
    borderWidth: 1, borderColor: C.border, padding: 10,
  },
  doctorAvatar: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: C.teal + '22', alignItems: 'center', justifyContent: 'center',
  },
  doctorInitials: { fontFamily: FONT.uiBd, fontSize: 12, color: C.teal },
  doctorName: { fontFamily: FONT.uiBd, fontSize: 13, color: C.textPrimary },
  doctorRole: { fontFamily: FONT.ui, fontSize: 11, color: C.textMuted },
  noDoctors: { fontFamily: FONT.uiMd, fontSize: 13, color: C.textMuted, textAlign: 'center', paddingVertical: 16 },
  findingCard: { gap: 8 },
  findingInput: {
    fontFamily: FONT.uiMd, fontSize: 13, color: C.textPrimary,
    minHeight: 80, textAlignVertical: 'top',
  },
  micBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-end' },
  micLabel: { fontFamily: FONT.uiBd, fontSize: 11, color: C.purple },
  sendBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 15, borderRadius: RADIUS.lg, marginTop: 4,
  },
  sendBtnText: { fontFamily: FONT.uiBk, fontSize: 15, color: '#fff' },
  sentState: { alignItems: 'center', paddingVertical: 40, gap: 14, paddingHorizontal: 32 },
  sentIcon: {
    width: 72, height: 72, borderRadius: 36,
    backgroundColor: C.teal + '20', borderWidth: 1.5, borderColor: C.teal + '40',
    alignItems: 'center', justifyContent: 'center',
  },
  sentTitle: { fontFamily: FONT.uiBk, fontSize: 20, color: C.textPrimary },
  sentSub: { fontFamily: FONT.ui, fontSize: 13, color: C.textSecondary, textAlign: 'center', lineHeight: 20 },
});

// ─── Task Card ────────────────────────────────────────────────────────────────

interface TaskCardProps {
  task: ShiftTask;
  onToggle: (id: string) => void;
  onEscalate: (task: ShiftTask) => void;
}

const TaskCard: React.FC<TaskCardProps> = ({ task, onToggle, onEscalate }) => {
  const accentColor = PRIORITY_COLOR[task.priority];
  const fadeAnim    = useRef(new Animated.Value(1)).current;

  const handleToggle = () => {
    if (!task.done) {
      Animated.sequence([
        Animated.timing(fadeAnim, { toValue: 0.4, duration: 150, useNativeDriver: true }),
        Animated.timing(fadeAnim, { toValue: 1,   duration: 150, useNativeDriver: true }),
      ]).start();
    }
    onToggle(task.id);
  };

  const overdue = !task.done && isOverdue(task.dueTime);

  return (
    <Animated.View style={{ opacity: task.done ? 0.55 : fadeAnim }}>
      <View style={[taskStyles.card, { borderLeftColor: task.done ? C.textMuted : accentColor, borderLeftWidth: 3 }, overdue && { borderColor: C.red + '80' }]}>
        <View style={taskStyles.topRow}>
          <View style={{ flex: 1, gap: 2 }}>
            <View style={taskStyles.nameRow}>
              {task.escalated && <Dot color={C.red} size={7} pulse />}
              <Text style={[taskStyles.name, task.done && taskStyles.strikethrough]}>
                {task.patientName}
              </Text>
              {task.escalated && <Badge color={C.red} size="xs">Escalated</Badge>}
            </View>
            <Text style={taskStyles.meta}>{task.bed} · {task.ward}</Text>
          </View>
          <TouchableOpacity
            testID={`shift-task-checkbox-${task.id}`}
            style={[taskStyles.checkbox, task.done && { backgroundColor: C.teal, borderColor: C.teal }]}
            onPress={handleToggle}
            activeOpacity={0.75}
          >
            {task.done && <Icon name="check" size={14} color="#000" strokeWidth={2.5} />}
          </TouchableOpacity>
        </View>

        <Text style={[taskStyles.taskText, task.done && taskStyles.strikethrough]} numberOfLines={2}>
          {task.task}
        </Text>

        <View style={taskStyles.footerRow}>
          <Badge color={accentColor} size="xs">{task.priority}</Badge>
          <View style={taskStyles.timeRow}>
            <Icon name="calendar" size={11} color={overdue ? C.red : C.textMuted} />
            <Text style={[taskStyles.dueTime, overdue && { color: C.red }]}>
              {overdue ? 'OVERDUE' : `Due ${task.dueTime}`}
            </Text>
          </View>
          {task.escalatable && !task.done && !task.escalated && (
            <TouchableOpacity
              testID={`shift-task-escalate-${task.id}`}
              style={taskStyles.escalateBtn}
              onPress={() => onEscalate(task)}
              activeOpacity={0.8}
            >
              <Icon name="escalate" size={12} color={C.red} />
              <Text style={taskStyles.escalateBtnText}>Escalate</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </Animated.View>
  );
};

const taskStyles = StyleSheet.create({
  card: {
    backgroundColor: C.card, borderRadius: RADIUS.card,
    borderWidth: 1, borderColor: C.border,
    padding: 12, marginBottom: 8, gap: 8,
    ...SHADOW.card,
  },
  topRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { fontFamily: FONT.uiBd, fontSize: 14, color: C.textPrimary },
  strikethrough: { textDecorationLine: 'line-through', color: C.textMuted },
  meta: { fontFamily: FONT.ui, fontSize: 11, color: C.textMuted },
  checkbox: {
    width: 28, height: 28, borderRadius: RADIUS.sm,
    borderWidth: 2, borderColor: C.border,
    backgroundColor: C.surface,
    alignItems: 'center', justifyContent: 'center',
  },
  taskText: { fontFamily: FONT.uiMd, fontSize: 12, color: C.textSecondary, lineHeight: 18 },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dueTime: { fontFamily: FONT.mono, fontSize: 11, color: C.textMuted },
  escalateBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingHorizontal: 10, paddingVertical: 5,
    backgroundColor: C.red + '18', borderRadius: RADIUS.pill,
    borderWidth: 1, borderColor: C.red + '40', marginLeft: 'auto',
  },
  escalateBtnText: { fontFamily: FONT.uiBd, fontSize: 11, color: C.red },
});

// ─── Worklist sub-tab ─────────────────────────────────────────────────────────

const RISK_LEVEL_COLOR: Record<string, string> = {
  critical: C.red,
  high:     C.amber,
  medium:   C.blue,
  low:      C.green,
};

interface WorklistProps {
  tasks: ShiftTask[];
  onToggle: (id: string) => void;
  onEscalate: (task: ShiftTask) => void;
  aiSummary: string;
  highRiskPatients: HighRiskPatient[];
}

const Worklist: React.FC<WorklistProps> = ({ tasks, onToggle, onEscalate, aiSummary, highRiskPatients }) => {
  const { t } = useTranslation();
  const pending = tasks.filter((t) => !t.done);
  const done    = tasks.filter((t) => t.done);
  const urgent  = tasks.filter((t) => t.priority === 'URGENT' && !t.done).length;
  const high    = tasks.filter((t) => t.priority === 'HIGH' && !t.done).length;

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={wlStyles.content}>
      {/* Stats */}
      <View style={wlStyles.statsRow}>
        <View style={[wlStyles.statChip, { borderColor: C.red + '50', backgroundColor: C.red + '12' }]}>
          <Text style={[wlStyles.statNum, { color: C.red }]}>{urgent}</Text>
          <Text style={wlStyles.statLabel}>Urgent</Text>
        </View>
        <View style={[wlStyles.statChip, { borderColor: C.amber + '50', backgroundColor: C.amber + '12' }]}>
          <Text style={[wlStyles.statNum, { color: C.amber }]}>{high}</Text>
          <Text style={wlStyles.statLabel}>High</Text>
        </View>
        <View style={[wlStyles.statChip, { borderColor: C.teal + '50', backgroundColor: C.teal + '12' }]}>
          <Text style={[wlStyles.statNum, { color: C.teal }]}>{done.length}/{tasks.length}</Text>
          <Text style={wlStyles.statLabel}>Completed</Text>
        </View>
      </View>

      {/* AI Copilot banner */}
      <Card accent={C.purple} style={wlStyles.copilotBanner}>
        <View style={wlStyles.copilotRow}>
          <AiBadge text="AI COPILOT" />
          <Text style={wlStyles.copilotText}>
            Vitals · Triage · Escalation · Handoff — AI-assisted across your shift
          </Text>
        </View>
      </Card>

      {/* High-risk patients */}
      {highRiskPatients.length > 0 && (
        <View>
          <SectionHeader action={`${highRiskPatients.length} patients`}>
            {t('risk.high_risk_patients')}
          </SectionHeader>
          {highRiskPatients.map((p) => {
            const color = RISK_LEVEL_COLOR[p.riskLevel] ?? C.textMuted;
            return (
              <View key={p.patientId} style={[hrStyles.row, { borderLeftColor: color, borderLeftWidth: 3 }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={hrStyles.name}>{p.patientName}</Text>
                  <Text style={hrStyles.meta}>{p.mrn} · {p.ward}{p.bed ? ` · Bed ${p.bed}` : ''}</Text>
                </View>
                <View style={[hrStyles.scorePill, { backgroundColor: color + '20', borderColor: color + '60' }]}>
                  <Text style={[hrStyles.scoreNum, { color }]}>{p.score}</Text>
                  <Text style={[hrStyles.scoreLabel, { color }]}>{p.riskLevel.toUpperCase()}</Text>
                </View>
                <TouchableOpacity
                  style={hrStyles.escalateBtn}
                  onPress={() => onEscalate({ id: p.patientId, patientName: p.patientName, bed: p.bed, ward: p.ward, priority: 'HIGH', task: 'High risk review', dueTime: '—', done: false, escalated: false, escalatable: true })}
                  activeOpacity={0.8}
                >
                  <Icon name="escalate" size={14} color={C.red} />
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      )}

      {/* Pending tasks */}
      {pending.length > 0 ? (
        <View>
          <SectionHeader action={`${pending.length} remaining`}>Worklist</SectionHeader>
          {pending.map((t) => (
            <TaskCard key={t.id} task={t} onToggle={onToggle} onEscalate={onEscalate} />
          ))}
        </View>
      ) : (
        <View style={wlStyles.emptyState}>
          <Icon name="check" size={28} color={C.teal} />
          <Text style={wlStyles.emptyTitle}>All tasks complete</Text>
          <Text style={wlStyles.emptyText}>No pending shift tasks.</Text>
        </View>
      )}

      {/* Done tasks */}
      {done.length > 0 && (
        <View>
          <SectionHeader>Completed</SectionHeader>
          {done.map((t) => (
            <TaskCard key={t.id} task={t} onToggle={onToggle} onEscalate={onEscalate} />
          ))}
        </View>
      )}

      {/* AI Handoff card */}
      <Card accent={C.teal} style={wlStyles.handoffCard}>
        <View style={wlStyles.handoffHeader}>
          <AiBadge text="AI Handoff" />
          <TouchableOpacity style={wlStyles.generateBtn} activeOpacity={0.8}>
            <Icon name="upload" size={14} color={C.teal} />
            <Text style={wlStyles.generateBtnText}>Generate Full Report</Text>
          </TouchableOpacity>
        </View>
        <Text style={wlStyles.handoffText}>{aiSummary || AI_HANDOFF_DEFAULT}</Text>
      </Card>
    </ScrollView>
  );
};

const hrStyles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: C.card, borderRadius: RADIUS.card,
    borderWidth: 1, borderColor: C.border,
    padding: 12, marginBottom: 6,
    ...SHADOW.card,
  },
  name: { fontFamily: FONT.uiBd, fontSize: 13, color: C.textPrimary },
  meta: { fontFamily: FONT.ui, fontSize: 11, color: C.textMuted },
  scorePill: {
    alignItems: 'center', paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: RADIUS.md, borderWidth: 1, minWidth: 56,
  },
  scoreNum: { fontFamily: FONT.uiBk, fontSize: 18, letterSpacing: -0.5 },
  scoreLabel: { fontFamily: FONT.uiBd, fontSize: 9, letterSpacing: 0.5, marginTop: -2 },
  escalateBtn: {
    width: 34, height: 34, borderRadius: RADIUS.md,
    backgroundColor: C.red + '18', borderWidth: 1, borderColor: C.red + '40',
    alignItems: 'center', justifyContent: 'center',
  },
});

const wlStyles = StyleSheet.create({
  content: { padding: 16, gap: 16, paddingBottom: 40 },
  statsRow: { flexDirection: 'row', gap: 10 },
  statChip: {
    flex: 1, alignItems: 'center', gap: 2, paddingVertical: 10,
    borderRadius: RADIUS.md, borderWidth: 1,
  },
  statNum: { fontFamily: FONT.uiBk, fontSize: 20, letterSpacing: -0.5 },
  statLabel: { fontFamily: FONT.ui, fontSize: 10, color: C.textMuted, textTransform: 'uppercase', letterSpacing: 0.4 },
  copilotBanner: { gap: 6 },
  copilotRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  copilotText: { flex: 1, fontFamily: FONT.uiMd, fontSize: 12, color: C.textSecondary, lineHeight: 18 },
  handoffCard: { gap: 12, marginTop: 4 },
  handoffHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  generateBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  generateBtnText: { fontFamily: FONT.uiBd, fontSize: 12, color: C.teal },
  handoffText: { fontFamily: FONT.uiMd, fontSize: 12, color: C.textSecondary, lineHeight: 20 },
  emptyState: { alignItems: 'center', justifyContent: 'center', paddingVertical: 32, gap: 8 },
  emptyTitle: { fontFamily: FONT.uiBd, fontSize: 15, color: C.textPrimary },
  emptyText: { fontFamily: FONT.uiMd, fontSize: 13, color: C.textMuted },
});

// ─── Triage sub-tab ───────────────────────────────────────────────────────────

interface TriageProps {
  onEscalate: (name: string) => void;
  patients: TriagePatient[];
  onSbar: (p: AiSheetPatient) => void;
  onFallRisk: (p: AiSheetPatient) => void;
}

const TriageTab: React.FC<TriageProps> = ({ onEscalate, patients, onSbar, onFallRisk }) => {
  const [assessing, setAssessing] = useState<TriagePatient | null>(null);
  const [aiESI, setAiESI]         = useState<ESILevel | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const slideAnim = useRef(new Animated.Value(600)).current;

  const openAssess = (p: TriagePatient) => {
    setAssessing(p);
    setAiESI(null);
    Animated.spring(slideAnim, { toValue: 0, tension: 60, friction: 12, useNativeDriver: true }).start();
  };

  const closeAssess = () => {
    Animated.timing(slideAnim, { toValue: 600, duration: 200, useNativeDriver: true }).start(() => setAssessing(null));
  };

  const getAiSuggestion = async () => {
    setAiLoading(true);
    try {
      const result = await CdssService.triageESI({
        age:       assessing!.age,
        complaint: assessing!.complaint,
      });
      setAiESI(result ?? assessing!.esi);
    } catch {
      setAiESI(assessing!.esi);
    } finally {
      setAiLoading(false);
    }
  };

  if (patients.length === 0) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, padding: 32 }}>
        <Icon name="pulse" size={28} color={C.textMuted} />
        <Text style={{ fontFamily: FONT.uiBd, fontSize: 15, color: C.textPrimary }}>No triage patients</Text>
        <Text style={{ fontFamily: FONT.uiMd, fontSize: 13, color: C.textMuted, textAlign: 'center' }}>
          No patients are currently awaiting triage.
        </Text>
      </View>
    );
  }

  return (
    <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={triStyles.content}>
      {patients.map((p) => {
        const color = ESI_COLOR[p.esi];
        return (
          <Card key={p.id} style={triStyles.triageCard} accentSide accent={color}>
            <View style={triStyles.triageHeader}>
              <View style={[triStyles.esiCircle, { borderColor: color, backgroundColor: color + '20' }]}>
                <Text style={[triStyles.esiNum, { color }]}>{p.esi}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={triStyles.triageName}>{p.name} · {p.age}y</Text>
                <Text style={triStyles.triageComplaint} numberOfLines={2}>{p.complaint}</Text>
              </View>
              {(p.esi === 1 || p.esi === 2) && (
                <TouchableOpacity
                  style={triStyles.escalateBtn}
                  onPress={() => onEscalate(p.name)}
                  activeOpacity={0.8}
                >
                  <Icon name="escalate" size={12} color={C.red} />
                </TouchableOpacity>
              )}
            </View>
            <View style={triStyles.triageMeta}>
              <Badge color={color} size="xs">{ESI_LABEL[p.esi]}</Badge>
              <Text style={triStyles.waitText}>
                {p.esi <= 2 ? 'Immediate' : `Wait ${p.waitMins} min`}
              </Text>
            </View>
            <View style={triStyles.aiActions}>
              <TouchableOpacity
                testID={`triage-sbar-${p.id}`}
                style={triStyles.aiActionBtn}
                onPress={() => onSbar({ id: p.id, name: p.name, age: p.age, complaint: p.complaint })}
                activeOpacity={0.8}
              >
                <Icon name="book" size={12} color={C.blue} />
                <Text style={[triStyles.aiActionText, { color: C.blue }]}>SBAR</Text>
              </TouchableOpacity>
              <TouchableOpacity
                testID={`triage-fallrisk-${p.id}`}
                style={triStyles.aiActionBtn}
                onPress={() => onFallRisk({ id: p.id, name: p.name, age: p.age, complaint: p.complaint })}
                activeOpacity={0.8}
              >
                <Icon name="escalate" size={12} color={C.amber} />
                <Text style={[triStyles.aiActionText, { color: C.amber }]}>Fall Risk</Text>
              </TouchableOpacity>
              <TouchableOpacity testID={`triage-assess-${p.id}`} onPress={() => openAssess(p)} activeOpacity={0.8} style={{ marginLeft: 'auto' }}>
                <Text style={triStyles.assessLink}>Assess →</Text>
              </TouchableOpacity>
            </View>
          </Card>
        );
      })}

      {/* Assessment sheet */}
      {assessing && (
        <Modal transparent visible animationType="none" onRequestClose={closeAssess}>
          <Pressable style={triStyles.overlay} onPress={closeAssess} />
          <Animated.View
            style={[triStyles.assessSheet, { transform: [{ translateY: slideAnim }] }]}
          >
            <View style={triStyles.handle} />
            <Text style={triStyles.assessTitle}>{assessing.name}</Text>
            <Text style={triStyles.assessComplaint}>{assessing.complaint}</Text>
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={triStyles.assessContent}>
              <Text style={triStyles.assessField}>Chief complaint pre-filled from triage entry.</Text>
              <TouchableOpacity testID="triage-assess-suggest-esi" style={triStyles.aiBtn} onPress={getAiSuggestion} activeOpacity={0.85} disabled={aiLoading}>
                {aiLoading
                  ? <ActivityIndicator color="#000" size="small" />
                  : <><AiBadge text="AI Copilot" /><Text style={triStyles.aiBtnText}>Suggest ESI Score</Text></>
                }
              </TouchableOpacity>
              {aiESI && (
                <View style={[triStyles.aiResult, { borderColor: ESI_COLOR[aiESI] + '60', backgroundColor: ESI_COLOR[aiESI] + '12' }]}>
                  <Text style={[triStyles.aiEsiNum, { color: ESI_COLOR[aiESI] }]}>ESI {aiESI}</Text>
                  <Text style={triStyles.aiEsiLabel}>{ESI_LABEL[aiESI]} — AI-suggested based on presenting complaint</Text>
                  <View style={triStyles.aiEsiActions}>
                    <TouchableOpacity testID="triage-assess-confirm" style={triStyles.confirmBtn} onPress={closeAssess} activeOpacity={0.85}>
                      <Text style={triStyles.confirmBtnText}>Confirm & Submit</Text>
                    </TouchableOpacity>
                    <TouchableOpacity testID="triage-assess-override" style={triStyles.overrideBtn} activeOpacity={0.8}>
                      <Text style={triStyles.overrideBtnText}>Override</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}
            </ScrollView>
          </Animated.View>
        </Modal>
      )}
    </ScrollView>
  );
};

const triStyles = StyleSheet.create({
  content: { padding: 16, gap: 10, paddingBottom: 40 },
  triageCard: { gap: 10 },
  triageHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  esiCircle: {
    width: 44, height: 44, borderRadius: 22, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center',
  },
  esiNum: { fontFamily: FONT.uiBk, fontSize: 20 },
  triageName: { fontFamily: FONT.uiBd, fontSize: 14, color: C.textPrimary },
  triageComplaint: { fontFamily: FONT.uiMd, fontSize: 12, color: C.textSecondary, lineHeight: 18, marginTop: 2 },
  escalateBtn: {
    width: 32, height: 32, borderRadius: RADIUS.md,
    backgroundColor: C.red + '18', borderWidth: 1, borderColor: C.red + '40',
    alignItems: 'center', justifyContent: 'center',
  },
  triageMeta: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  waitText: { fontFamily: FONT.mono, fontSize: 11, color: C.textMuted },
  assessLink: { fontFamily: FONT.uiBd, fontSize: 12, color: C.teal },
  aiActions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  aiActionBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, borderWidth: 1, borderColor: C.border, backgroundColor: C.bg },
  aiActionText: { fontFamily: FONT.uiBd, fontSize: 11 },
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.6)' },
  assessSheet: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderTopWidth: 1, borderColor: C.border, maxHeight: '75%', minHeight: 320,
  },
  handle: { width: 36, height: 4, backgroundColor: C.border, borderRadius: 2, alignSelf: 'center', marginTop: 10 },
  assessTitle: { fontFamily: FONT.uiBk, fontSize: 17, color: C.textPrimary, paddingHorizontal: 20, marginTop: 12 },
  assessComplaint: { fontFamily: FONT.uiMd, fontSize: 12, color: C.textSecondary, paddingHorizontal: 20, marginTop: 2 },
  assessContent: { padding: 20, gap: 12, paddingBottom: 32 },
  assessField: { fontFamily: FONT.ui, fontSize: 12, color: C.textMuted },
  aiBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 12, paddingHorizontal: 16,
    backgroundColor: C.teal, borderRadius: RADIUS.md,
  },
  aiBtnText: { fontFamily: FONT.uiBd, fontSize: 13, color: '#000' },
  aiResult: { borderRadius: RADIUS.md, borderWidth: 1, padding: 14, gap: 8 },
  aiEsiNum: { fontFamily: FONT.uiBk, fontSize: 28, letterSpacing: -0.5 },
  aiEsiLabel: { fontFamily: FONT.uiMd, fontSize: 13, color: C.textPrimary, lineHeight: 19 },
  aiEsiActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  confirmBtn: { flex: 1, backgroundColor: C.teal, borderRadius: RADIUS.md, paddingVertical: 11, alignItems: 'center' },
  confirmBtnText: { fontFamily: FONT.uiBd, fontSize: 13, color: '#000' },
  overrideBtn: { flex: 1, backgroundColor: C.surface, borderRadius: RADIUS.md, paddingVertical: 11, alignItems: 'center', borderWidth: 1, borderColor: C.border },
  overrideBtnText: { fontFamily: FONT.uiBd, fontSize: 13, color: C.textSecondary },
});

// ─── Main Screen ──────────────────────────────────────────────────────────────

type ShiftTab = 'worklist' | 'triage';

interface AiSheetPatient {
  id: string;
  name: string;
  age: number;
  complaint: string;
}

export const NurseShiftScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  const { pendingCount: pendingSyncCount, isSyncing, overflowCount, overflowItems, clearOverflowReview } = useOfflineSync();

  // R8 / O-006: visible overflow indication — tap to review what the backlog
  // cap refused (label + endpoint + body summary for manual re-entry).
  const showOverflowReview = useCallback(() => {
    const lines = overflowItems.slice(0, 5).map(
      (o) => `• ${o.label} (${o.endpoint})\n  ${o.bodySummary}`,
    );
    if (overflowCount > 5) lines.push(`…and ${overflowCount - 5} more`);
    void (async () => {
      const cleared = await dialogConfirm({
        title: 'Sync storage full — review needed',
        message: `The offline backlog is full. These ${overflowCount} write(s) were NOT saved — reconnect and re-enter them, then clear this list:\n\n${lines.join('\n\n')}`,
        confirmText: 'Clear reviewed',
        cancelText: 'Review later',
        destructive: true,
      });
      if (cleared) { void clearOverflowReview(); }
    })();
  }, [overflowCount, overflowItems, clearOverflowReview]);
  const [activeTab,  setActiveTab]  = useState<ShiftTab>('worklist');
  const [tasks,      setTasks]      = useState<ShiftTask[]>([]);
  const [triage,     setTriage]     = useState<TriagePatient[]>([]);
  const [doctors,    setDoctors]    = useState<Doctor[]>([]);
  const [aiSummary,  setAiSummary]  = useState<string>('');
  const [loading,    setLoading]    = useState(true);
  const [highRisk,   setHighRisk]   = useState<HighRiskPatient[]>([]);
  const [escalating, setEscalating] = useState<{ name: string } | null>(null);

  // SBAR sheet
  const [sbarPatient,  setSbarPatient]  = useState<AiSheetPatient | null>(null);
  const [sbarResult,   setSbarResult]   = useState<SbarResult | null | 'loading' | 'unavailable'>('loading');

  // Fall Risk sheet
  const [frPatient,    setFrPatient]    = useState<AiSheetPatient | null>(null);
  const [frResult,     setFrResult]     = useState<FallRiskResult | null | 'loading' | 'unavailable'>('loading');

  useEffect(() => {
    const loadWorklist = NurseWorklistService.state()
      .then(state => {
        setTasks((state.tasks ?? []).map(mapApiTask));
        setTriage((state.triage ?? []).map(mapApiTriage));
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    const loadDoctors = CdssService.getAvailableDoctors()
      .then(result => {
        if (result.length > 0) {
          setDoctors(result.map(d => ({
            id:        d.id,
            name:      d.name,
            role:      d.role ?? d.specialty ?? 'Physician',
            available: d.available,
          })));
        }
      })
      .catch(() => {});

    const loadSummary = CdssService.getAiShiftSummary()
      .then(result => {
        if (!result.abstained && result.summary) {
          setAiSummary(result.summary);
        }
      })
      .catch(() => {});

    const loadHighRisk = riskApi.getHighRiskPatients(10)
      .then(res => setHighRisk(res.data ?? []))
      .catch(() => {});

    Promise.allSettled([loadWorklist, loadDoctors, loadSummary, loadHighRisk]);
  }, []);

  const toggleTask = useCallback((id: string) => {
    let markedDone = false;
    setTasks((prev) => {
      const updated = prev.map((t) => t.id === id ? { ...t, done: !t.done } : t);
      markedDone = updated.find(t => t.id === id)?.done ?? false;
      return updated;
    });

    if (markedDone) {
      NurseWorklistService.completeTask(id).then((r) => {
        // R8 / O-006: past the backlog cap the completion was NOT recorded —
        // revert the checkmark and say so (the attempt is in the review queue).
        if (r && r.overflowed) {
          setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: false } : t)));
          void dialogAlert('Sync storage full — not saved', 'The offline backlog is full, so this completion was NOT saved. Reconnect and retry, or review the backlog badge above.');
        }
      }).catch(() => {
        // Revert the optimistic checkmark — the backend never recorded this
        // as complete, so leaving it checked would lie to the nurse about
        // the task's real state.
        setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, done: false } : t)));
        void dialogAlert('Task not saved', 'Could not mark this task complete. Please try again.');
      });
    }
  }, []);

  const openEscalate = useCallback((nameOrTask: string | ShiftTask) => {
    const name = typeof nameOrTask === 'string' ? nameOrTask : nameOrTask.patientName;
    setEscalating({ name });
  }, []);

  const handleEscalateSent = useCallback((severity: EscalateSeverity, doctorId: string, finding: string) => {
    // Mark any task for this patient as escalated
    setTasks((prev) =>
      prev.map((t) => t.patientName === escalating?.name ? { ...t, escalated: true } : t)
    );
    setEscalating(null);
  }, [escalating]);

  const pendingCount = tasks.filter((t) => !t.done).length;

  const openSbar = useCallback(async (p: AiSheetPatient) => {
    setSbarPatient(p);
    setSbarResult('loading');
    const res = await CdssService.generateSBAR({
      patientId:          p.id,
      admissionDiagnosis: p.complaint,
      currentVitals:      {},
      medications:        [],
      patientAge:         p.age,
    });
    setSbarResult(res ?? 'unavailable');
  }, []);

  const openFallRisk = useCallback(async (p: AiSheetPatient) => {
    setFrPatient(p);
    setFrResult('loading');
    const res = await CdssService.assessFallRisk({
      patientId:    p.id,
      age:          p.age,
      diagnoses:    p.complaint ? [p.complaint] : [],
      medications:  [],
      gait:         'normal',
      mentalStatus: 'oriented',
    });
    setFrResult(res ?? 'unavailable');
  }, []);

  const shareSbar = useCallback((sbar: SbarResult) => {
    const text = `SBAR HANDOFF\n\nS – Situation:\n${sbar.S}\n\nB – Background:\n${sbar.B}\n\nA – Assessment:\n${sbar.A}\n\nR – Recommendation:\n${sbar.R}`;
    Share.share({ message: text }).catch(() => {});
  }, []);

  const FALL_COLOR: Record<string, string> = { HIGH: C.red, MODERATE: C.amber, LOW: C.green };

  return (
    <View style={[mainStyles.container, { paddingTop: insets.top }]}>
      <LinearGradient colors={['#DDD8FF', C.bg]} style={StyleSheet.absoluteFill} />

      <ScreenHeader
        title={activeTab === 'worklist' ? t('nav.shift') : 'Triage'}
        subtitle={loading ? t('common.loading') : `${pendingCount} tasks remaining`}
        accent={C.purple}
        rightSlot={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {pendingSyncCount > 0 && (
              <View style={mainStyles.syncBadge}>
                <Text style={mainStyles.syncBadgeText}>
                  {isSyncing ? 'Syncing…' : `${pendingSyncCount} pending sync`}
                </Text>
              </View>
            )}
            {overflowCount > 0 && (
              <TouchableOpacity activeOpacity={0.8} onPress={showOverflowReview}>
                <View style={[mainStyles.syncBadge, mainStyles.overflowBadge]}>
                  <Text style={mainStyles.syncBadgeText}>
                    {`${overflowCount} need review`}
                  </Text>
                </View>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.getParent()?.navigate('SpecialtyModules')}
            >
              <Icon name="briefcase" size={18} color={C.textSecondary} />
            </TouchableOpacity>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => navigation.getParent()?.navigate('AccountSettings')}
            >
              <Icon name="settings" size={18} color={C.textSecondary} />
            </TouchableOpacity>
          </View>
        }
      />

      {/* Sub-tabs */}
      <View style={mainStyles.tabBar}>
        {([
          { key: 'worklist' as ShiftTab, label: 'Worklist', icon: 'shift'  },
          { key: 'triage'   as ShiftTab, label: 'Triage',   icon: 'pulse'  },
        ] as const).map((tab) => {
          const isActive = activeTab === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              testID={`shift-tab-${tab.key}`}
              style={[mainStyles.tabChip, isActive && { backgroundColor: C.purple + '20', borderColor: C.purple + '60' }]}
              onPress={() => setActiveTab(tab.key)}
              activeOpacity={0.75}
            >
              <Icon name={tab.icon} size={15} color={isActive ? C.purple : C.textMuted} />
              <Text style={[mainStyles.tabLabel, isActive && { color: C.purple }]}>{tab.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {activeTab === 'worklist'
        ? <Worklist tasks={tasks} onToggle={toggleTask} onEscalate={openEscalate} aiSummary={aiSummary} highRiskPatients={highRisk} />
        : <TriageTab onEscalate={(name) => openEscalate(name)} patients={triage} onSbar={openSbar} onFallRisk={openFallRisk} />
      }

      <EscalateModal
        visible={!!escalating}
        patientName={escalating?.name ?? ''}
        doctors={doctors}
        onClose={() => setEscalating(null)}
        onSend={handleEscalateSent}
      />

      {/* ── SBAR Sheet ─────────────────────────────────────────────────────── */}
      <Modal testID="sbar-modal" visible={!!sbarPatient} transparent animationType="slide" onRequestClose={() => setSbarPatient(null)}>
        <View style={aiSheetStyles.backdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setSbarPatient(null)} />
          <View style={[aiSheetStyles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={aiSheetStyles.handle} />
            <Text style={aiSheetStyles.title}>SBAR Handoff</Text>
            <Text style={aiSheetStyles.subtitle}>{sbarPatient?.name ?? ''}</Text>

            {sbarResult === 'loading' ? (
              <View style={aiSheetStyles.center}><ActivityIndicator color={C.teal} size="large" /></View>
            ) : sbarResult === 'unavailable' || sbarResult === null ? (
              <View style={aiSheetStyles.center}>
                <Icon name="sparkle" size={24} color={C.textMuted} />
                <Text style={aiSheetStyles.unavail}>SBAR unavailable — complete manually</Text>
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingVertical: 8 }}>
                {(['S', 'B', 'A', 'R'] as const).map(key => {
                  const labels = { S: 'Situation', B: 'Background', A: 'Assessment', R: 'Recommendation' };
                  const colors = { S: C.red, B: C.blue, A: C.amber, R: C.teal };
                  return (
                    <View key={key} style={[aiSheetStyles.sbarSection, { borderLeftColor: colors[key] }]}>
                      <Text style={[aiSheetStyles.sbarKey, { color: colors[key] }]}>{key} — {labels[key]}</Text>
                      <Text style={aiSheetStyles.sbarText}>{sbarResult[key]}</Text>
                    </View>
                  );
                })}
                <TouchableOpacity style={aiSheetStyles.shareBtn} onPress={() => shareSbar(sbarResult)} activeOpacity={0.85}>
                  <Icon name="upload" size={16} color="#fff" />
                  <Text style={aiSheetStyles.shareBtnText}>Share / Copy</Text>
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* ── Fall Risk Sheet ─────────────────────────────────────────────────── */}
      <Modal visible={!!frPatient} transparent animationType="slide" onRequestClose={() => setFrPatient(null)}>
        <View style={aiSheetStyles.backdrop}>
          <TouchableOpacity style={StyleSheet.absoluteFill} onPress={() => setFrPatient(null)} />
          <View style={[aiSheetStyles.sheet, { paddingBottom: insets.bottom + 16 }]}>
            <View style={aiSheetStyles.handle} />
            <Text style={aiSheetStyles.title}>Fall Risk Assessment</Text>
            <Text style={aiSheetStyles.subtitle}>{frPatient?.name ?? ''}</Text>

            {frResult === 'loading' ? (
              <View style={aiSheetStyles.center}><ActivityIndicator color={C.amber} size="large" /></View>
            ) : frResult === 'unavailable' || frResult === null ? (
              <View style={aiSheetStyles.center}>
                <Icon name="escalate" size={24} color={C.textMuted} />
                <Text style={aiSheetStyles.unavail}>Fall risk assessment unavailable</Text>
              </View>
            ) : (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 14, paddingVertical: 8 }}>
                {/* Risk level */}
                <View style={[aiSheetStyles.riskBadge, { backgroundColor: (FALL_COLOR[frResult.riskLevel] ?? C.textMuted) + '18', borderColor: (FALL_COLOR[frResult.riskLevel] ?? C.textMuted) + '50' }]}>
                  <Text style={[aiSheetStyles.riskLevel, { color: FALL_COLOR[frResult.riskLevel] ?? C.textMuted }]}>
                    {frResult.riskLevel} RISK
                  </Text>
                  <Text style={aiSheetStyles.riskScore}>Score: {frResult.score}</Text>
                </View>
                {/* Factors */}
                {frResult.factors.length > 0 && (
                  <View>
                    <Text style={aiSheetStyles.listHeader}>RISK FACTORS</Text>
                    {frResult.factors.map((f, i) => (
                      <View key={i} style={aiSheetStyles.listRow}>
                        <Icon name="escalate" size={11} color={C.amber} />
                        <Text style={aiSheetStyles.listText}>{f}</Text>
                      </View>
                    ))}
                  </View>
                )}
                {/* Interventions */}
                {frResult.interventions.length > 0 && (
                  <View>
                    <Text style={aiSheetStyles.listHeader}>RECOMMENDED INTERVENTIONS</Text>
                    {frResult.interventions.map((v, i) => (
                      <View key={i} style={aiSheetStyles.listRow}>
                        <Text style={aiSheetStyles.listNum}>{i + 1}.</Text>
                        <Text style={aiSheetStyles.listText}>{v}</Text>
                      </View>
                    ))}
                  </View>
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
};

const mainStyles = StyleSheet.create({
  container: { flex: 1, backgroundColor: C.bg },
  syncBadge: {
    backgroundColor: '#92400E',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
    marginLeft: 8,
  },
  // R8 / O-006: overflow badge — red, tappable, opens the review list.
  overflowBadge: {
    backgroundColor: '#7F1D1D',
    borderWidth: 1,
    borderColor: '#F87171',
  },
  syncBadgeText: {
    fontFamily: FONT.uiSb,
    fontSize: 11,
    color: '#FEF3C7',
  },
  tabBar: {
    flexDirection: 'row', paddingHorizontal: 16, paddingVertical: 10, gap: 10,
    borderBottomWidth: 1, borderBottomColor: C.border, backgroundColor: C.surface,
  },
  tabChip: {
    flexDirection: 'row', alignItems: 'center', gap: 7,
    paddingHorizontal: 16, paddingVertical: 8,
    borderRadius: RADIUS.pill, backgroundColor: C.card,
    borderWidth: 1, borderColor: C.border,
  },
  tabLabel: { fontFamily: FONT.uiBd, fontSize: 13, color: C.textMuted },
});

const aiSheetStyles = StyleSheet.create({
  backdrop:     { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    backgroundColor: C.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    borderTopWidth: 1, borderColor: C.border, maxHeight: '80%', padding: 20, gap: 12,
  },
  handle:       { width: 36, height: 4, borderRadius: 2, backgroundColor: C.border, alignSelf: 'center', marginBottom: 4 },
  title:        { fontFamily: FONT.uiBd, fontSize: 18, color: C.text },
  subtitle:     { fontFamily: FONT.ui, fontSize: 13, color: C.textMuted, marginTop: -6 },
  center:       { alignItems: 'center', justifyContent: 'center', paddingVertical: 40, gap: 10 },
  unavail:      { fontFamily: FONT.ui, fontSize: 14, color: C.textMuted, textAlign: 'center' },
  sbarSection:  { borderLeftWidth: 3, paddingLeft: 12, gap: 4 },
  sbarKey:      { fontFamily: FONT.uiBd, fontSize: 12, letterSpacing: 0.5 },
  sbarText:     { fontFamily: FONT.ui, fontSize: 13, color: C.text, lineHeight: 20 },
  shareBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    backgroundColor: C.teal, borderRadius: RADIUS.md, padding: 13, marginTop: 4,
  },
  shareBtnText: { fontFamily: FONT.uiBd, fontSize: 14, color: '#fff' },
  riskBadge:    { borderRadius: RADIUS.md, borderWidth: 1, padding: 16, alignItems: 'center', gap: 4 },
  riskLevel:    { fontFamily: FONT.uiBk, fontSize: 22, letterSpacing: 1 },
  riskScore:    { fontFamily: FONT.ui, fontSize: 13, color: C.textMuted },
  listHeader:   { fontFamily: FONT.uiBd, fontSize: 11, color: C.textMuted, letterSpacing: 0.8, marginBottom: 6 },
  listRow:      { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginBottom: 4 },
  listNum:      { fontFamily: FONT.uiBd, fontSize: 13, color: C.textMuted, minWidth: 18 },
  listText:     { fontFamily: FONT.ui, fontSize: 13, color: C.text, flex: 1, lineHeight: 19 },
});
