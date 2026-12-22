import { Controller, Get, Header, Param, Query, Redirect } from "@nestjs/common";
import { Public } from "../auth/public.decorator";
import { DocumentsService } from "./documents.service";

@Public()
@Controller("public/payments")
export class PublicPaymentsController {
  constructor(private readonly documents: DocumentsService) {}

  @Get(":id")
  @Redirect()
  async pay(@Param("id") id: string) {
    const url = await this.documents.ensurePaymentUrl(id);
    return { url };
  }

  @Get(":id/success")
  @Header("Content-Type", "text/html; charset=utf-8")
  async success(@Param("id") id: string, @Query("session_id") sessionId?: string) {
    const result = await this.documents.markPaidFromPayment(id, sessionId);
    const title = result.isFullyPaid ? "Payment Successful" : "Partial Payment Successful";
    const message = result.isFullyPaid
      ? `Thank you for your payment of £${result.paidThisTime.toFixed(2)}. Your invoice has been paid in full.`
      : `Thank you for your payment of £${result.paidThisTime.toFixed(2)}. Remaining balance due: £${result.remainingAmount.toFixed(2)}.`;
    return paymentResultHtml(title, message, "success");
  }

  @Get(":id/cancel")
  @Header("Content-Type", "text/html; charset=utf-8")
  cancel() {
    return paymentResultHtml("Payment Cancelled", "Your payment was cancelled. You can use the payment link again anytime.", "cancel");
  }
}

function paymentResultHtml(title: string, message: string, tone: "success" | "cancel" = "success") {
  const isSuccess = tone === "success";
  const badgeText = isSuccess ? "Stripe Payment Verified" : "Checkout Cancelled";
  const iconSvg = isSuccess
    ? `<svg width="40" height="40" viewBox="0 0 52 52" fill="none" aria-hidden="true"><circle class="circle" cx="26" cy="26" r="23" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/><path class="mark" d="M16 26.5L22.8 33.2L36.5 19.5" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    : `<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`;
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="color-scheme" content="light dark" />
    <title>${title} | E Electrics Ltd</title>
    <style>
      :root {
        --bg: #f5f5f7;
        --card: rgba(255,255,255,0.88);
        --border: rgba(228,228,231,0.9);
        --fg: #18181b;
        --muted: #64748b;
        --accent: ${isSuccess ? "#059669" : "#ef1228"};
        --accent-soft: ${isSuccess ? "rgba(16,185,129,0.12)" : "rgba(239,18,40,0.1)"};
        --accent-border: ${isSuccess ? "rgba(16,185,129,0.28)" : "rgba(239,18,40,0.25)"};
      }
      @media (prefers-color-scheme: dark) {
        :root {
          --bg: #0b1120;
          --card: rgba(15,23,42,0.86);
          --border: rgba(51,65,85,0.75);
          --fg: #f8fafc;
          --muted: #94a3b8;
          --accent: ${isSuccess ? "#34d399" : "#fb7185"};
        }
      }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px 16px;
        font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", Roboto, sans-serif;
        color: var(--fg);
        background:
          radial-gradient(circle at 85% 12%, rgba(239,18,40,0.08), transparent 45%),
          radial-gradient(circle at 15% 88%, rgba(16,185,129,0.08), transparent 45%),
          var(--bg);
      }
      .card {
        width: min(94vw, 500px);
        background: var(--card);
        border: 1px solid var(--border);
        border-radius: 24px;
        padding: 36px 30px;
        text-align: center;
        backdrop-filter: blur(20px);
        box-shadow: 0 24px 60px -16px rgba(15,23,42,0.16);
      }
      .logo-wrap {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        background: #fff;
        padding: 8px 16px;
        border-radius: 14px;
        border: 1px solid rgba(0,0,0,0.06);
        margin-bottom: 24px;
      }
      .logo-wrap img { width: 170px; height: auto; display: block; }
      .icon-wrap {
        width: 72px;
        height: 72px;
        margin: 0 auto 18px;
        border-radius: 999px;
        display: grid;
        place-items: center;
        color: var(--accent);
        background: var(--accent-soft);
        border: 1px solid var(--accent-border);
      }
      .pill {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 5px 12px;
        border-radius: 999px;
        font-size: 12px;
        font-weight: 600;
        color: var(--accent);
        background: var(--accent-soft);
        border: 1px solid var(--accent-border);
        margin-bottom: 12px;
      }
      h1 { margin: 0 0 10px; font-size: 28px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.2; }
      p { margin: 0; color: var(--muted); font-size: 15px; line-height: 1.6; }
      .footer {
        margin-top: 26px;
        padding-top: 18px;
        border-top: 1px solid var(--border);
        font-size: 12px;
        color: var(--muted);
      }
      .circle { stroke-dasharray: 160; stroke-dashoffset: 0; opacity: 0.35; }
      .mark { stroke-dasharray: 64; stroke-dashoffset: 0; }
      @media (prefers-reduced-motion: no-preference) {
        .card { animation: rise 420ms cubic-bezier(0.16, 1, 0.3, 1) both; }
        .circle { stroke-dashoffset: 160; animation: draw 600ms cubic-bezier(0.16, 1, 0.3, 1) 100ms forwards; }
        .mark { stroke-dashoffset: 64; animation: draw 380ms cubic-bezier(0.16, 1, 0.3, 1) 420ms forwards; }
        @keyframes rise { from { opacity: 0; transform: translateY(14px) scale(0.985); } to { opacity: 1; transform: translateY(0) scale(1); } }
        @keyframes draw { to { stroke-dashoffset: 0; } }
      }
      @media (max-width: 520px) { .card { padding: 30px 20px; } h1 { font-size: 24px; } }
    </style>
  </head>
  <body>
    <div class="card">
      <div class="logo-wrap">
        <img src="https://res.cloudinary.com/djneoqoqk/image/upload/v1734727264/email_logo_aqoox6.png" alt="E Electrics Ltd" />
      </div>
      <div class="icon-wrap">${iconSvg}</div>
      <div class="pill">${badgeText}</div>
      <h1>${title}</h1>
      <p>${message}</p>
      <div class="footer">
        E Electrics Ltd &middot; 0800 999 1452 &middot; info@eelectrics.co.uk
      </div>
    </div>
  </body>
</html>`;
}
