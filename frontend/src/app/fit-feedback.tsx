import React, { useState } from 'react';
import { Alert, Pressable, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, Chip, COLORS, Heading, Page, s } from '../components/ui';
import { addFitFeedback, Category, FitIssueKind, OverallFit } from '../lib/api';
import { areaLabel, FIT_AREAS, issuesFor, OVERALL_FIT } from '../data/fit';

export default function FitFeedbackScreen() {
  const { id, category } = useLocalSearchParams<{ id: string; category?: string }>();
  const areas = FIT_AREAS[(category as Category) || 'top'] || FIT_AREAS.top;
  const [overall, setOverall] = useState<OverallFit | null>(null);
  const [issues, setIssues] = useState<Record<string, FitIssueKind | undefined>>({});
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  function toggle(area: string, kind: FitIssueKind) {
    setIssues({ ...issues, [area]: issues[area] === kind ? undefined : kind });
  }

  async function save() {
    if (!id || !overall) return;
    setBusy(true);
    try {
      await addFitFeedback(id, {
        overall_fit: overall,
        issues: Object.entries(issues).filter(([, k]) => k).map(([area, issue]) => ({ area, issue: issue as FitIssueKind })),
        notes: notes.trim() || undefined,
      });
      router.back();
    } catch (e) { Alert.alert('Could not save', e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  return (
    <Page>
      <Heading title="How does it fit?" sub="We use this to pick your size when you shop." />

      <Text style={s.fieldLabel}>Overall</Text>
      <View style={{ gap: 8, marginBottom: 28 }}>
        {OVERALL_FIT.map(o => (
          <Pressable
            key={o.value}
            onPress={() => setOverall(o.value)}
            style={[s.chip, { paddingVertical: 14, borderRadius: 8 }, overall === o.value && s.chipActive]}>
            <Text style={[s.chipText, { fontSize: 15 }, overall === o.value && { color: COLORS.white }]}>{o.label}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={s.fieldLabel}>Any problem areas? (optional)</Text>
      {areas.map(area => (
        <View key={area} style={[s.row, { paddingVertical: 10 }]}>
          <Text style={{ fontSize: 15, color: COLORS.ink }}>{areaLabel(area)}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {issuesFor(area).map(kind => (
              <Chip key={kind} label={kind} active={issues[area] === kind} onPress={() => toggle(area, kind)} />
            ))}
          </View>
        </View>
      ))}

      <Text style={[s.fieldLabel, { marginTop: 24 }]}>Notes (optional)</Text>
      <TextInput
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. Shrank after washing"
        placeholderTextColor={COLORS.faint}
        multiline
        style={[s.input, { minHeight: 80, textAlignVertical: 'top', marginBottom: 20 }]}
      />
      <Button label={overall ? 'Save' : 'Pick an overall fit'} onPress={() => void save()} disabled={!overall} loading={busy} />
    </Page>
  );
}
