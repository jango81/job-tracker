import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { useLocation, useNavigate } from 'react-router';
import { type AuthMode, useAuthenticate } from '../model/useAuthenticate';
import { Button, FormField } from '@/shared/ui';
import { getReturnTarget } from '../lib/return-path';
import {
  describeAuthFailure,
  logUnexpectedAuthFailure,
} from '../model/auth-errors';
import {
  createAuthFormSchema,
  type AuthFormValues,
} from '../model/auth-form.schema';
import { AuthAlert } from './AuthAlert';
import styles from './AuthForm.module.css';

export interface AuthFormProps {
  mode: AuthMode;
}

const CTA: Record<AuthMode, string> = {
  'sign-in': 'Sign in',
  'sign-up': 'Create account',
};

/**
 * The sign-in or sign-up form. One instance per mode (the page keys it by mode), so each tab
 * starts empty. Values stay in the form after a failed request.
 */
export function AuthForm({ mode }: AuthFormProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const authenticate = useAuthenticate(mode);
  const schema = useMemo(() => createAuthFormSchema(mode), [mode]);
  const form = useForm<AuthFormValues>({
    resolver: zodResolver(schema),
    mode: 'onSubmit',
    reValidateMode: 'onChange',
    shouldFocusError: true,
    defaultValues: { email: '', password: '' },
  });
  const { errors } = form.formState;

  const submit = form.handleSubmit((values) => {
    authenticate.mutate(values, {
      onSuccess: () => {
        void navigate(getReturnTarget(location.state), { replace: true });
      },
      onError: (error) => {
        logUnexpectedAuthFailure(error, mode);
        const failure = describeAuthFailure(error, mode);
        if (failure.kind === 'fields') {
          for (const field of failure.fields) {
            form.setError(field.name, {
              type: 'server',
              message: field.message,
            });
          }
          const first = failure.fields[0];
          if (first) {
            form.setFocus(first.name);
          }
        }
      },
    });
  });

  // Derived during render: the alert always matches the current mutation error.
  const failure = authenticate.isError
    ? describeAuthFailure(authenticate.error, mode)
    : null;

  return (
    <>
      {failure?.kind === 'alert' ? (
        <AuthAlert title={failure.title} text={failure.text} />
      ) : null}
      <form className={styles.form} noValidate onSubmit={submit}>
        <FormField label="Email" error={errors.email?.message}>
          {(props) => (
            <input
              {...props}
              {...form.register('email')}
              type="email"
              inputMode="email"
              autoComplete="email"
              spellCheck={false}
            />
          )}
        </FormField>
        <FormField
          label="Password"
          hint={mode === 'sign-up' ? 'At least 8 characters.' : undefined}
          error={errors.password?.message}
        >
          {(props) => (
            <input
              {...props}
              {...form.register('password')}
              type="password"
              autoComplete={
                mode === 'sign-in' ? 'current-password' : 'new-password'
              }
            />
          )}
        </FormField>
        <Button
          type="submit"
          className={styles.submit}
          loading={authenticate.isPending}
        >
          {CTA[mode]}
        </Button>
      </form>
    </>
  );
}
