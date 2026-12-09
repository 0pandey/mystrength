import React from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { missingKeys, translate } from '../i18n';
import App from '../App';

describe('MyStrength UI/UX Overhaul & Localization Suite', () => {
  it('has zero missing Thai translations across all string modules', () => {
    expect(missingKeys()).toEqual([]);
  });

  it('handles singular and plural forms in English and Thai', () => {
    expect(translate('en', 'unit.sets', { n: 1 })).toBe('1 set');
    expect(translate('en', 'unit.sets', { n: 3 })).toBe('3 sets');
    expect(translate('en', 'home.setsCompleted', { n: 1 })).toBe('1 set completed');
    expect(translate('en', 'home.setsCompleted', { n: 4 })).toBe('4 sets completed');
    expect(translate('th', 'home.setsCompleted', { n: 1 })).toBe('ฝึกไปแล้ว 1 เซต');
  });

  it('renders AppShell cleanly with seeded data and 5 navigation destinations', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getAllByText('MyStrength').length).toBeGreaterThan(0);
    });
    expect(screen.getAllByText('Home').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Program').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Progress').length).toBeGreaterThan(0);
    expect(screen.getAllByText('History').length).toBeGreaterThan(0);
    expect(screen.getAllByText('More').length).toBeGreaterThan(0);
  });
});
