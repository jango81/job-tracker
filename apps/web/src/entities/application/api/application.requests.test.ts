import { describe, expect, it } from 'vitest';
import {
  deleteApplication,
  fetchApplication,
  updateApplication,
} from './application.requests';
import {
  applicationReturns,
  buildApplication,
  deleteSucceeds,
  updateSucceeds,
} from '../../../../test/msw/handlers/application';
import { server } from '../../../../test/msw/server';

const BODY = {
  company: 'Lumo Health',
  role: 'Software Engineer',
  vacancyUrl: null,
  nextStepAt: null,
  nextStepLabel: null,
  notes: null,
};

describe('application request paths', () => {
  it('encodes the id in the GET path, so a value cannot change the route', async () => {
    const paths: string[] = [];
    server.use(
      applicationReturns(buildApplication(), (request) => {
        paths.push(new URL(request.url).pathname);
      }),
    );

    await fetchApplication('a%2Fb/../boards?x=1');

    expect(paths).toEqual([
      '/api/v1/applications/a%252Fb%2F..%2Fboards%3Fx%3D1',
    ]);
  });

  it('encodes the id in the PATCH path', async () => {
    const paths: string[] = [];
    server.use(
      updateSucceeds(buildApplication(), (request) => {
        paths.push(new URL(request.url).pathname);
      }),
    );

    await updateApplication('one/two', BODY);

    expect(paths).toEqual(['/api/v1/applications/one%2Ftwo']);
  });

  it('encodes the id in the DELETE path, and resolves without a body', async () => {
    const paths: string[] = [];
    server.use(
      deleteSucceeds((request) => {
        paths.push(new URL(request.url).pathname);
      }),
    );

    await expect(deleteApplication('one/two')).resolves.toBeUndefined();

    expect(paths).toEqual(['/api/v1/applications/one%2Ftwo']);
  });
});
