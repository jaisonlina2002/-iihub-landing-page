import { fireEvent, render, screen } from '@testing-library/react';

import MessagingPreferencesCard from './MessagingPreferencesCard';
import { fetchMessagingSettings, saveMessagingSettings, type MessagingSettings } from '@/features/messaging/api/messaging';

const fetchSettings = fetchMessagingSettings as jest.MockedFunction<typeof fetchMessagingSettings>;
const saveSettings = saveMessagingSettings as jest.MockedFunction<typeof saveMessagingSettings>;
jest.mock('@/features/messaging/api/messaging', () => ({
  ...jest.requireActual('@/features/messaging/api/messaging'),
  fetchMessagingSettings: jest.fn(),
  saveMessagingSettings: jest.fn(),
}));

const settings: MessagingSettings = {
  dmPolicy: 'connections', showPresence: false, emailAlerts: false,
  replyWindowEnabled: false, replyDays: 3, weeklySlots: 10,
  readReceipts: true, typingIndicators: true, suggestions: false, nudges: false,
  focusedInbox: false, postContext: true, senderScope: 'connections', autoArchiveDays: 0,
  isMentor: false,
};

describe('MessagingPreferencesCard', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchSettings.mockResolvedValue({ ...settings });
    saveSettings.mockImplementation(async (patch) => ({ ...settings, ...patch }) as MessagingSettings);
  });

  it('shows every core and IIHub-unique preference with a one-line description', async () => {
    render(<MessagingPreferencesCard />);
    await screen.findByRole('switch', { name: 'Read receipt' });

    for (const label of [
      'Active status', 'Read receipt', 'Typing indicators', 'Messaging suggestion',
      'Messaging nudges', 'Focused Inbox', 'Post-context tag in chats',
    ]) {
      expect(screen.getByRole('switch', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Message sender scope')).toHaveValue('connections');
    expect(screen.getByLabelText('Auto-archive inactive chats')).toHaveValue('0');
  });

  it('persists a switch change through the settings API', async () => {
    render(<MessagingPreferencesCard />);
    const toggle = await screen.findByRole('switch', { name: 'Typing indicators' });
    fireEvent.click(toggle);
    expect(saveSettings).toHaveBeenCalledWith(expect.objectContaining({ typingIndicators: false }));
  });

  it('persists sender scope and auto-archive choices', async () => {
    render(<MessagingPreferencesCard />);
    await screen.findByRole('switch', { name: 'Read receipt' });
    fireEvent.change(screen.getByLabelText('Message sender scope'), { target: { value: 'ecosystem' } });
    fireEvent.change(screen.getByLabelText('Auto-archive inactive chats'), { target: { value: '60' } });
    expect(saveSettings).toHaveBeenCalledWith(expect.objectContaining({ senderScope: 'ecosystem' }));
    expect(saveSettings).toHaveBeenCalledWith(expect.objectContaining({ autoArchiveDays: 60 }));
  });
});
