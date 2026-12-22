import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { SkyBar } from '@/components/farm/SkyBar';
import { I18nProvider } from '@/context/I18nContext';
import { createDayClock, readDayConditions } from '@/lib/dayClock';

describe('SkyBar', () => {
  beforeEach(() => localStorage.clear());

  it('remembers the hour and weather picked with the keyboard, not the ones before', () => {
    const clock = createDayClock({ hour: 10, storm: 0, veil: 'none', playing: false });
    render(
      <I18nProvider>
        <SkyBar clock={clock} state="Maharashtra" district="Pune" floating />
      </I18nProvider>
    );
    const [time, weather] = screen.getAllByRole('slider');
    fireEvent.keyDown(time, { key: 'Home' });
    fireEvent.keyDown(weather, { key: 'End' });
    expect(clock.get()).toMatchObject({ hour: 0, storm: 1 });
    expect(readDayConditions()).toMatchObject({ hour: 0, storm: 1 });
  });
});
