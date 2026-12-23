import { useParams } from 'react-router';
import { ApplicationNotFound, isApplicationId } from '@/entities/application';
import { ApplicationDetail } from './ApplicationDetail';
import styles from './ApplicationDetail.module.css';

/**
 * The application detail page. A route id that is not a UUID is not an application: it shows not
 * found without a request. The application is keyed by its id, so each application starts with a
 * fresh load state.
 */
export function ApplicationDetailPage() {
  const { id = '' } = useParams();
  if (!isApplicationId(id)) {
    return (
      <div className={styles.page}>
        <ApplicationNotFound />
      </div>
    );
  }
  return <ApplicationDetail key={id} id={id} />;
}
