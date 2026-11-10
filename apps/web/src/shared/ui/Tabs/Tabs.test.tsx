import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Tabs, TabsContent, TabsList, TabsTrigger } from './Tabs';

function renderTabs() {
  return render(
    <Tabs defaultValue="sign-in">
      <TabsList aria-label="Account">
        <TabsTrigger value="sign-in">Sign in</TabsTrigger>
        <TabsTrigger value="sign-up">Create account</TabsTrigger>
      </TabsList>
      <TabsContent value="sign-in">Sign in form</TabsContent>
      <TabsContent value="sign-up">Create account form</TabsContent>
    </Tabs>,
  );
}

describe('Tabs', () => {
  it('shows the panel of the default tab', () => {
    renderTabs();

    expect(
      screen.getByRole('tablist', { name: 'Account' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Sign in' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('tabpanel', { name: 'Sign in' })).toHaveTextContent(
      'Sign in form',
    );
  });

  it('moves between tabs with the arrow keys and shows the matching panel', async () => {
    const user = userEvent.setup();
    renderTabs();

    await user.tab();
    expect(screen.getByRole('tab', { name: 'Sign in' })).toHaveFocus();
    await user.keyboard('{ArrowRight}');

    expect(screen.getByRole('tab', { name: 'Create account' })).toHaveFocus();
    expect(
      screen.getByRole('tabpanel', { name: 'Create account' }),
    ).toHaveTextContent('Create account form');
    expect(screen.queryByText('Sign in form')).not.toBeInTheDocument();
  });

  it('switches the panel when a tab is clicked', async () => {
    const user = userEvent.setup();
    renderTabs();

    await user.click(screen.getByRole('tab', { name: 'Create account' }));

    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'Create account form',
    );
  });
});
