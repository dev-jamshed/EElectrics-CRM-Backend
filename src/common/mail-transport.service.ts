import { Injectable, Logger } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { randomUUID } from "crypto";
import * as nodemailer from "nodemailer";
import { Resend, type CreateEmailOptions } from "resend";

export type MailAttachmentInput = {
  filename: string;
  content: Buffer;
  contentType?: string;
};

export type SendMailPayload = {
  to: string;
  cc?: string;
  replyTo?: string;
  subject: string;
  text?: string;
  html?: string;
  inReplyTo?: string;
  references?: string;
  idempotencyKey?: string;
  attachments?: MailAttachmentInput[];
};

export type SendMailResult = {
  messageId?: string;
  provider: "resend" | "brevo" | "smtp";
};

const MAX_RESEND_ATTEMPTS = 3;

@Injectable()
export class MailTransportService {
  private readonly logger = new Logger(MailTransportService.name);

  constructor(private readonly config: ConfigService) {}

  getFromIdentity() {
    const fromAddress =
      this.config.get<string>("MAIL_FROM_ADDRESS")?.trim() ||
      this.config.get<string>("MAIL_USERNAME")?.trim() ||
      "admin@eelectrics.co.uk";
    const fromName = this.config.get<string>("MAIL_FROM_NAME")?.trim() || "E Electrics Ltd";
    return { fromAddress, fromName };
  }

  async sendMail(payload: SendMailPayload): Promise<SendMailResult> {
    const mailer = (this.config.get<string>("MAIL_MAILER") ?? "").trim().toLowerCase();
    const resendKey = this.config.get<string>("RESEND_API_KEY")?.trim();
    const brevoKey = this.config.get<string>("BREVO_API_KEY")?.trim();

    if (mailer === "brevo" && brevoKey) {
      return this.sendViaBrevo(payload, brevoKey);
    }
    if (resendKey && mailer !== "brevo") {
      return this.sendViaResend(payload, resendKey);
    }
    if (brevoKey) {
      return this.sendViaBrevo(payload, brevoKey);
    }
    return this.sendViaSmtp(payload);
  }

  private async sendViaResend(payload: SendMailPayload, apiKey: string): Promise<SendMailResult> {
    const resend = new Resend(apiKey);
    const { fromAddress, fromName } = this.getFromIdentity();
    const resendFromAddress = this.config.get<string>("RESEND_FROM_ADDRESS")?.trim() || fromAddress;
    const replyTo =
      payload.replyTo?.trim() ||
      (resendFromAddress.toLowerCase() !== fromAddress.toLowerCase() ? fromAddress : undefined);

    const to = parseRecipients(payload.to);
    const cc = parseRecipients(payload.cc);
    const headers: Record<string, string> = {};
    if (payload.inReplyTo) headers["In-Reply-To"] = payload.inReplyTo;
    if (payload.references) headers.References = payload.references;

    const baseOptions = {
      from: `${fromName} <${resendFromAddress}>`,
      to,
      ...(cc.length ? { cc } : {}),
      ...(replyTo ? { replyTo } : {}),
      subject: payload.subject,
      ...(Object.keys(headers).length ? { headers } : {}),
      ...(payload.attachments?.length
        ? {
            attachments: payload.attachments.map((item) => ({
              filename: item.filename,
              content: item.content,
              ...(item.contentType ? { contentType: item.contentType } : {})
            }))
          }
        : {})
    };

    const emailOptions: CreateEmailOptions = payload.html
      ? {
          ...baseOptions,
          html: payload.html,
          ...(payload.text ? { text: payload.text } : {})
        }
      : {
          ...baseOptions,
          text: payload.text ?? ""
        };

    const idempotencyKey = (payload.idempotencyKey?.trim() || randomUUID()).slice(0, 256);

    for (let attempt = 0; attempt < MAX_RESEND_ATTEMPTS; attempt += 1) {
      const { data, error, headers: responseHeaders } = await resend.emails.send(emailOptions, {
        idempotencyKey
      });

      if (!error) {
        this.logger.log(`Email sent via Resend (id=${data?.id ?? "unknown"}, to=${to.join(",")})`);
        return {
          messageId: data?.id ? `<${data.id}@resend.dev>` : undefined,
          provider: "resend"
        };
      }

      const rawStatus = "statusCode" in error ? (error as { statusCode?: unknown }).statusCode : undefined;
      const statusCode = typeof rawStatus === "number" ? rawStatus : rawStatus === null ? null : undefined;
      const retryable =
        statusCode === null ||
        statusCode === 429 ||
        (typeof statusCode === "number" && statusCode >= 500) ||
        error.name === "rate_limit_exceeded" ||
        error.name === "internal_server_error";
      const isLastAttempt = attempt === MAX_RESEND_ATTEMPTS - 1;

      if (!retryable || isLastAttempt) {
        this.logger.warn(`Resend send failed (status=${statusCode ?? error.name}): ${error.message}`);
        throw new Error(`Resend API error: ${error.message}`);
      }

      const effectiveStatus = statusCode === 429 || error.name === "rate_limit_exceeded" ? 429 : (statusCode ?? null);
      const delayMs = retryDelayMs(effectiveStatus, responseHeaders?.["retry-after"], attempt);
      await sleep(delayMs);
    }

    throw new Error("Resend API error: Exhausted send retries");
  }

