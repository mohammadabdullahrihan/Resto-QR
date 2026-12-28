import { useTranslation } from 'react-i18next';
import { Select } from '../ui/index.js';
import { PAPERS } from '../../lib/printPaper.js';

/** Which paper this device prints on (D75): the bill at the cashier, the token in the kitchen. The caller keeps the value and saves it. */
export default function PaperSelect({ value, onChange, className }) {
  const { t } = useTranslation();
  return (
    <Select label={t('print.paper')} value={value} onChange={(e) => onChange(e.target.value)} className={className}>
      {PAPERS.map((p) => (
        <option key={p} value={p}>
          {t(`print.paperOption.${p}`)}
        </option>
      ))}
    </Select>
  );
}
