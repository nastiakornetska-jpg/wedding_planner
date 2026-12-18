import { useState } from 'react';
import { api } from '../api.js';
import { useAction, useLoad } from '../hooks.js';
import { longDate } from '../format.js';
import { ConfirmModal, ErrorNote, Field, Loaded, Modal, PageHead, str } from '../components/ui.jsx';
import { Share } from '../components/Share.jsx';
import { useWedding } from '../components/Layout.jsx';

export default function Team() {
  const { wedding, base } = useWedding();
  const isOwner = wedding.role === 'owner';
  const members = useLoad(`${base}/members`);
  const invite = useLoad(isOwner ? `${base}/invite` : null);
  const { run, busy, error } = useAction();
  const byEmail = useAction();
  const [modal, setModal] = useState(null); // 'share' або учасник, якого вилучають
  const token = invite.data?.token;

  const open = () => run(async () => {
    if (!token) invite.setData(await api.post(`${base}/invite`));
    setModal('share');
  });
  const add = (e) => {
    e.preventDefault();
    const form = e.target;
    byEmail.run(async () => {
      await api.post(`${base}/members`, { email: str(new FormData(form), 'email') });
      form.reset();
      await members.reload();
    });
  };
  return (
    <>
      <PageHead title="Організатори" text="Вони разом ведуть гостей, бюджет, задачі й розсадку. Видалити весілля може лише власник.">
        {isOwner && <button className="btn primary" disabled={busy || invite.data === null} onClick={open}>Запросити співорганізатора</button>}
      </PageHead>
      <ErrorNote>{error ?? invite.error}</ErrorNote>
      <Loaded from={members}>
        {(list) => (
          <ul className="rows">
            {list.map((m) => (
              <li key={m.userId}>
                <span>{m.fullName}<small>{m.email}</small></span>
                <span className="right">
                  <span className="quiet">{m.role === 'owner' ? 'власник' : 'співорганізатор'}</span>
                  {isOwner && m.role !== 'owner' && <button className="link danger" aria-label={`Вилучити: ${m.fullName}`} onClick={() => setModal(m)}>Вилучити</button>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
      {isOwner ? (
        <section className="narrow">
          <h2>Людина вже має акаунт?</h2>
          <p className="quiet">Додайте її одразу за e-mail, без посилання.</p>
          <form onSubmit={add} className="inline">
            <Field label="E-mail"><input name="email" type="email" required maxLength="120" /></Field>
            <button className="btn" disabled={byEmail.busy}>Додати</button>
          </form>
          <ErrorNote>{byEmail.error}</ErrorNote>
        </section>
      ) : <p className="quiet team-note">Запрошувати інших може власник весілля.</p>}
      {modal === 'share' && token && (
        <Modal title="Запрошення для співорганізатора" onClose={() => setModal(null)}>
          <p>Надішліть посилання. Людина увійде або зареєструється, і весілля з'явиться в її списку.</p>
          <Share path={`/join/${token}`} subject={`Допоможіть спланувати: ${wedding.title}`}
            message={(url) => `Допоможіть нам спланувати свято «${wedding.title}», ${longDate(wedding.date)}\nПриєднатися можна за посиланням:\n${url}`}>
            <p>Посилання діє, доки ви його не вимкнете. <button className="link danger" disabled={busy}
              onClick={() => run(async () => { invite.setData(await api.delete(`${base}/invite`)); setModal(null); })}>Вимкнути посилання</button></p>
          </Share>
        </Modal>
      )}
      {modal?.userId && (
        <ConfirmModal title="Вилучити організатора?" submit="Вилучити" text={`${modal.fullName} втратить доступ до весілля, а задачі цієї людини залишаться без відповідального.${token ? ' Посилання-запрошення теж вимкнеться.' : ''}`}
          onClose={() => setModal(null)}
          onConfirm={async () => {
            await api.delete(`${base}/members/${modal.userId}`);
            await Promise.all([members.reload(), invite.reload()]);
          }} />
      )}
    </>
  );
}
