// Адреса системи для посилань, які надсилають іншим людям
import os from 'node:os';

// Віртуальні адаптери (WSL, VirtualBox, Docker тощо) для телефона недоступні
const VIRTUAL = /vethernet|wsl|virtualbox|vmware|docker|hyper-v|loopback|tailscale|zerotier|^br-|^veth/i;

/** Адреса комп'ютера в локальній мережі або null. */
export function lanAddress(interfaces = os.networkInterfaces()) {
  const found = Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, list]) => list ?? [])
    .filter((a) => a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.') && !a.address.startsWith('192.168.56.'))
    .map((a) => a.address);
  return found.find((a) => a.startsWith('192.168.')) ?? found[0] ?? null;
}

/**
 * PUBLIC_URL з .env, якщо систему розміщено в інтернеті; інакше адреса в локальній мережі.
 * @returns {{url: string|null, isPublic: boolean}}
 */
export function shareAddress() {
  const own = process.env.PUBLIC_URL?.trim().replace(/\/+$/, '');
  if (own) return { url: own, isPublic: true };
  const ip = lanAddress();
  return { url: ip && `http://${ip}:${Number(process.env.PORT) || 3000}`, isPublic: false };
}
