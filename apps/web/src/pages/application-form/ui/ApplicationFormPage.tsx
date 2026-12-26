import { useLocation, useParams } from 'react-router';
import { boardPathForStage } from '@/entities/application';
import { readFormStage } from '../model/form-stage';
import { ApplicationForm } from './ApplicationForm';
import {
  ApplicationFormHeader,
  type ApplicationFormMode,
} from './ApplicationFormHeader';
import { ApplicationFormLayout } from './ApplicationFormLayout';
import { EditApplicationLoader } from './EditApplicationLoader';

export interface ApplicationFormPageProps {
  mode: ApplicationFormMode;
}

/**
 * The application form page. Close and Cancel return to the board. A new application returns to the
 * stage it was opened for; an edit returns to the stage of the application once it is loaded.
 */
export function ApplicationFormPage({ mode }: ApplicationFormPageProps) {
  const { search } = useLocation();
  const { id = '' } = useParams();

  if (mode === 'edit') {
    return <EditApplicationLoader id={id} />;
  }

  const stage = readFormStage(search);
  const exitTo = boardPathForStage(stage);
  return (
    <ApplicationFormLayout>
      <ApplicationFormHeader mode="create" exitTo={exitTo} />
      <ApplicationForm mode="create" stage={stage} exitTo={exitTo} />
    </ApplicationFormLayout>
  );
}
