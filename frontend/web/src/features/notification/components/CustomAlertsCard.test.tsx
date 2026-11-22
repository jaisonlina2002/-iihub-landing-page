import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ApiError } from '@/shared/api-client/client';

import CustomAlertsCard from './CustomAlertsCard';

const openAlertsModal = jest.fn();
jest.mock('@/features/notification/custom-alerts/modal', () => ({ openAlertsModal: (...a: unknown[]) => openAlertsModal(...a) }));

const listAlerts = jest.fn();
const createAlert = jest.fn();
const updateAlert = jest.fn();
const deleteAlert = jest.fn();
const lookupPlaces = jest.fn();
const parseAlert = jest.fn();
jest.mock('@/features/notification/api/alerts', () => ({
  listAlerts: (...a: unknown[]) => listAlerts(...a),
  createAlert: (...a: unknown[]) => createAlert(...a),
  updateAlert: (...a: unknown[]) => updateAlert(...a),
  deleteAlert: (...a: unknown[]) => deleteAlert(...a),
  lookupPlaces: (...a: unknown[]) => lookupPlaces(...a),
  parseAlert: (...a: unknown[]) => parseAlert(...a),
}));

const list = (items: unknown[] = [], over: Record<string, unknown> = {}) => ({
  items,
  limits: { alerts: 5, email: 5 },
  labels: { school: { s1: 'IIT Madras' }, org: { o1: 'Acme Labs' } },
  ...over,
});
const alert = (over: Record<string, unknown> = {}) => ({
  id: 'a1',
  name: 'Jobs for me',
  enabled: true,
  bell: true,
  email: false,
  createdAt: '',
  originalQuery: null,
  matchCount: 0,
  lastMatchedAt: null,
  conditions: { postTypes: ['job_opening'] },
  ...over,
});
const parsed = (over: Record<string, unknown> = {}) => ({
  conditions: { postTypes: ['job_opening'], place: { cities: ['trichy'] }, keywordsAll: ['data', 'analyst'] },
  understood: [],
  ignored: [{ text: 'in the last 24 hours', level: 'info', reason: 'Alerts only look at posts published after you save them, so a time window is not needed.' }],
  suggestedName: 'Data Analyst jobs around Trichy',
  ...over,
});

const startNew = async () => {
  render(<CustomAlertsCard />);
  await userEvent.click(await screen.findByRole('button', { name: /Create an alert/ }));
};
const preview = async (text = 'Data Analyst jobs around Trichy in the last 24 hours') => {
  await userEvent.type(screen.getByLabelText('Describe your alert'), text);
  await userEvent.click(screen.getByRole('button', { name: 'Preview' }));
  await screen.findByRole('form', { name: 'Review your alert' });
};

