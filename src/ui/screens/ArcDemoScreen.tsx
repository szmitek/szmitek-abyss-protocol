import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { createArcDemo } from '../../data/reviewProvider.ts';
import type { ArcDemo, DemoScenario } from '../../domain/arcDemo.ts';
import type { CoachDecision, DemoCoach } from '../../domain/arcDemoCoach.ts';
import type { ArcOutcome } from '../../domain/arcTransport.ts';
import { MOCK_REVIEW_LABEL } from '../../domain/reviewSession.ts';
import type { DeliveryConsent } from '../../domain/textDelivery.ts';
import { GlowButton } from '../components/GlowButton.tsx';
import { Screen } from '../components/Screen.tsx';
import { SystemPanel } from '../components/SystemPanel.tsx';
import { colors, spacing } from '../theme.ts';
import { TextArcSnapshot } from './TextArcPreviewScreen.tsx';

const failures = {
  blocked: 'The quote expired or the package no longer matches. Exit the test to review a new package.',
  pending: 'The test is still running. Check its status again later.',
  rejected_output: 'The response failed validation. No report is available. This request will not run again.',
  unknown_outcome: 'No verified response yet. Checking status only looks up the original test.',
};

interface DemoProps {
  resume: ArcDemo | null;
  onBack: (session: ArcDemo | null) => void;
}

export function ArcDemoScreen(props: DemoProps) {
  const [scenario, setScenario] = useState<DemoScenario>(props.resume?.scenario ?? 'effort');
  // A different fixture always starts with its own preview, quote and consent.
  return <DemoSession key={scenario} {...props} scenario={scenario} onSelect={setScenario} />;
}

function DemoSession({ resume, onBack, scenario, onSelect }: DemoProps & {
  scenario: DemoScenario;
  onSelect: (scenario: DemoScenario) => void;
}) {
  const [demo] = useState(() => {
    try { return resume ?? createArcDemo(scenario); } catch { return null; }
  });
  const [consent, setConsent] = useState<DeliveryConsent | null>(null);
  const [busy, setBusy] = useState(!!resume);
  const [outcome, setOutcome] = useState<ArcOutcome | null>(null);
  useEffect(() => {
    if (!resume) return;
    let open = true;
    void resume.checkStatus().then(result => {
      if (open) { setOutcome(result); setBusy(false); }
    });
    return () => { open = false; };
  }, [resume]);

  const exposures = demo?.preview.input.exerciseExposures ?? [];
  function confirm() {
    if (!demo) return;
    try { setConsent(demo.confirm()); }
    catch { setOutcome({ status: 'blocked' }); }
  }
  async function run(returnImmediately = false) {
    if (!demo || busy) return;
    const checking = outcome?.status === 'pending' || outcome?.status === 'unknown_outcome';
    if (!checking && (!consent || outcome)) return;
    setBusy(true);
    const task = checking ? demo.checkStatus() : demo.submit(consent);
    if (returnImmediately && demo.submitted()) {
      onBack(demo);
      return;
    }
    try { setOutcome(await task); }
    finally { setBusy(false); }
  }

  return <Screen eyebrow="LOCAL TEST · FICTIONAL DATA" title="Test Arc Review"
    subtitle="Four weeks of sample training. No model, network access, photos or changes to your plan.">
    <GlowButton label="BACK TO ARC REVIEW" variant="secondary" onPress={() => onBack(demo?.submitted() ? demo : null)} />
    {!demo ? <Text accessibilityRole="alert" style={styles.notice}>Cannot prepare a safe test package. Training is unaffected.</Text> : <>
      <SystemPanel eyebrow="FICTIONAL PLAN" title={scenario === 'effort' ? 'Last set too hard' : 'Missing dumbbells'}>
        <Text style={styles.copy}>{scenario === 'effort'
          ? 'Wall push-ups · 2 sets × 11 reps. The last set was too hard.'
          : 'Dumbbell Goblet Squat · 2 sets × 11 reps. Only bodyweight exercises are available next time.'}</Text>
        {scenario === 'excluded' ? <Text style={styles.copy}>Bodyweight Squat is excluded from this sample plan.</Text> : null}
        {!resume && !outcome && !busy && !consent ? <View style={styles.actions}>
          {scenario !== 'effort' ? <GlowButton label="TRY LAST SET TOO HARD" variant="secondary" onPress={() => onSelect('effort')} /> : null}
          {scenario !== 'equipment' ? <GlowButton label="TRY MISSING DUMBBELLS" variant="secondary" onPress={() => onSelect('equipment')} /> : null}
          {scenario !== 'excluded' ? <GlowButton label="TRY EXCLUDED SUBSTITUTE" variant="secondary" onPress={() => onSelect('excluded')} /> : null}
        </View> : null}
      </SystemPanel>
      <TextArcSnapshot preview={demo.preview} demo />
      <SystemPanel eyebrow="ONE LOCAL TEST · 0 PLN MAXIMUM" title="Review recorded progress" accent="purple">
        <Text style={styles.copy}>The offline mock ({demo.quote.binding.providerId}) compares recorded training volume and counts sessions. A local coach can suggest one change to a fictional session. You can resume this test from Arc Review. Exit Test or leave Arc Review to discard it. No paid or future use is authorized.</Text>
        <Text style={styles.copy}>Valid until {new Date(demo.quote.expiresAt).toISOString()}.</Text>
        <Text selectable style={styles.digest}>SHA-256 · {demo.quote.binding.inputDigest}</Text>
        {!outcome && !busy && !consent ? <GlowButton label="I AGREE TO THIS TEST · 0 PLN" onPress={confirm} /> : null}
        {!outcome && !busy && consent ? <View style={styles.actions}>
          <GlowButton label="RUN TEST ONCE · 0 PLN" onPress={() => { void run(); }} />
          <GlowButton label="RUN & RETURN TO ARC REVIEW · 0 PLN" variant="secondary" onPress={() => { void run(true); }} />
          <GlowButton label="WITHDRAW CONSENT" variant="secondary" onPress={() => { demo.withdraw(); setConsent(null); }} />
        </View> : null}
        {!busy && (outcome?.status === 'pending' || outcome?.status === 'unknown_outcome') ?
          <GlowButton label="CHECK TEST STATUS" onPress={() => { void run(); }} /> : null}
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
      {outcome?.status === 'completed' ? <CoachPanel demo={demo} /> : null}
      <GlowButton label="EXIT TEST" variant="secondary" onPress={() => onBack(null)} />
    </>}
  </Screen>;
}

