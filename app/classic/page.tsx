import { redirect } from 'next/navigation';
import { ClassicHomePage } from '../classic-home';

export default function Page() {
  if (/^(true|1)$/i.test(process.env.OPENMAIC_POETRY_HOME?.trim() ?? '')) {
    redirect('/');
  }
  return <ClassicHomePage />;
}
