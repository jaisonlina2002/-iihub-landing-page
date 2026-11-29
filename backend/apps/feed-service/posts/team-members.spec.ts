import { publicDetails } from './feed.service';
import { publicTeamMembers, sanitiseTeamMembers, TEAM_MEMBERS_MAX, TeamMembersError } from './team-members';

const ID = '11111111-2222-4333-8444-555555555555';

describe('team members', () => {
  it('keeps platform members by account id and outside people by their own details', () => {
    const list = sanitiseTeamMembers(
      JSON.stringify([
        { userId: ID, name: 'typed name is replaced on save' },
        { name: '  Dr. R.  Kumar ', organisation: 'IISc', role: 'Advisor', email: 'R.Kumar@IISc.ac.in' },
      ]),
    );
    expect(list).toEqual([
      { userId: ID, name: 'typed name is replaced on save' },
      { name: 'Dr. R. Kumar', organisation: 'IISc', role: 'Advisor', email: 'r.kumar@iisc.ac.in' },
    ]);
  });

  it('drops duplicates: the same account twice, or the same outside person twice', () => {
    const list = sanitiseTeamMembers(
      JSON.stringify([
        { userId: ID, name: 'A' },
        { userId: ID.toUpperCase(), name: 'A' },
        { name: 'Meera Iyer' },
        { name: 'meera iyer' },
        { name: 'Ravi', email: 'ravi@example.com' },
        { name: 'Ravi K', email: 'RAVI@example.com' },
      ]),
    );
    expect(list.map((m) => m.name)).toEqual(['A', 'Meera Iyer', 'Ravi']);
  });

  it('refuses a missing name, a bad email, a fake account id and an oversized team', () => {
    expect(() => sanitiseTeamMembers(JSON.stringify([{ name: ' ' }]))).toThrow(TeamMembersError);
    expect(() => sanitiseTeamMembers(JSON.stringify([{ name: 'Ravi', email: 'not-an-email' }]))).toThrow('valid email');
    expect(() => sanitiseTeamMembers(JSON.stringify([{ userId: 'u1', name: 'X' }]))).toThrow('not found');
    const big = Array.from({ length: TEAM_MEMBERS_MAX + 1 }, (_, i) => ({ name: `P${i}` }));
    expect(() => sanitiseTeamMembers(JSON.stringify(big))).toThrow(`at most ${TEAM_MEMBERS_MAX}`);
    expect(() => sanitiseTeamMembers('[not json')).toThrow(TeamMembersError);
  });

  it('shows the public names, roles and usernames only: never an email or an account id', () => {
    const stored = JSON.stringify([
      { userId: ID, name: 'Asha Rao', username: 'asha' },
      { name: 'Ravi', role: 'Advisor', organisation: 'IISc', email: 'ravi@example.com' },
    ]);
    const shown = JSON.parse(publicTeamMembers(stored));
    expect(shown).toEqual([
      { name: 'Asha Rao', username: 'asha' },
      { name: 'Ravi', role: 'Advisor', organisation: 'IISc' },
    ]);
    expect(JSON.stringify(shown)).not.toContain('ravi@example.com');
    expect(JSON.stringify(shown)).not.toContain(ID);
  });

  it('reaches the feed whole (not cut at 300 characters) and without emails', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ name: `Member number ${i}`, email: `m${i}@example.com` }));
    const details = publicDetails({ teamMembers: JSON.stringify(many), institution: 'IIT Madras' });
    const shown = JSON.parse(details.teamMembers);
    expect(shown).toHaveLength(12);
    expect(details.teamMembers).not.toContain('@example.com');
    expect(details.institution).toBe('IIT Madras');
  });

  it('leaves an older plain-text team line as it was', () => {
    expect(publicDetails({ teamMembers: 'Rohan Sharma (Firmware), Vikram' }).teamMembers).toBe('Rohan Sharma (Firmware), Vikram');
  });
});
