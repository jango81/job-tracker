import { useLocation } from 'react-router';
import { boardPathForStage, readFormStage } from '../model/form-stage';
import { ApplicationForm } from './ApplicationForm';
import {
  ApplicationFormHeader,
  type ApplicationFormMode,
} from './ApplicationFormHeader';
import { ApplicationFormLayout } from './ApplicationFormLayout';

export interface ApplicationFormPageProps {
  mode: ApplicationFormMode;
}

/**
 * The application form page. Close and Cancel return to the board. A new application returns to the
 * stage it was opened for; an edit has no stage to keep until the application is loaded. An edit
 * renders the frame only until its fields are loaded.
 */
export function ApplicationFormPage({ mode }: ApplicationFormPageProps) {
  const { search } = useLocation();
  const stage = readFormStage(search);
  const exitTo = mode === 'create' ? boardPathForStage(stage) : '/';

  return (
    <ApplicationFormLayout>
      <ApplicationFormHeader mode={mode} exitTo={exitTo} />
      {mode === 'create' ? (
        <ApplicationForm stage={stage} exitTo={exitTo} />
      ) : null}
    </ApplicationFormLayout>
  );
}
