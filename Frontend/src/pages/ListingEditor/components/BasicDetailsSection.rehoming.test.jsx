import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import BasicDetailsSection from './BasicDetailsSection';

function Editor({ category = 'live_animal' }) {
  const [formData, setFormData] = useState({
    title: '', description: '', price: '', category, species: '', speciesId: null, isRehoming: false, rehomingReason: '',
    equipmentCategory: 'other', condition: '1',
  });
  const onChange = ({ target }) => setFormData((current) => ({ ...current, [target.name]: target.type === 'checkbox' ? target.checked : target.value }));
  return <BasicDetailsSection formData={formData} onChange={onChange} speciesList={[]} onSpeciesChange={() => {}} />;
}

describe('BasicDetailsSection rehoming', () => {
  it('swaps the price for a reason when the animal is being rehomed for free', () => {
    render(<Editor />);
    expect(screen.getByRole('spinbutton', { name: /Price/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('checkbox', { name: 'This is a free rehoming (no price)' }));
    expect(screen.queryByRole('spinbutton', { name: /Price/ })).not.toBeInTheDocument();
    const reason = screen.getByRole('combobox', { name: 'Why are you rehoming it?' });
    fireEvent.change(reason, { target: { value: 'moving' } });
    expect(reason).toHaveValue('moving');
  });

  it('offers no rehoming for equipment', () => {
    render(<Editor category="enclosure" />);
    expect(screen.queryByRole('checkbox', { name: /rehoming/ })).not.toBeInTheDocument();
  });
});
