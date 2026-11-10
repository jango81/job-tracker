interface ApplicationFormPageProps {
  mode: 'create' | 'edit';
}

const TITLES = {
  create: 'New application',
  edit: 'Edit application',
} as const;

export function ApplicationFormPage({ mode }: ApplicationFormPageProps) {
  return <h1>{TITLES[mode]}</h1>;
}
