import { getMessages } from './i18n';
import type { UiLocale } from './types';

/** Reads `address` as `fetch` reads it, so an address that only looks local or safe is not taken for one. */
function parseAddress(address: string): URL | null {
  try {
    return new URL(address.trim());
  } catch {
    return null;
  }
}

export function isOnThisComputer(address: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(parseAddress(address)?.hostname ?? '');
}

/** Whether others on the way could read what is sent to `address`: another computer without HTTPS (D-21). */
export function isUnencrypted(address: string): boolean {
  const url = parseAddress(address);
  return url !== null && url.protocol !== 'https:' && !isOnThisComputer(address);
}

export function getHost(address: string): string {
  return parseAddress(address)?.host ?? '';
}

/** Who gets the text, as the user reads it: the provider's name and the host. */
export function describeDestination(presetLabel: string | null, address: string): string {
  const host = getHost(address);
  const name = presetLabel?.split(/[（(]/)[0]?.trim();
  return name ? `${name} (${host})` : host;
}

export interface TextDestination {
  baseUrl: string;
  /** The host that the user agreed to send page text to. Another address needs a new agreement (D-20). */
  agreedHost: string;
}

export function hasAgreedToSend({ baseUrl, agreedHost }: TextDestination): boolean {
  if (isOnThisComputer(baseUrl)) return true;
  const host = getHost(baseUrl);
  return host !== '' && host === agreedHost;
}

/** Whether to ask the user now. An unencrypted address is refused, so there is nothing to agree to. */
export function needsAgreement(destination: TextDestination): boolean {
  return (
    getHost(destination.baseUrl) !== '' &&
    !isUnencrypted(destination.baseUrl) &&
    !hasAgreedToSend(destination)
  );
}

export function assertEncrypted(address: string, locale: UiLocale): void {
  if (isUnencrypted(address)) throw new Error(getMessages(locale).runtime.unencryptedAddress);
}

/** Every request with page text to a service passes here first (D-20, D-21). */
export function assertMaySendText(destination: TextDestination, locale: UiLocale): void {
  assertEncrypted(destination.baseUrl, locale);
  if (!hasAgreedToSend(destination)) {
    throw new Error(getMessages(locale).runtime.agreementMissing);
  }
}
