import Ionicons from '@expo/vector-icons/Ionicons';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { alert } from '@/components/alert';
import { Button, Card, Chip, IconButton, Input, Label, Row, Segmented, T } from '@/components/ui';
import { pickPhoto, deleteLocal, isLocalFile } from '@/lib/photos';
import { formatFraction, parseAmountInput } from '@/features/recipes/ingredients';
import { importRecipeFromUrl } from '@/features/recipes/importer';
import { RecipeBrowser } from '@/features/recipes/RecipeBrowser';
import { RecipeImage } from '@/features/recipes/RecipeCard';
import { useRecipes } from '@/features/recipes/RecipesContext';
import { CATEGORIES, Recipe, RecipeDraft } from '@/features/recipes/types';
import { fonts, radius, space, touch } from '@/theme/colors';
import { useTheme } from '@/theme/ThemeContext';

type Mode = 'manual' | 'link' | 'browser';
type IngRow = { amount: string; unit: string; name: string };
type Form = {
  title: string;
  description: string;
  servings: string;
  prepTime: string;
  cookTime: string;
  tags: string[];
  tagInput: string;
  image: string;
  url: string;
  ingredients: IngRow[];
  steps: string[];
  notes: string[];
};

const emptyIng = (): IngRow => ({ amount: '', unit: '', name: '' });

function toForm(r?: Partial<RecipeDraft>): Form {
  return {
    title: r?.title ?? '',
    description: r?.description ?? '',
    servings: String(r?.servings ?? 4),
    prepTime: r?.prepTime ? String(r.prepTime) : '',
    cookTime: r?.cookTime ? String(r.cookTime) : '',
    tags: r?.tags ?? [],
    tagInput: '',
    image: r?.image ?? '',
    url: r?.url ?? '',
    ingredients: r?.ingredients?.length
      ? r.ingredients.map(i => ({ amount: i.amount != null ? formatFraction(i.amount) : '', unit: i.unit ?? '', name: i.name }))
      : [emptyIng()],
    steps: r?.steps?.length ? r.steps.map(s => s.text) : [''],
    notes: r?.notes?.length ? r.notes.map(n => n.text) : [],
  };
}

