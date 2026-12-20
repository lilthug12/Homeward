import React, { useMemo } from "react";
import {
  Linking,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from "react-native";

/* ---------- types ---------- */
export type MenuKey =
  | "verify"
  | "profile"
  | "payments"
  | "contacts"
  | "help"
  | "settings"
  | "notifications"
  | "faceid"
  | "about";

export interface TransferRow {
  id: string;
  created: number;
  recName: string;
  country: string;
  method: string;
  amount: number;
  fee: number;
  total: number;
  rate: number;
  receive: number;
  cur: string;
  state: string;
}

export interface ProfileMenuProps {
  visible: boolean;
  onClose: () => void;
  user: { name: string; verified: boolean };
  /** The "Sending to …" card */
  destination: { flag: string; name: string };
  onPressDestination: () => void;
  /** Called for every row that opens another screen. Close the menu yourself if the screen replaces it. */
  onOpen: (key: MenuKey) => void;
  transfers: TransferRow[];
  onSignOut: () => void;
  privacyUrl: string;
  termsUrl: string;
  versionLabel?: string;
  /** Label for the biometric row, e.g. "Face ID" or "Fingerprint". Default "Face ID" */
  biometricName?: string;
}

/* ---------- theme ---------- */
const palette = (dark: boolean) =>
  dark
    ? { bg: "#0e1411", fill: "#19211d", ink: "#edf3ef", muted: "#9aa9a1", line: "#2a3630", brandFg: "#55d1a6", brandSoft: "#17382d", warnBg: "#33270f", danger: "#ef7a66" }
    : { bg: "#ffffff", fill: "#f4f6f5", ink: "#14201b", muted: "#68766f", line: "#e6eae8", brandFg: "#0f6b4f", brandSoft: "#dff3ea", warnBg: "#fff6e6", danger: "#c2412d" };

const initials = (n: string) =>
  n.split(" ").filter(Boolean).map((x) => x[0]).join("").slice(0, 2).toUpperCase();

/* ---------- transfer history -> CSV (shared through the phone's share sheet) ---------- */
function toCsv(rows: TransferRow[]): string {
  const q = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
  const head = ["Date", "Transfer ID", "Recipient", "Country", "Method", "Amount USD", "Fee USD", "Total USD", "Rate", "Received", "Currency", "Status"];
  const lines = rows.map((t) =>
    [new Date(t.created).toISOString(), t.id, t.recName, t.country, t.method, t.amount, t.fee, t.total, t.rate, t.receive, t.cur, t.state].map(q).join(","),
  );
  return [head.map(q).join(","), ...lines].join("\n");
}

/* ---------- one row ---------- */
interface RowProps {
  icon: string;
  label: string;
  badge?: string;
  onPress: () => void;
  c: ReturnType<typeof palette>;
}
function Row({ icon, label, badge, onPress, c }: RowProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}
    >
      <View style={[styles.rowIcon, { backgroundColor: c.fill }]}>
        <Text style={styles.rowIconText}>{icon}</Text>
      </View>
      <Text style={[styles.rowLabel, { color: c.ink }]}>{label}</Text>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: c.brandSoft }]}>
          <Text style={[styles.badgeText, { color: c.brandFg }]}>{badge}</Text>
        </View>
      ) : null}
      <Text style={[styles.chevron, { color: c.muted }]}>›</Text>
    </Pressable>
  );
}

