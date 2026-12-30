// An Alerts ID is the only key to a person's alerts. It arrives as a bearer or as the tool
// argument "alertsId"; the alerts service is the one that knows whether it is valid. Here it is
// only recognised by its shape, so that other bearers stay ignored and broken values never
// become a request header.

const ALERTS_ID = /^al_[A-Za-z0-9]{8,64}$/;
const BEARER = /^bearer +(al_[A-Za-z0-9]{8,64}) *$/i;

export function isAlertsId (value: string): boolean {
    return ALERTS_ID.test (value);
}

export function alertsIdFromHeader (authorization: string | null | undefined): string | undefined {
    return BEARER.exec (authorization ?? '')?.[1];
}

export function maskAlertsId (id: string): string {
    return id.slice (0, 7) + '…' + id.slice (-4);
}

// Who is calling, as the alerts service needs to know it. Set per request by app.ts on the call
// scope; no address or user id of the caller is in it
export interface AlertsCaller {
    alertsId?: string; // from the Authorization header
    client: string; // the daily hash telemetry uses too
    scope: 'client' | 'host'; // 'host': an address every user of an AI app shares
    family: string;
    openai: boolean; // sent from OpenAI's published addresses
    clientName?: string; // the client's own name for itself, when the request carries one
    internalTest: boolean;
}
