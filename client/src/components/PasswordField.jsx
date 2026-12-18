import { useId, useState } from 'react';

/** Поле пароля з кнопкою «Показати». */
export function PasswordField({ label = 'Пароль', name = 'password', hint, isNew }) {
  const [shown, setShown] = useState(false);
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password">
        <input id={id} name={name} type={shown ? 'text' : 'password'} required minLength={isNew ? 8 : undefined}
          autoComplete={isNew ? 'new-password' : 'current-password'} autoCapitalize="none" spellCheck="false"
          aria-describedby={hint ? `${id}-hint` : undefined} />
        <button type="button" className="link" aria-label={`${shown ? 'Сховати' : 'Показати'} пароль`} aria-controls={id} onClick={() => setShown(!shown)}>
          {shown ? 'Сховати' : 'Показати'}
        </button>
      </div>
      {hint && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  );
}
