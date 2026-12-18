import { Link } from 'react-router';
import { useLoad } from '../hooks.js';
import { BOOKING, BOOKING_TONE, money, plural, shortDate } from '../format.js';
import { Badge, Bar, Empty, Loaded, PageHead } from '../components/ui.jsx';
import { useWedding } from '../components/Layout.jsx';

export default function Overview() {
  const { wedding, base } = useWedding();
  const overview = useLoad(`${base}/overview`);
  return (
    <>
      <PageHead title="Огляд" text={[wedding.venue, wedding.city].filter(Boolean).join(', ')}>
        <Link className="btn" to="tasks">Додати задачу</Link>
      </PageHead>
      <Loaded from={overview}>
        {(o) => (
          <>
            <section className="summary">
              <div className="countdown">
                {o.daysLeft > 0 && <><b>{o.daysLeft}</b><span>{plural(o.daysLeft, 'день', 'дні', 'днів').replace(/^\d+ /, '')} до весілля</span></>}
                {o.daysLeft === 0 && <><b>Сьогодні</b><span>день весілля</span></>}
                {o.daysLeft < 0 && <><b>Відбулося</b><span>{plural(-o.daysLeft, 'день', 'дні', 'днів')} тому</span></>}
              </div>
              <dl>
                <div>
                  <dt><Link to="tasks">Підготовка</Link></dt>
                  <dd><b>{o.progress}%</b>
                  <Bar value={o.progress / 100} label={`Виконано ${o.progress}%`} />
                  <p>{o.tasksDone} з {plural(o.tasksTotal, 'задачі', 'задач', 'задач')}{o.overdue > 0 && <strong className="bad-text">, прострочено: {o.overdue}</strong>}</p></dd>
                </div>
                <div>
                  <dt><Link to="budget">Залишок бюджету</Link></dt>
                  <dd><b>{money(o.budget.left, o.budget.currency)}</b>
                  <Bar value={o.budget.total ? o.budget.spent / o.budget.total : 0} tone={o.budget.left < 0 ? 'bad' : 'good'} label="Частка витраченого бюджету" />
                  <p>витрачено {money(o.budget.spent, o.budget.currency)}{o.budget.over.length > 0 && <strong className="bad-text">, перевитрата: {o.budget.over.join(', ')}</strong>}</p></dd>
                </div>
                <div>
                  <dt><Link to="guests">Підтвердили участь</Link></dt>
                  <dd><b>{o.guests.accepted}</b>
                  <Bar value={o.guests.accepted / Math.max(1, o.guests.accepted + o.guests.pending + o.guests.declined)} label="Частка гостей, які прийдуть" />
                  <p>разом із супутниками {plural(o.guests.persons, 'особа', 'особи', 'осіб')}; чекаємо відповіді: {o.guests.pending}</p></dd>
                </div>
              </dl>
            </section>
            <div className="columns">
              <section>
                <h2>Найближчі задачі</h2>
                {o.nextTasks.length === 0 ? <Empty>Усі задачі виконано.</Empty> : (
                  <ul className="rows">
                    {o.nextTasks.map((t) => (
                      <li key={t.id}><span>{t.title}</span><span className={t.overdue ? 'bad-text' : 'quiet'}>{shortDate(t.dueDate)}{t.overdue && ', прострочено'}</span></li>
                    ))}
                  </ul>
                )}
              </section>
              <section>
                <h2>Бронювання</h2>
                {o.bookings.length === 0 ? <Empty>Ще нікого не заброньовано. <Link to="vendors">Підібрати підрядників</Link></Empty> : (
                  <ul className="rows">
                    {o.bookings.map((b) => (
                      <li key={b.id}><span>{b.vendor}<small>{b.category}</small></span><Badge tone={BOOKING_TONE[b.status]}>{BOOKING[b.status]}</Badge></li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
      </Loaded>
    </>
  );
}
