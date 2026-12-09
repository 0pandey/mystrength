import React, { useMemo, useState } from 'react';
import { Dumbbell, Plus, Search, Sparkles } from 'lucide-react';
import type { EquipmentType, ExerciseCategory, ExerciseDefinition } from '../../types';
import { localName, useT } from '../../i18n';
import {
  Button,
  Chip,
  ChipRow,
  EmptyState,
  ListGroup,
  ListRow,
  SearchField,
  Sheet,
  StatusBadge,
} from '../ui';

const CATEGORIES: ('All' | ExerciseCategory)[] = [
  'All',
  'Powerlifting',
  'Quadriceps',
  'Hamstrings',
  'Glutes',
  'Calves',
  'Chest',
  'Back',
  'Shoulders',
  'Biceps',
  'Triceps',
  'Core',
  'Bodyweight',
  'Cardio',
];

const EQUIPMENT_FILTERS: ('All' | EquipmentType)[] = [
  'All',
  'barbell',
  'dumbbell',
  'cable',
  'machine_stack',
  'machine_plate',
  'bodyweight',
  'running',
];

interface ExercisePickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (exercise: ExerciseDefinition) => void;
  exercises: ExerciseDefinition[];
  title?: string;
  replacingExercise?: ExerciseDefinition | null;
  onOpenCreateCustom?: () => void;
}

export function ExercisePickerModal({
  isOpen,
  onClose,
  onSelect,
  exercises,
  title,
  replacingExercise,
  onOpenCreateCustom,
}: ExercisePickerModalProps) {
  const { t, lang } = useT();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | ExerciseCategory>('All');
  const [equipment, setEquipment] = useState<'All' | EquipmentType>('All');

  const activeExercises = useMemo(
    () => exercises.filter((e) => !e.isArchived),
    [exercises]
  );

  const recommendedAlternatives = useMemo(() => {
    if (!replacingExercise) return [];
    const altSet = new Set(replacingExercise.alternatives);
    return activeExercises.filter(
      (e) => e.id !== replacingExercise.id && altSet.has(e.id)
    );
  }, [activeExercises, replacingExercise]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return activeExercises.filter((e) => {
      if (replacingExercise && e.id === replacingExercise.id) return false;
      if (category !== 'All' && e.category !== category) return false;
      if (equipment !== 'All' && e.equipment !== equipment) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        (e.nameTh && e.nameTh.toLowerCase().includes(q)) ||
        e.primaryMuscles.some((m) => m.toLowerCase().includes(q)) ||
        e.equipment.toLowerCase().includes(q)
      );
    });
  }, [activeExercises, category, equipment, query, replacingExercise]);

  const clearFilters = () => {
    setQuery('');
    setCategory('All');
    setEquipment('All');
  };

  return (
    <Sheet
      open={isOpen}
      onClose={onClose}
      title={title ?? t('program.selectExercise')}
      size="lg"
      headerAction={
        onOpenCreateCustom && (
          <Button
            size="sm"
            variant="primary"
            icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
            onClick={onOpenCreateCustom}
          >
            {t('common.custom')}
          </Button>
        )
      }
    >
      <div className="space-y-3">
        {replacingExercise && (
          <p className="text-xs text-ink-2">
            {t('workout.replaceExercise')}: <strong>{localName(replacingExercise, lang)}</strong>
          </p>
        )}

        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={t('program.searchPlaceholder')}
          label={t('common.search')}
        />

        <ChipRow>
          {CATEGORIES.map((cat) => (
            <Chip
              key={cat}
              selected={category === cat}
              onClick={() => setCategory(cat)}
            >
              {cat === 'All' ? t('common.all') : cat}
            </Chip>
          ))}
        </ChipRow>

        <ChipRow>
          {EQUIPMENT_FILTERS.map((eq) => (
            <Chip
              key={eq}
              selected={equipment === eq}
              onClick={() => setEquipment(eq)}
            >
              {eq === 'All' ? t('program.equipment') : t(`eq.${eq}`)}
            </Chip>
          ))}
        </ChipRow>

        {recommendedAlternatives.length > 0 &&
          !query &&
          category === 'All' &&
          equipment === 'All' && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-warn">
                <Sparkles className="h-3.5 w-3.5" aria-hidden />
                {t('program.suggestedAlternatives')}
              </div>
              <ListGroup>
                {recommendedAlternatives.map((alt) => (
                  <ListRow
                    key={`alt-${alt.id}`}
                    icon={<Dumbbell className="h-4 w-4" />}
                    title={localName(alt, lang)}
                    subtitle={`${alt.primaryMuscles.join(', ')} · ${t(
                      `conv.${alt.weightConvention}.short`
                    )}`}
                    onClick={() => {
                      onSelect(alt);
                      onClose();
                    }}
                  />
                ))}
              </ListGroup>
            </div>
          )}

        {filtered.length === 0 ? (
          <EmptyState
            icon={<Search className="h-5 w-5" />}
            title={t('program.noMatchTitle')}
            body={t('program.noMatchBody')}
            action={
              <Button size="sm" variant="secondary" onClick={clearFilters}>
                {t('common.clearFilters')}
              </Button>
            }
          />
        ) : (
          <ListGroup>
            {filtered.map((ex) => (
              <ListRow
                key={ex.id}
                icon={<Dumbbell className="h-4 w-4" />}
                title={
                  <span className="flex flex-wrap items-center gap-2">
                    <span>{localName(ex, lang)}</span>
                    {ex.isCustom && (
                      <StatusBadge tone="brand">{t('common.custom')}</StatusBadge>
                    )}
                  </span>
                }
                subtitle={`${ex.category} · ${ex.primaryMuscles.join(', ')} · ${t(
                  `conv.${ex.weightConvention}.short`
                )}`}
                onClick={() => {
                  onSelect(ex);
                  onClose();
                }}
              />
            ))}
          </ListGroup>
        )}
      </div>
    </Sheet>
  );
}
