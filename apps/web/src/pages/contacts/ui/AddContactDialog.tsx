import { Plus } from 'lucide-react';
import { useRef } from 'react';
import { Button, Dialog } from '@/shared/ui';
import { ApplicationPicker } from './ApplicationPicker';

/**
 * The "Add contact" button of the contacts page. Contacts are created on the application's page, so
 * the dialog lists the applications to choose from; each one links to its page.
 */
export function AddContactDialog() {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <Dialog
      title="Choose an application"
      description="Contacts are added on the application page."
      initialFocusRef={inputRef}
      trigger={
        <Button>
          <Plus size={16} strokeWidth={2.4} aria-hidden="true" />
          Add contact
        </Button>
      }
    >
      <ApplicationPicker inputRef={inputRef} />
    </Dialog>
  );
}
