import { render, screen } from '@testing-library/react';
import { userEvent } from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button, Drawer, Money, Segmented, Status, Switch } from './index.js';

describe('Status', () => {
  it('renders quiet coloured text without a pill background', () => {
    render(<Status tone="success">Paid</Status>);
    const el = screen.getByText('Paid');
    expect(el).toHaveClass('text-success');
    expect(el.className).not.toMatch(/\bbg-/);
  });
});

describe('Switch', () => {
  it('toggles and exposes switch semantics', async () => {
    const onChange = vi.fn();
    render(<Switch checked={false} onCheckedChange={onChange} label="Accepting orders" />);
    const sw = screen.getByRole('switch', { name: 'Accepting orders' });
    expect(sw).toHaveAttribute('aria-checked', 'false');
    await userEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });
});

describe('Segmented', () => {
  it('selects an option', async () => {
    function Demo() {
      const [v, setV] = useState<'board' | 'list'>('board');
      return (
        <Segmented
          label="View"
          value={v}
          onValueChange={setV}
          options={[
            { value: 'board', label: 'Board' },
            { value: 'list', label: 'List' },
          ]}
        />
      );
    }
    render(<Demo />);
    await userEvent.click(screen.getByRole('radio', { name: 'List' }));
    expect(screen.getByRole('radio', { name: 'List' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: 'Board' })).toHaveAttribute('aria-checked', 'false');
  });
});

describe('Button', () => {
  it('is disabled while loading', () => {
    render(<Button loading>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });
});

describe('Money', () => {
  it('formats paise as rupees', () => {
    render(<Money paise={23000} />);
    expect(screen.getByText('₹230')).toBeInTheDocument();
  });
});

describe('Drawer', () => {
  it('opens as a dialog and closes from the close button', async () => {
    const onClose = vi.fn();
    const { container, rerender } = render(
      <Drawer open={false} onClose={onClose} title="Order #1289">
        body
      </Drawer>,
    );
    const dialog = container.querySelector('dialog')!;
    expect(dialog.open).toBe(false);
    rerender(
      <Drawer open onClose={onClose} title="Order #1289">
        body
      </Drawer>,
    );
    expect(dialog.open).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });
});