describe('CustomAlertsCard', () => {
  beforeEach(() => {
    [listAlerts, createAlert, updateAlert, deleteAlert, lookupPlaces, parseAlert, openAlertsModal].forEach((fn) => fn.mockReset());
    listAlerts.mockResolvedValue(list());
    createAlert.mockResolvedValue(alert());
    updateAlert.mockResolvedValue(alert());
    deleteAlert.mockResolvedValue({});
    lookupPlaces.mockResolvedValue([]);
    parseAlert.mockResolvedValue(parsed());
  });

  describe('the list', () => {
    it('invites the first alert, with the limits shown, and no built-in templates', async () => {
      render(<CustomAlertsCard />);
      expect(await screen.findByText(/You have no alerts yet/)).toBeInTheDocument();
      expect(screen.getByText(/0 of 5 alerts · 0 by email/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Create an alert/ })).toBeEnabled();
      expect(screen.queryByText(/Jobs and internships/)).toBeNull();
      expect(screen.queryByText(/Start from/)).toBeNull();
    });

    it('shows each alert with its sentence, what was typed, delivery, status, match count and last match', async () => {
      listAlerts.mockResolvedValue(
        list([
          alert({
            email: true,
            bell: true,
            originalQuery: 'Data Analyst jobs around Trichy',
            matchCount: 3,
            lastMatchedAt: '2026-11-08T10:00:00.000Z',
            conditions: { postTypes: ['job_opening'], place: { cities: ['trichy'] } },
          }),
          alert({ id: 'a2', name: 'Paused one', enabled: false, matchCount: 1, lastMatchedAt: null }),
        ]),
      );
      render(<CustomAlertsCard />);

      expect(await screen.findByText('New job posts in Trichy')).toBeInTheDocument();
      expect(screen.getByText(/You wrote: .Data Analyst jobs around Trichy./)).toBeInTheDocument();
      expect(screen.getAllByText('In your notifications').length).toBeGreaterThan(0);
      expect(screen.getByText('Email on')).toBeInTheDocument();
      expect(screen.getByText('Email off')).toBeInTheDocument();
      expect(screen.getByText('3 matches')).toBeInTheDocument();
      expect(screen.getByText(/Last matched/)).toBeInTheDocument();
      expect(screen.getByText('Paused')).toBeInTheDocument();
      expect(screen.getByText('1 match')).toBeInTheDocument();
      expect(screen.getByText('No matches yet')).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /View matches|See all matching posts/ })).toBeNull(); // a window, not a page
      await userEvent.click(screen.getAllByRole('button', { name: /View matches/ })[0]!);
      expect(openAlertsModal).toHaveBeenCalledWith({ tab: 'matches', ruleId: 'a1' });
      await userEvent.click(screen.getByRole('button', { name: 'See all matching posts' }));
      expect(openAlertsModal).toHaveBeenLastCalledWith({ tab: 'matches', ruleId: undefined });
      expect(screen.getByText(/2 of 5 alerts · 1 by email/)).toBeInTheDocument();
    });

    it('at 5 alerts, creating another is disabled and says why', async () => {
      listAlerts.mockResolvedValue(list([0, 1, 2, 3, 4].map((i) => alert({ id: `a${i}`, name: `Alert ${i}` }))));
      render(<CustomAlertsCard />);
      expect(await screen.findByText(/5 of 5 alerts/)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Create an alert/ })).toBeDisabled();
      expect(screen.getByText(/You have the most alerts allowed \(5\)/)).toBeInTheDocument();
    });

    it('keeps alerts made before the limit fell to 5 and says how many to remove', async () => {
      listAlerts.mockResolvedValue(list([0, 1, 2, 3, 4, 5, 6].map((i) => alert({ id: `a${i}`, name: `Alert ${i}` }))));
      render(<CustomAlertsCard />);
      expect(await screen.findByText(/7 of 5 alerts/)).toBeInTheDocument();
      expect(screen.getAllByText(/Alert \d/).length).toBeGreaterThanOrEqual(7); // every alert still listed
      expect(screen.getByRole('button', { name: /Create an alert/ })).toBeDisabled();
      expect(screen.getByText(/You have 7 alerts from before the limit changed to 5\. They keep working; remove\s*3 to add a new one\./)).toBeInTheDocument();
    });

    it('switches an alert off and deletes one in two steps', async () => {
      listAlerts.mockResolvedValue(list([alert()]));
      render(<CustomAlertsCard />);

      await userEvent.click(await screen.findByRole('switch', { name: 'Jobs for me is on' }));
      expect(updateAlert).toHaveBeenCalledWith('a1', { enabled: false });

      await userEvent.click(screen.getByRole('button', { name: /Delete/ }));
      expect(deleteAlert).not.toHaveBeenCalled();
      await userEvent.click(screen.getByRole('button', { name: 'Confirm delete' }));
      expect(deleteAlert).toHaveBeenCalledWith('a1');
    });

  });

  describe('creating from a sentence', () => {
    it('reads the sentence, shows what it understood and what it could not use, then saves with the sentence kept', async () => {
      await startNew();
      await preview();

      expect(parseAlert).toHaveBeenCalledWith('Data Analyst jobs around Trichy in the last 24 hours');
      const understood = screen.getByLabelText('What we understood');
      expect(within(understood).getByText('New job posts in Trichy, mentioning data, analyst')).toBeInTheDocument();
      expect(screen.getByText(/so a time window is not needed/)).toBeInTheDocument();
      expect(screen.getByLabelText('Alert name')).toHaveValue('Data Analyst jobs around Trichy');
      expect(screen.getByRole('button', { name: 'Job' })).toHaveAttribute('aria-pressed', 'true');

      await userEvent.click(screen.getByRole('button', { name: 'Save alert' }));
      expect(createAlert).toHaveBeenCalledWith({
        name: 'Data Analyst jobs around Trichy',
        conditions: { postTypes: ['job_opening'], place: { cities: ['trichy'] }, keywordsAll: ['data', 'analyst'] },
        bell: true,
        email: false,
        originalQuery: 'Data Analyst jobs around Trichy in the last 24 hours',
      });
      await waitFor(() => expect(listAlerts).toHaveBeenCalledTimes(2));
    });

    it('warns loudly about what is not supported, and still lets the person save the rest', async () => {
      parseAlert.mockResolvedValue(
        parsed({ ignored: [{ text: 'within 50 km', level: 'unsupported', reason: 'Distance matching ("within 50 km") is not available yet.' }] }),
      );
      await startNew();
      await preview('jobs within 50 km of Trichy');

      expect(screen.getByRole('alert')).toHaveTextContent('Distance matching');
      expect(screen.getByRole('button', { name: 'Save alert' })).toBeEnabled();
    });

    it('lets the person correct what was understood before saving', async () => {
      await startNew();
      await preview();

      await userEvent.click(screen.getByRole('button', { name: 'Remove analyst' }));
      await userEvent.click(screen.getByRole('button', { name: 'Remove trichy' }));
      await userEvent.type(screen.getByLabelText('In the city'), 'madurai{Enter}');
      await userEvent.selectOptions(screen.getByLabelText('Add a state'), 'tamil nadu');
      await userEvent.click(screen.getByLabelText('Only organisations I follow'));
      await userEvent.click(screen.getByRole('button', { name: 'Hackathon' }));

      await userEvent.click(screen.getByRole('button', { name: 'Save alert' }));
      expect(createAlert).toHaveBeenCalledWith(
        expect.objectContaining({
          conditions: {
            postTypes: ['job_opening', 'hackathon'],
            place: { cities: ['madurai'], states: ['tamil nadu'] },
            following: true,
            keywordsAll: ['data'],
          },
        }),
      );
    });

    it('always puts matches in the notifications, and email is a separate optional box', async () => {
      await startNew();
      await preview();

      expect(screen.getByText(/Every match is kept in this window for 60 days/)).toBeInTheDocument();
      expect(screen.getByText(/It also appears in your notifications/)).toBeInTheDocument();
      expect(screen.queryByRole('radio')).toBeNull(); // no email-only mode
      const email = screen.getByRole('checkbox', { name: /Also email me these matches/ });
      expect(email).not.toBeChecked();
      await userEvent.click(email);
      await userEvent.click(screen.getByRole('button', { name: 'Save alert' }));
      expect(createAlert).toHaveBeenCalledWith(expect.objectContaining({ bell: true, email: true }));
    });

    it('sends bell true and email false when the box is left alone', async () => {
      await startNew();
      await preview();
      await userEvent.click(screen.getByRole('button', { name: 'Save alert' }));
      expect(createAlert).toHaveBeenCalledWith(expect.objectContaining({ bell: true, email: false }));
    });

    it('shows the reason when the sentence cannot be read, and stays on the sentence', async () => {
      parseAlert.mockRejectedValue(new ApiError('We could not find anything to look for.'));
      await startNew();
      await userEvent.type(screen.getByLabelText('Describe your alert'), 'show me the new posts');
      await userEvent.click(screen.getByRole('button', { name: 'Preview' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('could not find anything');
      expect(screen.getByLabelText('Describe your alert')).toHaveValue('show me the new posts');
    });

    it('will not preview an empty sentence', async () => {
      await startNew();
      expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
    });

    it('lets the person choose the options themselves, and will not save with nothing chosen', async () => {
      await startNew();
      await userEvent.click(screen.getByRole('button', { name: 'Choose the options myself' }));
      await userEvent.click(screen.getByRole('button', { name: 'Save alert' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('Choose at least one condition');
      expect(createAlert).not.toHaveBeenCalled();
    });

    it('shows the server message when it refuses the alert, and keeps what was typed', async () => {
      createAlert.mockRejectedValue(new ApiError('You can have up to 5 alerts. Remove one to add another.'));
      await startNew();
      await preview();
      await userEvent.click(screen.getByRole('button', { name: 'Save alert' }));

      expect(await screen.findByRole('alert')).toHaveTextContent('up to 5 alerts');
      expect(screen.getByRole('button', { name: 'Save alert' })).toBeEnabled();
      expect(screen.getByLabelText('Alert name')).toHaveValue('Data Analyst jobs around Trichy');
    });

    it('goes back to the sentence to read it again', async () => {
      await startNew();
      await preview();
      await userEvent.click(screen.getByRole('button', { name: 'Change my sentence' }));
      expect(screen.getByLabelText('Describe your alert')).toHaveValue('Data Analyst jobs around Trichy in the last 24 hours');
    });
  });

  describe('editing', () => {
    it('opens straight to the conditions, with the original sentence, and saves the changes', async () => {
      listAlerts.mockResolvedValue(
        list([alert({ originalQuery: 'Data Analyst jobs', conditions: { postTypes: ['job_opening'], keywordsAll: ['data'] }, email: true })]),
      );
      render(<CustomAlertsCard />);
      await userEvent.click(await screen.findByRole('button', { name: /Edit/ }));

      expect(screen.getByText(/Data Analyst jobs/)).toBeInTheDocument();
      expect(screen.getByLabelText('Alert name')).toHaveValue('Jobs for me');
      expect(screen.getByRole('checkbox', { name: /Also email me these matches/ })).toBeChecked();
      await userEvent.clear(screen.getByLabelText('Alert name'));
      await userEvent.type(screen.getByLabelText('Alert name'), 'Renamed');
      await userEvent.click(screen.getByRole('button', { name: 'Save alert' }));

      expect(updateAlert).toHaveBeenCalledWith('a1', {
        name: 'Renamed',
        conditions: { postTypes: ['job_opening'], keywordsAll: ['data'] },
        bell: true,
        email: true,
        originalQuery: 'Data Analyst jobs',
      });
    });
  });

  it('says what an alert looks at, and for whom (privacy)', async () => {
    await startNew();
    await preview();
    expect(screen.getByText(/only authors with a public profile who allow it can match/)).toBeInTheDocument();
  });
});
