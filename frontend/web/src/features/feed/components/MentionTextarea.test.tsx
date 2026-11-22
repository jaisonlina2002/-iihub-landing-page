import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';

import MentionTextarea, { mentionQueryAt } from './MentionTextarea';

const suggestSearch = jest.fn();
jest.mock('@/features/profile/api/people', () => ({ suggestSearch: (...a: unknown[]) => suggestSearch(...a) }));

const PEOPLE = [
  { id: 'p1', fullName: 'Aakash Seralathan', username: 'aakash.s', avatarUrl: null, location: null, personas: [] },
  { id: 'p2', fullName: 'Aakash Kumar', username: 'aakashk', avatarUrl: null, location: null, personas: [] },
];

function Box() {
  const [value, setValue] = useState('');
  return <MentionTextarea aria-label="Write a review" value={value} onValueChange={setValue} />;
}

describe('mentionQueryAt', () => {
  it('finds the @name before the cursor, and ignores an email address', () => {
    expect(mentionQueryAt('Hi @aak', 7)).toEqual({ start: 3, query: 'aak' });
    expect(mentionQueryAt('@', 1)).toEqual({ start: 0, query: '' });
    expect(mentionQueryAt('mail me@home.in', 15)).toBeNull();
    expect(mentionQueryAt('Hi @aak there', 13)).toBeNull();
  });
});

describe('MentionTextarea', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    suggestSearch.mockReset().mockResolvedValue({ people: PEOPLE, orgs: [], posts: [] });
  });
  afterEach(() => jest.useRealTimers());

  it('suggests people for "@name" and writes the chosen @username', async () => {
    render(<Box />);
    const box = screen.getByRole('combobox', { name: 'Write a review' });
    fireEvent.change(box, { target: { value: 'Hi @aak', selectionStart: 7 } });
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    await waitFor(() => expect(screen.getByRole('listbox', { name: 'People to mention' })).toBeInTheDocument());
    expect(suggestSearch).toHaveBeenCalledWith('@aak', expect.anything());

    fireEvent.mouseDown(screen.getByRole('option', { name: /Aakash Seralathan/ }));
    expect(box).toHaveValue('Hi @aakash.s ');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('picks with the keyboard and closes with Escape', async () => {
    render(<Box />);
    const box = screen.getByRole('combobox', { name: 'Write a review' });
    fireEvent.change(box, { target: { value: '@aak', selectionStart: 4 } });
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());

    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'Enter' });
    expect(box).toHaveValue('@aakashk ');

    fireEvent.change(box, { target: { value: '@aakashk @aa', selectionStart: 12 } });
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    await waitFor(() => expect(screen.getByRole('listbox')).toBeInTheDocument());
    fireEvent.keyDown(box, { key: 'Escape' });
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('does not search for a bare "@"', async () => {
    render(<Box />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: '@', selectionStart: 1 } });
    await act(async () => {
      jest.advanceTimersByTime(250);
    });
    expect(suggestSearch).not.toHaveBeenCalled();
  });
});
