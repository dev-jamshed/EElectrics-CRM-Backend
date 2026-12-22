import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../common/prisma.service";

const LOGO_URL = "https://res.cloudinary.com/djneoqoqk/image/upload/v1734727264/email_logo_aqoox6.png";
const ARROW_URL = "https://res.cloudinary.com/djneoqoqk/image/upload/v1706693281/icons8-down-right-64_jbnhgq.png";
const PAID_TICK_URL = "https://res.cloudinary.com/djneoqoqk/image/upload/v1708622778/5aa78e207603fc558cffbf19_igqea8.png";
const PAID_STAMP_URL = "https://res.cloudinary.com/djneoqoqk/image/upload/v1711015019/paid_logo_50_opacity_lvgrkm.png";
type PdfRenderMode = "preview" | "view" | "download";

@Injectable()
export class PdfService {
  constructor(private readonly prisma: PrismaService) {}

  async preview(id: string) {
    const html = await this.renderHtml(id, "preview");
    return { html };
  }

  async renderHtml(id: string, mode: PdfRenderMode = "view") {
    const document = await this.prisma.document.findUnique({
      where: { id },
      include: { client: true, caseFile: true, lineItems: { orderBy: { sortOrder: "asc" } } }
    });
    if (!document) throw new NotFoundException("Document not found");

    return renderReferenceCrmPdf(document, mode);
  }
}

function renderReferenceCrmPdf(document: any, mode: PdfRenderMode) {
  return document.type === "BOOKING"
    ? renderReferenceBookingPdf(document, mode)
    : renderReferenceInvoiceQuotationPdf(document, mode);
}

