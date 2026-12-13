import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { FormulaEditor } from '../src/components/FormulaEditor.jsx';

const competition = {
  id: 1,
  name: 'Test Competition',
  judgeCount: 2,
  decimalPlaces: 2,
  formula: '',
  formulaMode: 'builder',
  criteria: [
    { id: 1, code: 'C1', name: 'Content', maxScore: 50, weight: 50 },
    { id: 2, code: 'C2', name: 'Delivery', maxScore: 50, weight: 50 },
  ],
};

describe('FormulaEditor', () => {
  it('builds a formula visually, switches to manual mode with equivalent expression, and saves', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<FormulaEditor competition={competition} disabled={false} onSave={onSave} />);

    // Build (J1 + J2) / 2 via Visual Builder buttons
    fireEvent.click(screen.getByRole('button', { name: '(' }));
    fireEvent.click(screen.getByRole('button', { name: 'J1' }));
    fireEvent.click(screen.getByRole('button', { name: '+' }));
    fireEvent.click(screen.getByRole('button', { name: 'J2' }));
    fireEvent.click(screen.getByRole('button', { name: ')' }));
    fireEvent.click(screen.getByRole('button', { name: '/' }));
    fireEvent.change(screen.getByLabelText('Number value'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /Add number/i }));

    expect(screen.getByText('Valid formula')).toBeTruthy();
    // Sample preview defaults to 80% of 50+50 = 80 per judge -> average 80.00
    expect(screen.getByText('80.00')).toBeTruthy();

    // Switch to Manual Input and verify the same formula is shown
    fireEvent.click(screen.getByRole('tab', { name: /Manual Input/i }));
    const textarea = screen.getByLabelText(/Mathematical Formula Expression/i);
    expect(textarea.value).toBe('(J1 + J2) / 2');

    // Save calls onSave with normalized formula
    fireEvent.click(screen.getByRole('button', { name: /Save Formula/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('(J1 + J2) / 2', 'manual'));
    await waitFor(() => expect(screen.getByText(/Scoring formula saved/i)).toBeTruthy());
  });

  it('fills Average of All Judges in one click and validates cleanly', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<FormulaEditor competition={competition} disabled={false} onSave={onSave} />);

    fireEvent.click(screen.getByRole('button', { name: /Average of All Judges/i }));
    expect(screen.getByText('Valid formula')).toBeTruthy();
    expect(screen.getByText('avg(J1, J2)')).toBeTruthy();
    expect(screen.getByText('80.00')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Save Formula/i }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('avg(J1, J2)', 'builder'));
  });

  it('rejects invalid formulas and disables save', () => {
    const onSave = vi.fn();
    render(<FormulaEditor competition={{ ...competition, formulaMode: 'manual' }} disabled={false} onSave={onSave} />);

    const textarea = screen.getByLabelText(/Mathematical Formula Expression/i);
    fireEvent.change(textarea, { target: { value: 'J1 + J9' } });

    expect(screen.getByText(/Formula has errors/i)).toBeTruthy();
    expect(screen.getByText(/"J9" is not a defined variable/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Save Formula/i }).disabled).toBe(true);
  });
});
