import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NumberStepper } from '@/app/ui/NumberStepper';
import { I18nProvider } from '@/context/I18nContext';
import { nextBirds } from '@/lib/flock';

describe('NumberStepper', () => {
  const setup = () => {
    const onCommit = vi.fn();
    const view = render(
      <I18nProvider>
        <NumberStepper id="n" label="Length" value={14} step={0.5} min={5} max={20} onCommit={onCommit} />
      </I18nProvider>
    );
    return { onCommit, input: screen.getByLabelText('Length'), ...view };
  };

  it('keeps a typed number to its limits', () => {
    const { onCommit, input } = setup();
    fireEvent.change(input, { target: { value: '500' } });
    fireEvent.blur(input);
    expect(onCommit).toHaveBeenCalledWith(20, undefined);
  });

  it('puts the old number back when the box is left empty', () => {
    const { onCommit, input } = setup();
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onCommit).not.toHaveBeenCalled();
    expect(input).toHaveValue(14);
  });

  it('keeps a typed number when the panel closes before the box loses focus', () => {
    const { onCommit, input, unmount } = setup();
    fireEvent.change(input, { target: { value: '16' } });
    unmount();
    expect(onCommit).toHaveBeenCalledWith(16, undefined);
  });

  it('goes where it is told on a press, and says which way', () => {
    const onCommit = vi.fn();
    render(
      <I18nProvider>
        <NumberStepper id="b" label="Birds" value={1054} step={1} min={0} max={5000} next={nextBirds} onCommit={onCommit} />
      </I18nProvider>
    );
    fireEvent.click(screen.getByRole('button', { name: 'More: Birds' }));
    fireEvent.click(screen.getByRole('button', { name: 'Less: Birds' }));
    expect(onCommit.mock.calls).toEqual([[1100, 1], [1050, -1]]);
  });

  it('shows the number the farm settled on when that is not the one typed', () => {
    const { input } = setup();
    fireEvent.change(input, { target: { value: '15' } });
    fireEvent.blur(input);
    expect(input).toHaveValue(14);
  });
});
