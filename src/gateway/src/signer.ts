import crypto from 'node:crypto';

export function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function buildCanonicalString(params: {
  method: string;
  path: string;
  gatewayId: string;
  buildingId: string;
  timestamp: string;
  sequenceNo: number | string;
  rawBody: string;
}): string {
  return [
    params.method.toUpperCase(),
    params.path,
    params.gatewayId,
    params.buildingId,
    params.timestamp,
    String(params.sequenceNo),
    sha256Hex(params.rawBody),
  ].join('\n');
}

export function signGatewayRequest(params: {
  secret: string;
  method: string;
  path: string;
  gatewayId: string;
  buildingId: string;
  timestamp: string;
  sequenceNo: number | string;
  rawBody: string;
}): string {
  const canonical = buildCanonicalString(params);
  return crypto.createHmac('sha256', params.secret).update(canonical, 'utf8').digest('hex');
}
