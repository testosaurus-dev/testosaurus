import { card, dataTable, scopeLabel } from './console-kit';
import { guardedForm } from './console-form';
import type { GuardedForm } from './console-form';
import { extraSeatLine, freeWithoutSeats, inviteEmailError, inviteFailureText, inviteToast, withInvite } from './console-agent-team-members';
import { confirmAction, focusHeading, mutedLine, pageLoad } from './console-agent-team-parts';
import { plural, shortDate } from './console-issue-model';
import type { ConsoleScreen, ConsoleScreenContext } from './console-screen';
import { el } from './dom';
import { fetchMembers, inviteMember, leaveWorkspace, removeWorkspaceMember } from './members-api';
import type { MembersResponse, WorkspaceMember } from './members-api';
import { AuthError } from './http';
import { button, buttonLink, copyButton, field, meter, pageHeader } from './ui';

const INTRO = 'Invite teammates. Each member uses one seat.';
const FREE_COPY = 'Free includes one seat. Teammates come with Pro or the beta.';

interface PersonRow {
  id: string;
  email: string;
  role: 'owner' | 'member';
  joinedAt: string | null;
  member: WorkspaceMember | null;
}

function personRows(ctx: ConsoleScreenContext, data: MembersResponse): PersonRow[] {
  const owner: PersonRow = { id: 'owner', email: ctx.session.email, role: 'owner', joinedAt: null, member: null };
  const members = data.items
    .filter((item) => item.status === 'active')
    .map((item): PersonRow => ({ id: item.id, email: item.email, role: 'member', joinedAt: item.acceptedAt, member: item }));
  return [owner, ...members];
}

function membersTable(rows: PersonRow[], onRemove: (member: WorkspaceMember, opener: HTMLButtonElement) => void): HTMLElement {
  return dataTable<PersonRow>({
    label: 'team members',
    rows,
    rowKey: (row) => row.id,
    empty: 'No members yet.',
    columns: [
      { key: 'email', label: 'email', cell: (row) => el('span', { class: 'cxu-mono', text: row.email }) },
      { key: 'role', label: 'role', cell: (row) => row.role },
      { key: 'joined', label: 'joined', cell: (row) => (row.joinedAt ? shortDate(row.joinedAt) : '') },
      {
        key: 'action',
        label: '',
        align: 'end',
        cell: (row) => {
          if (!row.member) return '';
          const member = row.member;
          const remove = button({ label: 'remove', variant: 'danger', size: 'dense' });
          remove.setAttribute('aria-label', `remove ${member.email}`);
          remove.addEventListener('click', () => onRemove(member, remove));
          return remove;
        }
      }
    ]
  });
}

interface InviteActions {
  onRevoke: (member: WorkspaceMember, opener: HTMLButtonElement) => void;
  onReinvite: (member: WorkspaceMember, opener: HTMLButtonElement) => void;
}

function pendingList(items: WorkspaceMember[], actions: InviteActions, onCopyFailed: (url: string) => void): HTMLElement | null {
  const pending = items.filter((item) => item.status === 'invited' || item.status === 'expired');
  if (pending.length === 0) return null;
  const list = el('ul', { class: 'cxu-team-invites', 'aria-label': 'pending invites' });
  for (const invite of pending) {
    const expired = invite.status === 'expired';
    const row = el('li', { class: 'cxu-team-invite' });
    row.dataset.invite = invite.id;
    const label = el('span', { class: 'cxu-team-invite-text' }, [el('span', { class: 'cxu-mono', text: invite.email })]);
    label.append(' · ', el('span', { class: 'cxu-nowrap', text: expired ? 'invite expired' : `invited ${shortDate(invite.invitedAt)}` }));
    const buttons = el('span', { class: 'cxu-team-invite-actions' });
    if (expired) {
      const again = button({ label: 're-invite', variant: 'secondary', size: 'dense' });
      again.addEventListener('click', () => actions.onReinvite(invite, again));
      buttons.append(again);
    } else if (invite.inviteUrl) {
      const url = invite.inviteUrl;
      buttons.append(copyButton({ label: 'copy invite link', text: url, size: 'dense', onFailed: () => onCopyFailed(url) }).root);
    }
    const revoke = button({ label: 'revoke', variant: 'danger', size: 'dense' });
    revoke.setAttribute('aria-label', `revoke the invite for ${invite.email}`);
    revoke.addEventListener('click', () => actions.onRevoke(invite, revoke));
    buttons.append(revoke);
    row.append(label, buttons);
    list.append(row);
  }
  return list;
}

