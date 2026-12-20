import { formatOtpMessage } from './engine';
import { dispatchMetaCloudOtp } from './metaWhatsAppDispatcher';

export interface WhatsAppDispatchResult {
  ok: boolean;
  messageId?: string;
  error?: string;
}

/**
 * Universal WhatsApp OTP Dispatcher:
 * 1. Checks Meta WhatsApp Cloud API (Primary — No linked devices, zero QR codes).
 * 2. Falls back to Self-Hosted GCP Bot Gateway.
 */
export async function dispatchWhatsAppOtp(
  phone: string,
  otp: string,
  challengeId?: string
): Promise<WhatsAppDispatchResult> {
  // 1. Meta WhatsApp Business Cloud API (Official worldwide OTP delivery)
  const metaResult = await dispatchMetaCloudOtp(phone, otp);
  if (metaResult.ok) {
    return metaResult;
  }

  // 2. Self-Hosted GCP Microservice Gateway
  const gatewayUrl = (
    process.env.WHATSAPP_GATEWAY_URL ||
    process.env.NEXT_PUBLIC_WHATSAPP_GATEWAY_URL ||
    'https://synthetixanalytics.com/whatsapp'
  ).replace(/\/$/, '');

  const cleanPhone = String(phone || '').replace(/[\s+()\-]/g, '');
  const text = formatOtpMessage(otp);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (process.env.WHATSAPP_GATEWAY_SECRET) {
      headers['Authorization'] = `Bearer ${process.env.WHATSAPP_GATEWAY_SECRET}`;
    }
    const res = await fetch(`${gatewayUrl}/send-otp`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        phone: cleanPhone,
        otp,
        text,
        challenge_id: challengeId,
      }),
      signal: AbortSignal.timeout(8000),
    });

    const data = await res.json().catch(() => ({}));

    if (res.ok && data?.ok) {
      return { ok: true, messageId: data?.messageId || `wa_${Date.now()}` };
    }

    const rawErr = metaResult.error || data?.error || '';
    const isMetaSandboxRestriction =
      rawErr.includes('131030') || rawErr.toLowerCase().includes('not in allowed list');

    return {
      ok: false,
      error: isMetaSandboxRestriction
        ? 'WhatsApp OTP is currently restricted to approved numbers while our WhatsApp Business line completes Meta Live verification. Please use Email OTP or Google Sign-In instead.'
        : rawErr ||
          'Unable to deliver WhatsApp OTP. Please ensure your number is valid and capable of receiving WhatsApp messages.',
    };
  } catch {
    const rawErr = metaResult.error || '';
    const isMetaSandboxRestriction =
      rawErr.includes('131030') || rawErr.toLowerCase().includes('not in allowed list');
    return {
      ok: false,
      error: isMetaSandboxRestriction
        ? 'WhatsApp OTP is currently restricted to approved numbers while our WhatsApp Business line completes Meta Live verification. Please use Email OTP or Google Sign-In instead.'
        : rawErr ||
          'WhatsApp delivery service temporarily unavailable. Please try again.',
    };
  }
}
