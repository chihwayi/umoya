import React, { createContext, useCallback, useContext, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { C, FONT, RADIUS, SHADOW } from '../design/tokens';

interface ConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}

interface DialogState {
  visible: boolean;
  mode: 'alert' | 'confirm' | 'choose';
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  chooseOptions?: Array<{ label: string; value: string; destructive?: boolean }>;
  resolve: ((value: any) => void) | null;
}

interface DialogApi {
  /** Styled replacement for Alert.alert(title, message). Resolves when dismissed. */
  alert: (title: string, message?: string) => Promise<void>;
  /** Styled replacement for Alert.alert with buttons. Resolves true on confirm. */
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  /** Action-sheet replacement for 3+ button alerts. Resolves the chosen value (or null on dismiss). */
  choose: <T extends string>(options: ChooseOptions<T>) => Promise<T | null>;
}

interface ChooseOptions<T extends string> {
  title: string;
  message?: string;
  cancelText?: string;
  options: Array<{ label: string; value: T; destructive?: boolean }>;
}

/** Module-level API so call sites need no hook (provider registers on mount). */
let registered: DialogApi | null = null;
export const dialogAlert = (title: string, message?: string): Promise<void> =>
  registered ? registered.alert(title, message) : Promise.resolve();
export const dialogConfirm = (options: ConfirmOptions): Promise<boolean> =>
  registered ? registered.confirm(options) : Promise.resolve(false);
export const dialogChoose = <T extends string>(options: ChooseOptions<T>): Promise<T | null> =>
  registered ? registered.choose(options) : Promise.resolve(null);

const DialogContext = createContext<DialogApi | null>(null);

export const useDialog = (): DialogApi => {
  const ctx = useContext(DialogContext);
  if (!ctx) throw new Error('useDialog must be used within DialogProvider');
  return ctx;
};

const initial: DialogState = {
  visible: false,
  mode: 'alert',
  title: '',
  message: '',
  chooseOptions: undefined,
  resolve: null,
};

export const DialogProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<DialogState>(initial);

  const close = useCallback((value: string | boolean | null) => {
    setState((prev) => {
      prev.resolve?.(value);
      return { ...initial };
    });
  }, []);

  const alert = useCallback((title: string, message = '') => {
    return new Promise<void>((resolve) => {
      setState({ visible: true, mode: 'alert', title, message, resolve: () => resolve() });
    });
  }, []);

  const confirm = useCallback((options: ConfirmOptions) => {
    return new Promise<boolean>((resolve) => {
      setState({
        visible: true,
        mode: 'confirm',
        title: options.title,
        message: options.message,
        confirmText: options.confirmText,
        cancelText: options.cancelText,
        destructive: options.destructive,
        chooseOptions: undefined,
        resolve,
      });
    });
  }, []);

  const choose = useCallback(<T extends string>(options: ChooseOptions<T>) => {
    return new Promise<T | null>((resolve) => {
      setState({
        visible: true,
        mode: 'choose',
        title: options.title,
        message: options.message ?? '',
        cancelText: options.cancelText,
        chooseOptions: options.options,
        resolve: resolve as (value: any) => void,
      });
    });
  }, []);

  React.useEffect(() => {
    const api: DialogApi = { alert, confirm, choose };
    registered = api;
    return () => {
      if (registered === api) registered = null;
    };
  }, [alert, confirm, choose]);

  const accent = state.destructive ? C.coral : C.teal;

  return (
    <DialogContext.Provider value={{ alert, confirm, choose }}>
      {children}
      <Modal visible={state.visible} transparent animationType="none" onRequestClose={() => close(false)}>
        <View style={styles.backdrop}>
          <View style={styles.card} accessibilityRole="alert">
            <Text style={styles.title}>{state.title}</Text>
            {state.message ? <Text style={styles.message}>{state.message}</Text> : null}
            {state.mode === 'choose' ? (
              <View style={styles.chooseList}>
                {(state.chooseOptions ?? []).map((opt) => (
                  <Pressable
                    key={opt.value}
                    style={styles.chooseBtn}
                    onPress={() => close(opt.value)}
                    accessibilityRole="button"
                    accessibilityLabel={opt.label}
                  >
                    <Text style={[styles.chooseText, opt.destructive && styles.chooseDestructive]}>
                      {opt.label}
                    </Text>
                  </Pressable>
                ))}
                <Pressable
                  style={styles.cancelBtnFull}
                  onPress={() => close(null)}
                  accessibilityRole="button"
                  accessibilityLabel={state.cancelText ?? 'Cancel'}
                >
                  <Text style={styles.cancelText}>{state.cancelText ?? 'Cancel'}</Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.actions}>
                {state.mode === 'confirm' ? (
                  <Pressable
                    style={styles.cancelBtn}
                    onPress={() => close(false)}
                    accessibilityRole="button"
                    accessibilityLabel={state.cancelText ?? 'Cancel'}
                  >
                    <Text style={styles.cancelText}>{state.cancelText ?? 'Cancel'}</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  style={[styles.confirmBtn, { backgroundColor: accent }]}
                  onPress={() => close(true)}
                  accessibilityRole="button"
                  accessibilityLabel={state.mode === 'confirm' ? state.confirmText ?? 'Confirm' : 'OK'}
                >
                  <Text style={styles.confirmText}>
                    {state.mode === 'confirm' ? state.confirmText ?? 'Confirm' : 'OK'}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </DialogContext.Provider>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(30, 27, 75, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: '#FFFFFF',
    borderRadius: RADIUS.xl,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    padding: 24,
    ...SHADOW.card,
  },
  title: {
    fontFamily: FONT.uiBd,
    fontSize: 18,
    color: C.text,
    letterSpacing: -0.3,
  },
  message: {
    fontFamily: FONT.ui,
    fontSize: 14,
    color: C.textSecondary,
    marginTop: 8,
    lineHeight: 20,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 12,
    marginTop: 20,
  },
  cancelBtn: {
    borderRadius: RADIUS.pill,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: '#FFFFFF',
  },
  cancelText: {
    fontFamily: FONT.uiSb,
    fontSize: 14,
    color: C.text,
  },
  confirmBtn: {
    borderRadius: RADIUS.pill,
    paddingVertical: 10,
    paddingHorizontal: 20,
  },
  confirmText: {
    fontFamily: FONT.uiSb,
    fontSize: 14,
    color: '#FFFFFF',
  },
  chooseList: {
    marginTop: 16,
    gap: 8,
  },
  chooseBtn: {
    borderRadius: RADIUS.pill,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
  },
  chooseText: {
    fontFamily: FONT.uiSb,
    fontSize: 14,
    color: C.teal,
  },
  chooseDestructive: {
    color: C.coral,
  },
  cancelBtnFull: {
    borderRadius: RADIUS.pill,
    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: C.surface2,
    alignItems: 'center',
    marginTop: 4,
  },
});
