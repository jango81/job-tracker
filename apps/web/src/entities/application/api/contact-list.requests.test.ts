import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ContractError } from '@/shared/api';
import {
  buildContactList,
  buildContactListItem,
  CONTACT_LIST_URL,
  contactsReturns,
} from '../../../../test/msw/handlers/contacts';
import { server } from '../../../../test/msw/server';
import { fetchContacts } from './contact-list.requests';

describe('fetchContacts', () => {
  it('gets the contacts of the user from the contacts path and returns the list', async () => {
    const seenPaths: string[] = [];
    const list = buildContactList([
      buildContactListItem({
        name: 'Jane Recruiter',
        application: { company: 'Lumo Health', role: 'Frontend Engineer' },
      }),
    ]);
    server.use(
      contactsReturns(list, (request) => {
        seenPaths.push(new URL(request.url).pathname);
      }),
    );

    const contacts = await fetchContacts();

    expect(seenPaths).toEqual([CONTACT_LIST_URL]);
    expect(contacts).toEqual(list);
  });

  it('keeps the order of the answer, so the oldest contact stays first', async () => {
    const first = buildContactListItem({ name: 'First Contact' });
    const second = buildContactListItem({ name: 'Second Contact' });
    server.use(contactsReturns(buildContactList([first, second])));

    const contacts = await fetchContacts();

    expect(contacts.items.map((item) => item.name)).toEqual([
      'First Contact',
      'Second Contact',
    ]);
  });

  it('fails with a ContractError when an item has no application', async () => {
    // JSON.stringify drops the undefined key, so the item arrives without its application.
    const item = { ...buildContactListItem(), application: undefined };
    server.use(
      http.get(CONTACT_LIST_URL, () => HttpResponse.json({ items: [item] })),
    );

    await expect(fetchContacts()).rejects.toBeInstanceOf(ContractError);
  });

  it('fails with a ContractError when an application has a stage the client does not know', async () => {
    const item = buildContactListItem();
    const unknownStage = {
      ...item,
      application: { ...item.application, status: 'archived' },
    };
    server.use(
      http.get(CONTACT_LIST_URL, () =>
        HttpResponse.json({ items: [unknownStage] }),
      ),
    );

    await expect(fetchContacts()).rejects.toBeInstanceOf(ContractError);
  });
});
