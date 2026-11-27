# components

Messaging screens and pieces. Mobile first: one column on phones, bottom sheets for menus, a composer that stays above the keyboard.

## What is inside

| Name | What it is |
|---|---|
| `MessagesMenu.tsx` | The bar's Messages button: unread count, and a panel listing all your chats. |
| `ConversationList.tsx` | The list of chats (picture, name, time, last message, unread, request tags). |
| `ChatThread.tsx` | One conversation: header with back button, trust strip, pinned post, request card, messages, composer, and the clear/report/block sheets. |
| `Composer.tsx` | The sticky message box at the bottom of a thread. |
| `MessageButton.tsx` | The profile's Message button and the first-message / request sheet. |
| `MessagingSettingsSheet.tsx` | Who can message me, online status, email alerts, the mentor reply promise. |
| `Sheet.tsx` | Bottom sheet on phones, small dialog on larger screens. |


_Keep this file current when you add, move or remove files here._

Audit fix (2026-11-27): secondary text uses the `muted` token, small copy uses `text-xs`, brand indigo uses `primary`, and offscreen avatars lazy-load.
