import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SizeRow } from '@/components/farm/ShedControls';

function renderRow(onCommit: (value: number) => void) {
  return render(<SizeRow id="length" label="Length" value={30} min={5} max={120} step={0.5} unit="m" onCommit={onCommit} />);
}

describe('SizeRow', () => {
  it('commits a typed number that was never blurred when the row goes away', () => {
    const onCommit = vi.fn();
    const { unmount } = renderRow(onCommit);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Length' }), { target: { value: '42' } });
    expect(onCommit).not.toHaveBeenCalled();
    unmount();
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(42);
  });

  it('drops a typed number when the value changes from outside (undo, restore) before the row goes away', () => {
    const onCommit = vi.fn();
    const props = { id: 'length', label: 'Length', min: 5, max: 120, step: 0.5, unit: 'm', onCommit };
    const { rerender, unmount } = render(<SizeRow {...props} value={30} />);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Length' }), { target: { value: '42' } });
    rerender(<SizeRow {...props} value={36} />);
    expect(screen.getByRole('spinbutton', { name: 'Length' })).toHaveValue(36);
    unmount();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('commits nothing more on unmount once the number was committed, unchanged or cleared', () => {
    const onCommit = vi.fn();
    const first = renderRow(onCommit);
    const input = screen.getByRole('spinbutton', { name: 'Length' });
    fireEvent.change(input, { target: { value: '42' } });
    fireEvent.blur(input);
    first.unmount();
    expect(onCommit).toHaveBeenCalledExactlyOnceWith(42);

    onCommit.mockClear();
    const second = renderRow(onCommit);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Length' }), { target: { value: '30' } });
    second.unmount();
    expect(onCommit).not.toHaveBeenCalled();

    const third = renderRow(onCommit);
    fireEvent.change(screen.getByRole('spinbutton', { name: 'Length' }), { target: { value: '' } });
    third.unmount();
    expect(onCommit).not.toHaveBeenCalled();
  });
});
