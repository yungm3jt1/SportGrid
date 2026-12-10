/** Kształty zgodne z kontraktem v1 §5 (device API). */

export type DoorState = 'OPEN' | 'CLOSED' | 'UNKNOWN';

export interface DeviceCommand {
  id: string;
  type: 'UNLOCK' | string;
  expiresAt: string;
}

export interface NextCommandResponse {
  command: DeviceCommand | null;
  serverNow: string;
}

export interface AckBody {
  result: 'SUCCESS' | 'FAILURE';
  doorState?: DoorState;
  reason?: string;
}

export interface AckResponse {
  status: 'ACKED' | 'FAILED';
}

export interface HeartbeatBody {
  doorState: DoorState;
  batteryPercent?: number;
  firmwareVersion?: string;
}

export interface HeartbeatResponse {
  serverNow: string;
}

/** Transport do API urządzeń — HTTP w produkcji demo, atrapa w testach. */
export interface DeviceTransport {
  nextCommand(): Promise<NextCommandResponse>;
  ack(commandId: string, body: AckBody): Promise<AckResponse>;
  heartbeat(body: HeartbeatBody): Promise<HeartbeatResponse>;
}

/** Błąd sieci / timeout — urządzenie NIE wykonuje impulsu, ponawia później. */
export class NetworkError extends Error {
  override name = 'NetworkError';
}

/** Błąd HTTP z API (np. 401/403/404/409). */
export class ApiError extends Error {
  override name = 'ApiError';
  readonly status: number;
  readonly code: string | undefined;
  constructor(status: number, code: string | undefined, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}
