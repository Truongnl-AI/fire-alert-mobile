import React from 'react';
import type {
  ConnectivityStatus,
  DeliveryStatus,
  EventType,
  GatewayStatus,
  Role,
} from '../types/api';

export const EventTypeBadge: React.FC<{ eventType: EventType }> = ({ eventType }) => {
  const cls =
    eventType === 'FIRE_ALARM'
      ? 'badge-red'
      : eventType === 'FAULT_TROUBLE' ||
          eventType === 'SUPERVISORY' ||
          eventType === 'UNKNOWN_EVENT' ||
          eventType === 'PRE_ALARM'
        ? 'badge-amber'
        : eventType === 'TEST_DRILL'
          ? 'badge-blue'
          : eventType === 'ALL_CLEAR'
            ? 'badge-green'
            : 'badge-slate';
  return <span className={`badge ${cls}`}>{eventType}</span>;
};

export const DeliveryStatusBadge: React.FC<{ status: DeliveryStatus }> = ({ status }) => {
  const cls =
    status === 'ACKNOWLEDGED_BY_USER' || status === 'DELIVERED_TO_DEVICE_APP'
      ? 'badge-green'
      : status === 'ACCEPTED_BY_PUSH_PROVIDER' || status === 'SUBMITTED_BY_BACKEND'
        ? 'badge-blue'
        : status === 'FAILED_RETRYABLE' || status === 'EXPIRED_TTL'
          ? 'badge-amber'
          : 'badge-red';
  return <span className={`badge ${cls}`}>{status}</span>;
};

export const GatewayStatusBadge: React.FC<{ status: GatewayStatus }> = ({ status }) => {
  const cls =
    status === 'ACTIVE' ? 'badge-green' : status === 'REVOKED' ? 'badge-red' : 'badge-amber';
  return <span className={`badge ${cls}`}>{status}</span>;
};

export const ConnectivityBadge: React.FC<{ status: ConnectivityStatus }> = ({ status }) => {
  return (
    <span className={`badge ${status === 'ONLINE' ? 'badge-green' : 'badge-red'}`}>{status}</span>
  );
};

export const RoleBadge: React.FC<{ role: Role | string }> = ({ role }) => {
  const cls =
    role === 'SUPER_ADMIN'
      ? 'badge-red'
      : role === 'BUILDING_ADMIN'
        ? 'badge-blue'
        : role === 'OPERATOR'
          ? 'badge-amber'
          : 'badge-slate';
  return <span className={`badge ${cls}`}>{role}</span>;
};
