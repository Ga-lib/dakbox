declare module "web-push" {
  export type PushSubscription = { endpoint: string; keys: { p256dh: string; auth: string } };
  type Options = {
    vapidDetails: { subject: string; publicKey: string; privateKey: string };
    TTL?: number; urgency?: "low" | "normal" | "high"; timeout?: number;
  };
  export class WebPushError extends Error { statusCode: number }
  export function sendNotification(subscription: PushSubscription, payload: string, options: Options): Promise<unknown>;
  export function generateRequestDetails(subscription: PushSubscription, payload: string, options: Options): {
    method: string; headers: Record<string, string | number>; body: Buffer; endpoint: string;
  };
}
