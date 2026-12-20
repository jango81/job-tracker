import { useLocation } from 'react-router';
import { boardPathForStage, readFormStage } from '../model/form-stage';
import { ApplicationForm, type ApplicationFormMode } from './ApplicationForm';

export interface ApplicationFormPageProps {
  mode: ApplicationFormMode;
}

/**
 * The application form page. Close and Cancel return to the board. A new application returns to the
 * stage it was opened for; an edit has no stage to keep until the application is loaded.
 */
export function ApplicationFormPage({ mode }: ApplicationFormPageProps) {
  const { search } = useLocation();
  const exitTo =
    mode === 'create' ? boardPathForStage(readFormStage(search)) : '/';

  return <ApplicationForm mode={mode} exitTo={exitTo} />;
}
