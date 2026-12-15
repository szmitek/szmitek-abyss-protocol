import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { reviewProvider } from '../../data/reviewProvider.ts';
import { prepareArcDemo, type DemoOutcome } from '../../domain/arcDemo.ts';
import { MOCK_REVIEW_LABEL } from '../../domain/reviewSession.ts';
import type { DeliveryConsent } from '../../domain/textDelivery.ts';
import { GlowButton } from '../components/GlowButton.tsx';
import { Screen } from '../components/Screen.tsx';
import { SystemPanel } from '../components/SystemPanel.tsx';
import { colors, spacing } from '../theme.ts';
import { TextArcSnapshot } from './TextArcPreviewScreen.tsx';

const failures = {
  blocked: 'The quote expired or the package no longer matches. No analysis started. Reopen the test to review a new package.',
  rejected_output: 'The response failed validation. No report is available. This request will not run again.',
  unknown_outcome: 'The mock could not return a verified result. This request will not run again.',
};

export function ArcDemoScreen({ onBack }: { onBack: () => void }) {
  const [demo] = useState(() => {
    try { return prepareArcDemo(reviewProvider); } catch { return null; }
  });
  const [consent, setConsent] = useState<DeliveryConsent | null>(null);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<DemoOutcome | null>(null);

  const exposures = demo?.preview.input.exerciseExposures ?? [];
  function confirm() {
    if (!demo) return;
    try { setConsent(demo.confirm()); }
    catch { setOutcome({ status: 'blocked' }); }
  }
  async function run() {
    if (!demo || !consent || busy || outcome) return;
    setBusy(true);
    try { setOutcome(await demo.submit(consent)); }
    catch { setOutcome({ status: 'unknown_outcome' }); }
    finally { setBusy(false); }
  }

  return <Screen eyebrow="LOCAL TEST · FICTIONAL DATA" title="Test Arc Review"
    subtitle="Four weeks of sample training. No model, network access, photos or changes to your plan.">
    <GlowButton label="BACK TO ARC REVIEW" variant="secondary" onPress={onBack} />
    {!demo ? <Text accessibilityRole="alert" style={styles.notice}>Cannot prepare a safe test package. Training is unaffected.</Text> : <>
      <TextArcSnapshot preview={demo.preview} demo />
      <SystemPanel eyebrow="ONE LOCAL TEST · 0 PLN MAXIMUM" title="Review recorded progress" accent="purple">
        <Text style={styles.copy}>The offline mock ({demo.quote.binding.providerId}) compares recorded training volume and counts sessions. This package and its result stay in memory until you leave this test. No paid or future use is authorized.</Text>
        <Text style={styles.copy}>Valid until {new Date(demo.quote.expiresAt).toISOString()}.</Text>
        <Text selectable style={styles.digest}>SHA-256 · {demo.quote.binding.inputDigest}</Text>
        {!outcome && !busy && !consent ? <GlowButton label="I AGREE TO THIS TEST · 0 PLN" onPress={confirm} /> : null}
        {!outcome && !busy && consent ? <View style={styles.actions}>
          <GlowButton label="RUN TEST ONCE · 0 PLN" onPress={() => { void run(); }} />
          <GlowButton label="WITHDRAW CONSENT" variant="secondary" onPress={() => { demo.withdraw(); setConsent(null); }} />
        </View> : null}
        {busy ? <Text accessibilityLiveRegion="polite" style={styles.notice}>Checking the test report…</Text> : null}
      </SystemPanel>
      {outcome?.status === 'completed' ? <SystemPanel eyebrow="TEST RESULT · FICTIONAL DATA" title={outcome.report.status === 'complete' ? 'Recorded progress' : 'Insufficient evidence'}>
        <Text style={styles.notice}>{MOCK_REVIEW_LABEL}</Text>
        <Text style={styles.copy}>{outcome.report.summary}</Text>
        {outcome.report.claims.map(claim => <View key={claim.id}>
          <Text style={styles.fact}>{claim.text}</Text>
          {claim.evidenceIds.map(id => {
            const fact = demo.preview.input.facts.find(f => f.id === id);
            const sources = exposures.filter(e => fact?.sourceIds.includes(e.id));
            return sources.length ? <Text key={id} style={styles.copy}>
              {sources.map(e => `${e.dateKey} · ${e.actualVolume} ${e.unit}`).join(' → ')}
            </Text> : null;
          })}
          <Text style={styles.copy}>{claim.limitations.join(' ')}</Text>
        </View>)}
        {!demo.preview.input.wellbeing.length ? <Text style={styles.copy}>No wellbeing entries were supplied. Recovery cannot be assessed.</Text> : null}
      </SystemPanel> : outcome ? <Text accessibilityRole="alert" style={styles.notice}>{failures[outcome.status]}</Text> : null}
      <GlowButton label="EXIT TEST" variant="secondary" onPress={onBack} />
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  copy: { color: colors.textMuted, lineHeight: 21, marginBottom: spacing.md },
  notice: { color: colors.warning, fontWeight: '700', lineHeight: 22, marginBottom: spacing.md },
  fact: { color: colors.text, fontWeight: '800', lineHeight: 22 },
  digest: { color: colors.textMuted, fontFamily: 'monospace', fontSize: 11, lineHeight: 17, marginBottom: spacing.md },
});
