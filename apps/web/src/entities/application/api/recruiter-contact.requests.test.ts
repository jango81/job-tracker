import { http, HttpResponse } from 'msw';
import { describe, expect, it } from 'vitest';
import { ContractError } from '@/shared/api';
import {
  buildContact,
  createContactSucceeds,
  CONTACTS_URL,
  deleteContactSucceeds,
  updateContactSucceeds,
} from '../../../../test/msw/handlers/application';
import { server } from '../../../../test/msw/server';
import {
  createRecruiterContact,
  deleteRecruiterContact,
  updateRecruiterContact,
} from './recruiter-contact.requests';

const APPLICATION_ID = '5c7e9f2a-1b3d-4e6f-8a9b-0c1d2e3f4a5b';
const CONTACT_ID = '3c8f2a1e-6d4b-4f7a-9e2c-5b1d0a9f8e7d';

interface SeenRequest {
  path: string;
  body: unknown;
}

describe('createRecruiterContact', () => {
  it('posts the fields to the contacts of the application and returns the new contact', async () => {
    const seen: SeenRequest[] = [];
    const contact = buildContact({ id: CONTACT_ID, name: 'Jane Recruiter' });
    server.use(
      createContactSucceeds(contact, async (request) => {
        seen.push({
          path: new URL(request.url).pathname,
          body: await request.json(),
        });
      }),
    );

    const created = await createRecruiterContact(APPLICATION_ID, {
      name: 'Jane Recruiter',
      email: null,
      phone: null,
      profileUrl: null,
      note: null,
    });

    expect(seen).toEqual([
      {
        path: `/api/v1/applications/${APPLICATION_ID}/contacts`,
        body: {
          name: 'Jane Recruiter',
          email: null,
          phone: null,
          profileUrl: null,
          note: null,
        },
      },
    ]);
    expect(created).toEqual(contact);
  });

  it('encodes the application id in the path', async () => {
    const paths: string[] = [];
    server.use(
      createContactSucceeds(buildContact(), (request) => {
        paths.push(new URL(request.url).pathname);
      }),
    );

    await createRecruiterContact('one/two', {
      name: 'Jane',
      email: null,
      phone: null,
      profileUrl: null,
      note: null,
    });

    expect(paths).toEqual(['/api/v1/applications/one%2Ftwo/contacts']);
  });

  it('fails with a ContractError when the answer is not a contact', async () => {
    server.use(
      http.post(CONTACTS_URL, () =>
        HttpResponse.json({ ...buildContact(), email: 42 }, { status: 201 }),
      ),
    );

    await expect(
      createRecruiterContact(APPLICATION_ID, {
        name: 'Jane',
        email: null,
        phone: null,
        profileUrl: null,
        note: null,
      }),
    ).rejects.toBeInstanceOf(ContractError);
  });
});

describe('updateRecruiterContact', () => {
  it('patches only the sent fields, sending null to clear one', async () => {
    const seen: SeenRequest[] = [];
    server.use(
      updateContactSucceeds(
        buildContact({ id: CONTACT_ID }),
        async (request) => {
          seen.push({
            path: new URL(request.url).pathname,
            body: await request.json(),
          });
        },
      ),
    );

    await updateRecruiterContact(APPLICATION_ID, CONTACT_ID, { note: null });

    expect(seen).toEqual([
      {
        path: `/api/v1/applications/${APPLICATION_ID}/contacts/${CONTACT_ID}`,
        body: { note: null },
      },
    ]);
  });

  it('encodes both ids in the path', async () => {
    const paths: string[] = [];
    server.use(
      updateContactSucceeds(buildContact(), (request) => {
        paths.push(new URL(request.url).pathname);
      }),
    );

    await updateRecruiterContact('app/1', 'contact/2', { name: 'Jane' });

    expect(paths).toEqual([
      '/api/v1/applications/app%2F1/contacts/contact%2F2',
    ]);
  });
});

describe('deleteRecruiterContact', () => {
  it('deletes the contact by both ids and resolves without a body', async () => {
    const paths: string[] = [];
    server.use(
      deleteContactSucceeds((request) => {
        paths.push(new URL(request.url).pathname);
      }),
    );

    await expect(
      deleteRecruiterContact('app/1', 'contact/2'),
    ).resolves.toBeUndefined();

    expect(paths).toEqual([
      '/api/v1/applications/app%2F1/contacts/contact%2F2',
    ]);
  });
});
