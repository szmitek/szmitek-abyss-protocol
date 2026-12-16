import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { WeeklyReviewInput } from '../../domain/aiContracts.ts';
import { textDigest } from '../../domain/textDelivery.ts';
import { prepareTextArcPreview, type TextArcPreview } from '../../domain/textArcPreview.ts';
import { GlowButton } from '../components/GlowButton.tsx';
import { Screen } from '../components/Screen.tsx';
import { SystemPanel } from '../components/SystemPanel.tsx';
import { colors, spacing } from '../theme.ts';

export function TextArcPreviewScreen({ input, onBack }: { input: WeeklyReviewInput; onBack: () => void }) {
  // A new snapshot or reopening the screen always returns to the narrower scope.
  const [included, setIncluded] = useState<WeeklyReviewInput | null>(null);
  const includeBody = included === input;
  const result = useMemo(() => {
    try {
      const preview = prepareTextArcPreview(input, includeBody ? 'include' : 'exclude');
      return { preview, digest: textDigest(preview.canonicalJson), error: null };
    }
    catch { return { preview: null, error: 'Cannot prepare a safe text-only snapshot for this arc.' }; }
  }, [input, includeBody]);
  const preview = result.preview;
  const data = preview?.input;

  return <Screen eyebrow="OFFLINE · NO NETWORK REQUEST" title="Text AI Data Preview" subtitle="Review the exact proposed text payload before a future AI service is enabled.">
    <GlowButton label="BACK TO ARC REVIEW" variant="secondary" onPress={onBack} />
    <SystemPanel eyebrow="PREVIEW ONLY" title="Nothing is sent" accent="purple">
      <Text style={styles.copy}>This screen does not ask for consent, reserve money, call an AI provider or modify your training plan. All data remains on your device.</Text>
      <Text style={styles.warning}>AI analysis remains disabled. Provider, maximum price and retention policy have not been configured.</Text>
    </SystemPanel>
    <SystemPanel eyebrow="LOCAL PREVIEW OPTIONS" title={includeBody ? 'Body measurements included' : 'Body measurements withheld'}>
      <Text style={styles.copy}>This choice only changes this preview. It never grants consent. Removing measurements also removes derived trends and coverage.</Text>
      <GlowButton label={includeBody ? 'EXCLUDE BODY MEASUREMENTS' : 'INCLUDE BODY MEASUREMENTS'} variant="secondary"
        onPress={() => setIncluded(includeBody ? null : input)} />
    </SystemPanel>
    {result.error || !data || !preview ? <Text accessibilityRole="alert" style={styles.warning}>{result.error ?? 'Review unavailable.'} Return to your local Arc Review; training is unaffected.</Text> : <>
      <TextArcSnapshot key={result.digest} preview={preview} />
      <SystemPanel eyebrow="CONSENT PREVIEW · UNAVAILABLE" title="One text review of this cycle">
        <Text style={styles.copy}>Preview cost 0 PLN. No provider, model, retention terms or verified price. No spending is authorized. A future confirmation must cover this exact data, purpose and maximum charge for one request.</Text>
        <Text selectable style={styles.copy}>SHA-256 · {result.digest}</Text>
      </SystemPanel>
      <SystemPanel eyebrow="FUTURE ACTIVATION GATE" title="Submission unavailable" accent="purple">
        <Text style={styles.warning}>A real provider, final privacy/retention terms, a verified price quote and explicit consent will all be required before any text is sent. This preview cannot authorize a future paid request.</Text>
      </SystemPanel>
    </>}
  </Screen>;
}

export function TextArcSnapshot({ preview, demo = false }: { preview: TextArcPreview; demo?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const data = preview.input;
  return <>
    <SystemPanel eyebrow="SELECTED SNAPSHOT" title={'Arc ' + data.arcContext!.cycleNumber}>
      <Info label="TRAINING WINDOW" value={data.period.from + ' – ' + data.period.to} />
      <Info label="TIME ZONE" value={data.period.timeZone} />
      <Info label="ARC STATE" value={data.arcContext!.state.replaceAll('_', ' ')} />
      <Info label="REQUEST ID" value={data.requestId} />
      <Info label="UTF-8 PAYLOAD SIZE" value={preview.byteLength + ' bytes (max 262144)'} />
    </SystemPanel>
    <SystemPanel eyebrow="DATA CATEGORIES" title="Included in this draft">
      <Info label="TRAINING SESSIONS" value={String(data.training.length)} />
      <Info label="EXERCISE EXPOSURES" value={String(data.exerciseExposures.length)} />
      <Info label="CALCULATED FACTS" value={String(data.facts.length)} />
      <Info label="WELLBEING ENTRIES" value={String(data.wellbeing.length)} />
      <Info label="MOVEMENT TESTS" value={String(data.tests.records.length)} />
      <Info label="DAYS WITHOUT WELLBEING LOGS" value={String(data.dataCoverage.missingWellbeingDays)} />
      <Info label="SETS WITHOUT ACTUAL RESULTS" value={String(data.dataCoverage.missingActualSets)} />
      <Info label="BODY MEASUREMENTS" value={String(data.body.records.length)} />
      <Text style={styles.copy}>{demo ? 'All records are fictional. No profile, personal notes or photos from your device are used.' : 'Actual recorded sets, effort, goals, current equipment, movement results and any recorded wellbeing values can be included. Dates, time zone and record IDs can still identify you. Inspect the JSON before sharing any information.'}</Text>
    </SystemPanel>
    <SystemPanel eyebrow="PRIVACY SCOPE" title="Excluded from this draft">
      <Text style={styles.copy}>No machine labels, setup IDs, load-decision history, image pixels, local photo paths or photo identifiers. The photo manifest is empty. No previous AI conclusions, device credentials or API keys are included.</Text>
      <Text style={styles.copy}>This is a text-only preview. Your local posture archive is not accessed.</Text>
    </SystemPanel>
    <SystemPanel eyebrow="EXACT CANDIDATE REQUEST" title="Inspect complete JSON">
      <Text style={styles.copy}>{demo ? 'This is the exact test package. The local mock uses only the input shown here.' : 'The following string is the canonical candidate request. It is not encrypted, saved or transmitted by this screen. It will be regenerated if the underlying arc data changes.'}</Text>
      <GlowButton
        label={expanded ? 'HIDE COMPLETE JSON' : 'SHOW COMPLETE JSON'}
        variant="secondary"
        onPress={() => setExpanded((value) => !value)}
      />
      {expanded ? <View style={styles.jsonBox}><Text selectable style={styles.json}>{preview.canonicalJson}</Text></View> : null}
    </SystemPanel>
  </>;
}

function Info({ label, value }: { label: string; value: string }) {
  return <View style={styles.row}><Text style={styles.key}>{label}</Text><Text selectable style={styles.value}>{value}</Text></View>;
}

const styles = StyleSheet.create({
  row: { paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: 'rgba(147,164,195,0.12)' },
  key: { color: colors.textDim, fontSize: 10, letterSpacing: 0.7, fontWeight: '900', marginBottom: 3 },
  value: { color: colors.text, fontSize: 13, lineHeight: 20 },
  copy: { color: colors.textMuted, fontSize: 12, lineHeight: 20, marginBottom: spacing.md },
  warning: { color: colors.warning, fontSize: 12, lineHeight: 20 },
  jsonBox: { marginTop: spacing.md, padding: spacing.sm, borderWidth: 1, borderColor: colors.line, borderRadius: 8, backgroundColor: colors.backgroundRaised },
  json: { color: colors.textMuted, fontSize: 11, lineHeight: 17, fontFamily: 'monospace' },
});
