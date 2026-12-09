import React, { useState } from 'react';
import { Check, Dumbbell, Plus, Search } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  Button,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  InfoTip,
  ListGroup,
  ListRow,
  Notice,
  ProgressBar,
  SearchField,
  Section,
  Segmented,
  Skeleton,
  Stat,
  StatusBadge,
  Stepper,
  toast,
} from '../ui';

/**
 * Isolated design playground (#/__playground) — not linked from normal navigation.
 */
export function DesignPlayground() {
  const { settings, updateSettings } = useApp();
  const [width, setWidth] = useState<'320' | '390' | 'full'>('390');
  const [textScale, setTextScale] = useState<'100' | '125'>('100');
  const [mode, setMode] = useState<'populated' | 'empty'>('populated');
  const [search, setSearch] = useState('');
  const [weight, setWeight] = useState(20);
  const [reps, setReps] = useState(5);
  const [done, setDone] = useState(false);

  return (
    <div
      className="min-h-dvh bg-bg p-4 text-ink"
      style={{ fontSize: textScale === '125' ? '125%' : '100%' }}
    >
      <div className="mx-auto max-w-4xl space-y-4">
        <Card className="space-y-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-lg font-bold">MyStrength Design Playground</h1>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => (window.location.hash = '#/home')}
            >
              Exit to App
            </Button>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <Segmented
              label="Theme"
              value={settings.theme}
              onChange={(theme) => updateSettings({ theme })}
              options={[
                { value: 'light', label: 'Light' },
                { value: 'dark', label: 'Dark' },
              ]}
            />
            <Segmented
              label="Language"
              value={settings.language}
              onChange={(language) => updateSettings({ language })}
              options={[
                { value: 'en', label: 'EN' },
                { value: 'th', label: 'TH' },
              ]}
            />
            <Segmented
              label="Text size"
              value={textScale}
              onChange={setTextScale}
              options={[
                { value: '100', label: '100%' },
                { value: '125', label: '125%' },
              ]}
            />
            <Segmented
              label="Width"
              value={width}
              onChange={setWidth}
              options={[
                { value: '320', label: '320px' },
                { value: '390', label: '390px' },
                { value: 'full', label: 'Full' },
              ]}
            />
            <Segmented
              label="State"
              value={mode}
              onChange={setMode}
              options={[
                { value: 'populated', label: 'Data' },
                { value: 'empty', label: 'Empty' },
              ]}
            />
          </div>
        </Card>

        <div
          className="mx-auto space-y-5 rounded-card border border-dashed border-line p-3"
          style={{
            maxWidth:
              width === '320' ? '320px' : width === '390' ? '390px' : '100%',
          }}
        >
          <Section title="Buttons & Status">
            <Card className="space-y-3 p-4">
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="primary"
                  icon={<Plus className="h-4 w-4" />}
                  onClick={() => toast('Saved example')}
                >
                  Primary
                </Button>
                <Button variant="secondary">Secondary</Button>
                <Button variant="ghost">Ghost</Button>
                <Button variant="success">Success</Button>
                <Button variant="danger">Danger</Button>
              </div>
              <div className="flex flex-wrap gap-2">
                <StatusBadge tone="brand">Active</StatusBadge>
                <StatusBadge tone="success" icon={<Check className="h-3 w-3" />}>
                  Completed
                </StatusBadge>
                <StatusBadge tone="warn">Partial</StatusBadge>
                <StatusBadge tone="danger">Pain</StatusBadge>
              </div>
              <ProgressBar value={2} max={3} label="Sample progress" />
            </Card>
          </Section>

          <Section title="Inputs, Chips & Active Set Row">
            <Card className="space-y-3 p-4">
              <SearchField
                value={search}
                onChange={setSearch}
                placeholder="Search…"
                label="Search"
              />
              <ChipRow>
                <Chip selected>Squat</Chip>
                <Chip>Bench</Chip>
                <Chip>Deadlift</Chip>
              </ChipRow>
              <div className="grid grid-cols-[2.5rem_1fr_1fr_2.75rem] items-center gap-2">
                <span className="flex h-11 w-10 items-center justify-center rounded-lg border border-line bg-surface-2 text-xs font-bold">
                  1
                </span>
                <Stepper
                  value={weight}
                  step={2.5}
                  decimal
                  label="Weight"
                  onChange={setWeight}
                />
                <Stepper value={reps} step={1} label="Reps" onChange={setReps} />
                <button
                  type="button"
                  onClick={() => setDone(!done)}
                  className={`flex h-11 w-11 items-center justify-center rounded-control ${
                    done
                      ? 'bg-success text-bg'
                      : 'border border-line bg-surface-2 text-ink-3'
                  }`}
                >
                  <Check className="h-5 w-5" />
                </button>
              </div>
              <InfoTip label="Plate rule">Total plates on both sides.</InfoTip>
            </Card>
          </Section>

          <Section title="Lists, Stats, Notices & Empty">
            {mode === 'empty' ? (
              <Card>
                <EmptyState
                  icon={<Search className="h-5 w-5" />}
                  title="Nothing here yet"
                  body="Complete a workout to populate this view."
                  action={<Button variant="primary">Start workout</Button>}
                />
              </Card>
            ) : (
              <>
                <Card className="grid grid-cols-2 gap-3 p-4">
                  <Stat label="Body weight" value={70.4} unit="kg" hint="Goal 78 kg" />
                  <Stat label="Estimated total" value={190} unit="kg" />
                </Card>
                <Notice tone="warn" title="Recovery notice">
                  Back-to-back lower-body days scheduled.
                </Notice>
                <ListGroup>
                  <ListRow
                    icon={<Dumbbell className="h-4 w-4" />}
                    title="Barbell Squat"
                    subtitle="3 × 5 · 20 kg"
                    onClick={() => {}}
                  />
                  <ListRow title={<Skeleton className="h-4 w-32" />} />
                </ListGroup>
              </>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}
