import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, Line } from 'react-native-svg';

import { TECHNIQUES, techniqueFrame, type TechniqueId } from '../../domain/rig/technique.ts';
import { colors, radius } from '../theme.ts';
import { isTrainingGuide, trainingView } from '../../domain/rig/trainingGuides.ts';

const palette = { base: '#C8D9EB', primary: colors.primary, secondary: '#9484FF', surface: '#557091' };

export function TechniqueFigure({ id, moving, phase }: {
  id: Exclude<TechniqueId, 'bodyweight-squat'>;
  moving: boolean;
  phase: 0 | 1;
}) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    if (!moving) return;
    let start: number | undefined;
    let frame: number;
    let last = -Infinity;
    const tick = (now: number) => {
      start ??= now;
      if (now - last >= 1000 / 30) {
        setProgress(((now - start) % 4000) / 4000);
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [moving]);
  const circular = ['hip-circles', 'torso-twist', 'arm-circles', 'skater-step'].includes(id);
  const view = isTrainingGuide(id) ? trainingView(id) : id === 'fire-hydrant' ? 'REAR ANGLE' : circular || id === 'wall-slide' ? 'FRONT' : 'SIDE';
  const cycle = moving ? progress : phase * (circular ? 0.25 : 0.5);
  const { lines, head } = techniqueFrame(id, cycle);
  const label = moving ? 'LOOP' : TECHNIQUES[id][phase];
  return <View style={styles.stage}>
    <Text style={styles.caption}>{view} · {label}</Text>
    <Svg width="100%" height={220} viewBox="0 0 300 220">
      {id === 'hip-circles' ? <Ellipse cx={150} cy={128} rx={44} ry={10} stroke={colors.primary} strokeWidth={2} strokeDasharray="5 5" fill="none" /> : null}
      {id === 'arm-circles' ? [-1, 1].map(side => (
        <Ellipse key={side} cx={150 + 82 * side} cy={60} rx={5} ry={17} stroke={palette.surface} strokeWidth={2} strokeDasharray="4 3" fill="none" />
      )) : null}
      {lines.map(({ from, to, width, tone }, index) => <Line key={index}
        x1={from.x} y1={from.y} x2={to.x} y2={to.y} strokeWidth={width} strokeLinecap="round" stroke={palette[tone]} />)}
      <Circle cx={head.x} cy={head.y} r={12} fill={palette.base} />
    </Svg>
  </View>;
}

const styles = StyleSheet.create({
  stage: { backgroundColor: '#02050C', borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line },
  caption: { position: 'absolute', top: 10, left: 12, color: colors.textMuted, fontWeight: '800', fontSize: 11 },
});