function renderReferenceInvoiceQuotationPdf(document: any, mode: PdfRenderMode) {
  const type = String(document.type ?? "INVOICE").toUpperCase();
  const title = type === "QUOTATION" ? "Quotation" : "Invoice";
  const clientName = [document.client?.firstName, document.client?.lastName].filter(Boolean).join(" ");
  const validItems: any[] = Array.isArray(document.lineItems)
    ? document.lineItems.filter((item: any) => item?.title || item?.description || Number(item?.unitPrice || 0))
    : [];
  const rawDescription = stripRedundantItemList(document.description || document.emailBody || "", validItems);
  const bodyHtml = richText(rawDescription);
  const itemBulletsHtml = renderReferenceItemList(validItems);
  const combinedDescription = [itemBulletsHtml, bodyHtml].filter(Boolean).join("") || "-";
  const notes = richText(document.emailNote || "");
  const pdfNotes = richText(document.pdfNotes || "");
  const total = amount(document.price ?? document.total);
  const paidAmount = Number(document.paidAmount || 0);
  const remainingAmount = Math.max(0, total - paidAmount);
  const partialPaymentAmount = document.partialPaymentAmount !== null && document.partialPaymentAmount !== undefined
    ? Number(document.partialPaymentAmount)
    : 0;
  const isPaid = type === "INVOICE" && (document.paymentStatus === "PAID" || (paidAmount >= total && total > 0));
  const isPartialCharge = !isPaid && partialPaymentAmount > 0 && partialPaymentAmount < remainingAmount;
  const chargeAmount = isPartialCharge ? partialPaymentAmount : remainingAmount;
  const remainingAfterCharge = Math.max(0, remainingAmount - chargeAmount);
  const includeLabel = includeTotalLabel(parseInclude(document.includeOptions));
  const isPreview = mode === "preview";
  const clientAddress = document.addressLine || document.selectedAddress || "-";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(title)} ${escapeHtml(document.documentNo || "")} | E Electrics Limited</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: ${isPreview ? "12px" : "0"};
      font-family: 'Helvetica Neue', 'Helvetica', Helvetica, Arial, sans-serif;
      color: #000000;
      background: ${isPreview ? "#ffffff" : "#ffffff"};
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    ${isPreview ? "" : referencePreloaderStyles()}
    #doc-target {
      font-family: 'Helvetica Neue', 'Helvetica', Helvetica, Arial, sans-serif;
      color: #000000;
      line-height: 1.55;
      margin: 0 auto;
    }
    #outer {
      width: ${isPreview ? "100%" : "747px"};
      max-width: 747px;
      margin: 0 auto 10px;
      background: #ffffff;
    }
    .main-container { padding: ${isPreview ? "8px 16px 20px" : "0px 20px"}; }
    .top-orange-line { padding: 8px 0px; border-top: 3px solid #DD2D3E; }
    .logo img { display: block; width: 100%; max-width: 180px; padding-bottom: 10px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; }
    .header .col-1 { width: 54%; }
    .header .col-2 { width: 46%; }
    .header-col-1-details p, .header-col-2-details p {
      font-size: 13px;
      margin: 0px;
      padding: 0px;
      line-height: 17px;
      font-family: 'Helvetica Neue', 'Helvetica', Helvetica, Arial, sans-serif;
    }
    .user-detail { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 2px; }
    .u-1 { min-width: 82px; color: #333; }
    .u-2 { text-align: right; overflow-wrap: anywhere; }
    .mail-heading p {
      border-bottom: 3px solid #DD2D3E;
      font-size: 20px;
      font-weight: bold;
      padding-bottom: 4px;
      margin: 14px 0px 18px;
      ${isPaid ? "color: green;" : ""}
    }
    .description-container { margin: 10px 0px; line-height: 17.5px; }
    .description-header, .final-price-footer {
      background-color: #DD2D3E;
      font-weight: bold;
      font-size: 13px;
      color: white;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 9px 20px;
    }
    .description-header p, .final-price-footer p { margin: 0px; }
    .description-body { background-color: PapayaWhip; }
    .job-description-div, .description-div, .discount-price-footer {
      padding: 0px 20px;
      font-size: 13px;
    }
    .job-description-div {
      border-bottom: 1px solid #DD2D3E;
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .job-description-div p { padding: 10px 0px; margin: 0px; font-weight: 600; }
    .description-div {
      border-bottom: 2px solid #DD2D3E;
      padding-top: 8px;
      padding-bottom: 10px;
      overflow-wrap: anywhere;
    }
    .description-body ul, .description-body ol { padding-left: 22px; margin: 6px 0px; }
    .discount-price-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-weight: bold;
      border-bottom: 2px solid #DD2D3E;
      padding-top: 8px;
      padding-bottom: 8px;
    }
    .discount-price-footer p { margin: 0px; }
    .sub-balance-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 8px 20px;
      font-size: 13px;
      font-weight: bold;
      border-bottom: 1px solid #eee;
    }
    .sub-balance-row.paid { background: #f0fdf4; color: #16a34a; }
    .sub-balance-row.partial { background: #fff7ed; color: #c2410c; }
    .paid-stamp-row { text-align: right; padding-top: 10px; }
    .paid-stamp-row img { width: 185px; max-width: 100%; }
    .note-container { line-height: 17.5px; margin-top: 12px; }
    .note-container p, .note-container div { font-size: 13px; margin: 5px 0px; overflow-wrap: anywhere; }
    .note, .payment-heading {
      margin: 8px 0px 6px;
      padding: 5px 0px !important;
      font-size: 15px !important;
      font-weight: bold;
      border-bottom: 2px solid #DD2D3E;
    }
    .payment-box {
      margin-top: 14px;
      background-color: #fff8f8;
      border: 1px solid #DD2D3E;
      border-radius: 10px;
      padding: 18px 22px;
    }
    .payment-box-title {
      font-size: 15px;
      font-weight: bold;
      color: #DD2D3E;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin: 0 0 10px;
      text-align: center;
    }
    .payment-list {
      list-style: none;
      padding: 0;
      margin: 0;
      font-size: 13px;
    }
    .payment-list li {
      display: flex;
      justify-content: space-between;
      padding: 6px 10px;
      border-bottom: 1px solid #eee;
      background: #fff;
    }
    .payment-list li strong { color: #DD2D3E; }
    .payment-ref {
      font-size: 11px;
      color: #666;
      margin: 10px 0 0;
      font-style: italic;
      text-align: center;
    }
    .doc-footer {
      margin-top: 18px;
      padding: 12px 18px;
      background-color: #DD2D3E;
      color: white;
      text-align: center;
      font-size: 12.5px;
      font-weight: bold;
    }
    .doc-footer a { color: white; }
    @page { size: A4 portrait; margin: 0 !important; padding: 0 !important; }
    @media print {
      body { padding: 0; background: #ffffff; }
      #outer { width: 100%; max-width: 100%; }
      .preloader { display: none !important; }
    }
    @media only screen and (max-width: 600px) {
      .main-container { padding: 6px 8px 14px; }
      .header { flex-direction: column; gap: 12px; }
      .header .col-1, .header .col-2 { width: 100%; }
      .u-2 { text-align: right; }
    }
  </style>
</head>
<body${isPreview ? "" : ' onload="generatePdf()"'}>
  ${isPreview ? "" : referencePreloaderMarkup()}
  <div id="container">
    <div id="outer">
      <div id="doc-target">
        <div class="main-container">
          <div class="top-orange-line"></div>
          <div class="logo">
            <img src="${LOGO_URL}" crossorigin="anonymous" title="logo" alt="Company logo" />
          </div>
          <div class="header">
            <div class="col-1">
              <div class="header-col-1-details">
                <p style="font-weight: bold;">E Electrics | E Electrics Limited</p>
                <p style="font-weight: bold;">Head Office: Dent Close, Essex,RM15 5DS</p>
                <p>Registration No: 12418331</p>
                <p>NAPIT Member No: 65513</p>
                <p>info@eelectrics.co.uk | 0800 999 1452</p>
              </div>
            </div>
            <div class="col-2">
              <div class="header-col-2-details">
                ${detailRow(`${title} :`, document.documentNo || "-")}
                ${detailRow("Date :", formatDate(document.issueDate))}
                ${document.cc ? detailRow("Ref / PO :", document.cc) : ""}
                ${detailRow("FAO :", clientName || "-")}
                ${detailRow("Address :", clientAddress)}
                ${document.extraAddress ? detailRow("Address 2 :", document.extraAddress) : ""}
                ${document.postalCode ? detailRow("Post Code :", document.postalCode) : ""}
                ${
                  document.hasOccupier && (document.occupierFirstName || document.occupierAddressLine || document.occupierPostalCode)
                    ? `${detailRow("Occupier :", [document.occupierFirstName, document.occupierLastName].filter(Boolean).join(" ") || "-")}
                       ${detailRow("Site Addr :", document.occupierAddressLine || "-")}
                       ${document.occupierExtraAddress ? detailRow("Site Addr 2 :", document.occupierExtraAddress) : ""}
                       ${document.occupierPostalCode ? detailRow("Site Post :", document.occupierPostalCode) : ""}`
                    : ""
                }
              </div>
            </div>
          </div>

          <div class="mail-heading">
            ${
              isPaid
                ? `<p>Invoice Paid <img src="${PAID_TICK_URL}" crossorigin="anonymous" width="18" style="vertical-align:middle;padding-left:4px;" alt="" /></p>`
                : `<p>${escapeHtml(title)}</p>`
            }
          </div>

          <div class="description-container">
            <div class="description-header">
              <p>Description</p>
              <p>Price</p>
            </div>
            <div class="description-body">
              <div class="job-description-div">
                <img width="20" src="${ARROW_URL}" crossorigin="anonymous" alt="" />
                <p>${escapeHtml(document.jobTitle || "-")}</p>
              </div>
              <div class="description-div">${combinedDescription}</div>
            </div>
            <div class="description-footer">
              ${
                includeLabel
                  ? `<div class="discount-price-footer">
                      <p>${escapeHtml(includeLabel)}</p>
                      <p>${formatPounds(total)}</p>
                    </div>`
                  : ""
              }
              <div class="final-price-footer">
                <p>${isPaid ? "Total Paid" : "Total to be Paid"}</p>
                <p>${formatPounds(total)}</p>
              </div>
              ${
                !isPaid && paidAmount > 0
                  ? `<div class="sub-balance-row paid">
                      <span>Total Paid to Date</span>
                      <span>- ${formatPounds(paidAmount)}</span>
                    </div>`
                  : ""
              }
              ${
                isPartialCharge
                  ? `<div class="sub-balance-row partial">
                      <span>Payment Requested Now (Partial Link)</span>
                      <span>${formatPounds(chargeAmount)}</span>
                    </div>
                    <div class="final-price-footer">
                      <p>Remaining Balance Due Later</p>
                      <p>${formatPounds(remainingAfterCharge)}</p>
                    </div>`
                  : !isPaid && paidAmount > 0
                    ? `<div class="final-price-footer">
                        <p>Remaining Balance Due</p>
                        <p>${formatPounds(remainingAmount)}</p>
                      </div>`
                    : ""
              }
            </div>
          </div>

          ${
            isPaid
              ? `<div class="paid-stamp-row"><img src="${PAID_STAMP_URL}" crossorigin="anonymous" alt="Paid" /></div>`
              : ""
          }

          ${notes ? `<div class="note-container"><p class="note">Notes:</p><div>${notes}</div></div>` : ""}
          ${pdfNotes ? `<div class="note-container"><p class="note">PDF Notes:</p><div>${pdfNotes}</div></div>` : ""}

          ${
            !isPaid
              ? `<div>
                  <p class="payment-heading">Payment Method</p>
                  <div class="payment-box">
                    <p class="payment-box-title">Preferred Payment Method - Bank Transfer</p>
                    <ul class="payment-list">
                      <li><strong>Bank Name:</strong> <span>Barclays Bank</span></li>
                      <li><strong>Account Name:</strong> <span>E electrics limited</span></li>
                      <li><strong>Account Number:</strong> <span>23929884</span></li>
                      <li><strong>Sort Code:</strong> <span>20-25-19</span></li>
                    </ul>
                    <p class="payment-ref">Please use invoice number as reference</p>
                  </div>
                </div>`
              : ""
          }

          <div class="doc-footer">
            &copy; 2023 EElectrics. All rights reserved. For bookings and inquiries, contact us at <a href="mailto:info@eelectrics.co.uk">info@eelectrics.co.uk.</a>
          </div>
        </div>
      </div>
    </div>
  </div>
  ${pdfClientScripts(document, mode, 0.78)}
</body>
</html>`;
}

function renderReferenceBookingPdf(document: any, mode: PdfRenderMode) {
  const clientName = [document.client?.firstName, document.client?.lastName].filter(Boolean).join(" ");
  const greeting = richText(document.greeting || "");
  const description = richText(document.description || "");
  const notes = richText(document.emailNote || "");
  const pdfNotes = richText(document.pdfNotes || "");
  const isPreview = mode === "preview";
  const clientAddress = document.addressLine || document.selectedAddress || "-";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Booking ${escapeHtml(document.documentNo || "")} | E Electrics Limited</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: ${isPreview ? "12px" : "0"};
      font-family: 'Helvetica Neue', 'Helvetica', Helvetica, Arial, sans-serif;
      color: #000000;
      background: #ffffff;
      line-height: 1.55;
      -webkit-font-smoothing: antialiased;
    }
    ${isPreview ? "" : referencePreloaderStyles()}
    #outer {
      width: ${isPreview ? "100%" : "747px"};
      max-width: 747px;
      margin: 0 auto 10px;
      background: #ffffff;
    }
    .main-container { padding: ${isPreview ? "8px 16px 20px" : "0px 20px"}; }
    .top-orange-line { padding: 8px 0px; border-top: 3px solid #DD2D3E; }
    .logo img { display: block; width: 100%; max-width: 190px; padding-bottom: 10px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; }
    .header .col-1 { width: 54%; }
    .header .col-2 { width: 46%; }
    .header-col-1-details p, .header-col-2-details p { font-size: 13px; margin: 0px; line-height: 17px; }
    .user-detail { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 2px; }
    .u-1 { min-width: 82px; color: #333; }
    .u-2 { text-align: right; overflow-wrap: anywhere; }
    .booking-heading { font-weight: bold; font-size: 20px; padding: 14px 0px 8px; text-align: center; border-bottom: 2px solid #DD2D3E; margin-bottom: 14px; }
    .job-title-row { padding: 8px 14px; background: PapayaWhip; border-bottom: 1px solid #DD2D3E; font-weight: bold; font-size: 13.5px; }
    .greeting-desc { padding: 14px; background: PapayaWhip; border-bottom: 2px solid #DD2D3E; font-size: 13px; text-align: left; overflow-wrap: anywhere; }
    .note-container { margin-top: 14px; font-size: 13px; }
    .note { margin: 8px 0px 6px; padding: 5px 0px; font-size: 15px; font-weight: bold; border-bottom: 2px solid #DD2D3E; }
    .doc-footer { margin-top: 20px; padding: 14px 18px; background-color: #DD2D3E; color: white; text-align: center; font-size: 13px; font-weight: bold; }
    .doc-footer a { color: white; }
    @page { size: A4 portrait; margin: 0 !important; padding: 0 !important; }
    @media print {
      body { padding: 0; }
      #outer { width: 100%; max-width: 100%; }
      .preloader { display: none !important; }
    }
    @media only screen and (max-width: 600px) {
      .main-container { padding: 6px 8px 14px; }
      .header { flex-direction: column; gap: 12px; }
      .header .col-1, .header .col-2 { width: 100%; }
    }
  </style>
</head>
<body${isPreview ? "" : ' onload="generatePdf()"'}>
  ${isPreview ? "" : referencePreloaderMarkup()}
  <div id="container">
    <div id="outer">
      <div id="doc-target">
        <div class="main-container">
          <div class="top-orange-line"></div>
          <div class="logo">
            <img src="${LOGO_URL}" crossorigin="anonymous" title="logo" alt="Company logo" />
          </div>
          <div class="header">
            <div class="col-1">
              <div class="header-col-1-details">
                <p style="font-weight: bold;">E Electrics | E Electrics Limited</p>
                <p style="font-weight: bold;">Head Office: Dent Close, Essex,RM15 5DS</p>
                <p>Registration No: 12418331</p>
                <p>NAPIT Member No: 65513</p>
                <p>info@eelectrics.co.uk | 0800 999 1452</p>
              </div>
            </div>
            <div class="col-2">
              <div class="header-col-2-details">
                ${detailRow("Booking :", document.documentNo || "-")}
                ${detailRow("Date :", formatDate(document.bookingDate))}
                ${detailRow("FAO :", clientName || "-")}
                ${detailRow("Address :", clientAddress)}
                ${document.extraAddress ? detailRow("Address 2 :", document.extraAddress) : ""}
                ${document.postalCode ? detailRow("Post Code :", document.postalCode) : ""}
                ${
                  document.hasOccupier && (document.occupierFirstName || document.occupierAddressLine || document.occupierPostalCode)
                    ? `${detailRow("Occupier :", [document.occupierFirstName, document.occupierLastName].filter(Boolean).join(" ") || "-")}
                       ${detailRow("Site Addr :", document.occupierAddressLine || "-")}
                       ${document.occupierExtraAddress ? detailRow("Site Addr 2 :", document.occupierExtraAddress) : ""}
                       ${document.occupierPostalCode ? detailRow("Site Post :", document.occupierPostalCode) : ""}`
                    : ""
                }
              </div>
            </div>
          </div>

          <div class="booking-heading">BOOKING</div>
          ${document.jobTitle ? `<div class="job-title-row">${escapeHtml(document.jobTitle)}</div>` : ""}
          <div class="greeting-desc">${[greeting, description].filter(Boolean).join("<br /><br />") || "-"}</div>

          ${notes ? `<div class="note-container"><p class="note">Notes</p><div>${notes}</div></div>` : ""}
          ${pdfNotes ? `<div class="note-container"><p class="note">PDF Notes</p><div>${pdfNotes}</div></div>` : ""}

          <div class="doc-footer">
            &copy; 2023 EElectrics. All rights reserved. For bookings and inquiries, contact us at <a href="mailto:info@eelectrics.co.uk">info@eelectrics.co.uk</a> .
          </div>
        </div>
      </div>
    </div>
  </div>
  ${pdfClientScripts(document, mode, 0.78)}
</body>
</html>`;
}

function referencePreloaderStyles() {
  return `
    .preloader {
      position: fixed;
      inset: 0;
      display: grid;
      place-items: center;
      background-color: #E8E8E8;
      z-index: 9999;
    }
    .loader { scale: 3; height: 50px; width: 40px; }
    .box { position: relative; opacity: 0; left: 10px; }
    .side-left { position: absolute; background-color: #286cb5; width: 19px; height: 5px; transform: skew(0deg, -25deg); top: 14px; left: 10px; }
    .side-right { position: absolute; background-color: #2f85e0; width: 19px; height: 5px; transform: skew(0deg, 25deg); top: 14px; left: -9px; }
    .side-top { position: absolute; background-color: #5fa8f5; width: 20px; height: 20px; rotate: 45deg; transform: skew(-20deg, -20deg); }
    .box-1 { animation: from-left 4s infinite; }
    .box-2 { animation: from-right 4s infinite; animation-delay: 1s; }
    .box-3 { animation: from-left 4s infinite; animation-delay: 2s; }
    .box-4 { animation: from-right 4s infinite; animation-delay: 3s; }
    @keyframes from-left {
      0% { z-index: 20; opacity: 0; translate: -20px -6px; }
      20% { z-index: 10; opacity: 1; translate: 0px 0px; }
      40% { z-index: 9; translate: 0px 4px; }
      60% { z-index: 8; translate: 0px 8px; }
      80% { z-index: 7; opacity: 1; translate: 0px 12px; }
      100% { z-index: 5; translate: 0px 30px; opacity: 0; }
    }
    @keyframes from-right {
      0% { z-index: 20; opacity: 0; translate: 20px -6px; }
      20% { z-index: 10; opacity: 1; translate: 0px 0px; }
      40% { z-index: 9; translate: 0px 4px; }
      60% { z-index: 8; translate: 0px 8px; }
      80% { z-index: 7; opacity: 1; translate: 0px 12px; }
      100% { z-index: 5; translate: 0px 30px; opacity: 0; }
    }
  `;
}

function referencePreloaderMarkup() {
  return `<div class="preloader" id="pdf-preloader">
    <div class="loader">
      <div class="box box-1"><div class="side-left"></div><div class="side-right"></div><div class="side-top"></div></div>
      <div class="box box-2"><div class="side-left"></div><div class="side-right"></div><div class="side-top"></div></div>
      <div class="box box-3"><div class="side-left"></div><div class="side-right"></div><div class="side-top"></div></div>
      <div class="box box-4"><div class="side-left"></div><div class="side-right"></div><div class="side-top"></div></div>
    </div>
  </div>`;
}

function pdfClientScripts(document: any, mode: PdfRenderMode, scale: number) {
  if (mode === "preview") return "";

  const type = String(document.type || "Document").toLowerCase();
  const documentNo = String(document.documentNo || document.id || "document");
  const filename = `${type}-${documentNo}.pdf`.replace(/[^a-z0-9._-]+/gi, "-");
  const completion = mode === "download"
    ? `pdf.save(${JSON.stringify(filename)}); var pre = document.getElementById('pdf-preloader'); if (pre) pre.style.display = 'none'; window.setTimeout(function() { window.close(); }, 600);`
    : "window.location.href = pdf.output('bloburl');";

  return `<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js"></script>
  <script>
    window.jsPDF = window.jspdf && window.jspdf.jsPDF;
    function generatePdf() {
      var htmlElement = document.getElementById('doc-target');
      if (!window.jsPDF || !htmlElement) {
        var pre = document.getElementById('pdf-preloader');
        if (pre) pre.style.display = 'none';
        return;
      }
      var jsPdf = new window.jsPDF('p', 'pt', 'a4');
      jsPdf.html(htmlElement, {
        callback: function(pdf) {
          ${completion}
        },
        margin: [20, 0, 20, 0],
        autoPaging: 'text',
        html2canvas: {
          useCORS: true,
          allowTaint: false,
          dpi: 300,
          letterRendering: true,
          logging: false,
          scale: ${scale}
        }
      });
    }
  </script>`;
}

function renderReferenceItemList(items: any[] = []) {
  const rows = items.filter((item) => item?.title?.trim() || Number(item?.unitPrice || 0));
  if (!rows.length) return "";
  const listItems = rows
    .map((item) => {
      const desc = item.description?.trim() ? ` - ${escapeHtml(item.description)}` : "";
      const rowTotal = Number(item.quantity || 0) * Number(item.unitPrice || 0);
      return `<li><strong>${escapeHtml(item.title || "-")}</strong>${desc}: ${formatPounds(rowTotal)}</li>`;
    })
    .join("");
  return `<ul>${listItems}</ul>`;
}

function stripRedundantItemList(description: string, items: any[]) {
  const text = String(description ?? "").trim();
  if (!text || !items.length) return text;
  const normalizedItems = items
    .filter((item) => item?.title?.trim())
    .map((item) => {
      const d = item.description?.trim() ? ` - ${escapeHtml(item.description)}` : "";
      const total = Number(item.quantity || 0) * Number(item.unitPrice || 0);
      return `<li><strong>${escapeHtml(item.title)}</strong>${d}: ${formatPounds(total)}</li>`;
    })
    .join("");
  const autoList = normalizedItems ? `<ul>${normalizedItems}</ul>` : "";
  return autoList && text.startsWith(autoList) ? text.slice(autoList.length).trim() : text;
}

function includeTotalLabel(includes: string[]) {
  const hasLabour = includes.includes("labour") || includes.includes("labour_only") || includes.includes("labour_material");
  const hasMaterial = includes.includes("material") || includes.includes("labour_material");
  if (hasLabour && hasMaterial) return "Total Including Labour and Materials";
  if (hasLabour) return "Total Including Only Labour";
  if (hasMaterial) return "Total Including Only Materials";
  if (includes.includes("total_paid")) return "Total Paid";
  return "";
}

function detailRow(label: string, value: unknown) {
  return `<div class="user-detail"><div class="u-1"><p>${escapeHtml(label)}</p></div><div class="u-2"><p>${escapeHtml(display(value))}</p></div></div>`;
}

function parseInclude(value: unknown) {
  if (!value) return [];
  if (Array.isArray(value)) return normalizeIncludes(value.map(String));
  try {
    const parsed: unknown = JSON.parse(String(value));
    if (Array.isArray(parsed)) return normalizeIncludes(parsed.map(String));
  } catch {
    return normalizeIncludes(String(value).split(","));
  }
  return [];
}

function normalizeIncludes(values: string[]) {
  const normalized = values
    .map((item) => item.trim().toLowerCase())
    .flatMap((item) => {
      if (item === "labour_material" || item === "labour & material") return ["labour", "material"];
      if (item === "labour_only") return ["labour"];
      if (item === "total paid") return ["total_paid"];
      return [item];
    });
  return Array.from(new Set(normalized));
}

function formatDate(value: Date | string | null | undefined) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("day")} - ${part("month")} - ${part("year")}`;
}

function formatPounds(value: number) {
  return `£ ${value.toLocaleString("en-GB", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

function amount(value: unknown) {
  const numeric = Number(value ?? 0);
  return Number.isFinite(numeric) ? numeric : 0;
}

function richText(value: unknown) {
  const text = String(value ?? "").trim();
  if (!text) return "";
  const withoutDangerousTags = text.replace(/<\s*(script|style|iframe)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
  const withoutHandlers = withoutDangerousTags.replace(/\son\w+\s*=\s*(['"]).*?\1/gi, "");
  if (/<[a-z][\s\S]*>/i.test(withoutHandlers)) return withoutHandlers;
  return escapeHtml(withoutHandlers).replace(/\r?\n/g, "<br />");
}

function display(value: unknown) {
  const text = String(value ?? "").trim();
  return text || "-";
}

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