function ownerView(ctx: ConsoleScreenContext, root: HTMLElement): void {
  const body = el('div', { class: 'cxu-team-body' });
  root.append(body);
  let data: MembersResponse | null = null;
  let inviteForm: GuardedForm | null = null;

  const buildInviteForm = (): GuardedForm => {
    const email = field({ id: 'cxu-invite-email', label: 'email', type: 'email', autocomplete: 'off', validate: inviteEmailError });
    const submit = button({ label: 'invite', variant: 'primary', type: 'submit' });
    return guardedForm({
      fields: [email],
      submit,
      successText: null,
      failureText: inviteFailureText,
      onAuthError: () => ctx.onAuthError(),
      ariaLabel: 'invite a teammate',
      onSubmit: async (values) => {
        const address = values['cxu-invite-email'].trim();
        const created = await inviteMember(address);
        if (!ctx.isCurrent() || data === null) return;
        const next = withInvite(data.items, created);
        data = { items: next.items, seats: { ...data.seats, occupied: data.seats.occupied + (next.added ? 1 : 0) } };
        email.input.value = '';
        render();
        email.input.focus({ preventScroll: true });
        ctx.toast(inviteToast(created, address), 'done');
      }
    });
  };

  const removePerson = (member: WorkspaceMember, opener: HTMLButtonElement, pending: boolean): void => {
    confirmAction({
      ctx,
      opener,
      eyebrow: pending ? 'revoke invite' : 'remove member',
      title: pending ? `Revoke the invite for ${member.email}?` : `Remove ${member.email}?`,
      body: pending ? 'The invite link stops working.' : 'They lose access to every app in this workspace at once.',
      confirm: pending ? 'revoke invite' : 'remove',
      failure: pending ? "Couldn't revoke this invite. Try again." : "Couldn't remove this person. Try again.",
      run: () => removeWorkspaceMember(member.id),
      then: async () => {
        await load.reload();
        if (ctx.isCurrent()) focusHeading(body.querySelector('#cxu-team-members'));
        if (ctx.isCurrent()) ctx.toast(pending ? `invite for ${member.email} revoked` : `${member.email} removed`, 'done');
      }
    });
  };

  const reinvite = (member: WorkspaceMember, opener: HTMLButtonElement): void => {
    if (opener.getAttribute('aria-busy') === 'true') return;
    opener.setAttribute('aria-busy', 'true');
    void (async () => {
      try {
        const created = await inviteMember(member.email);
        if (!ctx.isCurrent() || data === null) return;
        data = { ...data, items: withInvite(data.items, created).items };
        render();
        ctx.toast(inviteToast(created, member.email), 'done');
      } catch (error) {
        opener.removeAttribute('aria-busy');
        if (error instanceof AuthError) {
          ctx.onAuthError();
          return;
        }
        ctx.toast(inviteFailureText(error), 'error');
      }
    })();
  };

  const render = (): void => {
    if (data === null) return;
    const { seats } = data;
    const free = freeWithoutSeats(seats);
    const members = [membersTable(personRows(ctx, data), (member, opener) => removePerson(member, opener, false))];
    const pending = pendingList(data.items, { onRevoke: (member, opener) => removePerson(member, opener, true), onReinvite: reinvite }, (url) => ctx.toast(`Copy this invite link and send it yourself: ${url}`, 'error'));
    if (pending) members.push(pending);
    const seatNodes: Node[] = [];
    if (!free) {
      if (seats.included >= 0) seatNodes.push(meter({ label: 'seats', value: seats.occupied, max: seats.included, valueText: `${seats.occupied} of ${seats.included}` }));
      else seatNodes.push(mutedLine(`${plural(seats.occupied, 'seat')} in use`));
      const extra = extraSeatLine(seats);
      if (extra) seatNodes.push(mutedLine(extra));
    }
    const inviteChildren: Node[] = [];
    if (free) {
      const plans = buttonLink({ label: 'see plans', href: ctx.href({ page: 'settings', section: 'billing' }), variant: 'primary' });
      plans.setAttribute('data-cx-nav', '');
      inviteChildren.push(mutedLine(FREE_COPY), el('div', { class: 'cxu-team-plans' }, [plans]));
    } else {
      inviteForm = inviteForm ?? buildInviteForm();
      inviteChildren.push(inviteForm.root);
    }
    const nodes: Node[] = [];
    if (!free) nodes.push(mutedLine(INTRO, 'cxu-team-intro'));
    nodes.push(
      card({ heading: 'Members', level: 2, id: 'cxu-team-members', children: [...seatNodes, ...members] }),
      card({ heading: free ? 'Teammates' : 'Invite a teammate', level: 2, id: 'cxu-team-invite', children: inviteChildren })
    );
    body.replaceChildren(...nodes);
  };

  const load = pageLoad<MembersResponse>({
    ctx,
    container: body,
    loadingLabel: 'Loading your team',
    failureText: "Couldn't load your team.",
    load: () => fetchMembers(),
    render: (next) => {
      data = next;
      render();
    }
  });
  void load.controller.run();
}

function memberView(ctx: ConsoleScreenContext, root: HTMLElement): void {
  const ownerEmail = ctx.access()?.ownerEmail ?? null;
  const managed = ownerEmail ? `${ownerEmail} manages this workspace.` : 'The workspace owner manages this workspace.';
  const leave = button({ label: 'leave workspace', variant: 'danger' });
  leave.addEventListener('click', () => {
    confirmAction({
      ctx,
      opener: leave,
      eyebrow: 'leave workspace',
      title: 'Leave this workspace?',
      body: 'You lose access to every app in this workspace.',
      confirm: 'leave workspace',
      failure: "Couldn't leave this workspace. Try again.",
      run: () => leaveWorkspace(),
      then: () => window.location.assign('/dashboard/')
    });
  });
  root.append(
    card({ heading: 'Team', level: 2, id: 'cxu-team-managed', children: [mutedLine(managed)] }),
    card({ heading: 'Leave workspace', level: 2, id: 'cxu-team-leave', tone: 'danger', children: [mutedLine('You lose access to every app in this workspace.'), el('div', { class: 'cxu-team-leave-action' }, [leave])] })
  );
}

export const teamScreen: ConsoleScreen = {
  needsProject: false,
  mount(ctx) {
    const root = el('div', { class: 'cx-page cxu-page cxu-team' }, [pageHeader({ title: 'team', scope: scopeLabel('account', null) })]);
    ctx.screen.replaceChildren(root);
    if (ctx.isMember()) memberView(ctx, root);
    else ownerView(ctx, root);
  }
};

