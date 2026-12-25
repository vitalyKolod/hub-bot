import { ServiceDocument } from '../service-document'
import text from './v1'

export const metadata = { title: 'О сервисе · ХАБ' }

export default function Page() {
  return <ServiceDocument id="about" text={text} />
}