function target(plan: DemoCoach['plan']) {
  return `${plan.sets} sets × ${plan.reps} reps`;
}

function CoachPanel({ demo }: { demo: ArcDemo }) {
  const [coach, setCoach] = useState(() => demo.coach());
  if (!coach) return demo.scenario === 'effort' ? null : <SystemPanel eyebrow="DEMO COACH" title="No suitable substitute">
    <Text style={styles.copy}>No swap meets all requirements. The sample plan stays unchanged.</Text>
  </SystemPanel>;
  const choose = (decision: CoachDecision) => setCoach(demo.decide(coach.id, decision));
  return <SystemPanel eyebrow="DEMO COACH · NEXT SAMPLE SESSION" title={coach.name} accent="purple">
    <Text style={styles.copy}>{coach.reason}</Text>
    <Text style={styles.fact}>Suggested change</Text>
    <Text style={styles.copy}>{coach.replacementName
      ? `${coach.name} → ${coach.replacementName}`
      : `${target(coach.original)} → ${target(coach.proposed)}`}</Text>
    <Text accessibilityLiveRegion="polite" style={styles.notice}>Demo plan · {coach.replacementName
      ? `${coach.decision === 'accepted' ? coach.replacementName : coach.name} · ` : ''}{target(coach.plan)}</Text>
    {coach.decision ? <Text style={styles.copy}>
      {coach.decision === 'accepted' ? 'Accepted. The demo plan has changed.' : 'Rejected. The demo plan is unchanged.'}
    </Text> : <View style={styles.actions}>
      <Text style={styles.copy}>Only this fictional session can change. Your training plan and history stay untouched.</Text>
      <GlowButton label="ACCEPT DEMO CHANGE" onPress={() => choose('accepted')} />
      <GlowButton label="REJECT DEMO CHANGE" variant="secondary" onPress={() => choose('rejected')} />
    </View>}
  </SystemPanel>;
}

const styles = StyleSheet.create({
  actions: { gap: spacing.sm },
  copy: { color: colors.textMuted, lineHeight: 21, marginBottom: spacing.md },
  notice: { color: colors.warning, fontWeight: '700', lineHeight: 22, marginBottom: spacing.md },
  fact: { color: colors.text, fontWeight: '800', lineHeight: 22 },
  digest: { color: colors.textMuted, fontFamily: 'monospace', fontSize: 11, lineHeight: 17, marginBottom: spacing.md },
});
