import { useSearchParams } from 'react-router';
import { useLoad } from '../hooks.js';
import { BUDGET_STATE, CURRENCY, longDate, money, plural, RSVP, shortDate } from '../format.js';
import { Loaded, PageHead } from '../components/ui.jsx';
import { useWedding } from '../components/Layout.jsx';
import { GroupLegend, HallPicture } from '../components/TableDrawing.jsx';
import { groupColors, withPlaces } from '../hall.js';
import { kidsText } from '../components/ChildrenFields.jsx';

const TYPES = { guests: 'Список гостей', budget: 'Бюджет', seating: 'Схема розсадки', tasks: 'Графік підготовки' };

const GuestsReport = ({ rows, summary: s }) => (
  <>
    <p>Запрошень: {s.total}. Прийдуть: {s.accepted}, разом із супутниками й дітьми {plural(s.persons, 'особа', 'особи', 'осіб')}. Відмовилися: {s.declined}. Ще не відповіли: {s.pending}.</p>
    <table>
      <thead><tr><th>№</th><th>Гість</th><th>Група</th><th>Відповідь</th><th className="num">Супутники</th><th>Діти</th><th>Харчові обмеження</th><th>Стіл</th></tr></thead>
      <tbody>{rows.map((g, i) => <tr key={g.id}><td>{i + 1}</td><td>{g.fullName}</td><td>{g.group ?? '—'}</td><td>{RSVP[g.rsvpStatus]}</td><td className="num">{g.plusOnes}</td><td>{kidsText(g.childAges) || '—'}</td><td>{g.diet ?? '—'}</td><td>{g.table ?? '—'}</td></tr>)}</tbody>
    </table>
  </>
);
const BudgetReport = (b) => (
  <>
  {b.currency !== 'UAH' && <p>Валюта бюджету: {CURRENCY[b.currency].name}, курс {String(b.rate).replace('.', ',')} грн.</p>}
  {b.unpaid.length > 0 && <p>Залишилося сплатити: {b.unpaid.map((u) => money(u.amount, u.currency)).join(', ')}.</p>}
  <table>
    <thead><tr><th>Категорія</th><th className="num">План</th><th className="num">Факт</th><th className="num">Різниця</th><th>Стан</th></tr></thead>
    <tbody>{b.items.map((i) => <tr key={i.id}><td>{i.name}</td><td className="num">{money(i.plan, b.currency)}</td><td className="num">{money(i.fact, b.currency)}</td><td className="num">{money(i.diff, b.currency)}</td><td>{i.isClosed ? 'закрито' : BUDGET_STATE[i.state]}</td></tr>)}</tbody>
    <tfoot><tr><th>Разом</th><td className="num">{money(b.total, b.currency)}</td><td className="num">{money(b.spent, b.currency)}</td><td className="num">{money(b.left, b.currency)}</td><td /></tr></tfoot>
  </table>
  </>
);
const PLAN_WIDTH = 660; // вміщується на аркуш А4
function SeatingReport({ hall, tables, unseated }) {
  const placed = withPlaces(tables, hall);
  const colors = groupColors([...tables.flatMap((t) => t.guests), ...unseated]);
  return (
    <>
      {tables.length > 0 && <><HallPicture hall={hall} tables={placed} colors={colors} width={PLAN_WIDTH} /><GroupLegend colors={colors} /></>}
      <div className="print-tables">
        {tables.map((t) => (
          <section key={t.id}>
            <h3>{t.shape === 'head' ? `Президіум, стіл ${t.number}` : `Стіл ${t.number}`}</h3>
            <p>Місць: {t.capacity}, вільних: {t.free}</p>
            <ol>{t.guests.map((g) => <li key={g.id}>{g.fullName}{g.size > 1 && ` (+${g.size - 1})`}{g.diet && `, ${g.diet}`}</li>)}</ol>
          </section>
        ))}
      </div>
      {unseated.length > 0 && <p><strong>Не розсаджені:</strong> {unseated.map((g) => g.fullName).join(', ')}</p>}
    </>
  );
}
const TasksReport = ({ rows, progress }) => (
  <>
    <p>Виконано {progress}% підготовки.</p>
    <table>
      <thead><tr><th>Термін</th><th>Задача</th><th>Відповідальний</th><th>Стан</th></tr></thead>
      <tbody>{rows.map((t) => <tr key={t.id}><td>{shortDate(t.dueDate)}</td><td>{t.title}</td><td>{t.assignee ?? '—'}</td><td>{t.status === 'done' ? 'виконано' : t.overdue ? 'прострочено' : 'у роботі'}</td></tr>)}</tbody>
    </table>
  </>
);
const BODY = { guests: GuestsReport, budget: BudgetReport, seating: SeatingReport, tasks: TasksReport };

export default function Reports() {
  const { base } = useWedding();
  const [params, setParams] = useSearchParams();
  const type = Object.hasOwn(TYPES, params.get('type')) ? params.get('type') : 'guests';
  const report = useLoad(`${base}/reports/${type}`);
  return (
    <>
      <PageHead title="Звіти" text="Щоб зберегти звіт як PDF, оберіть його у вікні друку">
        <button className="btn primary" disabled={!report.data} onClick={() => window.print()}>Друкувати</button>
      </PageHead>
      <div className="tabs" role="group" aria-label="Вид звіту">
        {Object.entries(TYPES).map(([key, name]) => <button key={key} aria-pressed={type === key} onClick={() => setParams({ type: key }, { replace: true })}>{name}</button>)}
      </div>
      <Loaded from={report}>
        {(r) => {
          const Body = BODY[r.type];
          return (
            <article className="report">
              <header>
                <h2>{TYPES[r.type]}</h2>
                <p>{[r.wedding.title, longDate(r.wedding.date), r.wedding.venue, r.wedding.city].filter(Boolean).join(', ')}</p>
                <p className="quiet">Сформовано {shortDate(r.createdAt)}</p>
              </header>
              <Body {...r.data} />
            </article>
          );
        }}
      </Loaded>
    </>
  );
}
