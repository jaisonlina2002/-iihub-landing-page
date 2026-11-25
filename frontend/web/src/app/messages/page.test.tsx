import { act, render, screen } from '@testing-library/react';

import MessagesPage from './page';

let search = '';
const push = jest.fn();
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
  useSearchParams: () => new URLSearchParams(search),
  usePathname: () => '/messages',
}));
jest.mock('@/shared/layout/AppShell', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock('@/features/messaging/components/ChatThread', () => ({
  __esModule: true,
  default: ({ conversationId }: { conversationId: string }) => <div data-testid="thread">{conversationId}</div>,
}));
jest.mock('@/features/messaging/hooks/useChatSocket', () => ({ useChatSocket: () => undefined }));
const fetchInbox = jest.fn();
jest.mock('@/features/messaging/api/messaging', () => ({
  ...jest.requireActual('@/features/messaging/api/messaging'),
  fetchInbox: (...a: unknown[]) => fetchInbox(...a),
  heartbeat: jest.fn().mockResolvedValue(undefined),
}));

const item = {
  id: 'c1',
  state: 'open',
  purpose: null,
  requestToMe: false,
  other: { id: 'u2', name: 'Riya Sharma', username: 'riya', avatarUrl: null, deleted: false },
  lastMessage: { body: 'See you Friday', mine: false, kind: 'text', at: '2026-11-24T09:00:00.000Z' },
  unread: 0,
  lastMessageAt: '2026-11-24T09:00:00.000Z',
};

async function renderPage() {
  render(<MessagesPage />);
  await act(async () => undefined);
}

describe('/messages: one column on phones, side by side from md up', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchInbox.mockResolvedValue({ items: [item], nextCursor: null });
  });

  it('without a chat open: the list fills a phone screen, the thread pane is desktop-only', async () => {
    search = '';
    await renderPage();
    const list = screen.getByRole('region', { name: 'Conversations' });
    const thread = screen.getByRole('region', { name: 'Conversation' });
    expect(list.className).toMatch(/(^|\s)flex(\s|$)/);
    expect(list.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(thread.className).toMatch(/hidden md:flex/);
    expect(screen.getByRole('link', { name: /Riya Sharma/ })).toHaveAttribute('href', '/messages?c=c1');
  });

  it('with a chat open: the thread fills a phone screen, the list shows only from md up', async () => {
    search = 'c=c1';
    await renderPage();
    expect(screen.getByRole('region', { name: 'Conversations' }).className).toMatch(/hidden md:flex/);
    expect(screen.getByRole('region', { name: 'Conversation' }).className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(screen.getByTestId('thread')).toHaveTextContent('c1');
  });

  it('the page is the screen height below the header and never scrolls sideways', async () => {
    search = '';
    const { container } = render(<MessagesPage />);
    await act(async () => undefined);
    const root = container.firstElementChild as HTMLElement;
    expect(root.className).toMatch(/h-\[calc\(100dvh-63px\)\]/);
    expect(root.className).toMatch(/overflow-hidden/);
  });
});
