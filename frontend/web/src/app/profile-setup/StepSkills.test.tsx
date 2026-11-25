import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';

import type { FormErrors, ProfileForm } from './constants';
import StepSkills from './StepSkills';

const baseForm: ProfileForm = {
  username: '',
  location: '',
  dateOfBirth: '',
  about: '',
  avatarUrl: '',
  personas: [],
  education: [],
  experience: [],
  skills: [],
  languages: [{ name: '', level: 'Conversational' }],
  certifications: [],
  linkedin: '',
  portfolio: '',
};

function Harness({
  initialSkills = [],
  initialCertifications = [],
}: {
  initialSkills?: string[];
  initialCertifications?: ProfileForm["certifications"];
}) {
  const [form, setForm] = useState<ProfileForm>({
    ...baseForm,
    skills: initialSkills,
    certifications: initialCertifications,
  });
  const [errors, setErrors] = useState<FormErrors>({});

  return (
    <StepSkills
      form={form}
      patch={(partial) => setForm((current) => ({ ...current, ...partial }))}
      errors={errors}
      clearError={(key) =>
        setErrors((current) => {
          const next = { ...current };
          delete next[key];
          return next;
        })
      }
      setError={(key, message) =>
        setErrors((current) => ({ ...current, [key]: message }))
      }
    />
  );
}

const skillInput = () => screen.getByLabelText('Key skills');

describe('profile setup skills', () => {
  it('starts with suggestions from several different fields', () => {
    render(<Harness />);

    expect(screen.getByRole('button', { name: 'Add AutoCAD' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add Aspen HYSYS' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Add Interpersonal Skills' }),
    ).toBeInTheDocument();
  });

  it('searches the whole catalogue, so a mechanical skill is one keystroke away', () => {
    render(<Harness />);

    fireEvent.change(skillInput(), { target: { value: 'thermo' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Thermodynamics' }));

    expect(screen.getByRole('button', { name: 'Remove Thermodynamics' })).toBeInTheDocument();
    expect(skillInput()).toHaveValue('');
  });

  it('lets a person browse one field instead of hunting through every field', () => {
    render(<Harness />);

    fireEvent.click(
      screen.getByRole('combobox', { name: 'Filter suggestions by field' }),
    );
    fireEvent.click(
      screen.getByRole('option', { name: 'Chemical & Process Engineering' }),
    );

    expect(screen.getByRole('button', { name: 'Add Distillation' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add HAZOP' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Python' })).toBeNull();
  });

  it('still accepts a skill that is not in the catalogue', () => {
    render(<Harness />);

    fireEvent.change(skillInput(), { target: { value: 'Thermal Spray Coating' } });
    fireEvent.keyDown(skillInput(), { key: 'Enter' });

    expect(
      screen.getByRole('button', { name: 'Remove Thermal Spray Coating' }),
    ).toBeInTheDocument();
  });

  it('explains a search with no match instead of showing an empty box', () => {
    render(<Harness />);

    fireEvent.change(skillInput(), { target: { value: 'quantum basket weaving' } });

    expect(screen.getByText(/No suggestion matches/)).toBeInTheDocument();
    expect(screen.getByText(/keep it as your own wording/)).toBeInTheDocument();
  });

  it('refuses a repeated skill without regard to case', () => {
    render(<Harness initialSkills={['Python']} />);

    fireEvent.change(skillInput(), { target: { value: ' python ' } });
    fireEvent.keyDown(skillInput(), { key: 'Enter' });

    expect(screen.getByText('You have already added this skill.')).toBeInTheDocument();
  });

  it('shows imported certifications and lets them be edited or removed', () => {
    render(
      <Harness
        initialCertifications={[
          {
            name: 'AWS Certified Solutions Architect - Associate',
            issuer: 'AWS',
            year: '2023',
            credentialUrl: '',
          },
        ]}
      />,
    );

    expect(screen.getByLabelText('Certification 1 name')).toHaveValue(
      'AWS Certified Solutions Architect - Associate',
    );
    expect(screen.getByLabelText('Certification 1 issuer')).toHaveValue('AWS');
    fireEvent.change(screen.getByLabelText('Certification 1 year'), {
      target: { value: '2024' },
    });
    expect(screen.getByLabelText('Certification 1 year')).toHaveValue('2024');

    fireEvent.click(screen.getByRole('button', { name: 'Remove certification 1' }));
    expect(screen.queryByLabelText('Certification 1 name')).toBeNull();
  });
});
