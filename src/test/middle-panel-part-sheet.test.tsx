import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MiddlePanel } from '@/components/farm/MiddlePanel';
import { I18nProvider } from '@/context/I18nContext';
import { DEFAULT_CONFIG } from '@/types/farm';

// A phone, and no WebGL in the test: the canvas draws nothing, the panels over it are what is checked.
vi.mock('@/hooks/use-mobile', () => ({ useIsMobile: () => true }));
vi.mock('@react-three/fiber', () => ({ Canvas: () => null }));
vi.mock('@react-three/drei', () => ({ AdaptiveDpr: () => null, PerformanceMonitor: () => null }));

function renderPanel(partSheet?: boolean) {
  return render(
    <I18nProvider>
      <div style={{ height: 400 }}>
        <MiddlePanel config={DEFAULT_CONFIG} isReady onConfigChange={vi.fn()} selectedPart="size" onSelectedPartChange={vi.fn()} partSheet={partSheet} />
      </div>
    </I18nProvider>
  );
}

/** Editing starts once the model is past its first build stage. */
async function waitForEditing() {
  await waitFor(() => expect(Number(screen.getByTestId('scene-canvas').getAttribute('data-build-stage'))).toBeGreaterThanOrEqual(2));
}

beforeEach(() => {
  window.localStorage.clear();
  window.localStorage.setItem('farm.locale', 'en');
});

describe('the 3D view’s own part sheet on a phone', () => {
  it('shows the part sheet under the model by default', async () => {
    renderPanel();
    await waitForEditing();
    expect(screen.getAllByTestId('properties-panel')).toHaveLength(1);
    expect(screen.getAllByTestId('part-editor')).toHaveLength(1);
  });

  it('leaves the part sheet out when the page has its own editor, and keeps the status line instead', async () => {
    renderPanel(false);
    await waitForEditing();
    expect(screen.queryByTestId('properties-panel')).toBeNull();
    expect(screen.queryByTestId('part-editor')).toBeNull();
    // No empty gap: the 3D view still says what is selected and what a tap does.
    expect(screen.getByTestId('viewport-status')).toBeInTheDocument();
    expect(screen.getByTestId('selection-label')).toBeInTheDocument();
  });
});
