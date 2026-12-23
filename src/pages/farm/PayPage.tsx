import PayScreen from '@/app/screens/PayScreen';
import { useFarmBase } from '@/context/FarmWorkspaceContext';

/** "Will it pay?" of the open farm. */
export default function PayPage() {
  const base = useFarmBase();
  return <PayScreen farmPath={base} detailBase={`${base}/money`} />;
}