/* ---------- the profile menu ---------- */
export function ProfileMenu(p: ProfileMenuProps) {
  const dark = useColorScheme() === "dark";
  const c = useMemo(() => palette(dark), [dark]);
  const bio = p.biometricName ?? "Face ID";

  const downloadHistory = async () => {
    if (!p.transfers.length) {
      // Nothing to export yet. Swap for your own toast component if you have one.
      await Share.share({ message: "No transfers yet." }).catch(() => undefined);
      return;
    }
    await Share.share(
      Platform.OS === "ios"
        ? { message: toCsv(p.transfers), title: "homeward-transfers.csv" }
        : { message: toCsv(p.transfers), title: "Homeward transfers" },
    ).catch(() => undefined);
  };

  return (
    <Modal visible={p.visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={p.onClose}>
      <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {/* close */}
          <Pressable onPress={p.onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel="Close" style={styles.close}>
            <Text style={[styles.closeText, { color: c.ink }]}>✕</Text>
          </Pressable>

          {/* header */}
          <View style={styles.head}>
            <View style={[styles.avatar, { backgroundColor: c.fill }]}>
              <Text style={[styles.avatarText, { color: c.ink }]}>{initials(p.user.name)}</Text>
            </View>
            <Text style={[styles.name, { color: c.ink }]}>{p.user.name}</Text>
            {p.user.verified ? (
              <View style={[styles.pill, { backgroundColor: c.brandSoft }]}>
                <Text style={[styles.pillText, { color: c.brandFg }]}>✓ Verified</Text>
              </View>
            ) : (
              <Pressable onPress={() => p.onOpen("verify")} style={[styles.pill, { backgroundColor: c.warnBg }]} accessibilityRole="button">
                <Text style={[styles.pillText, { color: c.ink }]}>Verify your identity</Text>
              </Pressable>
            )}
          </View>

          {/* sending to */}
          <Pressable
            onPress={p.onPressDestination}
            accessibilityRole="button"
            accessibilityLabel={`Sending to ${p.destination.name}. Change destination`}
            style={({ pressed }) => [styles.country, { backgroundColor: c.fill }, pressed && { opacity: 0.7 }]}
          >
            <Text style={styles.flag}>{p.destination.flag}</Text>
            <Text style={[styles.countryText, { color: c.ink }]}>Sending to {p.destination.name}</Text>
            <Text style={[styles.countryChevron, { color: c.muted }]}>⌄</Text>
          </Pressable>

          {/* profile and settings */}
          <Text style={[styles.h, { color: c.ink }]}>Profile and settings</Text>
          <Row c={c} icon="👤" label="Profile information" onPress={() => p.onOpen("profile")} />
          <Row c={c} icon="💳" label="Payment methods" onPress={() => p.onOpen("payments")} />
          <Row c={c} icon="📇" label="Contacts" onPress={() => p.onOpen("contacts")} />
          <Row c={c} icon="⬇️" label="Download transfer history" onPress={downloadHistory} />
          <Row c={c} icon="❓" label="Help Center" onPress={() => p.onOpen("help")} />
          <Row c={c} icon="⚙️" label="Settings" onPress={() => p.onOpen("settings")} />
          <Row c={c} icon="🔔" label="Notifications" badge="New" onPress={() => p.onOpen("notifications")} />
          <Row c={c} icon="🔐" label={`${bio} and passkeys`} onPress={() => p.onOpen("faceid")} />

          {/* actions and agreements */}
          <Text style={[styles.h, { color: c.ink }]}>Actions and agreements</Text>
          <Row c={c} icon="🔒" label="Privacy choices" onPress={() => void Linking.openURL(p.privacyUrl)} />
          <Row c={c} icon="📄" label="Legal resources" onPress={() => void Linking.openURL(p.termsUrl)} />
          <Row c={c} icon="ℹ️" label="About us" onPress={() => p.onOpen("about")} />

          <Pressable onPress={p.onSignOut} accessibilityRole="button" style={styles.signOut}>
            <Text style={[styles.signOutText, { color: c.danger }]}>Sign out</Text>
          </Pressable>
          {p.versionLabel ? <Text style={[styles.version, { color: c.muted }]}>{p.versionLabel}</Text> : null}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/* ---------- styles ---------- */
const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: Platform.OS === "android" ? 30 : 8, paddingBottom: 48 },
  close: { alignSelf: "flex-end", width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  closeText: { fontSize: 22, fontWeight: "600" },
  head: { alignItems: "center", gap: 8, marginTop: 2, marginBottom: 18 },
  avatar: { width: 76, height: 76, borderRadius: 38, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 24, fontWeight: "800" },
  name: { fontSize: 24, fontWeight: "800", letterSpacing: -0.5 },
  pill: { paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 },
  pillText: { fontSize: 13, fontWeight: "700" },
  country: { flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 15, marginBottom: 8 },
  flag: { fontSize: 22 },
  countryText: { flex: 1, fontSize: 15, fontWeight: "700" },
  countryChevron: { fontSize: 20, marginTop: -6 },
  h: { fontSize: 17, fontWeight: "800", letterSpacing: -0.3, marginTop: 24, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14 },
  rowIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  rowIconText: { fontSize: 16 },
  rowLabel: { flex: 1, fontSize: 15, fontWeight: "600" },
  badge: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  badgeText: { fontSize: 11.5, fontWeight: "800" },
  chevron: { fontSize: 24, marginTop: -2 },
  signOut: { marginTop: 22, paddingVertical: 8 },
  signOutText: { fontSize: 15, fontWeight: "700" },
  version: { textAlign: "center", fontSize: 12, marginTop: 14 },
});

export default ProfileMenu;
