import { ApiError, NetworkError, type AckBody, type AckResponse, type DeviceTransport, type HeartbeatBody, type HeartbeatResponse, type NextCommandResponse } from './types.ts';

export interface HttpTransportOptions {
  baseUrl: string;
  deviceId: string;
  /** Token urządzenia — tylko z env/provisioningu, nigdy w repo ani w logach. */
  token: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Klient device API (/api/v1/devices/:id/...). TLS: weryfikacja certyfikatu zawsze włączona
 * (domyślne zachowanie fetch). Dla lokalnego CA w sieci demo użyj NODE_EXTRA_CA_CERTS.
 * HTTP (bez TLS) dopuszczalny wyłącznie dla localhost/127.0.0.1.
 */
export function createHttpTransport(o: HttpTransportOptions): DeviceTransport {
  const url = new URL(o.baseUrl);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.protocol !== 'https:' && !local) {
    throw new Error('Wymagany HTTPS dla adresu innego niż localhost (nie wyłączamy TLS).');
  }
  const base = o.baseUrl.replace(/\/+$/, '');
  const dev = encodeURIComponent(o.deviceId);
  const f = o.fetchImpl ?? fetch;
  const timeoutMs = o.timeoutMs ?? 4000;

  async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    let res: Response;
    try {
      res = await f(`${base}/api/v1/devices/${dev}${path}`, {
        method,
        headers: {
          authorization: `Bearer ${o.token}`,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      throw new NetworkError((e as Error).name === 'TimeoutError' ? 'timeout' : 'network unreachable');
    }
    const text = await res.text();
    let json: unknown;
    try {
      json = text ? JSON.parse(text) : {};
    } catch {
      throw new ApiError(res.status, 'BAD_JSON', 'Niepoprawna odpowiedź serwera');
    }
    if (!res.ok) {
      const err = (json as { error?: { code?: string; message?: string } }).error;
      throw new ApiError(res.status, err?.code, err?.message ?? `HTTP ${res.status}`);
    }
    return json as T;
  }

  return {
    nextCommand: () => call<NextCommandResponse>('GET', '/commands/next'),
    ack: (id: string, body: AckBody) => call<AckResponse>('POST', `/commands/${encodeURIComponent(id)}/ack`, body),
    heartbeat: (body: HeartbeatBody) => call<HeartbeatResponse>('POST', '/heartbeat', body),
  };
}