  private async sendViaBrevo(payload: SendMailPayload, apiKey: string): Promise<SendMailResult> {
    const { fromAddress, fromName } = this.getFromIdentity();
    const brevoFromAddress = this.config.get<string>("BREVO_FROM_ADDRESS")?.trim() || fromAddress;
    const replyTo =
      payload.replyTo?.trim() ||
      (brevoFromAddress.toLowerCase() !== fromAddress.toLowerCase() ? fromAddress : undefined);
    const to = parseRecipients(payload.to).map(toBrevoContact);
    const cc = parseRecipients(payload.cc).map(toBrevoContact);
    const headers: Record<string, string> = {};
    if (payload.inReplyTo) headers["In-Reply-To"] = payload.inReplyTo;
    if (payload.references) headers.References = payload.references;

    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({
        sender: { name: fromName, email: brevoFromAddress },
        to,
        ...(cc.length ? { cc } : {}),
        ...(replyTo ? { replyTo: toBrevoContact(replyTo) } : {}),
        subject: payload.subject,
        ...(payload.html ? { htmlContent: payload.html } : {}),
        ...(payload.text ? { textContent: payload.text } : {}),
        ...(Object.keys(headers).length ? { headers } : {}),
        ...(payload.attachments?.length
          ? {
              attachment: payload.attachments.map((item) => ({
                name: item.filename,
                content: item.content.toString("base64")
              }))
            }
          : {})
      }),
      signal: AbortSignal.timeout(20_000)
    });

    const data = (await response.json().catch(() => ({}))) as { messageId?: string; message?: string };
    if (!response.ok) {
      throw new Error(`Brevo API error: ${data.message || `HTTP ${response.status}`}`);
    }

    return {
      messageId: data.messageId,
      provider: "brevo"
    };
  }

  private async sendViaSmtp(payload: SendMailPayload): Promise<SendMailResult> {
    const host = this.config.get<string>("MAIL_HOST")?.trim();
    const port = Number(this.config.get<string>("MAIL_PORT") ?? 587);
    const user = this.config.get<string>("MAIL_USERNAME")?.trim();
    const pass = this.config.get<string>("MAIL_PASSWORD");

    if (!host || !user || !pass) {
      throw new Error("Mail server is not configured (set MAIL_HOST/MAIL_USERNAME/MAIL_PASSWORD or RESEND_API_KEY / BREVO_API_KEY)");
    }

    const { fromAddress, fromName } = this.getFromIdentity();
    const tlsServername = this.config.get<string>("MAIL_TLS_SERVERNAME")?.trim();
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure: this.isSecureMail(port),
      ...(tlsServername ? { tls: { servername: tlsServername } } : {}),
      auth: { user, pass },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 20_000
    });

    try {
      const sent = await transporter.sendMail({
        from: `"${fromName}" <${fromAddress}>`,
        to: payload.to,
        cc: payload.cc || undefined,
        replyTo: payload.replyTo || undefined,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
        inReplyTo: payload.inReplyTo,
        references: payload.references,
        attachments: payload.attachments?.map((item) => ({
          filename: item.filename,
          content: item.content,
          contentType: item.contentType
        }))
      });

      return {
        messageId: sent.messageId,
        provider: "smtp"
      };
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? String((error as { code?: unknown }).code) : "";
      const message = error instanceof Error ? error.message : String(error);
      if (code === "ETIMEDOUT" || /timeout/i.test(message)) {
        throw new Error(
          `SMTP connection timed out (${host}:${port}). Outbound SMTP ports 25/465/587 are blocked on Render Free Tier — upgrade Render to a paid instance or configure RESEND_API_KEY / BREVO_API_KEY (HTTPS port 443).`
        );
      }
      throw error;
    }
  }

  private isSecureMail(port: number) {
    const encryption = (this.config.get<string>("MAIL_ENCRYPTION") ?? "").toLowerCase();
    return encryption === "ssl" || port === 465;
  }
}

function parseRecipients(raw?: string): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function toBrevoContact(entry: string): { email: string; name?: string } {
  const match = entry.match(/^(?:"?([^"]*)"?\s*)?<([^<>]+)>$/);
  if (match) {
    const name = match[1]?.trim();
    const email = match[2].trim();
    return name ? { email, name } : { email };
  }
  return { email: entry };
}

function retryDelayMs(statusCode: number | null, retryAfterHeader: string | undefined, attempt: number): number {
  if (statusCode === 429 && retryAfterHeader) {
    const seconds = Number(retryAfterHeader);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 10_000);
    }
  }
  return Math.min(500 * 2 ** attempt, 5_000);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
