import { useMemo, useRef, useState } from 'react';
import qrcode from 'qrcode-generator';
import { useLoad } from '../hooks.js';

const isLocal = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);

function Qr({ text }) {
  const { size, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(text);
    qr.make();
    const n = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { size: n + 8, path: d };
  }, [text]);
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR-код із посиланням" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" /><path d={path} fill="#1d2b26" />
    </svg>
  );
}

/**
 * Готовий текст із посиланням: копіювання, месенджери, пошта і QR-код.
 * @param {(url: string) => string} message складає текст повідомлення
 * @param {() => void} [onSend] викликається, коли текст скопійовано або відкрито месенджер
 */
export function Share({ path, message, email, subject, onSend, children }) {
  const { data: address, error } = useLoad('/address');
  const [draft, setDraft] = useState(null);
  const [copied, setCopied] = useState(false);
  const area = useRef(null);
  if (!address && !error) return <p className="loading" role="status">Завантаження…</p>;

  // Адресу localhost інші пристрої не відкриють, тому беремо адресу в мережі або сайт із .env
  const base = address?.isPublic || (isLocal && address?.url) ? address.url : window.location.origin;
  const url = base + path;
  const text = draft ?? message(url);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); } catch { area.current.select(); document.execCommand('copy'); }
    setCopied(true);
    onSend?.();
  };
  const encoded = encodeURIComponent(text);
  const withoutUrl = encodeURIComponent(text.replace(url, '').trim());
  const ways = [
    ['Telegram', `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${withoutUrl}`],
    ['Viber', `viber://forward?text=${encoded}`],
    ['WhatsApp', `https://wa.me/?text=${encoded}`],
    ['E-mail', `mailto:${email ? encodeURIComponent(email) : ''}?subject=${encodeURIComponent(subject)}&body=${encoded}`],
  ];
  return (
    <div className="share">
      <div>
        <label className="field">
          <span>Текст повідомлення</span>
          <textarea ref={area} rows="9" value={text} onChange={(e) => { setDraft(e.target.value); setCopied(false); }} />
        </label>
        <div className="actions">
          <button type="button" className="btn primary" onClick={copy}>{copied ? 'Скопійовано' : 'Копіювати текст'}</button>
          {ways.map(([name, href]) => (
            <a key={name} className="btn" href={href} target={href.startsWith('https') ? '_blank' : undefined} rel="noreferrer" onClick={() => onSend?.()}>{name}</a>
          ))}
        </div>
      </div>
      <figure>
        <Qr text={url} />
        <figcaption>Або наведіть камеру телефона</figcaption>
      </figure>
      <div className="share-foot">
        {children}
        {!address?.isPublic && <p className="quiet">Зараз система працює на вашому комп'ютері, тому посилання відкриється лише на пристроях у тій самій мережі Wi-Fi.</p>}
      </div>
    </div>
  );
}
