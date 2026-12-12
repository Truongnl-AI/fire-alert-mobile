import type {
  AuditLog,
  Building,
  DeliveryReportResponse,
  EventType,
  Gateway,
  LoginResponse,
  MaintenanceWindow,
  NormalizedAlarmEvent,
  OpsAlert,
} from '../types/api';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3000').replace(
  /\/+$/,
  '',
);

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly correlationId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function generateCorrelationId(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `cor-web-${Date.now().toString(36)}-${rand}`;
}

async function requestJson<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    token?: string;
    mfaToken?: string;
    body?: unknown;
  } = {},
): Promise<T> {
  const correlationId = generateCorrelationId();
  const headers: Record<string, string> = {
    'X-Correlation-Id': correlationId,
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  if (options.mfaToken) {
    headers['X-MFA-Token'] = options.mfaToken;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      `Không thể kết nối Backend tại ${API_BASE_URL}. Vui lòng kiểm tra server đang chạy.`,
      correlationId,
    );
  }

  const text = await response.text();
  const parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};

  if (!response.ok) {
    const errObj = parsed.error as
      | { code?: string; message?: string; correlation_id?: string }
      | undefined;
    throw new ApiError(
      response.status,
      errObj?.code ?? `HTTP_${response.status}`,
      errObj?.message ?? `Yêu cầu thất bại (HTTP ${response.status}).`,
      errObj?.correlation_id ?? correlationId,
    );
  }

  return parsed as T;
}

export const adminApi = {
  baseUrl: API_BASE_URL,

  login(email: string, password: string): Promise<LoginResponse> {
    return requestJson<LoginResponse>('/api/v1/admin/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  },

  listBuildings(token: string): Promise<{ items: Building[] }> {
    return requestJson<{ items: Building[] }>('/api/v1/admin/buildings', { token });
  },

  listGateways(token: string): Promise<{ items: Gateway[] }> {
    return requestJson<{ items: Gateway[] }>('/api/v1/admin/gateways', { token });
  },

  triggerKillSwitch(
    token: string,
    mfaToken: string,
    gatewayId: string,
    payload: { reason: string; action: 'REVOKE' | 'RESTORE' },
  ): Promise<{
    gateway_id: string;
    status: string;
    revoked_at: string | null;
    effective_within_seconds: number;
  }> {
    return requestJson(`/api/v1/admin/gateways/${encodeURIComponent(gatewayId)}/kill-switch`, {
      method: 'POST',
      token,
      mfaToken,
      body: payload,
    });
  },

  enableMaintenanceMode(
    token: string,
    mfaToken: string,
    buildingId: string,
    payload: { ttl_minutes: number; reason: string; notify_drill_group_only: boolean },
  ): Promise<{ maintenance_window: MaintenanceWindow }> {
    return requestJson(`/api/v1/admin/buildings/${encodeURIComponent(buildingId)}/maintenance`, {
      method: 'POST',
      token,
      mfaToken,
      body: payload,
    });
  },

  triggerDrill(
    token: string,
    mfaToken: string,
    buildingId: string,
    payload: { message?: string; notify_drill_group_only: boolean },
  ): Promise<{ alarm_event_id: string; event_type: EventType; deliveries_created: number }> {
    return requestJson(`/api/v1/admin/buildings/${encodeURIComponent(buildingId)}/drill`, {
      method: 'POST',
      token,
      mfaToken,
      body: payload,
    });
  },

  issueAllClear(
    token: string,
    mfaToken: string,
    incidentId: string,
    payload: { reason: string; notify_residents: boolean },
  ): Promise<{ incident: unknown; all_clear_event_id: string; deliveries_created: number }> {
    return requestJson(`/api/v1/admin/incidents/${encodeURIComponent(incidentId)}/all-clear`, {
      method: 'POST',
      token,
      mfaToken,
      body: payload,
    });
  },

  listEvents(
    token: string,
    params: { eventType?: EventType | ''; limit?: number } = {},
  ): Promise<{ items: NormalizedAlarmEvent[]; ops_alerts: OpsAlert[] }> {
    const qs = new URLSearchParams();
    if (params.eventType) qs.set('event_type', params.eventType);
    if (params.limit) qs.set('limit', String(params.limit));
    const query = qs.toString() ? `?${qs.toString()}` : '';
    return requestJson(`/api/v1/admin/events${query}`, { token });
  },

  getEventDeliveries(token: string, alarmEventId: string): Promise<DeliveryReportResponse> {
    return requestJson(
      `/api/v1/admin/events/${encodeURIComponent(alarmEventId)}/deliveries`,
      { token },
    );
  },

  listAuditLogs(token: string, limit = 100): Promise<{ items: AuditLog[] }> {
    return requestJson(`/api/v1/admin/audit-logs?limit=${limit}`, { token });
  },
};
