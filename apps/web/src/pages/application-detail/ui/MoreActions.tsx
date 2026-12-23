import { MoreHorizontal, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Application } from '@/entities/application';
import { Button, DropdownMenu, DropdownMenuItem } from '@/shared/ui';
import { focusMainContent } from '@/widgets/app-shell';
import { useDeleteApplication } from '../model/use-delete-application';
import { DeleteApplicationDialog } from './DeleteApplicationDialog';
import styles from './MoreActions.module.css';

export interface MoreActionsProps {
  application: Application;
}

/**
 * The More actions menu of the detail page. Its one item, Delete, opens the confirmation dialog. The
 * menu hands the focus to the dialog instead of its trigger; when the dialog closes, the focus goes
 * back to the More actions button, or to the page when the application was deleted.
 */
export function MoreActions({ application }: MoreActionsProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  // Set when the Delete item opens the dialog: the menu must not take the focus back then.
  const openingDialog = useRef(false);
  const deletion = useDeleteApplication({
    id: application.id,
    company: application.company,
  });

  return (
    <>
      <DropdownMenu
        align="end"
        onCloseAutoFocus={(event) => {
          if (!openingDialog.current) return;
          openingDialog.current = false;
          event.preventDefault();
        }}
        trigger={
          <Button
            ref={triggerRef}
            variant="secondary"
            aria-label="More actions"
            className={styles.trigger}
          >
            <MoreHorizontal aria-hidden="true" size={18} />
          </Button>
        }
      >
        <DropdownMenuItem
          tone="danger"
          icon={<Trash2 size={16} />}
          onSelect={() => {
            openingDialog.current = true;
            setDialogOpen(true);
          }}
        >
          Delete
        </DropdownMenuItem>
      </DropdownMenu>
      <DeleteApplicationDialog
        open={dialogOpen}
        role={application.role}
        company={application.company}
        locked={deletion.locked}
        failure={deletion.failure}
        onClose={() => {
          // The one place every close goes through: Escape, outside, the close button and Cancel.
          if (!deletion.isBusy()) setDialogOpen(false);
        }}
        onConfirm={deletion.remove}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          // The trigger is gone when the page left or the header was replaced (a delete whose reload found
          // the application gone): the focus goes to the page content then, not to the body.
          const trigger = triggerRef.current;
          if (
            deletion.wasDeleted() ||
            trigger === null ||
            !trigger.isConnected
          ) {
            focusMainContent();
            return;
          }
          trigger.focus();
        }}
      />
    </>
  );
}
