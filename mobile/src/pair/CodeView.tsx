import type { ComponentRef } from "react";
import { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { isCodeComplete, normalizeCode } from "../api/pairing";
import { SectionLabel } from "../hud";
import { color, font, radius, space } from "../theme/tokens";
import { startDiscovery, type FoundPc } from "./discovery";

export const DEFAULT_PORT = 47823;

type Props = {
  /** Resolves to an error message or null when pairing worked. */
  onSubmit(host: string, port: number, code: string): Promise<string | null>;
};

const LEN = 8;
const FALLBACK_MS = 6000;

export function CodeView({ onSubmit }: Props) {
  const web = Platform.OS === "web";
  const [pcs, setPcs] = useState<FoundPc[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [manual, setManual] = useState(web);
  const [host, setHost] = useState("");
  const [portText, setPortText] = useState(String(DEFAULT_PORT));
  const [chars, setChars] = useState<string[]>(() => Array(LEN).fill(""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refs = useRef<(ComponentRef<typeof TextInput> | null)[]>([]);

  useEffect(() => startDiscovery(setPcs), []);

  // Nothing found after a few seconds (Local Network access off, different network, Tailscale):
  // fall back to typing the address the PC shows instead of waiting forever.
  useEffect(() => {
    if (manual || pcs.length > 0) return;
    const t = setTimeout(() => setManual(true), FALLBACK_MS);
    return () => clearTimeout(t);
  }, [manual, pcs.length]);

  // Exactly one PC found: pick it for the user.
  const selected = pcs.find((p) => `${p.host}:${p.port}` === picked) ?? (pcs.length === 1 ? pcs[0] : null);

  const code = chars.join("");
  const port = /^\d+$/.test(portText) ? Number(portText) : NaN;
  const target = manual ? (host.trim() && port > 0 && port < 65536 ? { host: host.trim(), port } : null) : selected;
  const ready = isCodeComplete(code) && !!target && !busy;
  const hint = busy
    ? null
    : !target
      ? manual
        ? "Enter the PC address shown in AI Companion's Phone panel."
        : pcs.length > 1
          ? "Tap your PC above."
          : "Looking for your PC… or tap Enter address instead."
      : !isCodeComplete(code)
        ? "Enter all 8 characters of the code."
        : null;

  const fill = (start: number, raw: string) => {
    const text = normalizeCode(raw);
    const next = [...chars];
    if (text === "") {
      next[start] = "";
      setChars(next);
      return;
    }
    // A single box that already holds a character receives the new one as a 2-char string; keep the newest.
    const incoming = text.length === 2 && chars[start] !== "" && start < LEN - 1 ? text.slice(-1) : text;
    let i = start;
    for (const ch of incoming) {
      if (i >= LEN) break;
      next[i++] = ch;
    }
    setChars(next);
    if (i < LEN) refs.current[i]?.focus();
    else refs.current[LEN - 1]?.blur();
  };

  const submit = async () => {
    if (!ready || !target) return;
    setBusy(true);
    setError(null);
    const msg = await onSubmit(target.host, target.port, code);
    setBusy(false);
    if (msg) setError(msg);
  };

  return (
    <View style={styles.root}>
      {!manual ? (
        <View style={styles.block}>
          <SectionLabel>Your PC</SectionLabel>
          {pcs.length === 0 ? (
            <Text style={styles.note}>Looking for your PC on this network…</Text>
          ) : (
            pcs.map((p) => {
              const on = selected === p;
              return (
                <Pressable
                  key={`${p.host}:${p.port}`}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => setPicked(`${p.host}:${p.port}`)}
                  style={[styles.pc, on && styles.pcOn]}
                >
                  <Text style={styles.pcName}>{p.name}</Text>
                  <Text style={styles.pcHost}>{p.host}</Text>
                </Pressable>
              );
            })
          )}
          <Pressable accessibilityRole="button" onPress={() => setManual(true)}>
            <Text style={styles.link}>Enter address instead</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.block}>
          <SectionLabel>PC address</SectionLabel>
          <View style={styles.row}>
            <TextInput
              style={[styles.field, { flex: 1 }]}
              value={host}
              onChangeText={setHost}
              placeholder="192.168.1.20"
              placeholderTextColor={color.muted}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel="PC address"
            />
            <TextInput
              style={[styles.field, { width: 92 }]}
              value={portText}
              onChangeText={setPortText}
              keyboardType="number-pad"
              accessibilityLabel="Port"
            />
          </View>
          {!web ? (
            <Pressable accessibilityRole="button" onPress={() => setManual(false)}>
              <Text style={styles.link}>Use a PC found on this network</Text>
            </Pressable>
          ) : null}
        </View>
      )}

      <View style={styles.block}>
        <SectionLabel>Pairing code</SectionLabel>
        <View style={styles.row}>
          {chars.map((c, i) => (
            <View key={i} style={[styles.cell, i === 4 && { marginLeft: space.md }]}>
              <TextInput
                ref={(r) => {
                  refs.current[i] = r;
                }}
                style={[styles.box, c !== "" && styles.boxOn]}
                value={c}
                onChangeText={(t) => fill(i, t)}
                onKeyPress={(e) => {
                  if (e.nativeEvent.key === "Backspace" && chars[i] === "" && i > 0) {
                    const next = [...chars];
                    next[i - 1] = "";
                    setChars(next);
                    refs.current[i - 1]?.focus();
                  }
                }}
                autoCapitalize="characters"
                autoCorrect={false}
                autoComplete="off"
                selectTextOnFocus
                accessibilityLabel={`Code character ${i + 1}`}
              />
            </View>
          ))}
        </View>
      </View>

      {!error && hint ? <Text style={styles.note}>{hint}</Text> : null}

      {error ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready }}
        disabled={!ready}
        onPress={() => void submit()}
        style={[styles.connect, !ready && styles.connectOff]}
      >
        <Text style={styles.connectText}>{busy ? "Connecting…" : "Connect"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: space.xl },
  block: { gap: space.md },
  row: { flexDirection: "row", gap: space.sm },
  note: { fontFamily: font.body, fontSize: 14, color: color.muted },
  link: { fontFamily: font.bodyMedium, fontSize: 14, color: color.accent },
  pc: { padding: space.md, borderRadius: radius.card, borderWidth: 1, borderColor: color.line, backgroundColor: color.panel },
  pcOn: { borderColor: color.accent, backgroundColor: color.accentSoft },
  pcName: { fontFamily: font.bodySemi, fontSize: 15, color: color.textStrong },
  pcHost: { fontFamily: font.mono, fontSize: 12, color: color.muted, marginTop: 2 },
  field: {
    fontFamily: font.mono,
    fontSize: 15,
    color: color.text,
    padding: space.md,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.panel,
  },
  cell: { flex: 1, minWidth: 28, maxWidth: 44 },
  box: {
    width: "100%",
    height: 48,
    textAlign: "center",
    fontFamily: font.monoBold,
    fontSize: 20,
    color: color.textStrong,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: color.line,
    backgroundColor: color.panel,
    padding: 0,
  },
  boxOn: { borderColor: color.ring },
  error: { fontFamily: font.body, fontSize: 14, color: color.claude },
  connect: { alignItems: "center", paddingVertical: space.lg, borderRadius: radius.pill, backgroundColor: color.accent },
  connectOff: { opacity: 0.4 },
  connectText: { fontFamily: font.headingBold, fontSize: 16, color: color.ground },
});
