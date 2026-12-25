import { ServiceDocument } from '../service-document'
import text from './v1'

export const metadata = { title: 'Политика конфиденциальности · ХАБ' }

export default function Page() {
  return <ServiceDocument id="privacy" text={text} />
}