function toDraft(f: Form): RecipeDraft {
  const num = (s: string) => {
    const n = parseInt(s, 10);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  return {
    title: f.title.trim(),
    description: f.description.trim() || undefined,
    servings: num(f.servings) ?? 4,
    prepTime: num(f.prepTime),
    cookTime: num(f.cookTime),
    tags: f.tags,
    image: f.image.trim() || null,
    url: f.url.trim() || undefined,
    ingredients: f.ingredients
      .filter(i => i.name.trim())
      .map(i => ({ amount: parseAmountInput(i.amount), unit: i.unit.trim() || null, name: i.name.trim() })),
    steps: f.steps.map(s => s.trim()).filter(Boolean).map(text => ({ text })),
    notes: f.notes.map(s => s.trim()).filter(Boolean).map(text => ({ text })),
  };
}

export default function EditRecipeScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { getById, create, update } = useRecipes();
  const editing: Recipe | undefined = id ? getById(id) : undefined;
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  const [form, setForm] = useState<Form>(() => toForm(editing));
  const [mode, setMode] = useState<Mode>('manual');
  const [link, setLink] = useState('');
  const [importing, setImporting] = useState(false);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm(f => ({ ...f, [key]: value }));
  const setAt = <K extends 'ingredients' | 'steps' | 'notes'>(key: K, i: number, value: Form[K][number]) =>
    setForm(f => {
      const arr = [...f[key]] as Form[K][number][];
      arr[i] = value;
      return { ...f, [key]: arr };
    });
  const removeAt = (key: 'ingredients' | 'steps' | 'notes', i: number) =>
    setForm(f => ({ ...f, [key]: (f[key] as unknown[]).filter((_, j) => j !== i) }));

  const toggleTag = (tag: string) =>
    setForm(f => {
      const has = f.tags.some(t => t.toLowerCase() === tag.toLowerCase());
      return { ...f, tags: has ? f.tags.filter(t => t.toLowerCase() !== tag.toLowerCase()) : [...f.tags, tag] };
    });
  const addTypedTags = () => {
    const typed = form.tagInput.split(',').map(t => t.trim()).filter(Boolean);
    if (!typed.length) return;
    setForm(f => ({ ...f, tagInput: '', tags: [...f.tags, ...typed.filter(t => !f.tags.some(x => x.toLowerCase() === t.toLowerCase()))] }));
  };

  const setImage = (uri: string) =>
    setForm(f => {
      // Discard a previously picked photo that never got saved.
      if (isLocalFile(f.image) && f.image !== editing?.image) deleteLocal(f.image);
      return { ...f, image: uri };
    });

  const choosePhoto = async (source: 'camera' | 'library') => {
    const uri = await pickPhoto(source);
    if (uri) setImage(uri);
  };

  const runImport = async (url: string) => {
    if (!url.trim()) return;
    setImporting(true);
    try {
      const draft = await importRecipeFromUrl(url.trim());
      if (!draft.title && !draft.ingredients.length) throw new Error("Couldn't find a recipe on that page.");
      setForm(toForm(draft));
      setMode('manual');
    } catch (e) {
      alert('Import failed', (e as Error).message);
    } finally {
      setImporting(false);
    }
  };

  const allTags = [...form.tags, ...form.tagInput.split(',').map(t => t.trim()).filter(Boolean)];
  const canSave = !!form.title.trim() && allTags.length > 0;

  const save = async () => {
    if (!form.title.trim()) return alert('Add a title');
    if (!allTags.length) return alert('Add a tag', 'Pick at least one category. It is how recipes are filtered later.');
    setSaving(true);
    try {
      const draft = toDraft({ ...form, tags: [...new Set(allTags)] });
      if (editing) {
        await update({ ...editing, ...draft });
        router.back();
      } else {
        const newId = await create(draft);
        router.replace({ pathname: '/recipe/[id]', params: { id: newId } });
      }
    } catch (e) {
      alert('Save failed', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const small: object = { minHeight: touch, paddingHorizontal: space.sm, borderRadius: radius.control, borderWidth: 1, borderColor: colors.borderDefault, backgroundColor: colors.bgElevated, color: colors.textPrimary, fontFamily: fonts.mono, fontSize: 14 };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.bgBase }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: editing ? 'Edit recipe' : 'New recipe',
          headerRight: () => <Button title="Save" variant="primary" onPress={save} loading={saving} disabled={!canSave || saving} style={{ minHeight: 36 }} />,
        }}
      />
      {!editing ? (
        <View style={{ paddingHorizontal: space.lg, paddingVertical: space.sm }}>
          <Segmented<Mode>
            value={mode}
            onChange={setMode}
            options={[
              { value: 'manual', label: 'Write' },
              { value: 'link', label: 'From link' },
              { value: 'browser', label: 'Browse' },
            ]}
          />
        </View>
      ) : null}

      {mode === 'browser' ? (
        <RecipeBrowser importing={importing} onImport={runImport} />
      ) : mode === 'link' ? (
        <View style={{ padding: space.lg, gap: space.md }}>
          <Input label="Recipe web page" value={link} onChangeText={setLink} placeholder="https://…" autoCapitalize="none" autoCorrect={false} keyboardType="url" onSubmitEditing={() => runImport(link)} />
          <Button title="Import" variant="primary" loading={importing} disabled={!link.trim()} onPress={() => runImport(link)} />
          <T size={12} tone="secondary">Most recipe sites work. You can check and fix everything before saving.</T>
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: space.lg, gap: space.lg, paddingBottom: insets.bottom + space.xl * 2 }} keyboardShouldPersistTaps="handled">
          <Card>
            <Label>Photo</Label>
            {form.image ? (
              <View>
                <RecipeImage uri={form.image} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: radius.control }} />
                <View style={{ position: 'absolute', top: 6, right: 6 }}>
                  <IconButton label="Remove photo" filled onPress={() => setImage('')} icon={<Ionicons name="close" size={20} color="#fff" />} />
                </View>
              </View>
            ) : null}
            <Row>
              <Button title="Take photo" icon={<Ionicons name="camera-outline" size={16} color={colors.accent} />} onPress={() => choosePhoto('camera')} style={{ flex: 1 }} />
              <Button title="Choose" icon={<Ionicons name="images-outline" size={16} color={colors.accent} />} onPress={() => choosePhoto('library')} style={{ flex: 1 }} />
            </Row>
          </Card>

          <Card>
            <Label>Details</Label>
            <Input placeholder="Title *" value={form.title} onChangeText={v => set('title', v)} />
            <Input placeholder="Description" value={form.description} onChangeText={v => set('description', v)} multiline style={{ minHeight: 70, textAlignVertical: 'top', paddingTop: space.sm }} />
            <Row>
              <View style={{ flex: 1 }}><Input label="Serves" value={form.servings} onChangeText={v => set('servings', v.replace(/\D/g, ''))} keyboardType="number-pad" /></View>
              <View style={{ flex: 1 }}><Input label="Prep (min)" value={form.prepTime} onChangeText={v => set('prepTime', v.replace(/\D/g, ''))} keyboardType="number-pad" /></View>
              <View style={{ flex: 1 }}><Input label="Cook (min)" value={form.cookTime} onChangeText={v => set('cookTime', v.replace(/\D/g, ''))} keyboardType="number-pad" /></View>
            </Row>
          </Card>

          <Card>
            <Label>Tags *</Label>
            <Row style={{ flexWrap: 'wrap' }}>
              {[...CATEGORIES, ...form.tags.filter(t => !CATEGORIES.some(c => c.toLowerCase() === t.toLowerCase()))].map(t => (
                <Chip key={t} label={t} active={form.tags.some(x => x.toLowerCase() === t.toLowerCase())} onPress={() => toggleTag(t)} />
              ))}
            </Row>
            <Input placeholder="Your own tag, then return" value={form.tagInput} onChangeText={v => set('tagInput', v)} onSubmitEditing={addTypedTags} onBlur={addTypedTags} returnKeyType="done" />
          </Card>

          <Card>
            <Label>Ingredients</Label>
            {form.ingredients.map((ing, i) => (
              <Row key={i} gap={6}>
                <TextInput style={[small, { width: 64 }]} placeholder="Amt" placeholderTextColor={colors.textTertiary} value={ing.amount} onChangeText={v => setAt('ingredients', i, { ...ing, amount: v })} keyboardType="numbers-and-punctuation" />
                <TextInput style={[small, { width: 64 }]} placeholder="Unit" placeholderTextColor={colors.textTertiary} value={ing.unit} onChangeText={v => setAt('ingredients', i, { ...ing, unit: v })} autoCapitalize="none" />
                <TextInput style={[small, { flex: 1, fontFamily: fonts.sans }]} placeholder="Ingredient" placeholderTextColor={colors.textTertiary} value={ing.name} onChangeText={v => setAt('ingredients', i, { ...ing, name: v })} />
                <IconButton label="Remove ingredient" onPress={() => removeAt('ingredients', i)} icon={<Ionicons name="close" size={18} color={colors.textTertiary} />} />
              </Row>
            ))}
            <Button title="+ Ingredient" variant="ghost" onPress={() => set('ingredients', [...form.ingredients, emptyIng()])} />
          </Card>

          <Card>
            <Label>Method</Label>
            {form.steps.map((s, i) => (
              <Row key={i} gap={6} style={{ alignItems: 'flex-start' }}>
                <T mono size={12} tone="accent" style={{ width: 22, paddingTop: 14 }}>{String(i + 1).padStart(2, '0')}</T>
                <TextInput style={[small, { flex: 1, fontFamily: fonts.sans, paddingTop: 12, textAlignVertical: 'top' }]} multiline placeholder="Describe this step" placeholderTextColor={colors.textTertiary} value={s} onChangeText={v => setAt('steps', i, v)} />
                <IconButton label="Remove step" onPress={() => removeAt('steps', i)} icon={<Ionicons name="close" size={18} color={colors.textTertiary} />} />
              </Row>
            ))}
            <Button title="+ Step" variant="ghost" onPress={() => set('steps', [...form.steps, ''])} />
          </Card>

          <Card>
            <Label>Notes</Label>
            {form.notes.map((n, i) => (
              <Row key={i} gap={6} style={{ alignItems: 'flex-start' }}>
                <TextInput style={[small, { flex: 1, fontFamily: fonts.sans, paddingTop: 12, textAlignVertical: 'top' }]} multiline placeholder="Tip, storage, substitution…" placeholderTextColor={colors.textTertiary} value={n} onChangeText={v => setAt('notes', i, v)} />
                <IconButton label="Remove note" onPress={() => removeAt('notes', i)} icon={<Ionicons name="close" size={18} color={colors.textTertiary} />} />
              </Row>
            ))}
            <Button title="+ Note" variant="ghost" onPress={() => set('notes', [...form.notes, ''])} />
          </Card>

          {form.url ? <T mono size={11} tone="secondary" numberOfLines={1}>Source: {form.url}</T> : null}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}
